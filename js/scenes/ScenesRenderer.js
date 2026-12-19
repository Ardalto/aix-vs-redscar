/**
 * ScenesRenderer — pré-renderização e desenho de cenários, portas, Leaderboard,
 * corredor contíguo (0 -> W -> 2W), diálogo de Orbby, partículas e efeitos.
 */

import {
  G, LB_FLOOR, LB_RIGHT, HALL_FLOOR, PLAYER_HALF_W, DW, bossFloorY, bossDoorFloorY, R, dot, pb,
} from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { tr } from '../core/ConfigManager.js';
import { ptw, ptx } from '../core/PixelFont.js';
import { spr, drawX, withPlayer2 } from '../entities/Player.js';
import { hudPl, drawLaneBadge, drawP2CompactHUD } from '../ui/CombatHUD.js';
import { drawLeaderboardHolograms } from '../systems/LeaderboardSystem.js';
import { drawUpgradeTerminal, drawProgressionBadge, drawUpgradeShop, TERMINAL_X } from '../ui/UpgradeShopUI.js';
import { drawLabModal } from '../ui/LabModalsUI.js';
import { drawBagHudButton, drawBagModal } from '../ui/InventoryBagUI.js';
import {
  RushStage, drawRushBoxBase, drawRushContactShadow, drawRushBoxOverlay, drawDoorIn3D,
  withLogicalPlaneIn3D, withBackWallPlaneIn3D, withLogicalOverlay,
  drawColliderBoxIn3D, drawIndividualShotsIn3D, drawIndividualFxAndPartsIn3D,
  backWallXToPlayerX, getLaneZ, LANE_DEFS,
} from '../core/RushStage3D.js';

const mkC = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

export const bg = mkC(398, 224);
export const bgFx = document.createElement('canvas');
const DR = mkC(46, 96);
let CF, CM, CN, CLX = [], LT = [];

function floorP(r, pt, P) {
  const yb = G.FY - 4, yf = G.FY + 10, vx = (G.W / 2) | 0;
  for (let y = yb; y < yf; y++) {
    const t = (y - yb) / (yf - yb);
    r(t < 0.25 ? P.s0 : t < 0.5 ? P.s1 : t < 0.75 ? P.s2 : P.s3, 0, y, G.W, 1);
  }
  r(P.back, 0, yb, G.W, 1);
  for (const yy of [G.FY - 1, G.FY + 3, G.FY + 8]) r(P.seam, 0, yy, G.W, 1);
  for (let xb = 0; xb < G.W + 32; xb += 32) {
    const xf = vx + (xb - vx) * 1.25;
    for (let y = yb; y < yf; y++) {
      const t = (y - yb) / (yf - yb);
      pt(P.seam, Math.round(xb + (xf - xb) * t), y);
    }
  }
  r(P.edge, 0, yf, G.W, 1);
  r(P.edge2, 0, yf + 1, G.W, 1);
  r(P.f0, 0, yf + 2, G.W, 2);
  r(P.f1, 0, yf + 4, G.W, G.H - yf - 4);
}

function plainFloor(c, y0, y1, w, base, seam, hi) {
  c.fillStyle = base; c.fillRect(0, y0, w, y1 - y0);
  for (let y = y0; y < y1; y += 40) { c.fillStyle = seam; c.fillRect(0, y, w, 1); c.fillStyle = hi; c.fillRect(0, y + 1, w, 1); }
  for (let x = 0; x < w; x += 48) { c.fillStyle = seam; c.fillRect(x, y0, 1, y1 - y0); c.fillStyle = hi; c.fillRect(x + 1, y0, 1, y1 - y0); }
}

function stretchV(src, newH) {
  const oh = src.height, dy = G.FY - 176, c = mkC(src.width, newH), q = c.getContext('2d'), w = src.width, cut = 100;
  q.imageSmoothingEnabled = false;
  q.drawImage(src, 0, 0, w, cut, 0, 0, w, cut);
  let y = cut, rem = dy;
  while (rem > 0) {
    const h = Math.min(rem, 60);
    q.drawImage(src, 0, cut - h, w, h, 0, y, w, h);
    y += h; rem -= h;
  }
  q.drawImage(src, 0, cut, w, oh - cut, 0, cut + dy, w, oh - cut);
  let yb = oh + dy;
  if (yb < newH) {
    const t = Math.min(26, newH - yb);
    q.drawImage(src, 0, 190, w, t, 0, yb, w, t);
    yb += t;
  }
  if (yb < newH) plainFloor(q, yb, newH, w, '#2a3b4d', '#22313f', '#3a5266');
  return c;
}

