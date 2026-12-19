/**
 * GameplayScene — reset, loop de simulação (step), sequências de morte/alerta e renderização (draw).
 */

import {
  G, LB_FLOOR, LB_LEFT, LB_RIGHT, TUT_FLOOR, TUT_WALL_INSET, HALL_FLOOR, BOSS_WALL_INSET, BOSS_CEILING, PLAYER_HALF_W, PLAYER_HEAD_H, BOSS_HALF_W, BOSS_HEAD_H,
  bossFloorY, bossDoorFloorY, bossShieldBox, triggerHitstop, rr, R, dot, hit, pb, vb,
} from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { useSize } from '../core/ViewportManager.js';
import { ptx } from '../core/PixelFont.js';
import { rumble } from '../core/InputManager.js';
import { EventBus, EVENTS } from '../core/EventBus.js';
import { PokiAdapter } from '../platform/PokiAdapter.js';
import { spr, P, boom, hurtP, xDie, updP, drawX, isPerfectChargeWindow, withPlayer2 } from '../entities/Player.js';
import { doorStart, updateLBDoors, cutStep } from '../entities/Orbby.js';
import { updV, drawV, bigBoomV, raiseShield, vDie, setRedScarDefeatedAnim, stepRedScarDefeatedAnim, REDSCAR_META } from '../bosses/RedScar.js';
import { bg, drawLights, drawLBDoorAt, drawCorr, drawHall, shadow } from './ScenesRenderer.js';
import { enterHallFromLB, updateHall } from './CorridorFlow.js';
import { updateTutorial, drawTutorial } from './TutorialScene.js';
import { enterLabRoom, updateLabRoom, drawLabRoom } from './LabRoomScene.js';
import { updatePlayerRoom, drawPlayerRoom } from './PlayerRoomScene.js';
import { drawHUD } from '../ui/CombatHUD.js';
import {
  openContinueModal, closeContinueModal, isContinueModalOpen, stepContinueModal, drawContinueModalHD,
} from '../ui/ContinueModalUI.js';
import {
  openVictoryResults, closeVictoryResults, isVictoryUIOpen, stepVictoryResults, drawVictoryResultsHD,
} from '../ui/VictoryResultsUI.js';
import { drawPauseMenuHD } from '../ui/PauseMenuUI.js';
import { tickBossFightTimer, runStats, formatTime, getPlayerProfile, getPlayerWorldRankInfo } from '../systems/LeaderboardSystem.js';
import {
  recordBossDamage, getPlayerModifiers, getPlayerMaxHp, syncActiveCharProg, runRewards, getRankColor, ELEMENTS, MAX_PART_LEVEL, markBossEncountered, prepareCurrentEncounter,
} from '../systems/ProgressionSystem.js';
import {
  resetComboState, registerComboHit, stepComboSystem, drawComboHUD_HD,
} from '../systems/ComboSystem.js';
import {
  resetBossVFX, updateBossVFX, drawBossVFXBehind, drawBossVFXFront,
  onBossProjectileImpact, onFlameTowerTwinSpawn, onFlameTowerCollision,
} from '../vfx/BossVFXManager.js';
import {
  RushStage, updateRushStage3D, drawRushBoxBase, drawRushPlatformsForLane,
  drawRushContactShadow, drawRushBoxOverlay, drawDoorIn3D, withLogicalPlaneIn3D,
  withLogicalArenaPlaneIn3D, withLogicalOverlay, drawColliderBoxIn3D,
  drawIndividualShotsIn3D, drawIndividualFxAndPartsIn3D, withCamera2,
  getLaneZ, LANE_DEFS, MID_LANE_Z,
} from '../core/RushStage3D.js';
import {
  isMultiplayerActive, isSplitScreenActive, applyGuestSnapshotIfAvailable,
} from '../net/MultiplayerManager.js';

let _splitOffscreen = null;
let _splitOffCtx = null;

function ensureSplitBuffer(w, h) {
  if (!_splitOffscreen) {
    _splitOffscreen = document.createElement('canvas');
    _splitOffCtx = _splitOffscreen.getContext('2d');
  }
  if (_splitOffscreen.width !== w || _splitOffscreen.height !== h) {
    _splitOffscreen.width = w;
    _splitOffscreen.height = h;
  }
  return { cv: _splitOffscreen, ctx: _splitOffCtx };
}

function spawnPlayer2At(px, py, maxHp, tpt = 152) {
  if (!isMultiplayerActive()) {
    G.p2 = null;
    G.sc2 = null;
    G.CUR2 = null;
    return;
  }
  const p1Id = G.CUR ? G.CUR.id : 'aix';
  const p2Id = (G.mp && G.mp.p2Char && G.CH[G.mp.p2Char]) ? G.mp.p2Char : (p1Id === 'aix' ? 'aiz' : 'aix');
  G.CUR2 = G.CH[p2Id] || G.CH.aiz || G.CUR;
  G.p2 = {
    x: px, y: py, vx: 0, vy: 0, f: 1, hp: maxHp, dh: maxHp, maxHp, on: 1,
    lane: 0, targetLane: 0, z: getLaneZ(0), laneTimer: 0, laneDur: 14, laneCD: 0, laneStartZ: getLaneZ(0), laneEndZ: getLaneZ(0),
    dash: 0, dd: 1, charge: 0, inv: 24, hurt: 0, stun: 0, sh: 0, dead: 0, reviveTimer: 0,
    wt: 0, wl: 0, ws: 0, wk: 0, kd: 1, ra: 0, tpt, hm: 22, dj: 1,
    coy: 6, jbuf: 0, wcoy: 0, wcd: 0,
    vis: 1, dying: 0, ia: 0, hk: 0,
  };
  G.sc2 = [];
  for (let i = 0; i < 7; i++) G.sc2.push({ x: px, y: py - 20, px, py: py - 20 });
}

function compactInPlace(arr, keepFn) {
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (keepFn(item)) arr[w++] = item;
  }
  arr.length = w;
}

function buildBossArenaPlatforms() {
  const fy = bossFloorY();
  return [
    { x: 102, y: fy - 54, w: 68, lane: 0 },
    { x: 342, y: fy - 54, w: 68, lane: 0 },
    { x: 158, y: fy - 72, w: 80, lane: 1 },
    { x: 274, y: fy - 72, w: 80, lane: 1 },
  ];
}

