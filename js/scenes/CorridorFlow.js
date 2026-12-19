/**
 * CorridorFlow — fluxo contínuo Leaderboard -> Corredor -> Diálogo de Orbby -> Painel (16q) -> Alarme -> Arena.
 * Protegido como regressão crítica (Seção 3 do Plano Técnico & Seção 4 do Documento Mestre).
 */

import {
  G, LB_FLOOR, LB_RIGHT, HALL_FLOOR, BOSS_WALL_INSET, PLAYER_HALF_W, BOSS_HALF_W, bossFloorY,
} from '../core/GameState.js';
import { CFG } from '../core/ConfigManager.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { buildBoss } from './ScenesRenderer.js';
import { getLaneZ, RushStage, getStageBoxHalfW } from '../core/RushStage3D.js';
import { markBossEncountered, prepareCurrentEncounter } from '../systems/ProgressionSystem.js';
import { isMultiplayerActive } from '../net/MultiplayerManager.js';

export function enterHallFromLB() {
  G.ph = 'hall';
  G.bossBgIndex = Math.random() < 0.5 ? 0 : 1;
  G.SCN_KEY = '';
  buildBoss();

  G.hallCamX = 0;
  G.hallEntryWalk = 1;
  G.hallEntryStage = 0;
  G.hallEntryDelay = 0;
  G.hallEntryPanTick = 0;
  G.hallEntryStopX = 0;
  G.hallPromptDismissed = 0;
  G.hallOrbAppearTick = 0;
  G.hallArenaReveal = 0;
  G.hallLeftDoor = { frame: 16, mode: 'hold', tick: 0 };
  G.hallBossDoor = { frame: 0, mode: 'closed', tick: 0 };
  G.hallDialog = { active: 0, choice: 0 };
  G.hallBossSeq = { mode: 'idle', tick: 0 };
  G.hallPanelFrame = 0;
  G.orb = null;

  const { p } = G;
  // Mantém a posição exata onde o jogador parou em frente à porta aberta (zero pulo/reinício!)
  p.y = HALL_FLOOR; p.vx = 2.35; p.vy = 0; p.on = 1; p.f = 1;
  p.lane = 0; p.targetLane = 0; p.z = getLaneZ(0); p.laneTimer = 0;
  p.dash = 0; p.charge = 0; p.vis = 1;
  // Preserva a progressão de corrida contínua sem reiniciar a animação ao abrir a porta
  p.ra = Math.max(4, p.ra | 0);

  G.hallEntryStartX = p.x;
  G.hallEntryStartCam = G.hallCamX;
  G.hallEntryTick = 0;
  G.hallEntryDuration = 60;
  G.S = []; G.eb = []; G.fires = []; G.parts = []; G.fxs = []; G.win = 0; G.over = 0;
  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: p.x, y: p.y - 20, px: p.x, py: p.y - 20 });
  G.lbBoss = { frame: 0, mode: 'closed', tick: 0 };
  G.lbOrbSequenceDone = 0;
  G.fw = Math.max(G.fw, 0);
}

export function returnToLeaderboard() {
  G.ph = 'corr';
  const { p } = G;
  p.x = LB_RIGHT - 56; p.y = LB_FLOOR; p.vx = 0; p.vy = 0; p.on = 1; p.f = -1;
  p.lane = 0; p.targetLane = 0; p.z = getLaneZ(0); p.laneTimer = 0;
  p.dash = 0; p.charge = 0; p.vis = 1;
  G.lbBoss = { frame: 16, mode: 'closing', tick: 0 };
  G.hallCamX = 0; G.hallEntryWalk = 0; G.hallEntryStage = 0; G.hallEntryPanTick = 0;
  G.hallEntryStopX = 0; G.hallEntryDelay = 0; G.hallTransitionPanTick = 0;
  G.hallArenaReveal = 0; G.hallPromptDismissed = 0; G.hallOrbAppearTick = 0;
  G.hallDialog = { active: 0, choice: 0 };
  G.hallBossSeq = { mode: 'idle', tick: 0 };
  G.hallPanelFrame = 0;
  G.orb = null;
  G.AL = -1;
  G.fw = Math.max(G.fw, 0.12);
}

