/**
 * LabRoomScene — Sala do Laboratório Interativa 3D 2.0 (UPD-09 & UPD-10).
 * Posicionada antes da Leaderboard Room (Sala do Jogador <-> Laboratório <-> Leaderboard),
 * com as mesmas dimensões da Caixa 3D (512x288 / 2 Ruas) e 5 áreas totalmente interativas:
 *  1. Cápsula de Armaduras (personagem real no tubo de vidro + preview ao vivo + upgrade direto)
 *  2. Área de Criação de Armas (Forja + Fusão Elemental com Overclock)
 *  3. Área de Treino de Habilidades (Livre + 3 Desafios Cronometrados: DPS 15s, Perfect Release 30s, Troca de Rua 20s)
 *  4. Área de Atributos (FOR, AGI, INT, DEX, LUK Nv 1..50 + 4 Presets + Respec)
 *  5. Área de Ornamentação da Sala (miniaturas pixel-art + filtros + atalho IR P/ SALA)
 */

import {
  G, LB_FLOOR, LB_CEILING, LB_LEFT, LB_RIGHT, PLAYER_HALF_W, R, dot, hit, pb,
} from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { ptx } from '../core/PixelFont.js';
import { lpt } from '../core/ViewportManager.js';
import { spr, P, boom, drawX, isPerfectChargeWindow } from '../entities/Player.js';
import { hudPl, drawLaneBadge } from '../ui/CombatHUD.js';
import {
  PROG, ELEMENTS, getPlayerModifiers, recordLabDrillResult,
} from '../systems/ProgressionSystem.js';
import { drawProgressionBadge, openUpgradeShop, drawUpgradeShop } from '../ui/UpgradeShopUI.js';
import { drawBagHudButton, drawBagModal } from '../ui/InventoryBagUI.js';
import { openLabModal, drawLabModal } from '../ui/LabModalsUI.js';
import {
  RushStage, drawRushBoxBase, drawRushPlatformsForLane, drawRushContactShadow,
  drawRushBoxOverlay, drawDoorIn3D, withLogicalPlaneIn3D, withBackWallPlaneIn3D,
  withLogicalOverlay, drawColliderBoxIn3D, drawIndividualShotsIn3D,
  drawIndividualFxAndPartsIn3D, clientEventToBackWallLogical, backWallXToPlayerX,
  getLaneZ, LANE_DEFS, MID_LANE_Z,
} from '../core/RushStage3D.js';

export const LAB_STATIONS = Object.freeze([
  { id: 'armor_capsule',  bx: 74,  w: 44, color: '#38bdf8', pt: 'ARMADURAS',   en: 'ARMOR POD'  },
  { id: 'weapon_forge',   bx: 164, w: 46, color: '#ff8a3d', pt: 'FORJA ARMAS', en: 'WPN FORGE'  },
  { id: 'skill_training', bx: 256, w: 50, color: '#ffe066', pt: 'TREINO DPS',  en: 'SKILL DPS'  },
  { id: 'attributes_hub', bx: 348, w: 46, color: '#58f09c', pt: 'ATRIBUTOS',   en: 'ATTRIBUTES' },
  { id: 'room_decor_hub', bx: 438, w: 44, color: '#e879f9', pt: 'ORNAMENTAR',  en: 'ROOM DECOR' },
]);

const DUMMY_ELEMENTS = ['neutral', 'fire', 'ice', 'volt'];
const LANE_DRILL_SPOTS = [154, 256, 356];

const dummy = {
  x: 256,
  y: LB_FLOOR - 28,
  targetBx: 256,
  lane: 0,
  z: LANE_DEFS[0].z,
  fl: 0,
  elemIdx: 1, // inicia FOGO (fraqueza GELO) para testar Cryo!
  hits: 0,
  totalDmg: 0,
  lastDmg: 0,
  lastCrit: false,
  lastWeak: false,
  lastPerf: false,
  windowFrames: 0,
  dps: 0,
  popups: [], // { x, y, txt, col, t, z }
};

const drill = {
  mode: 'free', // 'free' | 'dps15' | 'perfect' | 'lane'
  active: false,
  framesLeft: 0,
  totalFrames: 0,
  progress: 0,
  goal: 0,
  dmgAccum: 0,
  resultTick: 0,
  resultTitle: '',
  resultSub: '',
  resultCol: '#58f09c',
};

let _enterPlayerRoom = null;
let _enterLeaderboard = null;
let doorCooldown = 0;
let exitBtnRect = null;
let doorLFrame = 0;
let doorRFrame = 0;

export function setLabRoomHooks({ onEnterPlayerRoom, onEnterLeaderboard } = {}) {
  if (typeof onEnterPlayerRoom === 'function') _enterPlayerRoom = onEnterPlayerRoom;
  if (typeof onEnterLeaderboard === 'function') _enterLeaderboard = onEnterLeaderboard;
}

