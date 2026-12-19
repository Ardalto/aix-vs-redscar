/**
 * SceneManager — coordena transições de alto nível (title / play / pause / restart),
 * sincroniza PokiAdapter (gameplayStart / gameplayStop) e emite eventos no EventBus.
 */

import { G } from './GameState.js';
import { AU, sfx } from './AudioEngine.js';
import { useSize } from './ViewportManager.js';
import { openCfg, CFG, $$ } from './ConfigManager.js';
import { EventBus, EVENTS } from './EventBus.js';
import { PokiAdapter } from '../platform/PokiAdapter.js';
import { setRushCalibVisible } from './RushStage3D.js';
import { isContinueModalOpen, closeContinueModal } from '../ui/ContinueModalUI.js';
import { isVictoryUIOpen, closeVictoryResults } from '../ui/VictoryResultsUI.js';
import { resetPauseMenuState } from '../ui/PauseMenuUI.js';

let _hooks = {
  resetGameplay: () => {},
  menuInput: () => {},
  orbReset: () => {},
  startLab: null,
  labShow: () => {},
};

export function setSceneHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function closeMobileDrawer() {
  const btn = $$('mob-menu-btn');
  const drw = $$('mob-menu-drawer');
  if (btn) { btn.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
  if (drw) { drw.classList.remove('open'); drw.setAttribute('aria-hidden', 'true'); }
}

let _confirmWasPaused = false;
let _confirmChoice = 1; // 0 = SIM, 1 = NÃO
const _confirmPadPrev = { lt: false, rt: false, ok: false, bk: false };

function syncConfirmModalButtons() {
  const yes = $$('cm-yes');
  const no = $$('cm-no');
  if (yes) yes.classList.toggle('on', _confirmChoice === 0);
  if (no) no.classList.toggle('on', _confirmChoice === 1);
}

export function isConfirmMenuOpen() {
  return !!G.confirmMenuOpen;
}

export function closeConfirmMenu(resumePause = true) {
  const modal = $$('confirm-menu-modal');
  if (modal) {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }
  if (G.confirmMenuOpen) {
    G.confirmMenuOpen = false;
    if (resumePause && G.scene === 'play') {
      G.paused = _confirmWasPaused;
      AU.duck(G.paused);
    }
  }
}

export function requestReturnToMenu() {
  closeMobileDrawer();
  if (G.scene !== 'play') {
    toMenu();
    return;
  }
  if (G.confirmMenuOpen) {
    closeConfirmMenu(true);
    return;
  }
  const modal = $$('confirm-menu-modal');
  if (!modal) {
    toMenu();
    return;
  }
  const en = CFG.lang === 'en';
  if ($$('cm-title')) $$('cm-title').textContent = en ? 'RETURN TO MAIN MENU?' : 'VOLTAR AO MENU INICIAL?';
  if ($$('cm-sub')) $$('cm-sub').textContent = en ? 'Current battle progress will be lost.' : 'O progresso da luta atual será perdido.';
  if ($$('cm-yes')) $$('cm-yes').textContent = en ? 'YES' : 'SIM';
  if ($$('cm-no')) $$('cm-no').textContent = en ? 'NO' : 'NÃO';
  _confirmWasPaused = !!G.paused;
  _confirmChoice = 1;
  G.confirmMenuOpen = true;
  G.paused = true;
  AU.duck(true);
  for (const k in G.K) G.K[k] = 0;
  syncConfirmModalButtons();
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  sfx('mnav', 1.1);
}

export function confirmMenuKey(e) {
  if (!G.confirmMenuOpen) return false;
  e.preventDefault();
  if (e.repeat) return true;
  const c = e.code;
  if (c === 'ArrowLeft' || c === 'KeyA' || c === 'ArrowRight' || c === 'KeyD') {
    _confirmChoice = 1 - _confirmChoice;
    syncConfirmModalButtons();
    sfx('mnav');
  } else if (c === 'Escape' || c === 'Backspace') {
    sfx('mnav', 0.85);
    closeConfirmMenu(true);
  } else if (c === 'Enter' || c === 'Space' || c === 'KeyZ') {
    if (_confirmChoice === 0) {
      sfx('mok');
      closeConfirmMenu(false);
      toMenu();
    } else {
      sfx('mnav', 0.85);
      closeConfirmMenu(true);
    }
  }
  return true;
}

export function confirmMenuPad(gp, B, dirs) {
  if (!G.confirmMenuOpen || !gp) return false;
  const lt = !!(dirs && dirs.L);
  const rt = !!(dirs && dirs.R);
  const ok = !!(B(0) || B(9));
  const bk = !!(B(1) || B(8));
  if ((lt && !_confirmPadPrev.lt) || (rt && !_confirmPadPrev.rt)) {
    _confirmChoice = 1 - _confirmChoice;
    syncConfirmModalButtons();
    sfx('mnav');
  }
  if (bk && !_confirmPadPrev.bk) {
    sfx('mnav', 0.85);
    closeConfirmMenu(true);
  } else if (ok && !_confirmPadPrev.ok) {
    if (_confirmChoice === 0) {
      sfx('mok');
      closeConfirmMenu(false);
      toMenu();
    } else {
      sfx('mnav', 0.85);
      closeConfirmMenu(true);
    }
  }
  _confirmPadPrev.lt = lt;
  _confirmPadPrev.rt = rt;
  _confirmPadPrev.ok = ok;
  _confirmPadPrev.bk = bk;
  return true;
}

export function initConfirmMenuUI() {
  const blurActive = () => {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      try { document.activeElement.blur(); } catch {}
    }
  };
  const yes = $$('cm-yes');
  const no = $$('cm-no');
  const modal = $$('confirm-menu-modal');
  if (yes) yes.onclick = () => { blurActive(); sfx('mok'); closeConfirmMenu(false); toMenu(); };
  if (no) no.onclick = () => { blurActive(); sfx('mnav', 0.85); closeConfirmMenu(true); };
  if (modal) modal.onclick = (e) => {
    if (e.target === modal) { blurActive(); sfx('mnav', 0.85); closeConfirmMenu(true); }
  };
}

