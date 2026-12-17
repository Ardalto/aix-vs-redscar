/**
 * TutorialScene — sala de treinamento interativa pré-Leaderboard.
 * Adapta comandos e ícones em tempo real ao dispositivo ativo (teclado, gamepad Xbox/PS/Nintendo ou toque)
 * e aos remapeamentos salvos em ConfigManager (CFG).
 */

import {
  G, TUT_FLOOR, TUT_CEILING, TUT_WALL_INSET, LB_FLOOR, PLAYER_HALF_W, R, dot, hit, pb,
} from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { ptw, ptx } from '../core/PixelFont.js';
import { lpt } from '../core/ViewportManager.js';
import { spr, P, boom, drawX, isPerfectChargeWindow } from '../entities/Player.js';
import { drawLBDoorAt, drawShots, drawParts, shadow } from './ScenesRenderer.js';
import { hudPl, drawLaneBadge } from '../ui/CombatHUD.js';
import { deviceLabel, getActionBadges, drawBadgeRow } from '../core/InputHints.js';
import { getPlayerModifiers } from '../systems/ProgressionSystem.js';
import {
  RushStage, drawRushBoxBase, drawRushPlatformsForLane, drawRushContactShadow,
  drawRushBoxOverlay, drawDoorIn3D, withLogicalPlaneIn3D, withLogicalOverlay,
  drawColliderBoxIn3D, drawIndividualShotsIn3D, drawIndividualFxAndPartsIn3D,
  getLaneZ, LANE_DEFS, MID_LANE_Z,
} from '../core/RushStage3D.js';

const STEPS = [
  { id: 'move', action: 'MOVE', pt: ['MOVER', 'ANDE PARA ESQUERDA E DIREITA'], en: ['MOVE', 'WALK LEFT AND RIGHT'] },
  { id: 'jump', action: 'J', pt: ['PULO DUPLO', 'PULE E APERTE DE NOVO NO AR'], en: ['DOUBLE JUMP', 'JUMP AND PRESS AGAIN MIDAIR'] },
  { id: 'dash', action: 'D', pt: ['DASH', 'EXECUTE UM IMPULSO NO CHÃO'], en: ['DASH', 'PERFORM A GROUND DASH'] },
  { id: 'lane', action: 'D', pt: ['TROCAR DE RUA', 'SEGURE CIMA + DASH PARA RUA 2'], en: ['SWITCH LANE', 'HOLD UP + DASH TO LANE 2'] },
  { id: 'wall', action: 'J', pt: ['PULO NA PAREDE', 'ENCOSTE NA PAREDE E PULE'], en: ['WALL JUMP', 'SLIDE ON A WALL AND JUMP'] },
  { id: 'shot', action: 'S', pt: ['TIRO NORMAL', 'ACERTE O ALVO HOLOGRÁFICO'], en: ['STANDARD SHOT', 'HIT THE TRAINING TARGET'] },
  { id: 'charge', action: 'S', pt: ['TIRO CARREGADO', 'SEGURE ATÉ FICAR VERMELHO E SOLTE'], en: ['CHARGED SHOT', 'HOLD UNTIL RED CHARGE AND RELEASE'] },
];

const tutBg = document.createElement('canvas');
let tutBgKey = '';