export function confirmHallDialog() {
  if (!G.hallDialog.active) return;
  const choice = G.hallDialog.choice | 0;
  G.hallDialog.active = 0;
  G.hallPromptDismissed = 1;
  if (choice == 1) {
    G.hallBossSeq = { mode: 'dismiss', tick: 0 };
    if (G.orb) { G.orb.s = 'out'; G.orb.t = 0; G.orb.fi = 7; }
    G.hallPanelFrame = 0;
    return;
  }
  G.hallBossSeq = { mode: 'connect', tick: 0 };
  G.hallPanelFrame = 0;
  G.p.vx = 0; G.p.ra = 0; G.p.dash = 0; G.p.charge = 0;
  G.p.lane = 0; G.p.targetLane = 0; G.p.z = getLaneZ(0); G.p.laneTimer = 0;
  if (G.orb) {
    G.orb.s = 'cab'; G.orb.t = 0; G.orb.fi = 12;
    G.orb.x = 2 * G.W - 22;
    G.orb.y = HALL_FLOOR - 38;
  }
}

export function finishHallBossEntry() {
  G.ph = 'boss';
  G.hallCamX = 0; G.hallEntryWalk = 0; G.hallEntryStage = 0; G.hallEntryPanTick = 0;
  G.hallEntryStopX = 0; G.hallEntryDelay = 0; G.hallTransitionPanTick = 0;
  G.hallArenaReveal = 1; G.hallOrbAppearTick = 0;
  G.hallBossSeq = { mode: 'idle', tick: 0 };
  G.hallDialog = { active: 0, choice: 0 };
  G.orb = null;
  G.hallPanelFrame = 0;

  buildBoss();
  G.CUR = (G.MS && G.CH[G.MS.cs]) || G.CH[CFG.ch] || G.CUR;

  const { p, v, W } = G;
  // Entra na Arena do Boss atravessando a porta esquerda aberta, que fecha suavemente atrás dele (16 -> 0 a 8fps)
  p.x = BOSS_WALL_INSET + PLAYER_HALF_W + 2;
  p.y = bossFloorY(); p.vx = 2.3; p.vy = 0; p.on = 1; p.f = 1; p.dash = 0; p.charge = 0;
  p.lane = 0; p.targetLane = 0; p.z = getLaneZ(0); p.laneTimer = 0;
  p.vis = 1; p.dead = 0; p.dying = 0; p.hurt = 0; p.stun = 0; p.inv = 0; p.wl = 0; p.ws = 0; p.tpt = 152; p.sh = 0; p.ia = 0;
  p.ra = Math.max(4, p.ra | 0);
  G.cam = 0; G.cf = 0; G.wh = 0; G.shake = 0; G.fw = 0; G.rin = 1; G.dth = null; G.win = 0; G.over = 0; G.AL = 200;
  G.continues = G.maxContinues || 3;
  G.bossDeaths = 0;
  G.victoryCamera = false;
  if (G.continueModal) G.continueModal.active = false;
  const enc = prepareCurrentEncounter({ is2P: isMultiplayerActive() });
  markBossEncountered(enc.bossId || 'redscar');
  AU.init();
  AU.music(1);
  G.S = []; G.eb = []; G.fires = []; G.parts = []; G.fxs = [];
  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: p.x, y: p.y - 20, px: p.x, py: p.y - 20 });

  // A porta esquerda da Arena começa ABERTA (16) e fecha suavemente atrás do jogador (16 -> 0 a 8fps)
  G.bossDoorFrame = 16; G.bossDoorCloseTick = 0; G.door.o = 1; G.door.st = 0;

  // Chefe cai de fora da tela com HP e tamanho exatos do Field / Miniboss / Greatboss sorteado (33,33%)
  v.x = Math.max(BOSS_WALL_INSET + BOSS_HALF_W, Math.min(W - BOSS_WALL_INSET - BOSS_HALF_W, W - 150));
  v.y = -80; v.vx = 0; v.vy = 0; v.s = 'drop'; v.t = 0; v.hp = enc.maxHp; v.maxHp = enc.maxHp; v.scale = enc.sizeScale; v.dh = 0;
  v.dead = 0; v.vis = 1; v.inv = 0; v.att = 0; v.rage = 0; v.pr = 0; v.f = -1; v.fl = 0; v.bar = 0;
  v.hc = 0; v.hct = 0; v.pend = 0; v.rfc = 0; v.air = 0; v.far = 0; v.cp = 0; v.ax = p.x;
}