export function reset() {
  useSize(true);
  G.FY = LB_FLOOR;
  G.lbEntry = { active: 0, frame: 0, tick: 0, mode: 'closed' };
  G.lbBoss = { frame: 0, mode: 'closed', tick: 0 };
  G.hallCamX = 0; G.hallEntryWalk = 0; G.hallEntryStage = 0; G.hallEntryPanTick = 0;
  G.hallEntryStopX = 0; G.hallEntryDelay = 0; G.hallTransitionPanTick = 0;
  G.hallArenaReveal = 0; G.hallPromptDismissed = 0; G.lbOrbSequenceDone = 0;
  G.hallLeftDoor = { frame: 0, mode: 'closed', tick: 0 };
  G.hallBossDoor = { frame: 0, mode: 'closed', tick: 0 };
  G.hallDialog = { active: 0, choice: 0 };
  G.hallBossSeq = { mode: 'idle', tick: 0 };
  G.hallPanelFrame = 0;
  G.bossDoorFrame = 0;
  G.bossDoorCloseTick = -1;
  AU.music(0);
  G.dth = null; G.AL = -1; G.wend = 0; G.wh = 0; G.cf = 0; G.rin = 0; G.fw = 0;
  G.ph = 'corr'; G.cam = 0; G.door = { o: 0, st: 0 }; G.orb = null; G.tut = null; G.plats = [];
  G.shopOpen = false; G.bagOpen = false; G.labModal = null; G.buildMode = false;
  G.victoryCamera = false;
  G.continues = G.maxContinues || 3;
  G.bossDeaths = 0;
  G.victoryCamera = false;
  closeContinueModal();
  closeVictoryResults();
  resetComboState();
  G.T = 0; G.win = 0; G.over = 0; G.shake = 0; G.hitstop = 0;
  G.fxs = []; G.S = []; G.eb = []; G.fires = []; G.parts = [];
  resetBossVFX();

  syncActiveCharProg();
  const maxHp = getPlayerMaxHp();
  G.p = {
    x: 40, y: G.FY, vx: 0, vy: 0, f: 1, hp: maxHp, dh: maxHp, on: 1,
    lane: 0, targetLane: 0, z: getLaneZ(0), laneTimer: 0, laneDur: 14, laneCD: 0, laneStartZ: getLaneZ(0), laneEndZ: getLaneZ(0),
    dash: 0, dd: 1, charge: 0, inv: 0, hurt: 0, stun: 0, sh: 0, dead: 0,
    wt: 0, wl: 0, ws: 0, wk: 0, kd: 1, ra: 0, tpt: 0, hm: 22, dj: 1,
    coy: 6, jbuf: 0, wcoy: 0, wcd: 0,
    vis: 1, dying: 0, ia: 0, hk: 0,
  };
  const encReset = prepareCurrentEncounter({ is2P: isMultiplayerActive() });
  G.v = {
    x: G.W - BOSS_WALL_INSET - BOSS_HALF_W, y: G.FY, vx: 0, vy: 0, f: -1, hp: encReset.maxHp, maxHp: encReset.maxHp, scale: encReset.sizeScale, dh: 0, s: 'intro', t: 0,
    lane: 0, targetLane: 0, z: getLaneZ(0), laneTimer: 0, laneWait: 0, laneStartZ: getLaneZ(0), laneEndZ: getLaneZ(0),
    fl: 0, inv: 0, last: -1, dead: 0, att: 0, tl: 0, hc: 0, hct: 0, pend: 0,
    bar: 0, bf: 0, at: 0, bcd: 0, rfc: 0, ax: 0, cp: 0, pn: 0, rage: 0,
    pr: 0, far: 0, air: 0,
  };
  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: G.p.x, y: G.p.y - 20, px: G.p.x, py: G.p.y - 20 });
  spawnPlayer2At(G.p.x + 28, G.FY, maxHp, 152);
}

export function restartBossRoomDirect({ resetLives = false } = {}) {
  useSize(true);
  closeContinueModal();
  closeVictoryResults();
  resetComboState();
  if (resetLives) {
    G.continues = G.maxContinues || 3;
    G.bossDeaths = 0;
  }

  G.ph = 'boss';
  G.FY = bossFloorY();
  G.victoryCamera = false;
  markBossEncountered('redscar');
  G.hallCamX = 0; G.hallEntryWalk = 0; G.hallEntryStage = 0; G.hallEntryPanTick = 0;
  G.hallEntryStopX = 0; G.hallEntryDelay = 0; G.hallTransitionPanTick = 0;
  G.hallArenaReveal = 1; G.hallOrbAppearTick = 0;
  G.hallBossSeq = { mode: 'idle', tick: 0 };
  G.hallDialog = { active: 0, choice: 0 };
  G.orb = null;
  G.shopOpen = false; G.bagOpen = false; G.labModal = null; G.buildMode = false;
  G.victoryCamera = false;
  G.paused = false;

  G.dth = null; G.AL = 200; G.wend = 0; G.wh = 0; G.cf = 0; G.rin = 0; G.fw = 0.25;
  G.win = 0; G.over = 0; G.shake = 0; G.hitstop = 0;
  G.fxs = []; G.S = []; G.eb = []; G.fires = []; G.parts = [];
  G.bossDoorFrame = 0; G.bossDoorCloseTick = -1; G.door = { o: 0, st: 0 };
  G.plats = RushStage.arenaPlatformsEnabled ? buildBossArenaPlatforms() : [];
  resetBossVFX();

  syncActiveCharProg();
  const maxHp = getPlayerMaxHp();
  const W = G.W || 512;
  const FY = G.FY;
  const px = Math.max(BOSS_WALL_INSET + PLAYER_HALF_W, Math.min(W - BOSS_WALL_INSET - PLAYER_HALF_W, 88));
  G.p = {
    x: px, y: FY, vx: 0, vy: 0, f: 1, hp: maxHp, dh: maxHp, on: 1,
    lane: 0, targetLane: 0, z: getLaneZ(0), laneTimer: 0, laneDur: 14, laneCD: 0, laneStartZ: getLaneZ(0), laneEndZ: getLaneZ(0),
    dash: 0, dd: 1, charge: 0, inv: 24, hurt: 0, stun: 0, sh: 0, dead: 0,
    wt: 0, wl: 0, ws: 0, wk: 0, kd: 1, ra: 0, tpt: 152, hm: 22, dj: 1,
    coy: 6, jbuf: 0, wcoy: 0, wcd: 0,
    vis: 1, dying: 0, ia: 0, hk: 0,
  };
  const vx = Math.max(BOSS_WALL_INSET + BOSS_HALF_W, Math.min(W - BOSS_WALL_INSET - BOSS_HALF_W, W - 150));
  const encDirect = prepareCurrentEncounter({ is2P: isMultiplayerActive() });
  G.v = {
    x: vx, y: -80, vx: 0, vy: 0, f: -1, hp: encDirect.maxHp, maxHp: encDirect.maxHp, scale: encDirect.sizeScale, dh: 0, s: 'drop', t: 0,
    lane: 0, targetLane: 0, z: getLaneZ(0), laneTimer: 0, laneWait: 0, laneStartZ: getLaneZ(0), laneEndZ: getLaneZ(0),
    fl: 0, inv: 0, last: -1, dead: 0, vis: 1, att: 0, tl: 0, hc: 0, hct: 0, pend: 0,
    bar: 0, bf: 0, at: 0, bcd: 0, rfc: 0, ax: px, cp: 0, pn: 0, rage: 0,
    pr: 0, far: 0, air: 0,
  };
  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: G.p.x, y: G.p.y - 20, px: G.p.x, py: G.p.y - 20 });
  spawnPlayer2At(Math.min(W - BOSS_WALL_INSET - PLAYER_HALF_W - 20, px + 34), FY, maxHp, 152);

  AU.init();
  AU.music(1);
  PokiAdapter.gameplayStart();
  EventBus.emit(EVENTS.RUN_STARTED, { reason: resetLives ? 'rematch' : 'continue', character: G.CUR ? G.CUR.id : 'aix' });
}

export function alertStep() {
  if (G.AL < 0 || G.AL >= 200) return;
  if (G.AL % 48 == 0 && G.AL < 192) {
    sfx('alarm');
    rumble(220, 0.35, 0.6);
  }
  G.AL++;
  if (G.AL == 200 && !G.lab) AU.music(1);
}

export function startDeath(w) {
  if (G.dth) return;
  G.dth = { w, t: 0, ph: 0 };
  AU.music(0);
  AU.stop('charge');
  G.eb = []; G.fires = [];
  resetBossVFX();
  if (w == 'p') {
    G.p.dying = 1; G.p.dissolve = 0; G.p.hp = 0; G.p.dh = 0; G.p.hurt = 0; G.p.stun = 0; G.S = [];
    G.wh = 0; // Sem tela branca — mantém a arena visível durante a dissolução em partículas
    triggerHitstop(5);
    sfx('hurt', 0.85, 1.15, 1);
    boom(G.p.x, G.p.y - 16, G.CUR && G.CUR.id === 'aiz' ? '#38bdf8' : '#ff5fa2', 14, G.p.z);
  } else {
    G.win = 1;
    G.v.dead = 1; G.v.dh = 0; G.v.bar = 0; G.v.att = 0; G.v.vx = 0;
    G.p.inv = 9999; G.p.stun = 0;
    setRedScarDefeatedAnim();
  }
}