function buildTutorialBg() {
  const { W, H } = G;
  tutBgKey = W + 'x' + H;
  tutBg.width = W;
  tutBg.height = H;
  const c = tutBg.getContext('2d');
  c.imageSmoothingEnabled = false;
  const r = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x | 0, y | 0, w | 0, h | 0); };

  // Fundo escuro da câmara de treinamento
  r('#07121f', 0, 0, W, H);

  // Painéis traseiros em grade pixel art
  for (let x = TUT_WALL_INSET; x < W - TUT_WALL_INSET; x += 32) {
    r('#0b1a2c', x + 1, 24, 30, TUT_FLOOR - 28);
    r('#0f2238', x + 2, 26, 28, 1);
    r('#050d17', x, 24, 1, TUT_FLOOR - 28);
  }
  for (let y = 56; y < TUT_FLOOR - 12; y += 28) {
    r('#0e2036', TUT_WALL_INSET, y, W - TUT_WALL_INSET * 2, 1);
  }

  // Janela holográfica central no fundo
  const gx = TUT_WALL_INSET + 28, gw = W - (TUT_WALL_INSET + 28) * 2;
  const gy = 64, gh = TUT_FLOOR - 92;
  if (gw > 60 && gh > 40) {
    r('#081728', gx, gy, gw, gh);
    r('#1a3b5c', gx, gy, gw, 1);
    r('#1a3b5c', gx, gy + gh - 1, gw, 1);
    r('#1a3b5c', gx, gy, 1, gh);
    r('#1a3b5c', gx + gw - 1, gy, 1, gh);
    for (let x = gx + 16; x < gx + gw; x += 16) r('#0d2238', x, gy + 1, 1, gh - 2);
    for (let y = gy + 16; y < gy + gh; y += 16) r('#0d2238', gx + 1, y, gw - 2, 1);
  }

  // Viga do teto + faixa de alerta
  r('#2c3c52', 0, 0, W, 16);
  for (let x = 0; x < W; x += 32) {
    r('#4b627d', x + 1, 1, 30, 2);
    r('#1a2535', x, 0, 1, 16);
    r('#1a2535', x + 4, 5, 2, 2);
    r('#8ba4bf', x + 4, 5, 1, 1);
    r('#1a2535', x + 26, 5, 2, 2);
    r('#8ba4bf', x + 26, 5, 1, 1);
  }
  r('#0c1420', 0, 16, W, 2);
  for (let x = 0; x < W; x += 12) {
    r((x / 12) & 1 ? '#181c26' : '#d8a634', x, 18, 6, 4);
    r((x / 12) & 1 ? '#d8a634' : '#181c26', x + 6, 18, 6, 4);
  }
  r('#0c1420', 0, 22, W, 2);

  // Paredes laterais sólidas (0..TUT_WALL_INSET e W-TUT_WALL_INSET..W)
  const drawWall = (wx) => {
    r('#253447', wx, 24, TUT_WALL_INSET, TUT_FLOOR - 24);
    r('#3d536e', wx + 2, 24, 3, TUT_FLOOR - 24);
    r('#141e2b', wx + TUT_WALL_INSET - 2, 24, 2, TUT_FLOOR - 24);
    for (let y = 32; y < TUT_FLOOR; y += 22) {
      r('#141e2b', wx, y, TUT_WALL_INSET, 1);
      r('#4d6684', wx + 2, y + 1, TUT_WALL_INSET - 4, 1);
    }
  };
  drawWall(0);
  drawWall(W - TUT_WALL_INSET);

  // Piso metálico da sala de treino (Y = TUT_FLOOR = 246)
  r('#182433', 0, TUT_FLOOR - 4, W, 4);
  r('#7e97b3', 0, TUT_FLOOR, W, 2);
  r('#4f6885', 0, TUT_FLOOR + 2, W, 5);
  r('#2d3f54', 0, TUT_FLOOR + 7, W, H - (TUT_FLOOR + 7));
  for (let x = 0; x < W; x += 32) {
    r('#1b2736', x, TUT_FLOOR, 1, H - TUT_FLOOR);
    r('#3c526b', x + 4, TUT_FLOOR + 12, 24, 2);
  }
  for (let x = 16; x < W - 24; x += 48) {
    r('#0a2436', x, TUT_FLOOR + 18, 22, 5);
    r('#2fc8f5', x + 1, TUT_FLOOR + 19, 20, 3);
    r('#bdf2ff', x + 1, TUT_FLOOR + 19, 20, 1);
  }
}