export function updateHall() {
  const { p, W, H, K, PK, T } = G;
  const step8fps = 8 / 60;

  // Só começa a fechar a porta de entrada do Corredor quando o jogador já entrou no corredor e a câmera mudou
  if (G.hallLeftDoor.mode == 'hold' && G.hallCamX >= W * 0.5 && p.x > W + PLAYER_HALF_W + 14) {
    G.hallLeftDoor.mode = 'closing'; G.hallLeftDoor.tick = 0;
  }
  if (G.hallLeftDoor.mode == 'closing') {
    G.hallLeftDoor.tick++;
    G.hallLeftDoor.frame = Math.max(0, 16 - Math.floor(G.hallLeftDoor.tick * step8fps));
    if (G.hallLeftDoor.frame <= 0) { G.hallLeftDoor.mode = 'closed'; G.hallLeftDoor.tick = 0; G.hallLeftDoor.frame = 0; }
  }

  if (G.hallEntryWalk) {
    p.y = HALL_FLOOR; p.vy = 0; p.on = 1; p.f = 1; p.dash = 0; p.charge = 0;
    const speed = 2.4;
    p.vx = speed;
    p.wt += 0.3;
    p.ra = Math.max(4, (p.ra | 0) + 1);
    p.x += speed;
    G.hallEntryTick++;

    if (G.hallEntryStage == 0) {
      // Fase 0: personagem atravessa diretamente a porta direita ABERTA da Leaderboard (hallCamX fixo em 0, zero ré!)
      G.hallCamX = 0;
      if (p.x >= LB_RIGHT + 14) {
        // Corte limpo para o Corredor: personagem surge saindo de dentro da porta esquerda aberta!
        G.hallEntryStage = 1;
        G.hallCamX = W;
        p.x = W + 2;
        G.hallLeftDoor = { frame: 16, mode: 'hold', tick: 0 };
        G.fw = Math.max(G.fw, 0.22);
        G.sc = [];
        for (let i = 0; i < 7; i++) G.sc.push({ x: p.x, y: p.y - 20, px: p.x, py: p.y - 20 });
        if (RushStage && RushStage.cam) {
          const halfW = getStageBoxHalfW('hall');
          RushStage.cam.x = -halfW + 260;
          RushStage.cam.targetX = RushStage.cam.x;
        }
      }
    } else {
      // Fase 1: personagem entra continuamente pela porta esquerda do Corredor até posição livre
      G.hallCamX = W;
      const targetX = W + PLAYER_HALF_W + 40;
      if (p.x >= targetX) {
        p.x = targetX;
        p.vx = 0;
        p.ra = 0;
        G.hallEntryWalk = 0;
        G.hallEntryStage = 0;
      }
    }
    return;
  }

  if (G.hallOrbAppearTick > 0) {
    G.hallOrbAppearTick++;
    if (G.orb) { G.orb.fi = Math.min(11, G.hallOrbAppearTick >> 2); G.orb.y = p.y - 40; }
    if ((G.hallOrbAppearTick - 1) % 4 == 0 && (G.hallOrbAppearTick - 1) < 48) {
      sfx('tp' + Math.min(11, (G.hallOrbAppearTick - 1) >> 2), 1, 0.7);
    }
    if (G.hallOrbAppearTick >= 52) {
      G.hallOrbAppearTick = 0;
      if (G.orb) { G.orb.fi = 11; G.orb.s = 'flyToPanel'; }
      G.hallBossSeq = { mode: 'approachPanel', tick: 0 };
    }
    return;
  }

  if (G.hallBossSeq.mode == 'approachPanel') {
    G.hallBossSeq.tick++;
    if (G.orb) {
      const tx = 2 * W - 22, ty = HALL_FLOOR - 38;
      const dx = tx - G.orb.x, dy = ty - G.orb.y, d = Math.hypot(dx, dy);
      G.orb.fi = 7;
      if (d < 2) {
        G.orb.x = tx; G.orb.y = ty; G.orb.s = 'idle';
        G.hallBossSeq.mode = 'dialog'; G.hallBossSeq.tick = 0;
        G.hallDialog = { active: 1, choice: 0 };
      } else {
        const sp = Math.min(2.5, d);
        G.orb.x += (dx / d) * sp; G.orb.y += (dy / d) * sp;
      }
    }
    G.hallCamX = W;
    return;
  }

  if (G.hallBossSeq.mode == 'dismiss') {
    G.hallBossSeq.tick++;
    if (G.orb) G.orb.fi = Math.max(0, 7 - Math.min(7, G.hallBossSeq.tick >> 2));
    if (G.hallBossSeq.tick >= 32) { G.orb = null; G.hallBossSeq = { mode: 'idle', tick: 0 }; }
  }

  if (G.hallDialog.active) {
    if ((K.L && !PK.L) || (K.R && !PK.R)) G.hallDialog.choice = 1 - (G.hallDialog.choice | 0);
    if (K.J && !PK.J) { G.hallDialog.choice = 0; confirmHallDialog(); }
    else if (K.S && !PK.S) { G.hallDialog.choice = 1; confirmHallDialog(); }
    if (G.orb) G.orb.y = HALL_FLOOR - 38 + Math.sin(T * 0.08) * 1.7;
    G.hallCamX = W;
    return;
  }

  if (G.hallBossSeq.mode == 'connect') {
    G.hallBossSeq.tick++;
    if (G.orb) {
      G.orb.fi = Math.min(34, 12 + (G.hallBossSeq.tick >> 2));
      G.orb.x = 2 * W - 22;
      G.orb.y = HALL_FLOOR - 38;
    }
    if (G.hallBossSeq.tick == 24) sfx('ozip');
    if (G.hallBossSeq.tick >= 28 && G.hallBossSeq.tick <= 44 && G.hallBossSeq.tick % 8 == 0) sfx('odata');
    if (G.hallBossSeq.tick == 52) sfx('oconn');
    if (G.hallBossSeq.tick == 78) sfx('mok');
    if (G.hallBossSeq.tick >= 92) {
      G.orb = null;
      G.hallBossSeq = { mode: 'panel', tick: 0 };
      G.hallPanelFrame = 0;
    }
    return;
  }

  if (G.hallBossSeq.mode == 'panel') {
    G.hallBossSeq.tick++;
    G.hallPanelFrame = Math.min(15, Math.floor(G.hallBossSeq.tick / 4));
    if (G.hallBossSeq.tick >= 64) {
      G.hallPanelFrame = 15;
      G.AL = 0;
      G.hallBossDoor.mode = 'opening'; G.hallBossDoor.tick = 0;
      G.hallBossSeq = { mode: 'opening', tick: 0 };
      sfx('door');
      G.shake = 3;
    }
    return;
  }

  if (G.hallBossSeq.mode == 'opening') {
    G.hallBossDoor.tick++;
    G.hallBossDoor.frame = Math.min(16, Math.floor(G.hallBossDoor.tick * step8fps));
    if (G.hallBossDoor.frame >= 16) {
      G.hallBossDoor.frame = 16;
      G.hallBossDoor.mode = 'hold';
      G.hallBossSeq = { mode: 'enter', tick: 0 };
      p.ra = Math.max(4, p.ra | 0);
      p.vx = 2.35;
    }
    return;
  }

  if (G.hallBossSeq.mode == 'enter') {
    p.vx = 2.4; p.f = 1; p.wt += 0.3; p.ra = Math.max(4, (p.ra | 0) + 1); p.x += 2.4; p.y = HALL_FLOOR; p.vy = 0; p.on = 1;
    p.lane = 0; p.targetLane = 0; p.z = getLaneZ(0);
    G.hallCamX = W;
    G.hallBossDoor.frame = 16;
    G.hallArenaReveal = Math.min(1, G.hallArenaReveal + 1 / 24);
    if (p.x >= 2 * W + 14) finishHallBossEntry();
    return;
  }

  // No corredor 3D, a sala ocupa exatamente [W + PLAYER_HALF_W .. 2*W - PLAYER_HALF_W] com hallCamX fixo em W
  G.hallCamX = W;
  const triggerX = 2 * W - 64;
  const rearmX = Math.max(W + PLAYER_HALF_W + 24, triggerX - 42);
  if (G.hallPromptDismissed && p.x <= rearmX) {
    G.hallPromptDismissed = 0;
    G.hallOrbAppearTick = 0;
    if (G.hallBossSeq.mode == 'dismiss') {
      G.orb = null;
      G.hallBossSeq = { mode: 'idle', tick: 0 };
    }
  }
  if (!G.hallPromptDismissed && G.hallBossSeq.mode == 'idle' && p.x >= triggerX) {
    G.hallPromptDismissed = 1;
    G.hallOrbAppearTick = 1;
    G.hallDialog = { active: 0, choice: 0 };
    G.hallBossSeq = { mode: 'appear', tick: 0 };
    p.vx = 0; p.ra = 0; p.dash = 0; p.charge = 0;
    G.orb = { s: 'in', t: 0, x: p.x + 14, y: p.y - 40, fi: 0 };
    return;
  }

  if (p.x <= W + PLAYER_HALF_W + 1 && p.vx < 0) {
    returnToLeaderboard();
    return;
  }
}