export function getDummyElement() {
  return DUMMY_ELEMENTS[dummy.elemIdx] || 'fire';
}

export function cycleDummyElement() {
  dummy.elemIdx = (dummy.elemIdx + 1) % DUMMY_ELEMENTS.length;
  dummy.hits = 0;
  dummy.totalDmg = 0;
  dummy.windowFrames = 0;
  dummy.dps = 0;
  sfx('cardsw');
  boom(dummy.x, dummy.y, ELEMENTS[getDummyElement()].color, 10, dummy.z);
  return getDummyElement();
}

export function startLabDrill(mode = 'free') {
  drill.mode = mode;
  drill.progress = 0;
  drill.dmgAccum = 0;
  drill.resultTick = 0;
  dummy.hits = 0;
  dummy.totalDmg = 0;
  dummy.windowFrames = 0;
  dummy.dps = 0;
  dummy.targetBx = 256;

  if (mode === 'dps15') {
    drill.active = true;
    drill.totalFrames = 15 * 60;
    drill.framesLeft = 15 * 60;
    drill.goal = 0;
    sfx('oconn');
  } else if (mode === 'perfect') {
    drill.active = true;
    drill.totalFrames = 30 * 60;
    drill.framesLeft = 30 * 60;
    drill.goal = 5;
    sfx('oconn');
  } else if (mode === 'lane') {
    drill.active = true;
    drill.totalFrames = 20 * 60;
    drill.framesLeft = 20 * 60;
    drill.goal = 8;
    dummy.lane = 1;
    dummy.z = getLaneZ(1);
    dummy.targetBx = LANE_DRILL_SPOTS[2];
    sfx('oconn');
  } else {
    drill.active = false;
    drill.framesLeft = 0;
    sfx('mnav', 1.1);
  }
}

function finishLabDrill(success) {
  drill.active = false;
  drill.resultTick = 220;
  if (drill.mode === 'dps15') {
    const finalDps = Number((drill.dmgAccum / 15).toFixed(1));
    const rank = finalDps >= 22 ? 'SSS' : finalDps >= 16 ? 'SS' : finalDps >= 12 ? 'S' : finalDps >= 8 ? 'A' : finalDps >= 4 ? 'B' : 'C';
    const r = recordLabDrillResult('dps15', finalDps);
    drill.resultTitle = `DESAFIO DPS 15S: RANK ${rank} (${finalDps} DPS)`;
    drill.resultSub = r.isRecord
      ? `NOVO RECORDE! +${r.rewardPts} PT ATRIBUTO  +${r.rewardScrap} PEÇAS`
      : `DANO TOTAL: ${drill.dmgAccum.toFixed(1)} • RECORDE: ${PROG.labRecords.bestDps15s} DPS`;
    drill.resultCol = r.isRecord ? '#ffe066' : '#7fe8ff';
    sfx(r.isRecord ? 'win' : 'mok');
  } else if (drill.mode === 'perfect') {
    if (success) {
      const r = recordLabDrillResult('perfect', true);
      drill.resultTitle = 'PERFECT RELEASE DOMINADO (5/5)!';
      drill.resultSub = r.rewardPts > 0
        ? `RECOMPENSA: +${r.rewardPts} PT ATRIBUTO  +${r.rewardScrap} PEÇAS`
        : `CONCLUÍDO! +${r.rewardScrap} PEÇAS DE TREINO`;
      drill.resultCol = '#58f09c';
      sfx('win');
    } else {
      drill.resultTitle = `TEMPO ESGOTADO (${drill.progress}/${drill.goal})`;
      drill.resultSub = 'SEGURE O TIRO ATÉ O BRILHO VERMELHO E SOLTE NA JANELA!';
      drill.resultCol = '#ff6b80';
      sfx('mnav', 0.6);
    }
  } else if (drill.mode === 'lane') {
    if (success) {
      const r = recordLabDrillResult('lane', true);
      drill.resultTitle = 'TROCA DE RUA DOMINADA (8/8)!';
      drill.resultSub = r.rewardPts > 0
        ? `RECOMPENSA: +${r.rewardPts} PT ATRIBUTO  +${r.rewardScrap} PEÇAS`
        : `CONCLUÍDO! +${r.rewardScrap} PEÇAS DE TREINO`;
      drill.resultCol = '#e879f9';
      sfx('win');
    } else {
      drill.resultTitle = `TEMPO ESGOTADO (${drill.progress}/${drill.goal})`;
      drill.resultSub = 'USE [F] OU ↑/↓ + DASH PARA PERSEGUIR O ALVO ENTRE RUA 1 E RUA 2!';
      drill.resultCol = '#ff6b80';
      sfx('mnav', 0.6);
    }
  }
  drill.mode = 'free';
  dummy.targetBx = 256;
}