function buildTutorialPlatforms() {
  const { W, PORT } = G;
  if (PORT || W < 360) {
    return [
      { x: 64,  y: TUT_FLOOR - 42, w: 54, lane: 0 },
      { x: 138, y: TUT_FLOOR - 78, w: 56, lane: 0 },
      { x: 96,  y: TUT_FLOOR - 56, w: 66, lane: 1 },
    ];
  }
  return [
    { x: 112, y: TUT_FLOOR - 44, w: 72, lane: 0 },
    { x: 248, y: TUT_FLOOR - 78, w: 78, lane: 0 },
    { x: 164, y: TUT_FLOOR - 60, w: 86, lane: 1 },
    { x: 318, y: TUT_FLOOR - 46, w: 74, lane: 1 },
  ];
}

export function startTutorial() {
  G.ph = 'tutorial';
  G.FY = TUT_FLOOR;
  G.plats = buildTutorialPlatforms();
  G.S = [];
  G.eb = [];
  G.fires = [];
  G.parts = [];
  G.fxs = [];
  G.AL = -1;
  G.rin = 0;
  G.win = 0;
  G.over = 0;
  G.dth = null;
  AU.music(0);

  const { p, W } = G;
  p.x = TUT_WALL_INSET + PLAYER_HALF_W + 24;
  p.y = TUT_FLOOR;
  p.lane = 0;
  p.targetLane = 0;
  p.z = getLaneZ(0);
  p.laneTimer = 0;
  p.vx = 0;
  p.vy = 0;
  p.on = 1;
  p.f = 1;
  p.dash = 0;
  p.charge = 0;
  p.hurt = 0;
  p.stun = 0;
  p.inv = 0;
  p.wl = 0;
  p.ws = 0;
  p.wk = 0;
  p.dj = 1;
  p.coy = 6;
  p.jbuf = 0;
  p.wcoy = 0;
  p.wcd = 0;
  p.tpt = 152;
  p.vis = 1;
  p.dead = 0;
  p.dying = 0;
  p.sh = 0;
  p.ra = 0;
  p.ia = 0;

  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: p.x, y: p.y - 20, px: p.x, py: p.y - 20 });

  G.tut = {
    step: 0,
    done: false,
    okTick: 0,
    movedL: false,
    movedR: false,
    jumped: false,
    prevDj: 1,
    entryDoor: { frame: 16, mode: 'closing', tick: 0 },
    door: { frame: 0, mode: 'closed', tick: 0 },
    exiting: false,
    exitTick: 0,
    target: { x: W - 96, y: TUT_FLOOR - 24, fl: 0, pulse: 0 },
    orb: { x: p.x + 28, y: TUT_FLOOR - 56, fi: 7 },
    skipBox: { x: W - 82, y: 6, w: 76, h: 18 },
  };
  tutBgKey = '';
}

export function enterLeaderboardFromTutorial() {
  G.tut = null;
  G.ph = 'corr';
  G.FY = LB_FLOOR;
  G.plats = [];
  G.S = []; G.eb = []; G.fires = []; G.parts = []; G.fxs = [];
  G.orb = null;
  G.lbBoss = { frame: 0, mode: 'closed', tick: 0 };
  G.lbOrbSequenceDone = 0;
  G.lbEntry = { active: 1, frame: 16, tick: 0, mode: 'hold' };
  G.rin = 1;
  G.fw = 0.65;
  const { p } = G;
  p.x = -14;
  p.y = LB_FLOOR;
  p.vx = 2.25; p.vy = 0; p.on = 1; p.f = 1;
  p.lane = 0; p.targetLane = 0; p.z = getLaneZ(0); p.laneTimer = 0;
  p.dash = 0; p.charge = 0; p.tpt = 152; p.vis = 1;
  p.ra = Math.max(4, p.ra | 0);
  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: p.x, y: p.y - 20, px: p.x, py: p.y - 20 });
}

export function skipTutorial() {
  if (G.ph !== 'tutorial' || !G.tut || G.tut.exiting) return;
  sfx('mok');
  enterLeaderboardFromTutorial();
}