export function buildBoss() {
  bg.width = G.W; bg.height = G.H;
  const c = bg.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#071323';
  c.fillRect(0, 0, G.W, G.H);

  const BOSS_BG_A = AssetLoader.getImage('bossArenaA');
  const BOSS_BG_B = AssetLoader.getImage('bossArenaB');
  const ROOM = AssetLoader.getImage('roomLegacy');
  const chosen = G.bossBgIndex ? BOSS_BG_B : BOSS_BG_A;
  if (chosen && chosen.complete && chosen.naturalWidth) {
    c.drawImage(chosen, 0, 0, G.W, G.H);
  } else if (ROOM && ROOM.naturalWidth) {
    const ox = Math.floor((G.W - 512) / 2);
    const SR = (sx, sy, w, h, dx, dy) => c.drawImage(ROOM, sx, sy, w, h, dx + ox, dy, w, h);
    SR(0, 1440, 512, 288, 0, 0);
    SR(0, 1080, 512, 72, 0, 216);
    SR(0, 576, 512, 17, 0, 0);
    SR(0, 593, 46, 87, 0, 17);
    SR(466, 593, 46, 87, 466, 17);
  }
  bgFx.width = G.W; bgFx.height = G.H;
  bgFx.getContext('2d').clearRect(0, 0, G.W, G.H);
}