function buildLabPlatforms() {
  return [
    { x: 96,  y: LB_FLOOR - 56, w: 66, lane: 1 },
    { x: 306, y: LB_FLOOR - 56, w: 66, lane: 1 },
  ];
}

export function enterLabRoom(fromSide = 'left') {
  G.ph = 'lab_room';
  G.FY = LB_FLOOR;
  G.plats = buildLabPlatforms();
  G.S = [];
  G.eb = [];
  G.fires = [];
  G.parts = [];
  G.fxs = [];
  G.orb = null;
  G.tut = null;
  G.rin = 0;
  G.AL = -1;
  G.shopOpen = false;
  G.labModal = null;
  G.bagOpen = false;
  G.buildMode = false;
  doorCooldown = 26;
  // A porta por onde o jogador entrou já inicia aberta (16) e fecha suavemente conforme ele avança
  doorLFrame = fromSide === 'left' ? 16 : 0;
  doorRFrame = fromSide === 'right' ? 16 : 0;
  drill.active = false;
  drill.mode = 'free';
  drill.resultTick = 0;
  AU.music(0);

  const { p } = G;
  p.x = fromSide === 'right' ? LB_RIGHT - PLAYER_HALF_W - 22 : LB_LEFT + PLAYER_HALF_W + 22;
  p.y = LB_FLOOR;
  p.vx = 0;
  p.vy = 0;
  p.on = 1;
  p.f = fromSide === 'right' ? -1 : 1;
  p.lane = 0;
  p.targetLane = 0;
  p.z = getLaneZ(0);
  p.laneTimer = 0;
  p.dash = 0;
  p.charge = 0;
  p.tpt = 152;
  p.vis = 1;
  p.dead = 0;
  // Preserva a progressão de movimento ao atravessar portas
  p.ra = Math.max(4, p.ra | 0);
  G.sc = [];
  for (let i = 0; i < 7; i++) G.sc.push({ x: p.x, y: p.y - 20, px: p.x, py: p.y - 20 });

  dummy.targetBx = 256;
  dummy.x = backWallXToPlayerX(256, 'lab_room');
  dummy.y = LB_FLOOR - 28;
  dummy.fl = 0;
  dummy.popups = [];
}

export function getNearestLabStation() {
  if (G.scene !== 'play' || G.ph !== 'lab_room' || !G.p || G.paused) return null;
  let best = null;
  let bestD = 34;
  for (const st of LAB_STATIONS) {
    const px = backWallXToPlayerX(st.bx, 'lab_room');
    const d = Math.abs(G.p.x - px);
    if (d <= bestD) {
      bestD = d;
      best = st;
    }
  }
  return best;
}

export function activateLabStation(station) {
  const st = typeof station === 'string' ? LAB_STATIONS.find((s) => s.id === station) : station;
  if (!st) return false;
  if (st.id === 'armor_capsule') {
    openUpgradeShop();
    return true;
  }
  if (st.id === 'weapon_forge' || st.id === 'attributes_hub' || st.id === 'room_decor_hub' || st.id === 'skill_training') {
    openLabModal(st.id);
    return true;
  }
  return false;
}

export function labRoomPointer(e) {
  if (G.scene !== 'play' || G.ph !== 'lab_room' || G.paused || G.shopOpen || G.labModal || G.bagOpen) return false;
  if (exitBtnRect && _enterLeaderboard) {
    const lp = lpt(e);
    const lx = ((lp.x - G.CVR.x) * G.W) / Math.max(1, G.CVR.w);
    const ly = ((lp.y - G.CVR.y) * G.H) / Math.max(1, G.CVR.h);
    if (lx >= exitBtnRect.x && lx <= exitBtnRect.x + exitBtnRect.w && ly >= exitBtnRect.y && ly <= exitBtnRect.y + exitBtnRect.h) {
      drill.active = false;
      sfx('door', 1.0, 0.5);
      _enterLeaderboard();
      return true;
    }
  }
  const bw = clientEventToBackWallLogical(e);
  for (const st of LAB_STATIONS) {
    const half = st.w * 0.65;
    if (bw.x >= st.bx - half && bw.x <= st.bx + half && bw.y >= LB_FLOOR - 96 && bw.y <= LB_FLOOR + 6) {
      return activateLabStation(st);
    }
  }
  return false;
}

function getDummyWeakness(elemId) {
  if (elemId === 'fire') return 'ice';
  if (elemId === 'ice') return 'fire';
  if (elemId === 'volt') return 'neutral';
  return null;
}