export function tutorialPointer(e) {
  if (G.ph !== 'tutorial' || !G.tut) return;
  const lp = lpt(e);
  const x = ((lp.x - G.CVR.x) * G.W) / G.CVR.w;
  const y = ((lp.y - G.CVR.y) * G.H) / G.CVR.h;
  const b = G.tut.skipBox;
  if (b && x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h + 4) {
    skipTutorial();
  }
}

function completeCurrentStep() {
  const t = G.tut;
  if (!t || t.done || t.okTick > 0) return;
  t.okTick = 32;
  sfx('mok');
  boom(G.p.x, G.p.y - 20, '#58f09c', 10);
  boom(t.orb.x, t.orb.y, '#7fe8ff', 8);
}

export function updateTutorial() {
  const t = G.tut;
  if (!t) return;
  const { p, W, T } = G;

  // Atualiza posição responsiva do alvo (acompanha a rua do jogador para nunca travar o tutorial)
  t.target.x = Math.max(TUT_WALL_INSET + 90, W - 96);
  t.target.y = TUT_FLOOR - 24 + Math.sin(T * 0.06) * 3;
  const wantLane = p.targetLane != null ? p.targetLane : 0;
  t.target.lane = wantLane;
  const wantZ = getLaneZ(wantLane);
  if (t.target.z == null) t.target.z = wantZ;
  t.target.z += (wantZ - t.target.z) * 0.14;
  if (t.target.fl > 0) t.target.fl--;
  t.target.pulse = (t.target.pulse + 1) % 60;
  t.skipBox = { x: W - 82, y: 6, w: 76, h: 18 };

  // Transição de saída andando pela porta direita
  if (t.exiting) {
    t.exitTick++;
    p.vx = 2.2;
    p.f = 1;
    p.x += 2.2;
    p.y = TUT_FLOOR;
    p.vy = 0;
    p.on = 1;
    p.ra++;
    if (t.exitTick >= 18) {
      enterLeaderboardFromTutorial();
    }
    return;
  }

  // Porta esquerda de entrada do Tutorial fecha suavemente (16 -> 0 a 8 FPS)
  if (t.entryDoor && t.entryDoor.mode === 'closing') {
    t.entryDoor.tick++;
    t.entryDoor.frame = Math.max(0, 16 - Math.floor((t.entryDoor.tick * 8) / 60));
    if (t.entryDoor.frame <= 0) { t.entryDoor.frame = 0; t.entryDoor.mode = 'closed'; }
  }

  // Avança animação da porta 2.5D de saída (17 frames 0..16 a 8 FPS) sem reiniciar
  if (t.door.mode === 'opening') {
    t.door.tick++;
    t.door.frame = Math.min(16, Math.floor((t.door.tick * 8) / 60));
    if (t.door.frame >= 16) { t.door.frame = 16; t.door.mode = 'open'; }
  }

  // Move Orbby suavemente para o ponto de foco da etapa atual
  const curStep = !t.done ? STEPS[t.step] : null;
  let ox = p.x + p.f * 26;
  let oy = Math.max(TUT_CEILING + 22, p.y - 46);
  if (t.done) {
    ox = W - TUT_WALL_INSET - 32;
    oy = TUT_FLOOR - 66;
  } else if (curStep && curStep.id === 'wall') {
    ox = TUT_WALL_INSET + 26;
    oy = TUT_FLOOR - 74;
  } else if (curStep && (curStep.id === 'shot' || curStep.id === 'charge')) {
    ox = t.target.x - 28;
    oy = t.target.y - 34;
  }
  t.orb.x += (ox - t.orb.x) * 0.08;
  t.orb.y += (oy + Math.sin(T * 0.09) * 3 - t.orb.y) * 0.08;
  t.orb.fi = t.okTick > 0 ? 11 : 7;

  // Avanço pós-confirmação de etapa
  if (t.okTick > 0) {
    t.okTick--;
    if (t.okTick === 0) {
      t.step++;
      if (t.step >= STEPS.length) {
        t.done = true;
        t.door.mode = 'opening';
        t.door.tick = 0;
        sfx('oconn');
        sfx('door');
        G.shake = 3;
      }
    }
  } else if (!t.done && curStep) {
    if (curStep.id === 'move') {
      if (p.vx < -0.5) t.movedL = true;
      if (p.vx > 0.5) t.movedR = true;
      if (t.movedL && t.movedR) completeCurrentStep();
    } else if (curStep.id === 'jump') {
      if (!p.on && p.vy < -2) t.jumped = true;
      if (t.prevDj === 1 && p.dj === 0 && !p.on) completeCurrentStep();
    } else if (curStep.id === 'dash') {
      if (p.dash > 0) completeCurrentStep();
    } else if (curStep.id === 'lane') {
      if ((p.targetLane || 0) === 1 || p.laneTimer > 0) completeCurrentStep();
    } else if (curStep.id === 'wall') {
      if (p.wk >= 9) completeCurrentStep();
    }
  }
  t.prevDj = p.dj;

  // Tiros do jogador contra o alvo holográfico de treino
  const tb = { x: t.target.x - 13, y: t.target.y - 13, w: 26, h: 26 };
  for (const s of G.S) {
    const sb = { x: s.x - 4, y: s.y - 4, w: 8, h: 8 };
    const sZ = s.z != null ? s.z : getLaneZ(s.lane || 0);
    if (s.life > 0 && hit(sb, tb)) {
      s.life = 0;
      t.target.fl = 10;
      sfx('hitv', 1 - s.lv * 0.15);
      boom(s.x, s.y, s.lv >= 2 ? '#ff2a2a' : s.lv >= 1 ? '#5ad0ff' : '#7fe8ff', 6 + s.lv * 4, sZ);
      G.fxs.push({ x: s.x, y: s.y, t: 0, k: s.lv ? 'h2' : 'h1', z: sZ });
      if (!t.done && t.okTick === 0 && curStep) {
        if (curStep.id === 'shot') completeCurrentStep();
        else if (curStep.id === 'charge' && s.lv >= 1) completeCurrentStep();
      }
    }
  }

  // Entrada na porta aberta para a Leaderboard Room (funciona em ambas as ruas)
  if (t.done && t.door.mode === 'open' && p.x >= W - TUT_WALL_INSET - PLAYER_HALF_W - 6 && p.vx >= 0) {
    t.exiting = true;
    t.exitTick = 0;
    p.lane = 0;
    p.targetLane = 0;
    p.z = getLaneZ(0);
    p.laneTimer = 0;
    p.dash = 0;
    p.charge = 0;
    AU.stop('charge');
    sfx('whoosh', 0.95, 0.5);
  }
}