export function buildCorr() {
  const FYs = G.FY, Hs = G.H;
  G.FY = 176; G.H = 224;
  CF = mkC(Math.ceil(G.W * 1.5), G.H);
  CM = mkC(Math.ceil(G.W * 1.75), G.H);
  CN = mkC(G.W, G.H);
  CLX = [(G.W * 0.19) | 0, (G.W / 2) | 0, (G.W * 0.75) | 0];
  const rc = (c) => {
    const x = c.getContext('2d');
    return [(k, a, b, w, h) => { x.fillStyle = k; x.fillRect(a, b, w, h); }, x];
  };
  {
    const [r] = rc(CF);
    r('#0b1420', 0, 0, CF.width, G.H);
    for (let y = 24; y < 170; y += 3) for (let x = (y / 3) % 2; x < CF.width; x += 2) if ((x * 7 + y * 13) % 11 == 0) r('#0e1a28', x, y, 1, 1);
    for (let x = 10; x < CF.width; x += 48) {
      r('#0a111b', x, 20, 30, 150); r('#0d1a29', x + 1, 21, 28, 1);
      for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) {
        const lit = (x * 3 + j * 5 + i * 11) % 7 < 3;
        r(lit ? '#1f5a7a' : '#0e1b2a', x + 4 + i * 9, 28 + j * 26, 6, 12);
        if (lit) r('#4aa8cc', x + 4 + i * 9, 28 + j * 26, 6, 1);
      }
    }
    for (let y = 110; y < 176; y++) for (let x = 0; x < CF.width; x++) if (((x + y) & 1) && (y - 110) * 3 > (x * 5) % 64) r('#122436', x, y, 1, 1);
  }
  {
    const [r] = rc(CM);
    for (let x = 0; x < CM.width; x += 64) {
      r('#13202e', x + 8, 16, 16, 160); r('#2a4258', x + 8, 16, 2, 160); r('#0a121b', x + 22, 16, 2, 160);
      for (let y = 30; y < 170; y += 24) { r('#0a121b', x + 8, y, 16, 1); r('#35546e', x + 8, y + 1, 16, 1); }
      r('#0a121b', x + 6, 170, 20, 6); r('#2a4258', x + 6, 170, 20, 1);
    }
    r('#16293a', 0, 44, CM.width, 10); r('#35546e', 0, 44, CM.width, 1); r('#0a121b', 0, 53, CM.width, 2);
    for (let x = 20; x < CM.width; x += 64) { r('#0a121b', x, 42, 3, 14); r('#4f7392', x, 42, 1, 14); }
    r('#16293a', 0, 128, CM.width, 8); r('#35546e', 0, 128, CM.width, 1); r('#0a121b', 0, 135, CM.width, 2);
  }
  {
    const [r] = rc(CN);
    r('#3a4d63', 0, 0, G.W, 16);
    for (let x = 0; x < G.W; x += 32) {
      r('#7b92ab', x + 1, 1, 30, 1); r('#566d85', x + 1, 2, 30, 9); r('#40546c', x + 1, 11, 30, 3); r('#242f3d', x, 0, 1, 16);
      for (const dx of [3, 27]) { r('#242f3d', x + dx, 4, 2, 2); r('#a9bdd2', x + dx, 4, 1, 1); }
    }
    r('#0f1823', 0, 16, G.W, 3); r('#142230', 0, 19, G.W, 2);
    for (const lx of CLX) { r('#242f3d', lx - 10, 16, 20, 3); r('#dff6ff', lx - 8, 19, 16, 2); r('#8fd0ee', lx - 8, 21, 16, 1); }
    floorP(r, (k, a, b) => r(k, a, b, 1, 1), {
      s0: '#3f566d', s1: '#4b6580', s2: '#587794', s3: '#6a8cab',
      back: '#2a3b4d', seam: '#35495f', edge: '#c4d4e6', edge2: '#8fa7c1', f0: '#5d7691', f1: '#34495f',
    });
    for (let x = 0; x < G.W; x += 40) { r('#22313f', x, G.FY + 14, 1, G.H); r('#41607a', x + 3, G.FY + 18, 34, 2); }
    for (let x = 8; x < G.W - 56; x += 32) { r('#0a2a3a', x, G.FY + 26, 20, 5); r('#37d0ff', x + 1, G.FY + 27, 18, 3); r('#c8f6ff', x + 1, G.FY + 27, 18, 1); }
    for (let x = 60; x < G.W - 66; x += 44) for (let k = 0; k < 5; k++) { r('#e8c040', x + k * 2, G.FY + 34 + k, 2, 1); r('#e8c040', x + k * 2, G.FY + 42 - k, 2, 1); }
    r('#0f1823', G.DOORX - 6, 80, 6, 96); r('#4b5873', G.DOORX - 6, 80, 1, 96); r('#0a0f16', G.DOORX - 1, 80, 1, 96);
    for (let y = 80; y < 176; y += 8) { r('#e8c040', G.DOORX - 5, y, 4, 4); r('#1a1a22', G.DOORX - 5, y + 4, 4, 4); }
    r('#1d2735', G.DOORX - 6, 16, 52, 64); r('#2c3a4e', G.DOORX - 6, 16, 52, 2); r('#4b5873', G.DOORX - 6, 16, 1, 64); r('#0a0f16', G.DOORX - 6, 78, 52, 2);
    for (let y = 24; y < 76; y += 14) {
      r('#2a3446', G.DOORX + 2, y, 42, 10); r('#3a4a62', G.DOORX + 2, y, 42, 1); r('#151c28', G.DOORX + 2, y + 9, 42, 1);
      for (const dx of [4, 40]) { r('#0f1620', G.DOORX + dx, y + 3, 3, 3); r('#8997b0', G.DOORX + dx, y + 3, 1, 1); }
    }
    for (let x = G.DOORX - 6; x < G.DOORX + 46; x += 8) r((x >> 3) & 1 ? '#e8c040' : '#1a1a22', x, 74, 4, 4);
  }
  {
    const ROOM = AssetLoader.getImage('roomLegacy');
    const q = DR.getContext('2d');
    q.clearRect(0, 0, 46, 96);
    q.imageSmoothingEnabled = false;
    if (ROOM && ROOM.naturalWidth) {
      q.drawImage(ROOM, 0, 593, 46, 9, 0, 0, 46, 9);
      q.drawImage(ROOM, 0, 593, 46, 87, 0, 9, 46, 87);
    } else {
      q.fillStyle = '#1a2230'; q.fillRect(0, 0, 46, 96);
    }
  }
  {
    const [r] = rc(CN);
    for (let yy = G.FY + 48; yy < G.H - 4; yy += 26) {
      for (let x = 0; x < G.W; x += 40) {
        r('#41607a', x + 3, yy + 4, 34, 2); r('#22313f', x, yy, 1, 26);
        r('#2a3b4d', x + 3, yy + 10, 34, 10); r('#41607a', x + 3, yy + 10, 34, 1);
      }
    }
  }
  G.FY = FYs; G.H = Hs;
  CF = stretchV(CF, G.H); CM = stretchV(CM, G.H); CN = stretchV(CN, G.H);
}