export function updateLabRoom() {
  const { p, T } = G;
  if (doorCooldown > 0) doorCooldown--;
  if (drill.resultTick > 0) drill.resultTick--;

  // Cronômetro dos desafios de treino
  if (drill.active) {
    drill.framesLeft--;
    if (drill.framesLeft <= 0) {
      finishLabDrill(false);
    }
  }

  // Posição do boneco: no desafio de Troca de Rua ele fixa na rua/posição alvo; nos outros modos acompanha a rua do jogador
  const wantX = backWallXToPlayerX(dummy.targetBx, 'lab_room');
  dummy.x += (wantX - dummy.x) * 0.22;
  dummy.y = LB_FLOOR - 28 + Math.sin(T * 0.06) * 2.5;
  if (!(drill.active && drill.mode === 'lane')) {
    const wantLane = p.targetLane != null ? p.targetLane : 0;
    dummy.lane = wantLane;
  }
  const wantZ = getLaneZ(dummy.lane);
  dummy.z += (wantZ - dummy.z) * 0.16;
  if (dummy.fl > 0) dummy.fl--;

  if (dummy.hits > 0) {
    dummy.windowFrames++;
    const sec = Math.max(0.5, dummy.windowFrames / 60);
    dummy.dps = Number((dummy.totalDmg / sec).toFixed(1));
    if (!drill.active && dummy.windowFrames > 360) {
      dummy.hits = 0;
      dummy.totalDmg = 0;
      dummy.windowFrames = 0;
      dummy.dps = 0;
    }
  }

  for (const pop of dummy.popups) {
    pop.y -= 0.45;
    pop.t++;
  }
  dummy.popups = dummy.popups.filter((pop) => pop.t < 46);

  // Colisão dos tiros do jogador com o Boneco de Treino
  const tb = { x: dummy.x - 14, y: dummy.y - 18, w: 28, h: 36 };
  const mods = getPlayerModifiers();
  const dElem = getDummyElement();
  const weakElem = getDummyWeakness(dElem);

  for (const s of G.S) {
    if (s.life <= 0) continue;
    const sLane = s.lane != null ? s.lane : 0;
    // No desafio de Troca de Rua, exige acertar na mesma rua do boneco!
    if (drill.active && drill.mode === 'lane' && sLane !== dummy.lane) continue;
    const sb = { x: s.x - 4, y: s.y - 4, w: 8, h: 8 };
    if (hit(sb, tb)) {
      s.life = 0;
      const sZ = s.z != null ? s.z : dummy.z;
      const isWeak = !!(weakElem && s.el === weakElem);
      const isCrit = Math.random() < (mods.critChance || 0.04);
      let dmg = s.dmg;
      if (isWeak) dmg *= 1.15 * (mods.elemBonusMult || 1);
      if (isCrit) dmg *= (mods.critMult || 1.35);
      dmg = Number(dmg.toFixed(1));

      dummy.fl = 9;
      dummy.hits++;
      dummy.totalDmg += dmg;
      dummy.lastDmg = dmg;
      dummy.lastCrit = isCrit;
      dummy.lastWeak = isWeak;
      dummy.lastPerf = !!s.perfect;
      if (dummy.windowFrames === 0) dummy.windowFrames = 1;

      let popTxt = `${dmg}${isCrit ? '!' : isWeak ? '*' : ''}`;
      let popCol = isCrit ? '#ffe066' : s.perfect ? '#ff2a2a' : isWeak ? '#6cf0ff' : '#ffffff';

      if (drill.active) {
        if (drill.mode === 'dps15') {
          drill.dmgAccum += dmg;
        } else if (drill.mode === 'perfect') {
          if (s.perfect) {
            drill.progress++;
            popTxt = `PERFECT ${drill.progress}/${drill.goal}!`;
            popCol = '#ff4545';
            sfx('ch2', 1.35);
            if (drill.progress >= drill.goal) finishLabDrill(true);
          } else {
            popTxt = 'SOLTE NO VERMELHO!';
            popCol = '#9ec4e0';
          }
        } else if (drill.mode === 'lane') {
          drill.progress++;
          popTxt = `HIT ${drill.progress}/${drill.goal}!`;
          popCol = '#e879f9';
          if (drill.progress >= drill.goal) {
            finishLabDrill(true);
          } else {
            // Teleporta boneco para a OUTRA rua e outra posição horizontal!
            dummy.lane = 1 - dummy.lane;
            const spots = LANE_DRILL_SPOTS.filter((sp) => sp !== dummy.targetBx);
            dummy.targetBx = spots[Math.floor(Math.random() * spots.length)] || 256;
            boom(dummy.x, dummy.y, LANE_DEFS[dummy.lane].cor, 10, dummy.z);
          }
        }
      }

      dummy.popups.push({ x: dummy.x + (Math.random() - 0.5) * 14, y: dummy.y - 22, txt: popTxt, col: popCol, t: 0, z: sZ });
      sfx('hitv', 1 - s.lv * 0.14);
      boom(s.x, s.y, popCol, 6 + s.lv * 3 + (isCrit ? 5 : 0), sZ);
      G.fxs.push({ x: s.x, y: s.y, t: 0, k: s.lv ? 'h2' : 'h1', z: sZ });
      if (isCrit || s.perfect) P(s.x, s.y, 2.2, 0, 12, 3, popCol, 0, 1, sZ);
    }
  }

  // Animação contínua (8 FPS, 0..16) das portas 2.5D esquerda e direita por proximidade (sem reiniciar!)
  const step8 = 8 / 60;
  const nearLeft = p.x <= LB_LEFT + PLAYER_HALF_W + 74;
  const nearRight = p.x >= LB_RIGHT - PLAYER_HALF_W - 74;
  if (nearLeft) doorLFrame = Math.min(16, doorLFrame + step8);
  else doorLFrame = Math.max(0, doorLFrame - step8);
  if (nearRight) doorRFrame = Math.min(16, doorRFrame + step8);
  else doorRFrame = Math.max(0, doorRFrame - step8);

  // Transições pelas portas laterais 3D (Esquerda -> Quarto/Sala do Jogador, Direita -> Leaderboard Room)
  if (doorCooldown <= 0 && !drill.active && !G.shopOpen && !G.labModal && !G.bagOpen) {
    if (p.x <= LB_LEFT + PLAYER_HALF_W + 2 && p.vx < 0 && _enterPlayerRoom) {
      sfx('door', 1.1, 0.5);
      _enterPlayerRoom('right');
      return;
    }
    if (p.x >= LB_RIGHT - PLAYER_HALF_W - 2 && p.vx > 0 && _enterLeaderboard) {
      sfx('door', 1.0, 0.5);
      _enterLeaderboard();
      return;
    }
  }
}