function drawTrainingDrone(t) {
  const { g, T } = G;
  const x = t.target.x | 0;
  const y = t.target.y | 0;
  const curId = !t.done && STEPS[t.step] ? STEPS[t.step].id : '';
  const active = curId === 'shot' || curId === 'charge';
  const col = t.target.fl > 0
    ? '#ffffff'
    : curId === 'charge'
      ? '#ff8ce0'
      : active
        ? '#7fe8ff'
        : '#4c7394';

  // Base projetora no chão
  R('#1a2a3d', x - 12, TUT_FLOOR - 3, 24, 3);
  R(col, x - 8, TUT_FLOOR - 4, 16, 1);
  g.globalAlpha = 0.15;
  g.fillStyle = col;
  g.fillRect(x - 8, y + 10, 16, Math.max(0, TUT_FLOOR - 4 - (y + 10)));
  g.globalAlpha = 1;

  // Anel externo pulsante quando etapa de tiro está ativa
  if (active) {
    const r = 16 + ((T >> 3) & 1) * 2;
    g.globalAlpha = 0.35;
    g.fillStyle = col;
    g.fillRect(x - r, y - 1, 4, 2);
    g.fillRect(x + r - 4, y - 1, 4, 2);
    g.fillRect(x - 1, y - r, 2, 4);
    g.fillRect(x - 1, y + r - 4, 2, 4);
    g.globalAlpha = 1;
  }

  // Corpo octogonal pixel art do alvo
  R('#0c1b2c', x - 11, y - 11, 22, 22);
  R(col, x - 11, y - 11, 22, 2);
  R(col, x - 11, y + 9, 22, 2);
  R(col, x - 11, y - 11, 2, 22);
  R(col, x + 9, y - 11, 2, 22);
  R('#132942', x - 7, y - 7, 14, 14);
  R(col, x - 4, y - 4, 8, 8);
  R('#ffffff', x - 2, y - 2, 4, 4);

  if (active) {
    const lbl = curId === 'charge'
      ? (CFG.lang === 'en' ? 'CHARGE' : 'CARGA')
      : (CFG.lang === 'en' ? 'TARGET' : 'ALVO');
    ptx(lbl, x, y - 24, col, 1);
  }
}