export function fxTick() {
  for (const q of G.parts) {
    if (q.ring) q.r += q.vx;
    else { q.x += q.vx; q.y += q.vy; q.vy += q.gr; }
    q.l--;
  }
  G.parts = G.parts.filter((q) => q.l > 0);
  for (const q of G.fxs) q.t++;
  G.fxs = G.fxs.filter((q) => q.t < 12);
  if (G.shake > 0) G.shake--;
}

export function dthStep() {
  const d = G.dth;
  const { p, v, W, FY, ph, CUR } = G;
  d.t++;
  if (d.w == 'p') {
    if (d.t == 10) sfx(CUR.hs, 1, 1.1, 1);
    if (d.t == 8) {
      p.f = v.x >= p.x ? 1 : -1;
      p.kx = (v.x >= p.x ? -1 : 1) * 2.6;
      p.vy = -3.2; p.on = 0;
    }
    if (d.t >= 8) {
      const dmin = ph == 'boss' ? BOSS_WALL_INSET + PLAYER_HALF_W : PLAYER_HALF_W;
      const dmax = ph == 'boss' ? W - BOSS_WALL_INSET - PLAYER_HALF_W : W - PLAYER_HALF_W;
      p.x = Math.max(dmin, Math.min(dmax, p.x + p.kx));
      p.kx *= 0.97; p.vy += 0.25; p.y = Math.min(FY, p.y + p.vy);
      if (ph == 'boss' && p.y - PLAYER_HEAD_H < BOSS_CEILING) { p.y = BOSS_CEILING + PLAYER_HEAD_H; if (p.vy < 0) p.vy = 0; }
      if (p.y >= FY) { p.y = FY; p.vy = 0; p.on = 1; p.kx *= 0.9; }
      if (Math.abs(v.x - p.x) < 100) {
        const dr = v.x >= p.x ? 1 : -1;
        const vmin = ph == 'boss' ? BOSS_WALL_INSET + BOSS_HALF_W : BOSS_HALF_W;
        const vmax = ph == 'boss' ? W - BOSS_WALL_INSET - BOSS_HALF_W : W - BOSS_HALF_W;
        v.x = Math.max(vmin, Math.min(vmax, v.x + dr * 4));
        v.f = -dr;
      }
      if (v.y < FY) { v.vy = (v.vy || 0) + 0.25; v.y = Math.min(FY, v.y + v.vy); }
      if (ph == 'boss' && v.y - BOSS_HEAD_H < BOSS_CEILING) { v.y = BOSS_CEILING + BOSS_HEAD_H; if (v.vy < 0) v.vy = 0; }
    }
    // Transformação progressiva da personagem em partículas luminosas antes de chamar o Continue
    const pal = CUR && CUR.id === 'aiz'
      ? ['#ffffff', '#38bdf8', '#7fe8ff', '#a78bfa', '#ffe066']
      : ['#ffffff', '#ff5fa2', '#6fd0ff', '#f472b6', '#ffe066'];
    if (d.t >= 30 && d.t < 88 && d.t % 4 === 0) {
      P(p.x + rr(-10, 10), p.y - rr(4, 30), rr(-0.6, 0.6), rr(-1.4, -0.3), rr(18, 34), rr(1.5, 3), pal[(d.t >> 2) % pal.length], -0.015, 0, p.z);
    }
    if (d.t >= 88 && d.t < 155) {
      p.dissolve = Math.min(1, (d.t - 88) / 64);
      const count = d.t > 130 ? 6 : 3;
      for (let i = 0; i < count; i++) {
        const px = p.x + rr(-11, 11);
        const py = p.y - rr(2, 34);
        const ang = Math.atan2(py - (p.y - 18), px - p.x) + rr(-0.4, 0.4);
        const spd = rr(0.4, 1.8) * (0.6 + p.dissolve);
        P(px, py, Math.cos(ang) * spd, Math.sin(ang) * spd - rr(0.4, 1.4), rr(28, 56), rr(1.8, 3.6), pal[(d.t + i) % pal.length], -0.02, 0, p.z);
      }
      if (d.t === 112 || d.t === 136) {
        P(p.x, p.y - 16, 2.2, 0, 22, 3, pal[1], 0, 1, p.z);
      }
    }
    if (d.t >= 155) { G.dth = null; p.dying = 0; p.dissolve = 1; p.vis = 0; xDie(); }
  } else if (d.ph == 0) {
    stepRedScarDefeatedAnim(d.t, 150);
    if (d.t == 1) sfx('vglow');
    if (d.t % 15 == 0) sfx('vcrack', 0.9 + d.t / 300);
    G.shake = Math.min(5, d.t / 30);
    if (d.t % 6 == 0) boom(v.x + rr(-10, 10), v.y - rr(4, 44), d.t % 12 ? '#fff' : '#ffe090', 3);
    if (d.t >= 150) { d.ph = 1; d.t = 0; bigBoomV(); }
  } else if (d.ph == 1) {
    if (d.t >= 45) {
      d.ph = 2; d.t = 0;
      p.on = 1; p.y = FY; p.vy = 0;
      p.lane = 0; p.targetLane = 0; p.z = LANE_DEFS[0].z; p.laneTimer = 0;
    }
  } else if (d.ph == 2) {
    const targetPx = G.lab ? W / 2 : 176;
    const dx = targetPx - p.x; p.y = FY;
    if (Math.abs(dx) > 2) {
      p.x += Math.sign(dx) * 2.4; p.f = Math.sign(dx); p.vx = Math.sign(dx) * 2.4; p.ra++;
      d.arrivedAt = 0;
    } else {
      p.x = targetPx; p.vx = 0; p.ra = 0; p.f = 1; p.vis = 1;
      if (!d.arrivedAt) d.arrivedAt = d.t;
      if (!G.lab && (d.t - d.arrivedAt) >= 14) {
        G.victoryCamera = true;
        G.dth = null;
        G.wend = 1;
      } else if (G.lab && (d.t - d.arrivedAt) >= 24) {
        d.ph = 3; d.t = 0; p.f = 1;
      }
    }
  } else {
    const k = Math.max(0, d.t - 1);
    if (k % 4 == 0 && k < 152 && (d.t == 1 || d.t > 1)) sfx('tp' + (37 - (k >> 2)));
    if (k >= 162) { G.dth = null; p.vis = 0; G.wend = 1; }
  }
  fxTick();
}