function drawLabBackWallContent() {
  const { g, W, T } = G;
  const en = CFG.lang === 'en';
  const nearest = getNearestLabStation();
  const mods = getPlayerModifiers();
  const wEl = ELEMENTS[mods.weaponElement] || ELEMENTS.neutral;

  // Parede tecnológica do laboratório
  R('#081526', 0, LB_CEILING, W, LB_FLOOR - LB_CEILING);
  for (let x = 0; x < W; x += 32) {
    R('#0d1f36', x + 1, LB_CEILING + 2, 30, LB_FLOOR - LB_CEILING - 4);
    R('#163152', x + 2, LB_CEILING + 3, 28, 1);
  }
  for (let y = LB_CEILING + 28; y < LB_FLOOR - 8; y += 28) {
    R('#112742', 0, y, W, 1);
  }
  R('#163a5c', 0, LB_CEILING + 6, W, 3);
  R('#52dcff', 18, LB_CEILING + 7, W - 36, 1);
  ptx(en ? 'AIX RESEARCH LABORATORY 2.0' : 'LABORATÓRIO INTERATIVO AIX 2.0', W / 2, LB_CEILING + 13, '#7fe8ff', 1);

  for (const st of LAB_STATIONS) {
    const x0 = (st.bx - st.w / 2) | 0;
    const isNear = nearest && nearest.id === st.id;
    const pulse = (T >> 4) & 1;

    R('#172538', x0 - 3, LB_FLOOR - 8, st.w + 6, 8);
    R(isNear ? st.color : '#3b5778', x0 - 2, LB_FLOOR - 8, st.w + 4, 1);

    if (st.id === 'armor_capsule') {
      // 1. Cápsula de Armaduras 2.0: sprite real do personagem flutuando no tubo + scanner elemental!
      R('#182a42', x0 + 2, LB_FLOOR - 76, st.w - 4, 68);
      R('#092038', x0 + 5, LB_FLOOR - 70, st.w - 10, 56);
      g.fillStyle = isNear ? 'rgba(56, 189, 248, 0.30)' : 'rgba(56, 189, 248, 0.14)';
      g.fillRect(x0 + 6, LB_FLOOR - 68, st.w - 12, 52);
      if (G.CUR && G.CUR.at && G.CUR.at.naturalWidth && G.CUR.fr && G.CUR.fr.idle) {
        const fi = ((T >> 3) % G.CUR.idleN) | 0;
        const bob = Math.sin(T * 0.08) * 1.5;
        spr(G.CUR.fr.idle[fi], st.bx, (LB_FLOOR - 18 + bob) | 0, 0, G.CUR.at, 0.92);
      }
      const scanY = LB_FLOOR - 66 + ((T * 0.9) % 48);
      g.fillStyle = wEl.color;
      g.globalAlpha = 0.62;
      g.fillRect(x0 + 6, scanY | 0, st.w - 12, 2);
      g.globalAlpha = 1;
      R(wEl.color, x0 + 5, LB_FLOOR - 72, st.w - 10, 2);
    } else if (st.id === 'weapon_forge') {
      // 2. Forja & Fusão Elemental 2.0
      R('#261c24', x0 + 2, LB_FLOOR - 56, st.w - 4, 48);
      R('#422a2a', x0 + 4, LB_FLOOR - 54, st.w - 8, 3);
      R('#0c121f', x0 + 5, LB_FLOOR - 48, st.w - 10, 24);
      const beamY = Math.sin(T * 0.12) * 2;
      R('#ff8a3d', st.bx - 12, (LB_FLOOR - 38 + beamY) | 0, 20, 6);
      R(wEl.color, st.bx + 6, (LB_FLOOR - 37 + beamY) | 0, 6, 4);
      R(pulse ? '#ff5522' : '#ff9944', x0 + 6, LB_FLOOR - 18, st.w - 12, 4);
    } else if (st.id === 'skill_training') {
      // 3. Monitor Ao Vivo de DPS & Desafios Cronometrados
      const dEl = ELEMENTS[getDummyElement()] || ELEMENTS.fire;
      R('#182436', x0 - 6, LB_FLOOR - 78, st.w + 12, 46);
      R('#071320', x0 - 4, LB_FLOOR - 76, st.w + 8, 42);
      R(drill.active ? '#ffe066' : dEl.color, x0 - 6, LB_FLOOR - 78, st.w + 12, 1);
      ptx(`DPS ${dummy.dps}`, st.bx, LB_FLOOR - 71, '#ffe066', 1);
      ptx(`HIT ${dummy.lastDmg}`, st.bx, LB_FLOOR - 61, dummy.lastCrit ? '#ffe066' : '#ffffff', 1);
      ptx(`ALVO:${dEl.badge}`, st.bx, LB_FLOOR - 51, dEl.color, 1);
      const recStr = `REC ${(PROG.labRecords && PROG.labRecords.bestDps15s) || 0}`;
      ptx(drill.active ? `DRILL!` : recStr, st.bx, LB_FLOOR - 41, '#58f09c', 1);
    } else if (st.id === 'attributes_hub') {
      // 4. Central de Atributos (5 barras coloridas FOR/AGI/INT/DEX/LUK)
      R('#162836', x0 + 2, LB_FLOOR - 68, st.w - 4, 60);
      R('#071722', x0 + 5, LB_FLOOR - 64, st.w - 10, 34);
      const cols = ['#ff6b57', '#58f09c', '#52dcff', '#ffe066', '#e879f9'];
      const vals = [PROG.attributes.FOR, PROG.attributes.AGI, PROG.attributes.INT, PROG.attributes.DEX, PROG.attributes.LUK];
      for (let i = 0; i < 5; i++) {
        const h = Math.max(4, Math.min(26, 4 + Math.round((vals[i] / 25) * 22)));
        R(cols[i], x0 + 8 + i * 6, LB_FLOOR - 33 - h, 4, h);
      }
      if ((PROG.attrPoints || 0) > 0 && pulse) {
        ptx(`+${PROG.attrPoints}`, st.bx, LB_FLOOR - 24, '#ffe066', 1);
      }
    } else if (st.id === 'room_decor_hub') {
      // 5. Oficina de Ornamentação (blueprint holográfico)
      R('#221636', x0 + 2, LB_FLOOR - 64, st.w - 4, 56);
      R('#0d0a1e', x0 + 5, LB_FLOOR - 60, st.w - 10, 32);
      R('#e879f9', x0 + 8, LB_FLOOR - 52, st.w - 16, 1);
      R('#e879f9', x0 + 8, LB_FLOOR - 38, st.w - 16, 1);
      R('#a855f7', st.bx - 6, LB_FLOOR - 49, 12, 9);
      R('#f5b8ff', st.bx - 3, LB_FLOOR - 46, 6, 3);
    }

    const lbl = en ? st.en : st.pt;
    const tagY = LB_FLOOR - 90;
    R(isNear ? 'rgba(8, 28, 48, 0.95)' : 'rgba(6, 16, 28, 0.78)', st.bx - 28, tagY, 56, 11);
    R(isNear ? st.color : '#2c4a6b', st.bx - 28, tagY, 56, 1);
    ptx(lbl, st.bx, tagY + 2, isNear ? '#ffffff' : st.color, 1);

    if (isNear && !G.shopOpen && !G.labModal && !G.bagOpen) {
      const bob = Math.round(Math.sin(T * 0.14) * 1.5);
      const hint = st.id === 'skill_training'
        ? (en ? 'E: DRILLS' : 'E: DESAFIOS')
        : (G.inputMode === 'touch' ? (en ? 'TAP' : 'TOCAR') : 'E / ↓');
      R('rgba(6, 18, 34, 0.95)', st.bx - 26, tagY - 14 + bob, 52, 12);
      R(st.color, st.bx - 26, tagY - 14 + bob, 52, 1);
      ptx(hint, st.bx, tagY - 11 + bob, '#ffe066', 1);
    }
  }

  R('rgba(6, 18, 34, 0.88)', 6, LB_FLOOR - 112, 58, 14);
  R('#e879f9', 6, LB_FLOOR - 112, 58, 1);
  ptx(en ? '← MY ROOM' : '← QUARTO', 35, LB_FLOOR - 108, '#f5c2ff', 1);

  R('rgba(6, 18, 34, 0.88)', W - 78, LB_FLOOR - 112, 72, 14);
  R('#58f09c', W - 78, LB_FLOOR - 112, 72, 1);
  ptx('LEADERBOARD →', W - 42, LB_FLOOR - 108, '#8affbe', 1);
}