function drawTutorialHUD(t) {
  const { g, W, T, PORT } = G;
  const en = CFG.lang === 'en';
  const curStep = !t.done ? STEPS[t.step] : null;

  // Painel central de instrução (nunca encosta na HUD esquerda nem no botão Pular)
  const px = PORT || W < 360 ? 12 : 134;
  const pw = PORT || W < 360 ? W - 24 : W - 224;
  const py = PORT || W < 360 ? 48 : 5;
  const ph = 46;

  g.fillStyle = 'rgba(7, 18, 34, 0.88)';
  g.fillRect(px, py, pw, ph);
  g.fillStyle = t.okTick > 0 || t.done ? '#58f09c' : '#4ec9ff';
  g.fillRect(px, py, pw, 1);
  g.fillRect(px, py + ph - 1, pw, 1);
  g.fillRect(px, py, 1, ph);
  g.fillRect(px + pw - 1, py, 1, ph);

  // Cabeçalho: tag do dispositivo ativo + progresso 6 LEDs
  const dev = deviceLabel();
  ptx(dev, px + 6, py + 4, '#7fd6ff', 1, 'left');

  const ledW = 7, ledGap = 3;
  const ledsTotal = STEPS.length * ledW + (STEPS.length - 1) * ledGap;
  const lx0 = px + pw - ledsTotal - 6;
  for (let i = 0; i < STEPS.length; i++) {
    const done = i < t.step || t.done || (i === t.step && t.okTick > 0);
    const active = !t.done && i === t.step && t.okTick === 0;
    const lx = lx0 + i * (ledW + ledGap);
    R('#0b1624', lx, py + 4, ledW, 5);
    R(done ? '#58f09c' : active ? (T % 24 < 12 ? '#ffe066' : '#7fe8ff') : '#294059', lx + 1, py + 5, ledW - 2, 3);
  }

  const cx = px + pw / 2;
  if (t.done) {
    const title = en ? 'TRAINING COMPLETE!' : 'TREINO CONCLUÍDO!';
    const sub = en ? 'ENTER THE RIGHT DOOR →' : 'SIGA PELA PORTA À DIREITA →';
    ptx(title, cx, py + 15, '#58f09c', 1);
    ptx(sub, cx, py + 31, T % 30 < 18 ? '#ffffff' : '#9eeeff', 1);
  } else if (curStep) {
    const [title, desc] = en ? curStep.en : curStep.pt;
    if (t.okTick > 0) {
      ptx(title + ' - OK!', cx, py + 18, '#58f09c', 1);
    } else {
      ptx(title, cx, py + 14, '#ffffff', 1);
      const badges = getActionBadges(curStep.action);
      if (curStep.id === 'jump') {
        drawBadgeRow([badges[0], badges[0]], cx, py + 24, '+');
      } else if (curStep.id === 'wall') {
        const moveB = getActionBadges('MOVE')[0];
        drawBadgeRow([moveB, badges[0]], cx, py + 24, '+');
      } else if (curStep.id === 'charge') {
        const holdLbl = en ? 'HOLD' : 'SEGURE';
        const b = badges[0];
        const bw = Math.max(15, Math.ceil(ptw(b.label, 1)) + 8);
        const hw = Math.ceil(ptw(holdLbl, 1));
        const sx = (cx - (hw + 6 + bw) / 2) | 0;
        ptx(holdLbl, sx, py + 27, '#ff4545', 1, 'left');
        drawBadgeRow([b], sx + hw + 6 + bw / 2, py + 24, '');
      } else {
        drawBadgeRow(badges, cx, py + 24, en ? 'OR' : 'OU');
      }
      // Subtítulo discreto abaixo do painel
      ptx(desc, cx, py + ph + 4, '#9ec4e0', 1);
    }
  }

  // Botão [PULAR >>] clicável / tocável no canto superior direito
  const b = t.skipBox;
  g.fillStyle = 'rgba(10, 24, 44, 0.9)';
  g.fillRect(b.x, b.y, b.w, b.h);
  g.fillStyle = '#5c9bc4';
  g.fillRect(b.x, b.y, b.w, 1);
  g.fillRect(b.x, b.y + b.h - 1, b.w, 1);
  g.fillRect(b.x, b.y, 1, b.h);
  g.fillRect(b.x + b.w - 1, b.y, 1, b.h);
  const skipTxt = en ? 'SKIP >>' : 'PULAR >>';
  ptx(skipTxt, b.x + b.w / 2, b.y + 5, '#d8f2ff', 1);
  if (G.inputMode !== 'touch') {
    const sk = getActionBadges('SKIP')[0];
    if (sk) ptx(sk.label, b.x + b.w / 2, b.y + b.h + 3, '#6d94b5', 1);
  }
}