export function show(nextScene) {
  if (typeof nextScene === 'string') G.scene = nextScene;
  closeMobileDrawer();
  closeConfirmMenu(false);
  useSize(G.scene == 'play');
  document.body.classList.toggle('menu', G.scene == 'title');
  const menuEl = $$('menu');
  const m1 = $$('m1');
  const m2 = $$('m2');
  if (menuEl) menuEl.style.display = G.scene == 'play' ? 'none' : 'flex';
  if (m1) m1.style.display = G.scene == 'title' ? 'flex' : 'none';
  if (m2) m2.style.display = G.scene == 'help' ? 'flex' : 'none';
  setRushCalibVisible(G.scene === 'play' && !!G.devMode);
  if (_hooks.labShow) _hooks.labShow();
}

export function startKey() {
  if (G.scene == 'title') {
    _hooks.menuInput('ok');
    return;
  }
  if (isContinueModalOpen() || isVictoryUIOpen()) {
    return;
  }
  if (G.over > 90) {
    if (G.lab && _hooks.startLab) {
      _hooks.startLab();
    } else {
      _hooks.resetGameplay();
      PokiAdapter.gameplayStart();
      EventBus.emit(EVENTS.RUN_STARTED, { reason: 'restart', character: G.CUR ? G.CUR.id : 'aix' });
    }
    return;
  }
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    try { document.activeElement.blur(); } catch {}
  }
  G.paused = !G.paused;
  sfx('pause');
  AU.duck(G.paused);
  if (G.paused) {
    resetPauseMenuState();
    for (const k in G.K) G.K[k] = 0;
    PokiAdapter.gameplayStop();
    EventBus.emit(EVENTS.GAME_PAUSED, { scene: G.scene, ph: G.ph });
  } else {
    PokiAdapter.gameplayStart();
    EventBus.emit(EVENTS.GAME_RESUMED, { scene: G.scene, ph: G.ph });
  }
}

export function fight() {
  sfx('start');
  _hooks.resetGameplay();
  G.paused = false;
  G.scene = 'play';
  show();
  PokiAdapter.gameplayStart();
  EventBus.emit(EVENTS.RUN_STARTED, { reason: 'direct', character: G.CUR ? G.CUR.id : 'aix' });
}

export function toMenu() {
  const wasPlaying = G.scene == 'play';
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    try { document.activeElement.blur(); } catch {}
  }
  closeMobileDrawer();
  closeConfirmMenu(false);
  closeContinueModal();
  closeVictoryResults();
  resetPauseMenuState();
  G.scene = 'title';
  G.paused = false;
  G.shopOpen = false;
  G.bagOpen = false;
  G.labModal = null;
  G.buildMode = false;
  G.hallDialog = { active: 0, choice: 0 };
  G.victoryCamera = false;
  G.over = 0;
  G.lab = 0;
  for (const k in G.K) G.K[k] = 0;
  if (G.MS) {
    G.MS.scr = 'main';
    G.MS.sel = 0;
    G.MS.cine = null;
    G.MS.menuPending = false;
    G.MS.menuDelay = 0;
    G.MS.menuBlink = 0;
    G.MS.diffPending = false;
    G.MS.diffDelay = 0;
    if (G.MS.orb) {
      G.MS.orb.visible = true;
      G.MS.orb.mat = 1;
    }
  }
  _hooks.orbReset();
  show();
  if (wasPlaying) {
    PokiAdapter.gameplayStop();
    EventBus.emit(EVENTS.RUN_FINISHED, { reason: 'menu', win: !!G.win });
  }
  if (G.fromOpt) {
    G.fromOpt = 0;
    openCfg('ctl', true);
  }
}