function drawTrainingDummyInLab() {
  const { g, T } = G;
  const x = dummy.x | 0;
  const y = dummy.y | 0;
  const dEl = ELEMENTS[getDummyElement()] || ELEMENTS.fire;
  const laneCol = LANE_DEFS[dummy.lane] ? LANE_DEFS[dummy.lane].cor : dEl.color;
  const col = dummy.fl > 0 ? '#ffffff' : (drill.active && drill.mode === 'lane') ? laneCol : dEl.color;

  R('#1a2a3d', x - 14, LB_FLOOR - 3, 28, 3);
  R(col, x - 9, LB_FLOOR - 4, 18, 1);
  g.globalAlpha = 0.16;
  g.fillStyle = col;
  g.fillRect(x - 10, y + 12, 20, Math.max(0, LB_FLOOR - 4 - (y + 12)));
  g.globalAlpha = 1;

  R('#0b1929', x - 12, y - 16, 24, 30);
  R(col, x - 12, y - 16, 24, 2);
  R(col, x - 12, y + 12, 24, 2);
  R(col, x - 12, y - 16, 2, 30);
  R(col, x + 10, y - 16, 2, 30);
  R(col, x - 5, y - 12, 10, 8);
  R('#0b1929', x - 3, y - 10, 6, 4);
  R(col, x - 5, y - 1, 10, 10);
  R('#ffffff', x - 2, y + 2, 4, 4);
  const tag = (drill.active && drill.mode === 'lane') ? `RUA ${dummy.lane + 1}` : dEl.badge;
  if (T % 28 < 18) ptx(tag, x, y - 25, col, 1);
}