export function buildScenes() {
  const ROOM = AssetLoader.getImage('roomLegacy');
  const BOSS_BG_A = AssetLoader.getImage('bossArenaA');
  const BOSS_BG_B = AssetLoader.getImage('bossArenaB');
  const key =
    G.W + 'x' + G.H + '/' + G.bossBgIndex + '/' +
    (ROOM.naturalWidth ? 1 : 0) + '/' +
    (BOSS_BG_A.naturalWidth ? 1 : 0) + '/' +
    (BOSS_BG_B.naturalWidth ? 1 : 0);
  if (key === G.SCN_KEY) return;
  G.SCN_KEY = key;
  G.DOORX = G.W - DW;
  const fy = G.FY;
  G.FY = bossFloorY();
  buildBoss();
  G.FY = LB_FLOOR;
  buildCorr();
  G.FY = fy;
  LT = [];
}

function lightState(i) {
  if (G.dth && G.dth.w == 'p') return 0;
  if (G.AL >= 0 && G.AL < 200) return Math.sin((Math.PI * (G.AL % 48)) / 48) > 0.35 ? 2 : 1;
  if (G.ph != 'boss' || G.v.s == 'intro') return 0;
  if (G.v.dead) return G.T % 16 < 8 ? 2 : 0;
  const per = G.v.rage ? 22 : 56;
  return (G.T + i * 13) % per < per * 0.62 ? (G.v.rage && (G.T >> 2) % 2 ? 2 : 1) : 0;
}

export function drawLights() {
  for (let i = 0; i < LT.length; i++) {
    const [x, y] = LT[i], s = lightState(i);
    if (s == 0) { R('#3a1010', x, y, 2, 3); continue; }
    G.g.globalAlpha = s == 2 ? 0.2 : 0.12;
    G.g.fillStyle = '#ff3020'; G.g.fillRect(x - 7, y - 5, 16, 13);
    G.g.globalAlpha = s == 2 ? 0.38 : 0.24; G.g.fillRect(x - 4, y - 3, 10, 9);
    G.g.globalAlpha = 1;
    R(s == 2 ? '#fff0e0' : '#ff5a3c', x, y, 2, 3);
    R('#ffd0b0', x, y, 1, 1);
  }
}

export function drawParts() {
  const { g } = G;
  for (const q of G.parts) {
    g.globalAlpha = Math.min(1, (q.l / q.m) * 1.5);
    g.fillStyle = q.c;
    if (q.ring) {
      for (let a = 0; a < 6.28; a += 0.2) g.fillRect((q.x + Math.cos(a) * q.r) | 0, (q.y + Math.sin(a) * q.r) | 0, 2, 2);
    } else {
      dot(q.x, q.y, Math.max(1, (q.r * q.l) / q.m));
    }
  }
  g.globalAlpha = 1;
}

export function drawShots() {
  const { g, T, FR } = G;
  if (!FR) return;
  for (const s of G.S) {
    if (s.lv == 2) {
      g.save();
      g.globalAlpha = s.perfect ? 0.55 : 0.38;
      g.fillStyle = s.perfect && (T % 4 < 2) ? '#ffffff' : '#ff2a2a';
      dot(s.x, s.y, s.perfect ? 11 : 9);
      g.restore();
    }
    const L = [FR.s0, FR.s1, FR.s2][s.lv];
    const a = s.age | 0;
    const i = s.lv ? (a < 8 ? a >> 1 : 4 + ((a >> 1) & 3)) : (a >> 2) % 3;
    spr(L[Math.min(i, L.length - 1)], s.x, s.y, s.vx < 0);
  }
  for (const q of G.fxs) {
    spr(FR[q.k || 'h2'][Math.min(2, q.t >> 2)], q.x, q.y, 0);
  }
}

