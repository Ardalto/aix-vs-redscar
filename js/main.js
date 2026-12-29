/**
 * main.js — ponto de entrada do build modular AIX vs REDSCAR (Etapa 0).
 * Orquestra: PokiAdapter.init() -> AssetLoader.preload() -> gameLoadingFinished()
 * -> carregamento progressivo em segundo plano -> GameLoop único.
 */

import { G } from './core/GameState.js';
import { AssetLoader } from './core/AssetLoader.js';
import { EventBus, EVENTS } from './core/EventBus.js';
import { AU } from './core/AudioEngine.js';
import { PokiAdapter } from './platform/PokiAdapter.js';
import { setViewportCallbacks, initViewportListeners } from './core/ViewportManager.js';
import { CFG, setConfigHooks, initConfigUI, applyLang, applyVol, applyTouch, cfgOpen, openCfg, renderCfg } from './core/ConfigManager.js';
import { setDevModeToggleCallback } from './core/DevModeManager.js';
import { setSceneHooks, show, startKey, fight, toMenu, requestReturnToMenu } from './core/SceneManager.js';
import { setInputHooks, initInputListeners, pollPad, clearInputs, GPA, rumble } from './core/InputManager.js';
import { startGameLoop } from './core/GameLoop.js';
import { initCharacters, setPlayerHooks } from './entities/Player.js';
import { initRedScarAssets, setRedScarHooks } from './bosses/RedScar.js';
import { buildScenes } from './scenes/ScenesRenderer.js';
import { confirmHallDialog } from './scenes/CorridorFlow.js';
import { startTutorial, skipTutorial, tutorialPointer } from './scenes/TutorialScene.js';
import { reset, startDeath, step, draw, enterLeaderboardFromLab, restartBossRoomDirect } from './scenes/GameplayScene.js';
import {
  enterLabRoom, setLabRoomHooks, getNearestLabStation, activateLabStation, labRoomPointer,
  startLabDrill, cycleDummyElement, getDummyElement,
} from './scenes/LabRoomScene.js';
import {
  enterPlayerRoom, setPlayerRoomHooks, playerRoomKey, playerRoomPointer, toggleBuildMode,
} from './scenes/PlayerRoomScene.js';
import {
  initMenuState, setMenuHooks, orbReset, menuInput, menuKey, menuPad, menuPointer, menuStep, menuDraw, goToCharFromLobby, startOnlineRaidFromLobby,
} from './scenes/MenuScene.js';
import { initDevLabUI, setDevLabHooks, startLab, labShow } from './ui/DevLabUI.js';
import { initLeaderboardSystem, leaderboardPointer, cycleLeaderboardLeague } from './systems/LeaderboardSystem.js';
import { initProgressionSystem } from './systems/ProgressionSystem.js';
import { initComboSystem, comboState, registerComboHit } from './systems/ComboSystem.js';
import { isNearUpgradeTerminal, openUpgradeShop, setUpgradeShopHooks, shopKey, shopPad, shopPointer } from './ui/UpgradeShopUI.js';
import { toggleBag, bagKey, bagPad, bagPointer } from './ui/InventoryBagUI.js';
import { setLabModalHooks, openLabModal, labModalKey, labModalPad, labModalPointer } from './ui/LabModalsUI.js';
import { setContinueModalHooks, continueModalKey, continueModalPad, continueModalPointer } from './ui/ContinueModalUI.js';
import { setVictoryUIHooks, victoryKey, victoryPad, victoryPointer } from './ui/VictoryResultsUI.js';
import { setPauseMenuHooks, pauseMenuKey, pauseMenuPad, pauseMenuPointer, pauseMenuHover } from './ui/PauseMenuUI.js';
import {
  setMultiplayerLobbyHooks,
  openOnlineLobbyWithAutoJoin,
  closeMultiplayerLobby,
  refreshMultiplayerLobbyIfOpen,
} from './ui/MultiplayerLobbyUI.js';
import { MP, setMultiplayerCallbacks, checkAutoJoinFromURL, syncGameStateMP } from './net/MultiplayerManager.js';
import { initRushCalibUI } from './core/RushStage3D.js';

const DEV_LAB_ENABLED = !new URLSearchParams(location.search).has('release');

function updateBootUI(progress, label) {
  const fill = document.getElementById('boot-fill');
  const status = document.getElementById('boot-status');
  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  if (fill) fill.style.width = pct + '%';
  if (status) status.textContent = label ? `CARREGANDO ${pct}%` : `PRONTO ${pct}%`;
}

function hideBootUI() {
  const ov = document.getElementById('boot-overlay');
  if (ov) ov.classList.add('hidden');
}

