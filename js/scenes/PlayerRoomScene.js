/**
 * PlayerRoomScene — Sala Personalizável do Jogador 3D (UPD-11).
 * Total liberdade de construção e ornamentação:
 *  - Modo Construção [C] ou botão no HUD (mouse, toque e teclado)
 *  - Posicione móveis 3D no piso (Rua 1 / Rua 2), blocos sólidos puláveis (viram plataformas reais!)
 *    e itens de parede (janelas estelares, pôsteres, luminárias, letreiro Orbby)
 *  - Troque o Tema visual completo da sala (5 temas) em tempo real
 *  - Tudo salvo automaticamente em localStorage ('aixPlayerRoom1')
 */

import {
  G, LB_FLOOR, LB_CEILING, LB_LEFT, LB_RIGHT, PLAYER_HALF_W, R, dot, pb,
} from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { ptx } from '../core/PixelFont.js';
import { lpt } from '../core/ViewportManager.js';
import { spr, boom, drawX } from '../entities/Player.js';
import { hudPl, drawLaneBadge } from '../ui/CombatHUD.js';
import { PROG } from '../systems/ProgressionSystem.js';
import { drawProgressionBadge } from '../ui/UpgradeShopUI.js';
import { drawBagHudButton, drawBagModal } from '../ui/InventoryBagUI.js';
import {
  DECOR_CATALOG, ROOM_THEMES, ROOM_LAYOUT,
  getRoomTheme, setRoomTheme, countPlacedDecor,
  placeRoomDecorItem, removeRoomDecorItem, clearPlayerRoomItems,
} from '../systems/RoomDecorSystem.js';
import {
  RushStage, drawRushBoxBase, drawRushPlatformsForLane, drawRushContactShadow,
  drawRushBoxOverlay, drawDoorIn3D, withLogicalPlaneIn3D, withBackWallPlaneIn3D,
  withLogicalOverlay, drawColliderBoxIn3D, drawIndividualShotsIn3D,
  drawIndividualFxAndPartsIn3D, clientEventToBackWallLogical, backWallXToPlayerX,
  getLaneZ, LANE_DEFS, MID_LANE_Z,
} from '../core/RushStage3D.js';

const DECOR_IDS = Object.keys(DECOR_CATALOG);

const buildState = {
  decorIdx: 0,
  lane: 0,
  tool: 'place', // 'place' | 'remove'
  cursorX: 220,
  cursorY: 160,
  flashTick: 0,
  flashMsg: '',
  flashCol: '#58f09c',
  hudBtn: null,
  barRects: {},
};

let _enterLabRoom = null;
let doorCooldown = 0;
let doorRFrame = 16;

export function setPlayerRoomHooks({ onEnterLabRoom } = {}) {
  if (typeof onEnterLabRoom === 'function') _enterLabRoom = onEnterLabRoom;
}

export function syncPlayerRoomPlatforms() {
  const plats = [];
  for (const it of ROOM_LAYOUT.items) {
    const def = DECOR_CATALOG[it.decorId];
    if (!def || def.kind !== 'platform') continue;
    plats.push({
      x: backWallXToPlayerX(it.x, 'player_room'),
      y: it.y,
      w: def.w,
      lane: it.lane === 1 ? 1 : 0,
      uid: it.uid,
    });
  }
  G.plats = plats;
}

export function enterPlayerRoom(fromSide = 'right') {
  G.ph = 'player_room';
  G.FY = LB_FLOOR;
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
  doorRFrame = fromSide === 'right' ? 16 : 0;
  AU.music(0);

  syncPlayerRoomPlatforms();

  const { p } = G;
  p.x = fromSide === 'right' ? LB_RIGHT - PLAYER_HALF_W - 22 : LB_LEFT + PLAYER_HALF_W + 26;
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
}

function setFlash(msg, col = '#58f09c') {
  buildState.flashMsg = msg;
  buildState.flashCol = col;
  buildState.flashTick = 65;
}

export function toggleBuildMode() {
  if (G.scene !== 'play' || G.ph !== 'player_room' || G.paused || G.bagOpen) return;
  G.buildMode = !G.buildMode;
  for (const k in G.K) G.K[k] = 0;
  sfx('mnav', G.buildMode ? 1.3 : 0.85);
}