function drawDrillOverlayBanner() {
  const { W } = G;
  if (drill.active) {
    const sec = (drill.framesLeft / 60).toFixed(1);
    const bw = 216, bh = 28, bx = ((W - bw) / 2) | 0, by = 6;
    const col = drill.mode === 'perfect' ? '#ff4545' : drill.mode === 'lane' ? '#e879f9' : '#ffe066';
    R('rgba(6, 15, 30, 0.94)', bx, by, bw, bh);
    R(col, bx, by, bw, 2);
    R(col, bx, by + bh - 2, bw, 2);
    if (drill.mode === 'dps15') {
      const curDps = (drill.dmgAccum / Math.max(0.5, (drill.totalFrames - drill.framesLeft) / 60)).toFixed(1);
      ptx(`DESAFIO DPS 15S  •  ${sec}s`, bx + bw / 2, by + 5, '#ffe066', 1);
      ptx(`DPS: ${curDps}   DANO: ${drill.dmgAccum.toFixed(1)}`, bx + bw / 2, by + 16, '#ffffff', 1);
    } else if (drill.mode === 'perfect') {
      ptx(`PERFECT RELEASE  •  ${sec}s`, bx + bw / 2, by + 5, '#ff4545', 1);
      ptx(`ACERTOS VERMELHOS: ${drill.progress}/${drill.goal}`, bx + bw / 2, by + 16, '#ffffff', 1);
    } else if (drill.mode === 'lane') {
      ptx(`TROCA DE RUA  •  ${sec}s`, bx + bw / 2, by + 5, '#e879f9', 1);
      ptx(`ALVO NA RUA ${dummy.lane + 1}  •  HITS: ${drill.progress}/${drill.goal}`, bx + bw / 2, by + 16, '#ffffff', 1);
    }
    const barW = bw - 8;
    const fill = Math.max(0, Math.round(barW * (drill.framesLeft / Math.max(1, drill.totalFrames))));
    R('#0b1626', bx + 4, by + bh - 5, barW, 2);
    if (fill > 0) R(col, bx + 4, by + bh - 5, fill, 2);
  } else if (drill.resultTick > 0) {
    const bw = 274, bh = 30, bx = ((W - bw) / 2) | 0, by = 6;
    R('rgba(6, 16, 32, 0.95)', bx, by, bw, bh);
    R(drill.resultCol, bx, by, bw, 2);
    R(drill.resultCol, bx, by + bh - 2, bw, 2);
    ptx(drill.resultTitle, bx + bw / 2, by + 5, drill.resultCol, 1);
    ptx(drill.resultSub, bx + bw / 2, by + 17, '#ffffff', 1);
  }
}