export function shadow(x, y, w) {
  const k = Math.max(0.35, 1 - Math.max(0, G.FY - y) / 110);
  const ww = (w * k) | 0;
  G.g.fillStyle = 'rgba(8,4,20,.38)';
  G.g.fillRect((x - ww / 2) | 0, G.FY + 1, ww, 1);
  G.g.fillRect((x - ww / 2 + 2) | 0, G.FY, ww - 4, 1);
  G.g.fillRect((x - ww / 2 + 2) | 0, G.FY + 2, ww - 4, 1);
}

export function drawLBDoorAt(img, frame, edge, side, floor) {
  if (!img || !img.naturalWidth) return;
  const LB_DOOR_BOSS = AssetLoader.getImage('doorBossPurple');
  const fw = 72, fh = 110;
  const isBoss = img === LB_DOOR_BOSS;
  const frames = (img.naturalWidth / fw) | 0;
  const fi = Math.max(0, Math.min(frames - 1, frame | 0));
  // Alinhamento pelos pixels visíveis, preservando a correção aprovada das margens alpha.
  const left = isBoss ? 4 : 28;
  const right = isBoss ? 68 : 47;
  const bottom = isBoss ? 106 : 105;
  const x = side == 'right' ? edge - right : edge - left;
  const y = (floor == null ? LB_FLOOR : floor) - 1 - (bottom - 1);
  G.g.drawImage(img, fi * fw, 0, fw, fh, x, y, fw, fh);
}

export function drawLBDoor(img, frame, side) {
  drawLBDoorAt(img, frame, side == 'right' ? G.W : 0, side, LB_FLOOR);
}

export function drawCorr() {
  const { g, p, orb, lbEntry, lbBoss, FR } = G;
  const LBROOM = AssetLoader.getImage('leaderboardRoom');
  const LB_DOOR_COMMON = AssetLoader.getImage('doorCommon');
  const LB_DOOR_BOSS = AssetLoader.getImage('doorBossPurple');
  const activeLane = p && p.targetLane != null ? p.targetLane : 0;
  const pz = p && p.z != null ? p.z : getLaneZ(activeLane);

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);

  // 1. Caixa 3D + 2 Ruas com o fundo oficial da Leaderboard Room na parede traseira
  drawRushBoxBase(g, { theme: 'leaderboard', bgImage: LBROOM, activeLane, showLanes: true });

  // 2. Hologramas oficiais (Pódio TOP 3 + Placar com Ligas/Rank Mundial) e Terminal do Laboratório 2.0
  //    FIXADOS diretamente na parede traseira 3D da sala (acompanham a câmera sem flutuar!)
  withBackWallPlaneIn3D(g, () => {
    drawLeaderboardHolograms();
    drawUpgradeTerminal();
  });

  // 3. Portas 2.5D (17 frames) coladas nas paredes laterais da Leaderboard Room
  drawDoorIn3D(g, LB_DOOR_BOSS, lbEntry.active ? lbEntry.frame : 0, 'left', LANE_DEFS[0].z, LB_FLOOR);
  drawDoorIn3D(g, LB_DOOR_BOSS, lbBoss.frame, 'right', LANE_DEFS[0].z, LB_FLOOR);

  if (p.vis && !p.dead) drawRushContactShadow(g, p.x, p.y, pz, activeLane, 22);
  withLogicalPlaneIn3D(g, p.x, p.y, pz, () => {
    drawX();
  });
  if (G.mp && G.mp.active && G.p2 && G.p2.vis && !G.p2.dead) {
    const p2z = G.p2.z != null ? G.p2.z : getLaneZ(G.p2.targetLane || 0);
    drawRushContactShadow(g, G.p2.x, G.p2.y, p2z, G.p2.targetLane || 0, 22);
    withLogicalPlaneIn3D(g, G.p2.x, G.p2.y, p2z, () => {
      withPlayer2(() => drawX());
    });
  }
  drawIndividualShotsIn3D(g, spr, dot, null, 0);
  drawIndividualFxAndPartsIn3D(g, spr, dot, pz, 0);

  if (orb && FR && FR.ob) {
    withLogicalPlaneIn3D(g, orb.x, orb.y, pz, () => {
      const fi = Math.max(0, Math.min(34, orb.fi | 0));
      spr(FR.ob[fi], orb.x | 0, orb.y | 0, 0);
    });
  }

  if (RushStage.showGuides) {
    drawColliderBoxIn3D(g, pb(), pz, '#58f09c', 'PLAYER');
    const termPx = backWallXToPlayerX(TERMINAL_X, 'corr');
    drawColliderBoxIn3D(g, { x: termPx - 30, y: LB_FLOOR - 48, w: 60, h: 48 }, LANE_DEFS[0].z, '#fde047', 'OFICINA');
    drawColliderBoxIn3D(g, { x: LB_RIGHT - 42, y: LB_FLOOR - 92, w: 26, h: 92 }, LANE_DEFS[0].z, '#c084fc', 'PORTA');
  }

  drawRushBoxOverlay(g, activeLane);

  // 4. HUD, Badge de Rua, Botão da Bolsa e Modais
  withLogicalOverlay(g, () => {
    hudPl(4, 4, p.dh, p.charge);
    drawLaneBadge(4, 83);
    drawP2CompactHUD(4, G.H - 34);
    drawProgressionBadge();
    drawBagHudButton();
    drawUpgradeShop();
    drawLabModal();
    drawBagModal();
  });
  g.restore();
}