export function drawAlert() {
  if (G.AL < 0 || G.AL >= 200) return;
  const { g, W, H, T } = G;
  const ph = (G.AL % 48) / 48, a = Math.sin(Math.PI * ph), a2 = a * a;
  g.fillStyle = 'rgba(30,0,0,' + (0.28 + 0.12 * a) + ')'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,20,20,' + (0.06 + 0.3 * a2) + ')'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 6; k++) {
    g.fillStyle = 'rgba(255,40,40,' + 0.24 * a * (1 - k / 6) + ')';
    g.fillRect(0, k * 3, W, 3); g.fillRect(0, H - k * 3 - 3, W, 3);
    g.fillRect(k * 3, 0, 3, H); g.fillRect(W - k * 3 - 3, 0, 3, H);
  }
  const pw = 176, pH = 48, px = ((W - pw) / 2) | 0, py = (Math.min(H, 288) / 2 - 24) | 0;
  const fl = T % 7 == 0 ? 0.7 : 1;
  g.fillStyle = 'rgba(50,0,0,' + 0.5 * (0.4 + 0.6 * a) + ')'; g.fillRect(px, py, pw, pH);
  for (let y = py; y < py + pH; y += 2) { g.fillStyle = 'rgba(255,100,100,.10)'; g.fillRect(px, y, pw, 1); }
  g.fillStyle = 'rgba(255,230,230,.22)'; g.fillRect(px, py + ((T * 2) % pH), pw, 2);
  g.globalAlpha = (0.45 + 0.55 * a) * fl;
  g.fillStyle = '#ff3a3a'; g.fillRect(px, py, pw, 1); g.fillRect(px, py + pH - 1, pw, 1);
  for (const [cx, cy, sx, sy] of [[px, py, 1, 1], [px + pw - 1, py, -1, 1], [px, py + pH - 1, 1, -1], [px + pw - 1, py + pH - 1, -1, -1]]) {
    g.fillRect(cx, cy, sx * 8, 1); g.fillRect(cx, cy, 1, sy * 8); g.fillRect(cx + sx, cy + sy, sx * 5, sy * 2);
  }
  ptx('PERIGO', W / 2 + 1, py + 9, '#00e0ff', 3);
  ptx('PERIGO', W / 2 - 1, py + 9, '#ff2a2a', 3);
  ptx('PERIGO', W / 2, py + 9, '#ffffff', 3);
  ptx('INTRUSO DETECTADO', W / 2, py + 36, '#ff9a9a', 1);
  g.globalAlpha = 1;
}

export function enterLeaderboardFromLab() {
  G.ph = 'corr';
  G.FY = LB_FLOOR;
  G.plats = [];
  G.S = []; G.eb = []; G.fires = []; G.parts = []; G.fxs = [];
  G.orb = null;
  G.lbBoss = { frame: 0, mode: 'closed', tick: 0 };
  G.lbOrbSequenceDone = 0;
  // Porta esquerda já inicia ABERTA (16) para o personagem entrar continuamente e fecha (16 -> 0) atrás dele
  G.lbEntry = { active: 1, frame: 16, tick: 0, mode: 'hold' };
  G.rin = 1;
  G.fw = 0.35;
  G.shopOpen = false; G.bagOpen = false; G.labModal = null; G.buildMode = false;
  G.victoryCamera = false;

  const { p } = G;
  p.x = -10;
  p.y = LB_FLOOR;
  p.lane = 0; p.targetLane = 0; p.z = getLaneZ(0); p.laneTimer = 0;
  p.vx = 2.2; p.vy = 0; p.on = 1; p.f = 1;
  p.dash = 0; p.charge = 0; p.tpt = 152; p.vis = 1;
  // Mantém a progressão de passada contínua sem reiniciar o ciclo de corrida na porta
  p.ra = Math.max(4, p.ra | 0);
  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: p.x, y: p.y - 20, px: p.x, py: p.y - 20 });
}