export function drawLabRoom() {
  const { g, p, T } = G;
  const LB_DOOR_COMMON = AssetLoader.getImage('doorCommon');
  const activeLane = p && p.targetLane != null ? p.targetLane : 0;
  const pz = p && p.z != null ? p.z : getLaneZ(activeLane);
  const pInBack = pz > MID_LANE_Z;
  const dInBack = dummy.z > MID_LANE_Z;
  const mods = getPlayerModifiers();

  const drawPlayerEntity = () => {
    drawX();
    if (p.charge >= mods.charge1 && !p.dead) {
      const perf = isPerfectChargeWindow(p.charge, mods.charge2, mods.perfectWindowBonus);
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

  // 1. Caixa 3D + 2 Ruas
  drawRushBoxBase(g, { theme: 'leaderboard', bgImage: null, activeLane, showLanes: true });

  // 2. Parede traseira 3D do Laboratório 2.0 com as 5 estações fixas
  withBackWallPlaneIn3D(g, drawLabBackWallContent);

  // 3. Portas 2.5D laterais animadas (Esquerda: Quarto do Jogador, Direita: Leaderboard Room)
  const LB_DOOR_25D = AssetLoader.getImage('doorBossPurple');
  drawDoorIn3D(g, LB_DOOR_25D, Math.round(doorLFrame), 'left', LANE_DEFS[0].z, LB_FLOOR);
  drawDoorIn3D(g, LB_DOOR_25D, Math.round(doorRFrame), 'right', LANE_DEFS[0].z, LB_FLOOR);

  // 4. RUA 2 (Fundo)
  drawRushPlatformsForLane(g, G.plats, 1, activeLane);
  if (dInBack) withLogicalPlaneIn3D(g, dummy.x, dummy.y, dummy.z, drawTrainingDummyInLab);
  if (pInBack) {
    if (p.vis && !p.dead) drawRushContactShadow(g, p.x, p.y, pz, 1, 22);
    withLogicalPlaneIn3D(g, p.x, p.y, pz, drawPlayerEntity);
  }
  drawIndividualShotsIn3D(g, spr, dot, 1, 0);

  // 5. RUA 1 (Frente)
  drawRushPlatformsForLane(g, G.plats, 0, activeLane);
  if (!dInBack) withLogicalPlaneIn3D(g, dummy.x, dummy.y, dummy.z, drawTrainingDummyInLab);
  if (!pInBack) {
    if (p.vis && !p.dead) drawRushContactShadow(g, p.x, p.y, pz, 0, 22);
    withLogicalPlaneIn3D(g, p.x, p.y, pz, drawPlayerEntity);
  }
  drawIndividualShotsIn3D(g, spr, dot, 0, 0);
  drawIndividualFxAndPartsIn3D(g, spr, dot, pz, 0);

  for (const pop of dummy.popups) {
    withLogicalPlaneIn3D(g, pop.x, pop.y, pop.z, () => {
      g.globalAlpha = Math.max(0, 1 - pop.t / 46);
      ptx(pop.txt, pop.x, pop.y, pop.col, 1);
      g.globalAlpha = 1;
    });
  }

  if (RushStage.showGuides) {
    drawColliderBoxIn3D(g, pb(), pz, '#58f09c', 'PLAYER');
    drawColliderBoxIn3D(g, { x: dummy.x - 14, y: dummy.y - 18, w: 28, h: 36 }, dummy.z, '#ffe066', `DUMMY R${dummy.lane + 1}`);
    for (const q of G.plats) {
      const ql = q.lane != null ? q.lane : 0;
      drawColliderBoxIn3D(g, { x: q.x, y: q.y, w: q.w, h: 8 }, getLaneZ(ql), '#e879f9', `PLAT R${ql + 1}`);
    }
  }

  drawRushBoxOverlay(g, activeLane);

  // 6. HUD + Botão Voltar à Leaderboard + Banner de Desafio + Bolsa + Modais das Estações
  withLogicalOverlay(g, () => {
    hudPl(4, 4, p.dh, p.charge);
    drawLaneBadge(4, 83);
    drawProgressionBadge();
    drawBagHudButton();
    const en = CFG.lang === 'en';
    const exW = 92, exH = 16, exX = G.W - exW - 6, exY = 52;
    exitBtnRect = { x: exX - 2, y: exY - 2, w: exW + 4, h: exH + 4 };
    R('rgba(7, 22, 38, 0.92)', exX, exY, exW, exH);
    R('#58f09c', exX, exY, exW, 1);
    R('#58f09c', exX, exY + exH - 1, exW, 1);
    R('#58f09c', exX, exY, 1, exH);
    R('#58f09c', exX + exW - 1, exY, 1, exH);
    ptx(en ? '← LEADERBOARD' : '← LEADERBOARD', exX + exW / 2, exY + 5, '#8affbe', 1);
    drawDrillOverlayBanner();
    drawUpgradeShop();
    drawLabModal();
    drawBagModal();
  });
  g.restore();
}