export function drawHallDialog() {
  const { g, W, H, orb, p, hallCamX, hallDialog } = G;
  const sxRaw = orb ? orb.x - hallCamX : p.x - hallCamX;
  const syRaw = orb ? orb.y : HALL_FLOOR - 40;
  const bw = Math.min(252, W - 24), bh = 88, rightInset = 8, bx = W - bw - rightInset;
  const by = Math.max(8, Math.min(54, syRaw - bh - 34));
  const radius = 10, tailHalf = 9;
  const tx = Math.max(bx + 22, Math.min(bx + bw - 22, sxRaw));
  const tipX = Math.max(4, Math.min(W - 4, sxRaw));
  const tipY = Math.max(by + bh + 6, Math.min(H - 5, syRaw - 8));

  g.beginPath();
  g.moveTo(bx + radius, by);
  g.lineTo(bx + bw - radius, by);
  g.quadraticCurveTo(bx + bw, by, bx + bw, by + radius);
  g.lineTo(bx + bw, by + bh - radius);
  g.quadraticCurveTo(bx + bw, by + bh, bx + bw - radius, by + bh);
  g.lineTo(tx + tailHalf, by + bh);
  g.lineTo(tipX, tipY);
  g.lineTo(tx - tailHalf, by + bh);
  g.lineTo(bx + radius, by + bh);
  g.quadraticCurveTo(bx, by + bh, bx, by + bh - radius);
  g.lineTo(bx, by + radius);
  g.quadraticCurveTo(bx, by, bx + radius, by);
  g.closePath();
  g.fillStyle = '#ffffff'; g.fill();
  g.strokeStyle = '#111111'; g.lineWidth = 2; g.stroke();

  ptx('ORBBY', bx + bw / 2, by + 12, '#111111', 1);
  ptx('VOCE QUER MESMO PROSSEGUIR', bx + bw / 2, by + 29, '#111111', 1);
  ptx('PARA A BATALHA AGORA?', bx + bw / 2, by + 42, '#111111', 1);

  const labelConfirm = tr('confirm'), labelCancel = tr('cancel');
  const bw1 = Math.ceil(ptw(labelConfirm, 1)) + 14;
  const bw2 = Math.ceil(ptw(labelCancel, 1)) + 14;
  const gap = 12, bhBtn = 20, yBtn = by + 59, total = bw1 + bw2 + gap;
  const x1 = bx + (bw - total) / 2, x2 = x1 + bw1 + gap;
  const button = (x, w, label, kind, selected) => {
    const confirm = kind === 'confirm';
    g.fillStyle = selected ? '#0d2a48' : '#07162a';
    g.fillRect(x, yBtn, w, bhBtn);
    g.lineWidth = 2;
    g.strokeStyle = confirm ? '#58e08a' : '#e06a6a';
    g.strokeRect(x + 1, yBtn + 1, w - 2, bhBtn - 2);
    ptx(label, x + w / 2, yBtn + 7, confirm ? '#d4ffe2' : '#ffd4d4', 1);
  };
  button(x1, bw1, labelConfirm, 'confirm', hallDialog.choice === 0);
  button(x2, bw2, labelCancel, 'cancel', hallDialog.choice === 1);

  // Salva as áreas clicáveis/tocáveis exatas dos botões (com margem generosa e sem sobreposição)
  hallDialog.rects = {
    confirm: { x: x1 - 5, y: yBtn - 6, w: bw1 + 10, h: bhBtn + 12 },
    cancel:  { x: x2 - 5, y: yBtn - 6, w: bw2 + 10, h: bhBtn + 12 },
    box:     { x: bx, y: by, w: bw, h: bh },
  };
}