export function step() {
  G.FY = G.ph == 'boss' ? bossFloorY() : G.ph == 'hall' ? HALL_FLOOR : G.ph == 'tutorial' ? TUT_FLOOR : LB_FLOOR;
  if (G.hitstop > 0) {
    G.hitstop--;
    if (G.shake > 0) G.shake--;
    return;
  }
  G.T++;
  if (G.fw > 0) G.fw = Math.max(0, G.fw - 0.025);
  if (G.dth && G.dth.w == 'p') G.cf = Math.min(1, G.cf + 0.05);
  else if (!G.dth && G.cf > 0) G.cf = Math.max(0, G.cf - 0.02);
  if (!G.dth && G.wh > 0) G.wh = Math.max(0, G.wh - 0.0143);

  alertStep();
  if (G.dth) { dthStep(); updateRushStage3D(1 / 60); return; }

  const victoryHold = !G.lab && (isVictoryUIOpen() || (G.win && G.wend));
  if (victoryHold) {
    G.victoryCamera = true;
    G.p.vx = 0; G.p.vy = 0; G.p.ra = 0; G.p.f = 1; G.p.on = 1; G.p.y = G.FY; G.p.vis = 1;
    G.p.charge = 0; G.p.dash = 0; G.p.hurt = 0;
    if (G.p2) {
      G.p2.vx = 0; G.p2.vy = 0; G.p2.ra = 0; G.p2.f = 1; G.p2.on = 1; G.p2.y = G.FY; G.p2.vis = 1;
      G.p2.charge = 0; G.p2.dash = 0; G.p2.hurt = 0;
    }
  } else if (isMultiplayerActive() && G.mp.role === 'guest' && applyGuestSnapshotIfAvailable()) {
    // Guest em rede recebe posições sincronizadas do Host
  } else {
    updP();
    if (isMultiplayerActive() && G.p2) {
      const mhp = getPlayerMaxHp();
      if (G.p.dead && G.p.reviveTimer > 0 && !G.p2.dead) {
        G.p.reviveTimer--;
        if (G.p.reviveTimer <= 0) {
          G.p.dead = 0; G.p.hp = Math.max(8, Math.round(mhp * 0.5)); G.p.dh = G.p.hp;
          G.p.inv = 90; G.p.x = G.p2.x; G.p.y = G.FY; G.p.vis = 1;
          boom(G.p.x, G.p.y - 18, '#f472b6', 12, G.p.z);
        }
      }
      if (G.p2.dead && G.p2.reviveTimer > 0 && !G.p.dead) {
        G.p2.reviveTimer--;
        if (G.p2.reviveTimer <= 0) {
          G.p2.dead = 0; G.p2.hp = Math.max(8, Math.round(mhp * 0.5)); G.p2.dh = G.p2.hp;
          G.p2.inv = 90; G.p2.x = G.p.x; G.p2.y = G.FY; G.p2.vis = 1;
          boom(G.p2.x, G.p2.y - 18, '#38bdf8', 12, G.p2.z);
        }
      }
      if (G.rin || G.ph === 'open' || G.hallEntryWalk) {
        G.p2.x = Math.max(8, G.p.x - 24);
        G.p2.y = G.p.y;
        G.p2.f = G.p.f;
        G.p2.lane = G.p.lane;
        G.p2.targetLane = G.p.targetLane;
        G.p2.z = G.p.z;
      } else {
        withPlayer2(() => updP());
      }
      if (G.p2.dh > G.p2.hp) G.p2.dh = Math.max(G.p2.hp, G.p2.dh - 0.35);
      else G.p2.dh = G.p2.hp;
    }
  }
  if (G.ph == 'tutorial') updateTutorial();
  if (G.ph == 'lab_room') updateLabRoom();
  if (G.ph == 'player_room') updatePlayerRoom();

  if (G.ph == 'corr' && G.p.x >= LB_RIGHT - 42 && G.lbBoss.mode == 'closed' && !G.orb) doorStart();
  if (G.ph == 'open') cutStep();
  updateLBDoors();
  // Assim que a porta 2.5D abre totalmente (frame 16, mode 'hold') e Orbby finalizou, o jogador entra direto sem atraso nem reinício
  if (G.ph == 'open' && G.lbBoss.mode == 'hold' && G.lbOrbSequenceDone) enterHallFromLB();

  if (G.ph == 'hall') {
    updateHall();
  }

  if (G.ph == 'boss') {
    if (RushStage.arenaPlatformsEnabled && (!G.plats || !G.plats.length)) {
      G.plats = buildBossArenaPlatforms();
    } else if (!RushStage.arenaPlatformsEnabled && G.plats && G.plats.length) {
      G.plats = [];
    }
  }

  if (G.ph == 'boss' && G.bossDoorCloseTick >= 0) {
    if (!G.rin) {
      G.bossDoorCloseTick++;
      G.bossDoorFrame = Math.max(0, 16 - Math.floor((G.bossDoorCloseTick * 8) / 60));
      if (G.bossDoorFrame <= 0) { G.bossDoorCloseTick = -1; G.bossDoorFrame = 0; G.door.o = 0; }
    } else {
      G.bossDoorFrame = 16;
    }
  }
  if (G.ph == 'boss') {
    updV();
    tickBossFightTimer();
  }

  if (G.rin) {
    const targetRinX = G.ph == 'boss' ? Math.max(BOSS_WALL_INSET + PLAYER_HALF_W + 30, 112) : 44;
    G.p.vx = 2.3; G.p.f = 1; G.p.x += 2.3; G.p.wt += 0.3; G.p.ra = Math.max(4, (G.p.ra | 0) + 1); G.p.on = 1; G.p.y = G.FY;
    if (G.p.x >= targetRinX) { G.rin = 0; G.p.ra = 0; G.p.vx = 0; }
  }

  const { p, v, W, FY, T, DF } = G;
  for (const s of G.S) {
    s.x += s.vx; s.life--; s.age = (s.age | 0) + 1;
    const sLane = s.lane != null ? s.lane : 0;
    const sZ = s.z != null ? s.z : getLaneZ(sLane);
    if (s.lv == 2 && T % 2 == 0) {
      P(s.x - s.vx, s.y, 0, 0, s.perfect ? 11 : 8, s.perfect ? 5 : 4, s.perfect ? (T % 4 < 2 ? '#ffffff' : '#ff2a2a') : '#ff3b3b', 0, 0, sZ);
    }
    const vLane = v.targetLane != null ? v.targetLane : 0;
    const sameShotLane = sLane === vLane;
    const sb = { x: s.x - 4, y: s.y - 4, w: 8, h: 8 };
    const shb = sameShotLane && v.bar && !s.rf ? bossShieldBox() : null;
    if (shb && shb.w > 0 && hit(sb, shb)) {
      s.life = 0; v.bf = 6; v.rfc++; sfx('reflect');
      const a = Math.atan2(p.y - 15 - s.y, p.x - s.x);
      G.eb.push({
        k: 'ref', x: s.x, y: s.y, vx: Math.cos(a) * 3.4, vy: Math.sin(a) * 3.4, t: 0, lane: vLane,
        dmg: [2, 3, 4][s.lv], c: ['#fff8b0', '#6ad0ff', '#7fffd0'][s.lv], r: [3, 5, 7][s.lv],
      });
      boom(s.x, s.y, '#7fe8ff', 8, sZ);
      if (s.lv >= 1) triggerHitstop(2);
      continue;
    }
    if (sameShotLane && !s.rf && !v.dead && v.s != 'intro' && G.ph == 'boss' && hit(sb, vb())) {
      s.life = 0; boom(s.x, s.y, s.perfect ? '#ff2a2a' : s.lv == 2 ? '#ff4545' : '#ffe040', 6 + s.lv * 4 + (s.perfect ? 5 : 0), sZ); sfx('hitv', 1 - s.lv * 0.15);
      if (s.perfect) {
        P(s.x, s.y, 2.4, 0, 14, 4, '#ff2a2a', 0, 1, sZ);
        G.shake = Math.max(G.shake, 5);
      }
      G.fxs.push({ x: s.x, y: s.y, t: 0, k: s.lv ? 'h2' : 'h1', z: sZ });
      if (v.inv <= 0) {
        const mods = getPlayerModifiers();
        const dm = s.dmg * (s.lv == 0 && Math.abs(s.x - s.x0) > 110 ? 0.5 : 1);
        const mult = v.s == 'vul' ? 2 : 1;
        const isCrit = Math.random() < (mods.critChance || 0.04);
        const critMult = isCrit ? (mods.critMult || 1.35) : 1;
        const hitInfo = recordBossDamage(dm * mult * critMult, s.el || 'neutral', REDSCAR_META);
        const elemMult = hitInfo.isWeakness ? 1.15 * (mods.elemBonusMult || 1) : 1;
        const finalDmg = dm * mult * critMult * elemMult;
        v.pr += dm; v.hp -= finalDmg; v.inv = 4; v.fl = 4; v.hct = 180;
        registerComboHit({
          shotLevel: s.lv || 0,
          isCrit,
          isPerfect: !!s.perfect,
          isWeakness: !!hitInfo.isWeakness,
        });
        if (hitInfo.isWeakness) boom(s.x, s.y, '#6cf0ff', 7, sZ);
        if (isCrit) {
          boom(s.x, s.y, '#ffe066', 9, sZ);
          P(s.x, s.y, 2.0, 0, 12, 3, '#ffe066', 0, 1, sZ);
        }
        if (s.lv >= 2) triggerHitstop(s.perfect ? 5 : 3);
        const lock = v.s == 'gr' || v.s == 'ch' || v.s == 'vul' || v.s == 'dummy';
        if (v.hp > 0 && !lock) {
          if (s.lv && s.y < v.y - 34) {
            v.s = 'vul'; v.t = 0; v.att = 0; v.bar = 0; v.vx = (s.vx > 0 ? 1 : -1) * 3.5; v.vy = -3;
            v.y = Math.min(v.y, FY - 1); G.shake = 8; boom(s.x, s.y, '#fff', 12);
            triggerHitstop(5);
          } else if (v.s != 'bar' && (s.lv || ++v.hc >= 3)) {
            v.hc = 0;
            if (v.pn && v.s != 'idle') v.pend = 1;
            else raiseShield();
          }
        }
        if (v.hp <= 0) {
          if (G.lab) v.hp = 40;
          else { v.hp = 0; vDie(); }
        }
      }
    }
    // Limites exatos alinhados à face interna das paredes da Caixa 3D (±BOX_HALF_W)
    const minX = G.ph == 'boss' ? BOSS_WALL_INSET + 9
      : G.ph == 'tutorial' ? TUT_WALL_INSET + 7
        : G.ph == 'hall' ? W + 8
          : LB_LEFT + 8;
    const mx = G.ph == 'boss' ? W - BOSS_WALL_INSET - 9
      : G.ph == 'tutorial' ? W - TUT_WALL_INSET - 7
        : G.ph == 'hall' ? 2 * W - 8
          : LB_RIGHT - 8;
    if (s.life > 0 && (s.x < minX || s.x > mx)) {
      sfx('hitw');
      G.fxs.push({ x: Math.max(minX, Math.min(mx, s.x)), y: s.y, t: 0, k: s.lv == 2 ? 'h2' : 'h1', z: sZ });
      s.life = 0;
    }
  }
  compactInPlace(G.S, (s) => s.life > 0);

  const ebMinX = G.ph == 'boss' ? BOSS_WALL_INSET + 9 : -8;
  const ebMaxX = G.ph == 'boss' ? W - BOSS_WALL_INSET - 9 : W + 8;
  const ebMinY = G.ph == 'boss' ? BOSS_CEILING + 3 : -8;
  const pLane = p.targetLane != null ? p.targetLane : 0;
  const vLaneNow = v.targetLane != null ? v.targetLane : 0;
  for (const e of G.eb) {
    if (e.lane == null) e.lane = vLaneNow;
    e.t++;
    if (e.k == 'bomb') {
      e.vy += 0.2; e.x += e.vx; e.y += e.vy;
      if (G.ph == 'boss') {
        if (e.x < ebMinX) { e.x = ebMinX; e.vx = Math.abs(e.vx) * 0.4; }
        else if (e.x > ebMaxX) { e.x = ebMaxX; e.vx = -Math.abs(e.vx) * 0.4; }
        if (e.y < ebMinY) { e.y = ebMinY; if (e.vy < 0) e.vy = 0; }
      }
    } else {
      e.x += e.vx; e.y += e.vy;
    }
    const sameBulletLane = e.lane === pLane && !(p.laneTimer > 0);
    const hb = sameBulletLane && hit({ x: e.x - 3, y: e.y - 3, w: 6, h: 6 }, pb()) && !p.dead && !G.win;
    let hb2 = false;
    if (!hb && isMultiplayerActive() && G.p2 && !G.p2.dead && !G.win) {
      const p2Lane = G.p2.targetLane != null ? G.p2.targetLane : 0;
      if (e.lane === p2Lane && !(G.p2.laneTimer > 0)) {
        withPlayer2(() => {
          if (hit({ x: e.x - 3, y: e.y - 3, w: 6, h: 6 }, pb())) hb2 = true;
        });
      }
    }
    if (e.k == 'bomb' && (e.y >= FY || hb || hb2)) {
      e.dead = 1;
      const fx = G.ph == 'boss' ? Math.max(BOSS_WALL_INSET + 5, Math.min(W - BOSS_WALL_INSET - 5, e.x)) : e.x;
      onBossProjectileImpact(e, fx, Math.min(FY, e.y), Math.PI * 0.5);
      G.fires.push({ x: fx, d: 1, t: 0, lane: e.lane }, { x: fx, d: -1, t: 0, lane: e.lane });
      onFlameTowerTwinSpawn(fx);
      sfx('fire'); boom(fx, FY - 4, '#ff8020', 12);
      const encDmg = (G.encounter && G.encounter.dmgMult) || 1;
      if (hb) hurtP(Math.round(4 * encDmg), e.x);
      if (hb2) withPlayer2(() => hurtP(Math.round(4 * encDmg), e.x));
    } else if (hb) {
      e.dead = 1;
      onBossProjectileImpact(e, e.x, e.y, Math.atan2(e.vy, e.vx));
      if (e.k == 'spark') {
        if (p.inv <= 0) {
          sfx('stun'); rumble(450, 0.5, 0.9);
          p.hurt = 36; p.hm = 36; p.hk = 1; p.kx = (p.x > e.x ? 1 : -1) * 2.8;
          p.vy = -3; p.on = 0; p.stun = 80; p.charge = 0; p.dash = 0;
          boom(p.x, p.y - 15, '#ffe040', 8);
        }
      } else hurtP(Math.round((e.dmg || 2) * ((G.encounter && G.encounter.dmgMult) || 1)), e.x);
    } else if (hb2) {
      e.dead = 1;
      onBossProjectileImpact(e, e.x, e.y, Math.atan2(e.vy, e.vx));
      withPlayer2(() => hurtP(Math.round((e.dmg || 2) * ((G.encounter && G.encounter.dmgMult) || 1)), e.x));
    }
    if (!e.dead && (e.x < ebMinX || e.x > ebMaxX || e.y < ebMinY || e.y > FY + 4)) {
      if (G.ph == 'boss') {
        const cx = Math.max(ebMinX, Math.min(ebMaxX, e.x));
        const cy = Math.max(ebMinY, Math.min(FY, e.y));
        const normalAngle = e.x >= ebMaxX ? 0 : e.x <= ebMinX ? Math.PI : e.y <= ebMinY ? -Math.PI * 0.5 : Math.PI * 0.5;
        onBossProjectileImpact(e, cx, cy, normalAngle);
        if (e.y <= FY + 4) {
          boom(cx, cy, e.k == 'spark' ? '#ffe040' : '#fff6c0', 3);
        }
      }
      e.dead = 1;
    }
  }
  compactInPlace(G.eb, (e) => !e.dead);

  const fireMinX = G.ph == 'boss' ? BOSS_WALL_INSET + 9 : 8;
  const fireMaxX = G.ph == 'boss' ? W - BOSS_WALL_INSET - 9 : W - 8;
  for (const f of G.fires) {
    if (f.lane == null) f.lane = vLaneNow;
    f.t++; f.x += (v.rage ? 2.6 : 2) * DF.sp * f.d;
    if (f.x < fireMinX || f.x > fireMaxX) {
      const normalDir = f.x < fireMinX ? 1 : -1;
      const hitX = f.x < fireMinX ? fireMinX : fireMaxX;
      onFlameTowerCollision(hitX, FY, normalDir, false);
      f.dead = 1;
    }
    const rise = Math.min(1, f.t / 9);
    const hitH = Math.round(14 + rise * 20);
    const sameFireLane = f.lane === pLane && !(p.laneTimer > 0);
    if (!f.dead && sameFireLane && !p.dead && !G.win && hit({ x: f.x - 5, y: FY - hitH, w: 10, h: hitH }, pb())) {
      onFlameTowerCollision(f.x, FY, -f.d, true);
      f.dead = 1;
      hurtP(4, f.x);
    } else if (!f.dead && isMultiplayerActive() && G.p2 && !G.p2.dead && !G.win) {
      const p2Lane = G.p2.targetLane != null ? G.p2.targetLane : 0;
      if (f.lane === p2Lane && !(G.p2.laneTimer > 0)) {
        withPlayer2(() => {
          if (hit({ x: f.x - 5, y: FY - hitH, w: 10, h: hitH }, pb())) {
            onFlameTowerCollision(f.x, FY, -f.d, true);
            f.dead = 1;
            hurtP(4, f.x);
          }
        });
      }
    }
  }
  compactInPlace(G.fires, (f) => !f.dead);

  if (G.ph == 'boss') updateBossVFX(1 / 60);

  for (let i = 0; i < G.parts.length; i++) {
    const q = G.parts[i];
    if (q.ring) q.r += q.vx;
    else { q.x += q.vx; q.y += q.vy; q.vy += q.gr; }
    q.l--;
  }
  compactInPlace(G.parts, (q) => q.l > 0);
  for (let i = 0; i < G.fxs.length; i++) G.fxs[i].t++;
  compactInPlace(G.fxs, (q) => q.t < 12);
  const maxFxs = G.lowPerf ? 18 : 34;
  if (G.fxs.length > maxFxs) G.fxs.splice(0, G.fxs.length - maxFxs);

  if (v.dh > v.hp && v.s != 'intro') v.dh = Math.max(v.hp, v.dh - 0.4);
  if (G.shake > 0) G.shake--;
  const bothDown = isMultiplayerActive() && G.p2 ? (p.dead && G.p2.dead) : p.dead;
  if (bothDown || (G.win && G.wend)) {
    G.over++;
    const triggerTick = p.dead ? 52 : (G.lab ? 61 : 22);
    if (G.over == triggerTick) {
      PokiAdapter.gameplayStop();
      if (G.win && !G.lab) {
        openVictoryResults();
        EventBus.emit(EVENTS.RUN_FINISHED, { reason: 'victory', win: true });
      } else if (!G.win && !G.lab && G.ph === 'boss') {
        G.bossDeaths = (G.bossDeaths || 0) + 1;
        sfx('lose');
        if ((G.continues | 0) > 0) {
          openContinueModal();
        } else {
          EventBus.emit(EVENTS.RUN_FINISHED, { reason: 'defeat', win: false });
        }
      } else {
        sfx(G.win ? 'win' : 'lose');
        EventBus.emit(EVENTS.RUN_FINISHED, { reason: G.win ? 'victory' : 'defeat', win: !!G.win });
      }
    }
  }
  stepComboSystem();
  stepContinueModal();
  stepVictoryResults();
  updateRushStage3D(1 / 60);
  G.PK = { ...G.K };
  if (G.K2) G.PK2 = { ...G.K2 };
}