export function drawTutorial() {
  const { g, W, H, p, T, FR, tut } = G;
  if (!tut) return;
  if (tutBgKey !== W + 'x' + H) {
    buildTutorialBg();
    G.plats = buildTutorialPlatforms();
  }

  const activeLane = p.targetLane != null ? p.targetLane : 0;
  const pz = p.z != null ? p.z : getLaneZ(activeLane);
  const inBack = pz > MID_LANE_Z;
  const tz = tut.target.z != null ? tut.target.z : LANE_DEFS[0].z;
  const tInBack = tz > MID_LANE_Z;
  const LB_DOOR_COMMON = AssetLoader.getImage('doorCommon');
  const mods = getPlayerModifiers();

  const drawPlayerAndCharge = () => {
    drawX();
    if (p.charge >= mods.charge1 && !p.dead) {
      const perf = isPerfectChargeWindow(p.charge, mods.charge2);
      if (perf) {
        g.fillStyle = T % 4 < 2 ? '#ffffff' : '#ff2a2a';
        dot(p.x + p.f * 9, p.y - 18, 5 + (T % 3));
        g.fillStyle = '#ffe066';
        dot(p.x + p.f * 9, p.y - 18, 2);
      } else {
        g.fillStyle = p.charge >= mods.charge2 ? '#ff2a2a' : '#8fe0ff';
        dot(p.x + p.f * 9, p.y - 18, 3 + (T % 3));
      }
    }
  };

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);

  // 1. Caixa 3D + 2 Ruas com fundo Parallax/Treinamento
  drawRushBoxBase(g, { theme: 'tutorial', bgImage: null, activeLane, showLanes: true });

  // 2. RUA 2 (Fundo)
  drawRushPlatformsForLane(g, G.plats, 1, activeLane);
  if (tInBack) {
    withLogicalPlaneIn3D(g, tut.target.x, tut.target.y, tz, () => drawTrainingDrone(tut));
  }
  if (inBack) {
    if (p.vis && !p.dead) drawRushContactShadow(g, p.x, p.y, pz, 1, 22);
    withLogicalPlaneIn3D(g, p.x, p.y, pz, drawPlayerAndCharge);
  }
  drawIndividualShotsIn3D(g, spr, dot, 1, 0);

  // 3. RUA 1 (Frente): plataformas, drone holográfico, portas 2.5D esquerda (entrada) e direita (saída)
  const LB_DOOR_25D = AssetLoader.getImage('doorBossPurple');
  drawRushPlatformsForLane(g, G.plats, 0, activeLane);
  drawDoorIn3D(g, LB_DOOR_25D, tut.entryDoor ? tut.entryDoor.frame : 0, 'left', LANE_DEFS[0].z, TUT_FLOOR);
  drawDoorIn3D(g, LB_DOOR_25D, tut.door.frame, 'right', LANE_DEFS[0].z, TUT_FLOOR);

  if (!tInBack) {
    withLogicalPlaneIn3D(g, tut.target.x, tut.target.y, tz, () => drawTrainingDrone(tut));
  }
  if (!inBack) {
    if (p.vis && !p.dead) drawRushContactShadow(g, p.x, p.y, pz, 0, 22);
    withLogicalPlaneIn3D(g, p.x, p.y, pz, drawPlayerAndCharge);
  }
  drawIndividualShotsIn3D(g, spr, dot, 0, 0);
  drawIndividualFxAndPartsIn3D(g, spr, dot, pz, 0);

  if (FR && FR.ob) {
    withLogicalPlaneIn3D(g, tut.orb.x, tut.orb.y, pz, () => {
      const fi = Math.max(0, Math.min(34, tut.orb.fi | 0));
      spr(FR.ob[fi], tut.orb.x | 0, tut.orb.y | 0, 0);
    });
  }

  // Setas indicativas de wall-jump e porta projetadas na Caixa 3D (não flutuam na tela)
  if (!tut.done && STEPS[tut.step] && STEPS[tut.step].id === 'wall') {
    const pulse = (T >> 3) & 3;
    withLogicalPlaneIn3D(g, TUT_WALL_INSET + PLAYER_HALF_W + 4, TUT_FLOOR - 52, pz, () => {
      for (let i = 0; i < 3; i++) {
        const col = i === pulse ? '#ffffff' : '#52dcff';
        ptx('↑', TUT_WALL_INSET + PLAYER_HALF_W + 4, TUT_FLOOR - 34 - i * 18, col, 1);
      }
    });
  }
  if (tut.done && !tut.exiting && T % 26 < 16) {
    withLogicalPlaneIn3D(g, W - TUT_WALL_INSET - PLAYER_HALF_W - 10, TUT_FLOOR - 76, LANE_DEFS[0].z, () => {
      ptx('→', W - TUT_WALL_INSET - PLAYER_HALF_W - 10, TUT_FLOOR - 76, '#58f09c', 2);
    });
  }

  if (RushStage.showGuides) {
    drawColliderBoxIn3D(g, pb(), pz, '#58f09c', 'PLAYER');
    drawColliderBoxIn3D(g, { x: tut.target.x - 13, y: tut.target.y - 13, w: 26, h: 26 }, tz, '#38bdf8', 'ALVO');
    for (const q of G.plats) {
      const ql = q.lane != null ? q.lane : 0;
      drawColliderBoxIn3D(g, { x: q.x, y: q.y, w: q.w, h: 8 }, getLaneZ(ql), ql === 1 ? '#e879f9' : '#22d3ee', `PLAT R${ql + 1}`);
    }
  }

  drawRushBoxOverlay(g, activeLane);

  // 4. HUD lógico nítido (retrato, badge de rua, painel do tutorial e botão PULAR >>)
  withLogicalOverlay(g, () => {
    hudPl(4, 4, p.dh, p.charge);
    drawLaneBadge(4, 83);
    drawTutorialHUD(tut);
  });
  g.restore();
}