export function drawHall() {
  const { g, W, H, p, orb, ph, lbBoss, hallCamX, hallPanelFrame, hallLeftDoor, hallBossDoor, hallDialog, FR } = G;
  const LBROOM = AssetLoader.getImage('leaderboardRoom');
  const HALL_BG = AssetLoader.getImage('corridorBg');
  const ACCESS_PANEL = AssetLoader.getImage('accessPanel');
  const LB_DOOR_BOSS = AssetLoader.getImage('doorBossPurple');

  const scripted = G.hallEntryWalk || G.hallBossSeq.mode == 'enter';
  const activeLane = scripted ? 0 : (p && p.targetLane != null ? p.targetLane : 0);
  const laneZ = scripted ? LANE_DEFS[0].z : (p && p.z != null ? p.z : getLaneZ(activeLane));
  const inLB = hallCamX < W * 0.5;
  const localPx = p.x - hallCamX;
  const localOrbX = orb ? orb.x - hallCamX : 0;

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);

  // Caixa 3D do Corredor com o cenário oficial na parede traseira
  drawRushBoxBase(g, {
    theme: inLB ? 'leaderboard' : 'corridor',
    bgImage: inLB ? LBROOM : HALL_BG,
    activeLane,
    showLanes: true,
    scrollU: 0,
  });

  // Durante a saída inicial da Leaderboard, mantém os painéis fixos na parede traseira
  if (inLB) {
    withBackWallPlaneIn3D(g, () => {
      drawLeaderboardHolograms();
      drawUpgradeTerminal();
    });
  }

  // Painel de acesso (16 quadros) + indicador [!]/<< FIXADOS na parede traseira direita do corredor 3D
  if (!inLB && ACCESS_PANEL && ACCESS_PANEL.complete && ACCESS_PANEL.naturalWidth) {
    withBackWallPlaneIn3D(g, () => {
      const px = W - 26;
      const py = HALL_FLOOR - 66;
      const fi = Math.max(0, Math.min(15, hallPanelFrame | 0));
      g.drawImage(ACCESS_PANEL, fi * 17, 0, 17, 56, px, py, 17, 56);
      if (ph == 'hall' && !G.hallEntryWalk && !hallDialog.active && G.hallBossSeq.mode == 'idle') {
        const bob = ((G.T >> 4) & 1) ? -2 : 0;
        if (!G.hallPromptDismissed) {
          R('#082036', px + 1, py - 14 + bob, 14, 11);
          R('#58f09c', px + 1, py - 14 + bob, 14, 1);
          R('#58f09c', px + 1, py - 4 + bob, 14, 1);
          ptx('!', px + 8, py - 12 + bob, '#58f09c', 1);
        } else {
          R('#241808', px - 1, py - 14 + bob, 18, 11);
          R('#ffc966', px - 1, py - 14 + bob, 18, 1);
          ptx('<<', px + 8, py - 12 + bob, '#ffc966', 1);
        }
      }
    });
  }

  // Portas 2.5D nas extremidades:
  // Enquanto ainda estamos no quadro da Leaderboard (inLB), a porta DIREITA permanece ABERTA (16)
  // para o personagem atravessar sem reiniciar/fechar na cara dele!
  // Assim que a câmera entra no Corredor (!inLB), a porta ESQUERDA mostra hallLeftDoor (16 -> 0 fechando atrás dele)
  // e a porta DIREITA mostra hallBossDoor (0 -> 16 abrindo rumo ao Boss).
  const leftFrame = inLB ? 0 : (ph == 'open' ? lbBoss.frame : hallLeftDoor.frame);
  const rightFrame = inLB ? 16 : hallBossDoor.frame;
  drawDoorIn3D(g, LB_DOOR_BOSS, leftFrame, 'left', LANE_DEFS[0].z, HALL_FLOOR);
  drawDoorIn3D(g, LB_DOOR_BOSS, rightFrame, 'right', LANE_DEFS[0].z, bossDoorFloorY());

  // Jogador, sombra 3D e Orbby (com entrada/saída suave pelo vão do portal 2.5D)
  let portalAlpha = 1;
  if (G.hallEntryWalk) {
    if (inLB && p.x > LB_RIGHT - 4) {
      portalAlpha = Math.max(0, 1 - (p.x - (LB_RIGHT - 4)) / 18);
    } else if (!inLB && p.x < W + 18) {
      portalAlpha = Math.max(0, Math.min(1, (p.x - (W + 2)) / 14));
    }
  } else if (G.hallBossSeq && G.hallBossSeq.mode === 'enter' && p.x > 2 * W - 16) {
    portalAlpha = Math.max(0, 1 - (p.x - (2 * W - 16)) / 26);
  }

  if (p.vis && !p.dead && portalAlpha > 0.05) {
    g.save();
    g.globalAlpha = portalAlpha;
    drawRushContactShadow(g, localPx, p.y, laneZ, activeLane, 22);
    g.restore();
  }
  if (portalAlpha > 0.02) {
    withLogicalPlaneIn3D(g, localPx, p.y, laneZ, () => {
      g.save();
      g.globalAlpha = portalAlpha;
      g.translate(-hallCamX, 0);
      drawX();
      g.restore();
    });
  }
  if (G.mp && G.mp.active && G.p2 && G.p2.vis && !G.p2.dead && portalAlpha > 0.02) {
    const localP2x = G.p2.x - hallCamX;
    const p2z = G.p2.z != null ? G.p2.z : LANE_DEFS[0].z;
    drawRushContactShadow(g, localP2x, G.p2.y, p2z, G.p2.targetLane || 0, 22);
    withLogicalPlaneIn3D(g, localP2x, G.p2.y, p2z, () => {
      g.save();
      g.globalAlpha = portalAlpha;
      g.translate(-hallCamX, 0);
      withPlayer2(() => drawX());
      g.restore();
    });
  }
  drawIndividualShotsIn3D(g, spr, dot, null, hallCamX);
  drawIndividualFxAndPartsIn3D(g, spr, dot, laneZ, hallCamX);

  if (orb && FR && FR.ob) {
    withLogicalPlaneIn3D(g, localOrbX, orb.y, laneZ, () => {
      const fi = Math.max(0, Math.min(34, orb.fi | 0));
      spr(FR.ob[fi], localOrbX | 0, orb.y | 0, 0);
    });
  }

  if (RushStage.showGuides && !inLB) {
    const pBox = pb();
    drawColliderBoxIn3D(g, { x: pBox.x - hallCamX, y: pBox.y, w: pBox.w, h: pBox.h }, laneZ, '#58f09c', 'PLAYER');
    drawColliderBoxIn3D(g, { x: W - 64, y: HALL_FLOOR - 88, w: 48, h: 88 }, LANE_DEFS[0].z, '#c084fc', 'PAINEL');
    drawColliderBoxIn3D(g, { x: PLAYER_HALF_W, y: HALL_FLOOR - 88, w: 18, h: 88 }, LANE_DEFS[0].z, '#38bdf8', 'VOLTAR');
  }

  drawRushBoxOverlay(g, activeLane);

  withLogicalOverlay(g, () => {
    hudPl(4, 4, p.dh, p.charge);
    drawLaneBadge(4, 83);
    drawBagHudButton();
    if (hallDialog.active) drawHallDialog();
    drawBagModal();
  });
  g.restore();
}