function currentDecorDef() {
  return DECOR_CATALOG[DECOR_IDS[buildState.decorIdx]] || DECOR_CATALOG.plat_cyber;
}

function availableStock(decorId) {
  const owned = (PROG.ownedDecor && PROG.ownedDecor[decorId]) || 0;
  return Math.max(0, owned - countPlacedDecor(decorId));
}

function tryPlaceAt(bx, by) {
  const en = CFG.lang === 'en';
  const def = currentDecorDef();
  const avail = availableStock(def.id);
  if (avail <= 0) {
    setFlash(en ? 'NO STOCK! CRAFT IN LAB' : 'SEM ESTOQUE! FABRIQUE NO LAB', '#ff7b7b');
    sfx('mnav', 0.6);
    return false;
  }
  const px = bx - def.w * 0.5;
  const py = def.kind === 'floor' ? LB_FLOOR : by - def.h * 0.5;
  placeRoomDecorItem(def.id, px, py, buildState.lane);
  syncPlayerRoomPlatforms();
  sfx('oconn');
  boom(backWallXToPlayerX(bx, 'player_room'), def.kind === 'floor' ? LB_FLOOR - 14 : by, def.color, 8, getLaneZ(buildState.lane));
  setFlash(`${en ? 'PLACED' : 'COLOCADO'}: ${en ? def.en : def.pt}`, def.color);
  return true;
}

function tryRemoveAt(bx, by) {
  const en = CFG.lang === 'en';
  for (let i = ROOM_LAYOUT.items.length - 1; i >= 0; i--) {
    const it = ROOM_LAYOUT.items[i];
    const def = DECOR_CATALOG[it.decorId];
    if (!def) continue;
    const topY = def.kind === 'floor' ? LB_FLOOR - def.h : it.y;
    if (bx >= it.x - 10 && bx <= it.x + def.w + 10 && by >= topY - 10 && by <= topY + def.h + 10) {
      removeRoomDecorItem(it.uid);
      syncPlayerRoomPlatforms();
      sfx('cardsw');
      setFlash(`${en ? 'REMOVED' : 'REMOVIDO'}: ${en ? def.en : def.pt}`, '#ffe066');
      return true;
    }
  }
  setFlash(en ? 'CLICK AN ITEM TO REMOVE' : 'CLIQUE NUM ITEM P/ REMOVER', '#9ec4e0');
  return false;
}

function cycleTheme() {
  const idx = ROOM_THEMES.findIndex((t) => t.id === ROOM_LAYOUT.themeId);
  const next = ROOM_THEMES[(idx + 1) % ROOM_THEMES.length];
  setRoomTheme(next.id);
  sfx('cardsw');
  setFlash(`TEMA: ${CFG.lang === 'en' ? next.en : next.pt}`, next.accent);
}

export function playerRoomKey(e) {
  if (G.scene !== 'play' || G.ph !== 'player_room' || !G.buildMode) return false;
  const c = e.code;
  e.preventDefault();
  if (c === 'Escape' || c === 'KeyG') {
    toggleBuildMode();
  } else if (c === 'ArrowLeft' || c === 'KeyA') {
    buildState.cursorX = Math.max(36, buildState.cursorX - 16);
  } else if (c === 'ArrowRight' || c === 'KeyD') {
    buildState.cursorX = Math.min(G.W - 36, buildState.cursorX + 16);
  } else if (c === 'ArrowUp' || c === 'KeyW') {
    buildState.cursorY = Math.max(LB_CEILING + 28, buildState.cursorY - 14);
  } else if (c === 'ArrowDown' || c === 'KeyS') {
    buildState.cursorY = Math.min(LB_FLOOR - 8, buildState.cursorY + 14);
  } else if (c === 'BracketLeft' || c === 'KeyQ') {
    buildState.decorIdx = (buildState.decorIdx + DECOR_IDS.length - 1) % DECOR_IDS.length;
    sfx('mnav');
  } else if (c === 'BracketRight' || c === 'KeyE') {
    buildState.decorIdx = (buildState.decorIdx + 1) % DECOR_IDS.length;
    sfx('mnav');
  } else if (c === 'KeyF') {
    buildState.lane = 1 - buildState.lane;
    sfx('mnav', 1.15);
  } else if (c === 'KeyT') {
    cycleTheme();
  } else if (c === 'KeyX' || c === 'Delete' || c === 'Backspace') {
    buildState.tool = buildState.tool === 'place' ? 'remove' : 'place';
    sfx('mnav');
  } else if (c === 'Enter' || c === 'Space') {
    if (buildState.tool === 'place') tryPlaceAt(buildState.cursorX, buildState.cursorY);
    else tryRemoveAt(buildState.cursorX, buildState.cursorY);
  }
  return true;
}