async function boot() {
  // 1. Canvas & contexto pixel-art
  G.cv = document.getElementById('c');
  G.g = G.cv.getContext('2d');
  G.g.imageSmoothingEnabled = false;

  // 2. Poki SDK init (com fallback seguro)
  PokiAdapter.setHooks({
    onPauseForAd: () => {
      clearInputs();
      AU.setAdMute(true);
    },
    onResumeAfterAd: () => {
      AU.setAdMute(false);
    },
  });
  await PokiAdapter.init();

  // 3. Preload de assets críticos e tabelas de frames
  await AssetLoader.preload((progress, label) => updateBootUI(progress, label));
  const [frAix, frAiz] = await Promise.all([
    AssetLoader.loadJson('data/frames/aix-frames.json'),
    AssetLoader.loadJson('data/frames/aiz-frames.json'),
  ]);

  // 4. Inicializar entidades, menu e hooks entre módulos (sem ciclos)
  initCharacters(frAix, frAiz);
  initRedScarAssets();
  initLeaderboardSystem();
  initProgressionSystem();
  initComboSystem();
  initRushCalibUI();
  initMenuState();

  setPlayerHooks({ onStartDeath: startDeath });
  setRedScarHooks({ onStartDeath: startDeath });
  setUpgradeShopHooks({
    onEnterLabScene: () => enterLabRoom('right'),
  });
  setLabRoomHooks({
    onEnterPlayerRoom: enterPlayerRoom,
    onEnterLeaderboard: enterLeaderboardFromLab,
  });
  setLabModalHooks({
    onStartDrill: (mode) => {
      if (mode === 'tutorial') {
        startTutorial();
        return;
      }
      if (G.ph !== 'lab_room') enterLabRoom('right');
      startLabDrill(mode);
    },
    onCycleDummyElement: cycleDummyElement,
    getDummyElement,
    onGoToPlayerRoom: () => enterPlayerRoom('right'),
  });
  setPlayerRoomHooks({
    onEnterLabRoom: enterLabRoom,
  });
  setContinueModalHooks({
    onContinueBoss: () => restartBossRoomDirect({ resetLives: false }),
    onGiveUp: () => {
      EventBus.emit(EVENTS.RUN_FINISHED, { reason: 'give_up', win: false });
      reset();
      PokiAdapter.gameplayStart();
      EventBus.emit(EVENTS.RUN_STARTED, { reason: 'give_up_reset', character: G.CUR ? G.CUR.id : 'aix' });
    },
  });
  setVictoryUIHooks({
    onRematchBoss: () => restartBossRoomDirect({ resetLives: true }),
    onGoLab: () => {
      reset();
      enterLabRoom('right');
      PokiAdapter.gameplayStart();
      EventBus.emit(EVENTS.RUN_STARTED, { reason: 'victory_to_lab', character: G.CUR ? G.CUR.id : 'aix' });
    },
    onGoLeaderboard: () => {
      reset();
      PokiAdapter.gameplayStart();
      EventBus.emit(EVENTS.RUN_STARTED, { reason: 'victory_to_lb', character: G.CUR ? G.CUR.id : 'aix' });
    },
    onGoMenu: () => toMenu(),
  });
  setPauseMenuHooks({
    onResume: () => startKey(),
    onRestart: () => {
      G.paused = false;
      AU.duck(false);
      if (G.lab && DEV_LAB_ENABLED) startLab();
      else reset();
      PokiAdapter.gameplayStart();
      EventBus.emit(EVENTS.RUN_STARTED, { reason: 'pause_restart', character: G.CUR ? G.CUR.id : 'aix' });
    },
    onOptions: () => openCfg('ctl', false),
    onMainMenu: () => requestReturnToMenu(),
  });
  setMultiplayerLobbyHooks({
    onStartMatch: () => goToCharFromLobby(),
    onStartOnlineRaid: (cfg) => startOnlineRaidFromLobby(cfg),
  });
  setMultiplayerCallbacks({
    onRemotePause: () => { if (G.scene === 'play') startKey(); },
    onOnlineUpdate: () => refreshMultiplayerLobbyIfOpen(),
    onRemoteRaidStart: (payload) => {
      closeMultiplayerLobby(true);
      startOnlineRaidFromLobby({
        p1Char: (payload && payload.p1Char) || MP.p1Char,
        p2Char: (payload && payload.p2Char) || MP.p2Char,
        diff: (payload && payload.diff) || CFG.df || 'n',
      });
    },
  });
  syncGameStateMP();
  checkAutoJoinFromURL();
  setMenuHooks({ resetGameplay: reset, startTutorial, showScene: show });
  setSceneHooks({
    resetGameplay: reset,
    menuInput,
    orbReset,
    startLab: DEV_LAB_ENABLED ? startLab : null,
    labShow: DEV_LAB_ENABLED ? labShow : () => {},
  });
  setConfigHooks({
    onEnterTest: DEV_LAB_ENABLED ? startLab : null,
    getGamepad: GPA,
    rumble,
  });
  setInputHooks({
    menuKey,
    menuPad,
    menuPointer,
    confirmHallDialog,
    skipTutorial,
    tutorialPointer,
    isNearTerminal: isNearUpgradeTerminal,
    openShop: openUpgradeShop,
    shopKey,
    shopPad,
    shopPointer,
    toggleBag,
    bagKey,
    bagPad,
    bagPointer,
    labModalKey,
    labModalPad,
    labModalPointer,
    getNearestLabStation,
    activateLabStation,
    labRoomPointer,
    playerRoomKey,
    playerRoomPointer,
    toggleBuildMode,
    leaderboardPointer,
    cycleLeague: cycleLeaderboardLeague,
    continueModalKey,
    continueModalPad,
    continueModalPointer,
    victoryKey,
    victoryPad,
    victoryPointer,
    pauseKey: pauseMenuKey,
    pausePad: pauseMenuPad,
    pausePointer: pauseMenuPointer,
    pauseHover: pauseMenuHover,
    startKey,
    toMenu,
    resetGameplay: reset,
    startLab: DEV_LAB_ENABLED ? startLab : null,
  });
  setViewportCallbacks({
    onRelayout: () => {
      if (G.INGAME) buildScenes();
      if (G.MS && G.MS.pts) {
        for (const q of G.MS.pts) { q.x = Math.random() * G.W; q.y = Math.random() * G.H; }
      }
    },
    onLayoutChange: () => {
      if (G.MS && G.MS.cine) { G.MS.cine = null; G.MS.scr = 'main'; orbReset(); }
      if (G.scene == 'play') {
        const wl = G.lab;
        const wt = G.ph == 'tutorial';
        G.paused = false;
        AU.music(0);
        if (wl && DEV_LAB_ENABLED) startLab();
        else if (wt) { reset(); startTutorial(); }
        else reset();
      }
    },
  });

  // 5. UI, viewport e inputs
  initViewportListeners();
  initConfigUI();
  initInputListeners();
  setDevModeToggleCallback(() => {
    if (cfgOpen()) renderCfg('ctl', false);
    if (DEV_LAB_ENABLED) labShow();
  });
  if (DEV_LAB_ENABLED) {
    setDevLabHooks({ showScene: show, toMenu });
    initDevLabUI();
  }

  // Botões legados de fallback
  const gs = document.getElementById('gs');
  const go = document.getElementById('go');
  if (gs) gs.onclick = () => { G.scene = 'help'; show(); };
  if (go) go.onclick = fight;

  // Rebuild cenas assim que assets progressivos terminarem de carregar
  EventBus.on(EVENTS.ASSETS_PROGRESSIVE_READY, () => {
    G.SCN_KEY = '';
    initRedScarAssets();
    if (G.INGAME) buildScenes();
  });

  applyTouch();
  applyLang();
  applyVol();
  reset();
  show();
  orbReset();

  // 6. Notifica Poki que o carregamento inicial terminou e inicia assets progressivos
  PokiAdapter.gameLoadingFinished();
  hideBootUI();
  AssetLoader.loadProgressive();

  // Auto-join se o jogador entrou via link de convite (?raid=RX-XXXX)
  if (MP.pendingAutoJoinCode) {
    const autoCode = MP.pendingAutoJoinCode;
    MP.pendingAutoJoinCode = '';
    if (G.MS) {
      G.MS.scr = 'main';
      G.MS.pressVisible = true;
      G.MS.orb.visible = true;
      G.MS.orb.mat = 1;
    }
    openOnlineLobbyWithAutoJoin(autoCode);
  }

  // 7. Único loop central
  startGameLoop({
    pollInput: pollPad,
    stepPlay: step,
    stepMenu: menuStep,
    drawPlay: draw,
    drawMenu: menuDraw,
  });

  // Exposição de debug controlada (útil para inspeção/testes automatizados)
  window.__AIX_DEBUG__ = { G, EventBus, EVENTS, AssetLoader, PokiAdapter, restartBossRoomDirect, startDeath, show, comboState, registerComboHit };
}

boot().catch((err) => {
  console.error('[main] Erro fatal no boot:', err);
  const status = document.getElementById('boot-status');
  if (status) status.textContent = 'ERRO AO CARREGAR — VER CONSOLE';
});