export function draw() {
  G.FY = G.ph == 'boss' ? bossFloorY() : G.ph == 'hall' ? HALL_FLOOR : G.ph == 'tutorial' ? TUT_FLOOR : LB_FLOOR;
  const { g, W, H, FY, p, v, T, cf, wh, ph, FR } = G;
  const AT = AssetLoader.getImage('charAixAtlas');
  const LB_DOOR_BOSS = AssetLoader.getImage('doorBossPurple');

  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  const drawBossWorld3D = (ctxTarget) => {
    const prevG = G.g;
    G.g = ctxTarget;
    const activeLane = p.targetLane != null ? p.targetLane : 0;
    const pz = p.z != null ? p.z : getLaneZ(activeLane);
    const p2 = isMultiplayerActive() ? G.p2 : null;
    const p2Lane = p2 && p2.targetLane != null ? p2.targetLane : 0;
    const p2z = p2 && p2.z != null ? p2.z : getLaneZ(p2Lane);
    const vz = v.z != null ? v.z : getLaneZ(v.targetLane != null ? v.targetLane : 0);
    const pInBack = pz > MID_LANE_Z;
    const p2InBack = p2z > MID_LANE_Z;
    const vInBack = vz > MID_LANE_Z;
    const mods = getPlayerModifiers();

    const drawPlayerEntities = () => {
      drawX();
      if (p.charge >= mods.charge1 && !p.dead) {
        const perf = isPerfectChargeWindow(p.charge, mods.charge2);
        if (perf) {
          ctxTarget.fillStyle = T % 4 < 2 ? '#ffffff' : '#ff2a2a';
          dot(p.x + p.f * 9, p.y - 18, 5 + (T % 3));
          ctxTarget.fillStyle = '#ffe066';
          dot(p.x + p.f * 9, p.y - 18, 2);
        } else {
          ctxTarget.fillStyle = p.charge >= mods.charge2 ? '#ff2a2a' : '#8fe0ff';
          dot(p.x + p.f * 9, p.y - 18, 3 + (T % 3));
        }
      }
    };

    const drawPlayer2Entities = () => {
      if (!p2 || p2.dead || !p2.vis) return;
      withPlayer2(() => drawX());
      if (p2.charge >= mods.charge1 && !p2.dead) {
        ctxTarget.fillStyle = p2.charge >= mods.charge2 ? '#ff2a2a' : '#38bdf8';
        dot(p2.x + p2.f * 9, p2.y - 18, 3 + (T % 3));
      }
    };

    const drawBossLayer = (laneId) => {
      if (wh < 0.3 && v.vis !== 0 && !v.dead) drawRushContactShadow(ctxTarget, v.x, v.y, vz, laneId, 34);
      withLogicalArenaPlaneIn3D(ctxTarget, vz, () => drawBossVFXBehind(ctxTarget));
      withLogicalPlaneIn3D(ctxTarget, v.x, v.y, vz, () => drawV());
      withLogicalArenaPlaneIn3D(ctxTarget, vz, () => drawBossVFXFront(ctxTarget));
    };

    ctxTarget.save();
    ctxTarget.setTransform(1, 0, 0, 1, 0, 0);

    const arenaImg = AssetLoader.getImage(G.bossBgIndex ? 'bossArenaB' : 'bossArenaA');
    drawRushBoxBase(ctxTarget, { theme: 'boss', bgImage: arenaImg, activeLane, showLanes: true });

    drawDoorIn3D(ctxTarget, LB_DOOR_BOSS, Math.max(0, Math.min(16, G.bossDoorFrame | 0)), 'left', LANE_DEFS[0].z, bossDoorFloorY());
    drawDoorIn3D(ctxTarget, LB_DOOR_BOSS, 0, 'right', LANE_DEFS[0].z, bossDoorFloorY());

    // RUA 2 (Fundo)
    drawRushPlatformsForLane(ctxTarget, G.plats, 1, activeLane);
    if (vInBack) drawBossLayer(1);
    if (pInBack) {
      if (wh < 0.3 && p.vis && !p.dead) drawRushContactShadow(ctxTarget, p.x, p.y, pz, 1, 22);
      withLogicalPlaneIn3D(ctxTarget, p.x, p.y, pz, drawPlayerEntities);
    }
    if (p2 && p2InBack && !p2.dead && p2.vis) {
      if (wh < 0.3) drawRushContactShadow(ctxTarget, p2.x, p2.y, p2z, 1, 22);
      withLogicalPlaneIn3D(ctxTarget, p2.x, p2.y, p2z, drawPlayer2Entities);
    }
    drawIndividualShotsIn3D(ctxTarget, spr, dot, 1, 0);

    // RUA 1 (Frente)
    drawRushPlatformsForLane(ctxTarget, G.plats, 0, activeLane);
    if (!vInBack) drawBossLayer(0);
    if (!pInBack) {
      if (wh < 0.3 && p.vis && !p.dead) drawRushContactShadow(ctxTarget, p.x, p.y, pz, 0, 22);
      withLogicalPlaneIn3D(ctxTarget, p.x, p.y, pz, drawPlayerEntities);
    }
    if (p2 && !p2InBack && !p2.dead && p2.vis) {
      if (wh < 0.3) drawRushContactShadow(ctxTarget, p2.x, p2.y, p2z, 0, 22);
      withLogicalPlaneIn3D(ctxTarget, p2.x, p2.y, p2z, drawPlayer2Entities);
    }
    drawIndividualShotsIn3D(ctxTarget, spr, dot, 0, 0);
    drawIndividualFxAndPartsIn3D(ctxTarget, spr, dot, pz, 0);

    if (RushStage.showGuides) {
      if (!p.dead) drawColliderBoxIn3D(ctxTarget, pb(), pz, '#58f09c', 'PLAYER');
      if (!v.dead) drawColliderBoxIn3D(ctxTarget, vb(), vz, '#ff4d6d', 'REDSCAR');
      if (v.bar) drawColliderBoxIn3D(ctxTarget, bossShieldBox(), vz, '#38bdf8', 'SHIELD');
      for (const q of G.plats) {
        const ql = q.lane != null ? q.lane : 0;
        drawColliderBoxIn3D(ctxTarget, { x: q.x, y: q.y, w: q.w, h: 8 }, getLaneZ(ql), ql === 1 ? '#e879f9' : '#22d3ee', `PLAT R${ql + 1}`);
      }
      for (const s of G.S) {
        drawColliderBoxIn3D(ctxTarget, { x: s.x - 4, y: s.y - 4, w: 8, h: 8 }, s.z != null ? s.z : getLaneZ(s.lane || 0), '#fde047');
      }
      for (const e of G.eb) {
        drawColliderBoxIn3D(ctxTarget, { x: e.x - 3, y: e.y - 3, w: 6, h: 6 }, getLaneZ(e.lane != null ? e.lane : 0), '#fb923c');
      }
      for (const f of G.fires) {
        const rise = Math.min(1, f.t / 9);
        const hitH = Math.round(14 + rise * 20);
        drawColliderBoxIn3D(ctxTarget, { x: f.x - 5, y: FY - hitH, w: 10, h: hitH }, getLaneZ(f.lane != null ? f.lane : 0), '#ff5522');
      }
    }

    if (G.dth && G.dth.w === 'p') {
      const dim = Math.min(0.42, (G.dth.t / 140) * 0.42);
      ctxTarget.fillStyle = `rgba(6, 2, 12, ${dim.toFixed(3)})`;
      ctxTarget.fillRect(0, 0, G.HD_W || 1280, G.HD_H || 720);
    }

    drawRushBoxOverlay(ctxTarget, activeLane);
    ctxTarget.restore();
    G.g = prevG;
  };

  const renderSplitView = (drawFn) => {
    const hdW = G.HD_W || 1280;
    const hdH = G.HD_H || 720;
    const buf = ensureSplitBuffer(hdW, hdH);
    const isH = G.mp.viewMode === 'split_h';

    buf.ctx.setTransform(1, 0, 0, 1, 0, 0);
    buf.ctx.clearRect(0, 0, hdW, hdH);
    drawFn(buf.ctx);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (isH) {
      g.drawImage(buf.cv, 0, Math.round(hdH * 0.14), hdW, Math.round(hdH * 0.72), 0, 0, hdW, Math.round(hdH * 0.5));
    } else {
      g.drawImage(buf.cv, Math.round(hdW * 0.14), 0, Math.round(hdW * 0.72), hdH, 0, 0, Math.round(hdW * 0.5), hdH);
    }

    buf.ctx.setTransform(1, 0, 0, 1, 0, 0);
    buf.ctx.clearRect(0, 0, hdW, hdH);
    withCamera2(() => drawFn(buf.ctx));
    if (isH) {
      g.drawImage(buf.cv, 0, Math.round(hdH * 0.14), hdW, Math.round(hdH * 0.72), 0, Math.round(hdH * 0.5), hdW, Math.round(hdH * 0.5));
      const my = Math.round(hdH * 0.5);
      g.fillStyle = '#040c1a';
      g.fillRect(0, my - 3, hdW, 6);
      const dg = g.createLinearGradient(0, my, hdW, my);
      dg.addColorStop(0, '#f472b6'); dg.addColorStop(0.5, '#ffffff'); dg.addColorStop(1, '#38bdf8');
      g.fillStyle = dg;
      g.fillRect(0, my - 1, hdW, 2);
      g.font = '800 13px "Segoe UI", sans-serif';
      g.textAlign = 'right'; g.textBaseline = 'top';
      g.fillStyle = '#f472b6'; g.fillText('P1 • CAM 3D', hdW - 14, 8);
      g.fillStyle = '#38bdf8'; g.fillText('P2 • CAM 3D', hdW - 14, my + 8);
    } else {
      g.drawImage(buf.cv, Math.round(hdW * 0.14), 0, Math.round(hdW * 0.72), hdH, Math.round(hdW * 0.5), 0, Math.round(hdW * 0.5), hdH);
      const mx = Math.round(hdW * 0.5);
      g.fillStyle = '#040c1a';
      g.fillRect(mx - 3, 0, 6, hdH);
      const dg = g.createLinearGradient(mx, 0, mx, hdH);
      dg.addColorStop(0, '#f472b6'); dg.addColorStop(0.5, '#ffffff'); dg.addColorStop(1, '#38bdf8');
      g.fillStyle = dg;
      g.fillRect(mx - 1, 0, 2, hdH);
      g.font = '800 13px "Segoe UI", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillStyle = '#f472b6'; g.fillText('P1 • CAM 3D', mx * 0.5, 8);
      g.fillStyle = '#38bdf8'; g.fillText('P2 • CAM 3D', mx * 1.5, 8);
    }
    g.restore();
  };

  if (ph == 'tutorial') {
    drawTutorial();
  } else if (ph == 'lab_room') {
    drawLabRoom();
  } else if (ph == 'player_room') {
    drawPlayerRoom();
  } else if (ph == 'hall') {
    if (isSplitScreenActive() && G.p2 && !G.hallDialog.active) {
      renderSplitView((c) => { const sv = G.g; G.g = c; try { drawHall(); } finally { G.g = sv; } });
    } else {
      drawHall();
    }
  } else if (ph != 'boss') {
    if (isSplitScreenActive() && G.p2 && !G.shopOpen && !G.bagOpen && !G.labModal) {
      renderSplitView((c) => { const sv = G.g; G.g = c; try { drawCorr(); } finally { G.g = sv; } });
    } else {
      drawCorr();
    }
  } else {
    if (isSplitScreenActive() && G.p2 && !isVictoryUIOpen()) {
      renderSplitView(drawBossWorld3D);
    } else {
      drawBossWorld3D(g);
    }

    if (wh < 0.5 && !isVictoryUIOpen() && !(G.win && G.wend && !G.lab)) {
      withLogicalOverlay(g, () => drawHUD());
    }
  }

  // Overlays lógicos unificados (Alerta PERIGO, Flash, READY, Tela de Vitória, Pausa)
  withLogicalOverlay(g, () => {
    drawAlert();
    if (G.fw > 0) { g.fillStyle = 'rgba(255,255,255,' + G.fw + ')'; g.fillRect(0, 0, W, H); }
    if (v.s == 'intro' && ph == 'boss' && (G.AL < 0 || G.AL >= 200) && T % 30 < 20) {
      ptx('READY', W / 2, (Math.min(H, 288) / 2 - 19) | 0, '#ffffff', 1);
    }
    if (G.over > 60 && !isVictoryUIOpen() && !isContinueModalOpen()) {
      const cy = (Math.min(H, 288) / 2) | 0;
      if (!G.lab && runRewards.xpGained > 0) {
        g.fillStyle = 'rgba(6, 15, 28, 0.88)'; g.fillRect(0, cy - 36, W, 68);
        ptx('SISTEMA COMPROMETIDO', W / 2, cy - 27, '#ff5266', 1);
        ptx('CONEXÃO PERDIDA — MISSÃO FALHOU', W / 2, cy - 16, '#ffb0b8', 1);
        ptx(`DADOS DE TREINO: +${runRewards.xpGained} XP (PEÇAS EVOLUIRAM)`, W / 2, cy - 3, '#ffe066', 1);
        ptx('Enter ou toque: reiniciar', W / 2, cy + 12, '#ffffff', 1);
      } else {
        g.fillStyle = 'rgba(0,0,0,.62)'; g.fillRect(0, cy - 28, W, 48);
        ptx(G.win ? 'REDSCAR DERROTADO' : 'SISTEMA COMPROMETIDO', W / 2, cy - 19, G.win ? '#58f09c' : '#ff5266', 1);
        if (!G.win) ptx('CONEXÃO PERDIDA — TENTE NOVAMENTE', W / 2, cy - 8, '#ffb0b8', 1);
        ptx('Enter ou toque: reiniciar', W / 2, cy + 5, '#ffffff', 1);
      }
    }
    if (G.win && !G.lab && !isVictoryUIOpen() && runRewards.noDamage && (runStats.hitsTaken | 0) === 0 && G.ph === 'boss') {
      const py = 54;
      const bw = 114;
      const bx = ((W - bw) * 0.5) | 0;
      g.fillStyle = 'rgba(8, 22, 42, 0.86)';
      g.fillRect(bx, py, bw, 22);
      g.strokeStyle = '#fde047';
      g.lineWidth = 1.5;
      g.strokeRect(bx + 0.5, py + 0.5, bw - 1, 21);
      ptx('* PERFECT *', W / 2, py + 4, '#fde047', 1);
      ptx('NO DAMAGE', W / 2, py + 13, '#86efac', 1);
    }
  });

  // Telas HD nativas (1280x720): Contador de Combo, Pop-up CONTINUE?, Resultado DMC e Menu de Pausa
  if (isContinueModalOpen()) {
    drawContinueModalHD(g);
  } else if (isVictoryUIOpen()) {
    drawVictoryResultsHD(g);
  } else if (G.ph === 'boss') {
    drawComboHUD_HD(g);
  }
  if (G.paused) {
    drawPauseMenuHD(g);
  }
}