export function playerRoomPointer(e) {
  if (G.scene !== 'play' || G.ph !== 'player_room' || G.paused || G.bagOpen) return false;
  const lp = lpt(e);
  const x = ((lp.x - G.CVR.x) * G.W) / Math.max(1, G.CVR.w);
  const y = ((lp.y - G.CVR.y) * G.H) / Math.max(1, G.CVR.h);
  const inRect = (r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

  if (inRect(buildState.hudBtn)) {
    toggleBuildMode();
    return true;
  }

  if (!G.buildMode) return false;

  const br = buildState.barRects;
  if (inRect(br.prev)) {
    buildState.decorIdx = (buildState.decorIdx + DECOR_IDS.length - 1) % DECOR_IDS.length;
    sfx('mnav');
    return true;
  }
  if (inRect(br.next)) {
    buildState.decorIdx = (buildState.decorIdx + 1) % DECOR_IDS.length;
    sfx('mnav');
    return true;
  }
  if (inRect(br.lane)) {
    buildState.lane = 1 - buildState.lane;
    sfx('mnav', 1.15);
    return true;
  }
  if (inRect(br.tool)) {
    buildState.tool = buildState.tool === 'place' ? 'remove' : 'place';
    sfx('mnav');
    return true;
  }
  if (inRect(br.theme)) {
    cycleTheme();
    return true;
  }
  if (inRect(br.clear)) {
    clearPlayerRoomItems();
    syncPlayerRoomPlatforms();
    sfx('cardsw');
    setFlash(CFG.lang === 'en' ? 'ROOM CLEARED' : 'SALA LIMPA!', '#ffe066');
    return true;
  }
  if (inRect(br.done)) {
    toggleBuildMode();
    return true;
  }
  if (inRect(br.bar)) return true;

  // Clique/toque direto na sala 3D para colocar ou remover o item exatamente naquele ponto
  const bw = clientEventToBackWallLogical(e);
  buildState.cursorX = Math.max(30, Math.min(G.W - 30, bw.x));
  buildState.cursorY = Math.max(LB_CEILING + 24, Math.min(LB_FLOOR - 4, bw.y));
  if (buildState.tool === 'place') tryPlaceAt(buildState.cursorX, buildState.cursorY);
  else tryRemoveAt(buildState.cursorX, buildState.cursorY);
  return true;
}

export function updatePlayerRoom() {
  const { p } = G;
  if (doorCooldown > 0) doorCooldown--;
  if (buildState.flashTick > 0) buildState.flashTick--;

  // Animação contínua (8 FPS, 0..16) da porta 2.5D direita por proximidade (sem reiniciar!)
  const step8 = 8 / 60;
  const nearRight = p.x >= LB_RIGHT - PLAYER_HALF_W - 74;
  if (nearRight) doorRFrame = Math.min(16, doorRFrame + step8);
  else doorRFrame = Math.max(0, doorRFrame - step8);

  // Porta Direita -> retorna ao Laboratório Interativo
  if (doorCooldown <= 0 && !G.buildMode && !G.bagOpen && p.x >= LB_RIGHT - PLAYER_HALF_W - 2 && p.vx > 0 && _enterLabRoom) {
    sfx('door', 1.0, 0.5);
    _enterLabRoom('left');
  }
}

function drawDecorArt(def, x, y, T) {
  const { g } = G;
  const rx = x | 0;
  const ry = y | 0;
  const pulse = (T >> 4) & 1;

  if (def.id === 'star_window') {
    R('#15243a', rx, ry, def.w, def.h);
    R('#040a18', rx + 3, ry + 3, def.w - 6, def.h - 6);
    R(def.color, rx, ry, def.w, 2);
    R(def.color, rx, ry + def.h - 2, def.w, 2);
    // Estrelas + planeta
    for (let i = 0; i < 12; i++) {
      R('#d8f4ff', rx + 6 + ((i * 19) % (def.w - 14)), ry + 6 + ((i * 11) % (def.h - 14)), 2, 2);
    }
    R('#38bdf8', rx + def.w - 22, ry + 10, 10, 10);
    R('#e0f2fe', rx + def.w - 20, ry + 12, 4, 4);
  } else if (def.id === 'poster_redscar') {
    R('#241016', rx, ry, def.w, def.h);
    R('#ff5a3c', rx, ry, def.w, 2);
    R('#ff5a3c', rx, ry + def.h - 2, def.w, 2);
    R('#4a141c', rx + 4, ry + 5, def.w - 8, def.h - 14);
    R('#ff8a3d', rx + 11, ry + 12, 14, 10);
    R('#ffe066', rx + 13, ry + 15, 10, 3);
    ptx('RED', rx + def.w / 2, ry + def.h - 10, '#ff8a75', 1);
  } else if (def.id === 'plasma_lamp') {
    R('#1a2b42', rx + 4, ry, 10, 5);
    R(def.color, rx + 6, ry + 5, 6, def.h - 10);
    R('#ffffff', rx + 8, ry + 7, 2, def.h - 14);
    R('#1a2b42', rx + 4, ry + def.h - 5, 10, 5);
    g.globalAlpha = pulse ? 0.24 : 0.14;
    R(def.color, rx - 4, ry + 2, def.w + 8, def.h - 4);
    g.globalAlpha = 1;
  } else if (def.id === 'orbby_banner') {
    R('#0b1f2e', rx, ry, def.w, def.h);
    R('#58f09c', rx, ry, def.w, 2);
    R('#58f09c', rx, ry + def.h - 2, def.w, 2);
    ptx('ORBBY', rx + def.w / 2, ry + 6, '#58f09c', 1);
    ptx('ONLINE', rx + def.w / 2, ry + 16, pulse ? '#ffffff' : '#7fe8ff', 1);
  } else if (def.id === 'cyber_sofa') {
    const top = ry - def.h;
    R('#132842', rx, top + 4, def.w, def.h - 4);
    R('#1d3d63', rx + 3, top + 6, def.w - 6, 9);
    R('#285485', rx + 3, top + 14, def.w - 6, 6);
    R(def.color, rx + 2, top + def.h - 2, def.w - 4, 2);
  } else if (def.id === 'tech_desk') {
    const top = ry - def.h;
    R('#19283c', rx, top + 14, def.w, 4);
    R('#111d2e', rx + 3, top + 18, 4, 10);
    R('#111d2e', rx + def.w - 7, top + 18, 4, 10);
    // Dois monitores
    R('#091b2a', rx + 4, top + 2, 16, 11);
    R('#091b2a', rx + 22, top + 2, 16, 11);
    R(def.color, rx + 5, top + 3, 14, 1);
    R('#52dcff', rx + 23, top + 3, 14, 1);
    R(pulse ? '#58f09c' : '#38bdf8', rx + 7, top + 7, 9, 2);
  } else if (def.id === 'armor_stand') {
    const top = ry - def.h;
    R('#1b2638', rx + 2, ry - 6, def.w - 4, 6);
    R('#30435e', rx + 11, top + 8, 4, def.h - 14);
    R('#ffe066', rx + 8, top + 4, 10, 9);
    R('#38bdf8', rx + 5, top + 14, 16, 15);
    R('#38bdf8', rx + 6, top + 30, 5, 10);
    R('#38bdf8', rx + 15, top + 30, 5, 10);
  } else if (def.id === 'holo_trophy') {
    const top = ry - def.h;
    R('#1f2636', rx + 2, ry - 10, def.w - 4, 10);
    R('#fbbf24', rx + 5, top + 4, 12, 12);
    R('#ffe878', rx + 8, top + 16, 6, 6);
    R('#fbbf24', rx + 4, top + 22, 14, 4);
    if (pulse) R('#ffffff', rx + 9, top + 7, 3, 3);
  } else if (def.id === 'neon_plant') {
    const top = ry - def.h;
    R('#27364d', rx + 4, ry - 10, 12, 10);
    R('#178f60', rx + 8, top + 6, 4, 14);
    R('#34d399', rx + 2, top + 8, 8, 5);
    R('#34d399', rx + 10, top + 4, 8, 5);
    R('#a7f3d0', rx + 6, top + 2, 6, 4);
  } else if (def.id === 'mini_arcade') {
    const top = ry - def.h;
    R('#221338', rx + 2, top, def.w - 4, def.h);
    R('#e879f9', rx + 2, top, def.w - 4, 3);
    R('#081424', rx + 5, top + 8, def.w - 10, 14);
    R(pulse ? '#58f09c' : '#ffe066', rx + 8, top + 12, 6, 4);
    R('#ff4d6d', rx + 16, top + 14, 4, 4);
    R('#38bdf8', rx + 5, top + 24, def.w - 10, 3);
  }
}

function drawPlayerRoomBackWall() {
  const { W, T } = G;
  const en = CFG.lang === 'en';
  const theme = getRoomTheme();

  // Fundo temático personalizável
  R(theme.wallTop, 0, LB_CEILING, W, (LB_FLOOR - LB_CEILING) * 0.55);
  R(theme.wallBot, 0, LB_CEILING + (LB_FLOOR - LB_CEILING) * 0.55, W, (LB_FLOOR - LB_CEILING) * 0.45);
  for (let x = 0; x < W; x += 32) R(theme.grid, x, LB_CEILING, 1, LB_FLOOR - LB_CEILING);
  for (let y = LB_CEILING + 24; y < LB_FLOOR; y += 24) R(theme.grid, 0, y, W, 1);

  R(theme.accent, 14, LB_CEILING + 7, W - 28, 1);
  ptx(en ? 'HUNTER BASE — MY ROOM' : 'BASE DO CAÇADOR — MINHA SALA', W / 2, LB_CEILING + 12, theme.accent, 1);

  // Itens de parede colocados pelo jogador
  for (const it of ROOM_LAYOUT.items) {
    const def = DECOR_CATALOG[it.decorId];
    if (!def || def.kind !== 'wall') continue;
    drawDecorArt(def, it.x, it.y, T);
  }

  // Prévia translúcida na parede quando estiver em Modo Construção
  if (G.buildMode) {
    const def = currentDecorDef();
    if (buildState.tool === 'place' && def.kind === 'wall') {
      G.g.globalAlpha = 0.55;
      drawDecorArt(def, buildState.cursorX - def.w * 0.5, buildState.cursorY - def.h * 0.5, T);
      G.g.globalAlpha = 1;
      R('#58f09c', buildState.cursorX - def.w * 0.5, buildState.cursorY - def.h * 0.5, def.w, 1);
    }
  }

  // Placa da porta direita -> retorno à cena do Laboratório 2.0
  R('rgba(6, 18, 34, 0.88)', W - 66, LB_FLOOR - 112, 60, 14);
  R('#52dcff', W - 66, LB_FLOOR - 112, 60, 1);
  ptx(en ? 'LAB →' : 'LABORAT. →', W - 36, LB_FLOOR - 108, '#7fe8ff', 1);
}

function drawFloorFurnitureForLane(gctx, laneId) {
  const { T } = G;
  const lz = getLaneZ(laneId);
  for (const it of ROOM_LAYOUT.items) {
    const def = DECOR_CATALOG[it.decorId];
    if (!def || def.kind !== 'floor') continue;
    if ((it.lane === 1 ? 1 : 0) !== laneId) continue;
    const lx = backWallXToPlayerX(it.x + def.w * 0.5, 'player_room');
    withLogicalPlaneIn3D(gctx, lx, LB_FLOOR, lz, () => {
      drawDecorArt(def, lx - def.w * 0.5, LB_FLOOR, T);
    });
  }
}

function drawBuildToolbarOverlay() {
  const { W, H } = G;
  const en = CFG.lang === 'en';
  const btnW = 82, btnH = 16;
  const btnX = W - btnW - 6;
  const btnY = 52;
  buildState.hudBtn = { x: btnX - 2, y: btnY - 2, w: btnW + 4, h: btnH + 4 };

  R(G.buildMode ? 'rgba(62, 18, 86, 0.96)' : 'rgba(18, 12, 40, 0.92)', btnX, btnY, btnW, btnH);
  R('#e879f9', btnX, btnY, btnW, 1);
  R('#e879f9', btnX, btnY + btnH - 1, btnW, 1);
  R('#e879f9', btnX, btnY, 1, btnH);
  R('#e879f9', btnX + btnW - 1, btnY, 1, btnH);
  ptx(
    G.buildMode ? (en ? 'EXIT BUILD [G]' : 'SAIR [G]') : (en ? 'BUILD [G]' : 'CONSTRUIR [G]'),
    btnX + btnW / 2, btnY + 5, '#f5c2ff', 1
  );

  if (!G.buildMode) {
    buildState.barRects = {};
    return;
  }

  const def = currentDecorDef();
  const avail = availableStock(def.id);
  const theme = getRoomTheme();
  const barW = Math.min(486, W - 12);
  const barH = 44;
  const bx = ((W - barW) / 2) | 0;
  const by = H - barH - 6;

  R('rgba(7, 15, 30, 0.94)', bx, by, barW, barH);
  R('#e879f9', bx, by, barW, 2);
  R('#e879f9', bx, by + barH - 2, barW, 2);
  R('#e879f9', bx, by, 2, barH);
  R('#e879f9', bx + barW - 2, by, 2, barH);

  const prev = { x: bx + 6, y: by + 6, w: 18, h: 16 };
  const next = { x: bx + 186, y: by + 6, w: 18, h: 16 };
  const lane = { x: bx + 210, y: by + 6, w: 56, h: 16 };
  const tool = { x: bx + 270, y: by + 6, w: 62, h: 16 };
  const thm  = { x: bx + 336, y: by + 6, w: 62, h: 16 };
  const clr  = { x: bx + 402, y: by + 6, w: 42, h: 16 };
  const done = { x: bx + barW - 38, y: by + 6, w: 32, h: 16 };
  buildState.barRects = { bar: { x: bx, y: by, w: barW, h: barH }, prev, next, lane, tool, theme: thm, clear: clr, done };

  const drawBtn = (r, txt, bg, bd, fg) => {
    R(bg, r.x, r.y, r.w, r.h);
    R(bd, r.x, r.y, r.w, 1);
    R(bd, r.x, r.y + r.h - 1, r.w, 1);
    ptx(txt, r.x + r.w / 2, r.y + 5, fg, 1);
  };

  drawBtn(prev, '<', '#142640', '#52dcff', '#ffffff');
  R('#0b1a2e', bx + 26, by + 6, 158, 16);
  ptx(`${en ? def.en : def.pt} (${avail})`, bx + 105, by + 11, avail > 0 ? def.color : '#ff7b7b', 1);
  drawBtn(next, '>', '#142640', '#52dcff', '#ffffff');
  drawBtn(lane, buildState.lane === 0 ? 'RUA 1' : 'RUA 2', '#102840', buildState.lane === 0 ? '#22d3ee' : '#e879f9', '#ffffff');
  drawBtn(
    tool,
    buildState.tool === 'place' ? (en ? 'PLACE' : 'COLOCAR') : (en ? 'REMOVE' : 'REMOVER'),
    buildState.tool === 'place' ? '#123d2e' : '#401824',
    buildState.tool === 'place' ? '#58f09c' : '#ff6b80',
    '#ffffff'
  );
  drawBtn(thm, en ? 'THEME' : 'TEMA', '#20183a', theme.accent, theme.accent);
  drawBtn(clr, en ? 'CLR' : 'LIMP', '#2c1824', '#ff8a75', '#ffd4d4');
  drawBtn(done, 'OK', '#144432', '#58f09c', '#ffffff');

  const msg = buildState.flashTick > 0 && buildState.flashMsg
    ? buildState.flashMsg
    : (en
        ? `CLICK/TAP IN ROOM TO ${buildState.tool === 'place' ? 'PLACE' : 'REMOVE'} • ARROWS+ENTER • [F] LANE • [T] THEME`
        : `CLIQUE/TOQUE NA SALA P/ ${buildState.tool === 'place' ? 'COLOCAR' : 'REMOVER'} • SETAS+ENTER • [F] RUA • [T] TEMA`);
  ptx(msg, bx + barW / 2, by + 29, buildState.flashTick > 0 ? buildState.flashCol : '#9ec4e0', 1);
}

export function drawPlayerRoom() {
  const { g, p, T } = G;
  const LB_DOOR_COMMON = AssetLoader.getImage('doorCommon');
  const activeLane = p && p.targetLane != null ? p.targetLane : 0;
  const pz = p && p.z != null ? p.z : getLaneZ(activeLane);
  const pInBack = pz > MID_LANE_Z;
  const theme = getRoomTheme();

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);

  // 1. Caixa 3D + 2 Ruas com cores do tema escolhido pelo jogador
  drawRushBoxBase(g, {
    theme: 'custom',
    customTheme: theme,
    bgImage: null,
    activeLane,
    showLanes: true,
  });

  // 2. Parede traseira 3D personalizável + itens de parede
  withBackWallPlaneIn3D(g, drawPlayerRoomBackWall);

  // 3. Porta 2.5D direita animada (leva ao Laboratório)
  const LB_DOOR_25D = AssetLoader.getImage('doorBossPurple');
  drawDoorIn3D(g, LB_DOOR_25D, Math.round(doorRFrame), 'right', LANE_DEFS[0].z, LB_FLOOR);

  // 4. RUA 2 (Fundo): plataformas customizadas + móveis da Rua 2 + jogador
  drawRushPlatformsForLane(g, G.plats, 1, activeLane);
  drawFloorFurnitureForLane(g, 1);
  if (pInBack) {
    if (p.vis && !p.dead) drawRushContactShadow(g, p.x, p.y, pz, 1, 22);
    withLogicalPlaneIn3D(g, p.x, p.y, pz, () => drawX());
  }
  drawIndividualShotsIn3D(g, spr, dot, 1, 0);

  // 5. RUA 1 (Frente): plataformas customizadas + móveis da Rua 1 + jogador
  drawRushPlatformsForLane(g, G.plats, 0, activeLane);
  drawFloorFurnitureForLane(g, 0);
  if (!pInBack) {
    if (p.vis && !p.dead) drawRushContactShadow(g, p.x, p.y, pz, 0, 22);
    withLogicalPlaneIn3D(g, p.x, p.y, pz, () => drawX());
  }
  drawIndividualShotsIn3D(g, spr, dot, 0, 0);
  drawIndividualFxAndPartsIn3D(g, spr, dot, pz, 0);

  // Cursor / fantasma de colocação 3D no Modo Construção
  if (G.buildMode) {
    const def = currentDecorDef();
    const cz = getLaneZ(buildState.lane);
    const cx = backWallXToPlayerX(buildState.cursorX, 'player_room');
    const cy = def.kind === 'floor' ? LB_FLOOR : buildState.cursorY;
    const box = def.kind === 'floor'
      ? { x: cx - def.w * 0.5, y: LB_FLOOR - def.h, w: def.w, h: def.h }
      : { x: cx - def.w * 0.5, y: cy - def.h * 0.5, w: def.w, h: def.h };
    drawColliderBoxIn3D(
      g, box, cz,
      buildState.tool === 'place' ? '#58f09c' : '#ff4d6d',
      buildState.tool === 'place' ? `${def.pt} (R${buildState.lane + 1})` : 'REMOVER'
    );
  }

  if (RushStage.showGuides) {
    drawColliderBoxIn3D(g, pb(), pz, '#58f09c', 'PLAYER');
    for (const q of G.plats) {
      const ql = q.lane != null ? q.lane : 0;
      drawColliderBoxIn3D(g, { x: q.x, y: q.y, w: q.w, h: 8 }, getLaneZ(ql), ql === 1 ? '#e879f9' : '#22d3ee', `PLAT R${ql + 1}`);
    }
  }

  drawRushBoxOverlay(g, activeLane);

  // 6. HUD + Botão Construir + Barra de Construção + Bolsa
  withLogicalOverlay(g, () => {
    hudPl(4, 4, p.dh, p.charge);
    drawLaneBadge(4, 83);
    drawProgressionBadge();
    drawBagHudButton();
    drawBuildToolbarOverlay();
    drawBagModal();
  });
  g.restore();
}
