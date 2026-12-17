/**
 * InventoryBagUI — Bolsa / Inventário do Jogador (UPD-08).
 * Acessível via tecla B / I, botão clicável/tocável BOLSA no HUD, ou gamepad.
 * 5 categorias: ARMADURAS, ARMAS, MATERIAIS, DECORAÇÃO e CONSUMÍVEIS.
 */

import { G, R } from '../core/GameState.js';
import { CFG, KM } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { ptw, ptx } from '../core/PixelFont.js';
import { lpt } from '../core/ViewportManager.js';
import {
  PROG, PART_CATALOG, ELEMENTS, MAX_PART_LEVEL,
  equipPart, useConsumable, isBossGearActive, syncActiveCharProg,
} from '../systems/ProgressionSystem.js';
import {
  MATERIAL_CATALOG, CONSUMABLE_CATALOG, DECOR_CATALOG, countPlacedDecor,
} from '../systems/RoomDecorSystem.js';
import { ATTR_DEFS, formatAttrNumber } from '../systems/AttributesSystem.js';

const BAG_TABS = [
  { id: 'armor',       pt: 'ARMAD.', en: 'ARMOR'  },
  { id: 'weapons',     pt: 'ARMAS',  en: 'WEAPNS' },
  { id: 'materials',   pt: 'MATER.', en: 'MATS'   },
  { id: 'decorations', pt: 'DECOR.', en: 'DECOR'  },
  { id: 'consumables', pt: 'CONSUM', en: 'ITEMS'  },
];

let activeTab = 'armor';
let selIdx = 0;
let scrollOff = 0;
let flashTick = 0;
let flashMsg = '';
let flashCol = '#58f09c';
let bagRects = { box: null, close: null, tabs: [], rows: [], hudBtn: null };
const padPrev = { up: false, dn: false, lt: false, rt: false, ok: false, bk: false };

export function canOpenBag() {
  return (
    G.scene === 'play' &&
    !G.paused &&
    !G.shopOpen &&
    !G.labModal &&
    (G.ph === 'player_room' || G.ph === 'lab_room' || G.ph === 'corr' || G.ph === 'hall')
  );
}

export function openBag(tab = null) {
  if (G.bagOpen || !canOpenBag()) return;
  G.bagOpen = true;
  if (tab && BAG_TABS.some((t) => t.id === tab)) activeTab = tab;
  selIdx = 0;
  scrollOff = 0;
  flashTick = 0;
  flashMsg = '';
  for (const k in G.K) G.K[k] = 0;
  sfx('mnav', 1.25);
}

export function closeBag() {
  if (!G.bagOpen) return;
  G.bagOpen = false;
  flashTick = 0;
  sfx('mnav', 0.85);
}

export function toggleBag() {
  if (G.bagOpen) closeBag();
  else openBag();
}

function getItemsForTab(tab) {
  const en = CFG.lang === 'en';
  if (tab === 'armor' || tab === 'weapons') {
    const out = [];
    for (const pid of Object.keys(PROG.ownedParts || {})) {
      const def = PART_CATALOG[pid];
      if (!def) continue;
      if (tab === 'weapons' && def.slot !== 'weapon') continue;
      if (tab === 'armor' && def.slot === 'weapon') continue;
      const st = PROG.ownedParts[pid];
      const eq = PROG.equipped && PROG.equipped[def.slot] === pid;
      const el = ELEMENTS[def.element] || ELEMENTS.neutral;
      const bossLocked = !!(def.bossId && !isBossGearActive());
      out.push({
        id: pid,
        kind: 'part',
        name: en ? def.en : def.pt,
        desc: bossLocked
          ? (en ? 'SEALED — UPGRADE CORE (EN) LV 1+' : 'SELADO — ATIVE NÚCLEO (EN) NV 1+')
          : (en ? def.descEn : def.descPt),
        tag: bossLocked
          ? (en ? 'CORE OFF' : 'NÚCLEO 0')
          : (eq ? (en ? 'EQUIPPED' : 'EQUIPADO') : `NV${st.level}/${MAX_PART_LEVEL}`),
        badge: el.badge,
        color: bossLocked ? '#b088cc' : el.color,
        equipped: eq,
        bossLocked,
      });
    }
    return out;
  }
  if (tab === 'materials') {
    return Object.values(MATERIAL_CATALOG).map((m) => ({
      id: m.id,
      kind: 'material',
      name: en ? m.en : m.pt,
      desc: en ? m.descEn : m.descPt,
      tag: `x${(PROG.materials && PROG.materials[m.id]) || 0}`,
      badge: 'MAT',
      color: m.color,
      qty: (PROG.materials && PROG.materials[m.id]) || 0,
    }));
  }
  if (tab === 'decorations') {
    return Object.values(DECOR_CATALOG).map((d) => {
      const owned = (PROG.ownedDecor && PROG.ownedDecor[d.id]) || 0;
      const placed = countPlacedDecor(d.id);
      const kindTag = d.kind === 'platform' ? 'PLAT' : d.kind === 'wall' ? 'PAR' : 'PISO';
      return {
        id: d.id,
        kind: 'decor',
        name: en ? d.en : d.pt,
        desc: en ? d.descEn : d.descPt,
        tag: `${owned} (${placed} USAD)`,
        badge: kindTag,
        color: d.color,
        owned,
      };
    });
  }
  return Object.values(CONSUMABLE_CATALOG).map((c) => {
    const qty = (PROG.consumables && PROG.consumables[c.id]) || 0;
    return {
      id: c.id,
      kind: 'consumable',
      name: en ? c.en : c.pt,
      desc: en ? c.descEn : c.descPt,
      tag: qty > 0 ? `x${qty} [USAR]` : 'x0',
      badge: 'USO',
      color: c.color,
      qty,
    };
  });
}

function setFlash(msg, col = '#58f09c') {
  flashMsg = msg;
  flashCol = col;
  flashTick = 65;
}

function activateSelected() {
  const list = getItemsForTab(activeTab);
  const item = list[selIdx];
  if (!item) return;
  const en = CFG.lang === 'en';
  if (item.kind === 'part') {
    if (item.equipped) {
      setFlash(en ? 'ALREADY EQUIPPED' : 'JÁ ESTÁ EQUIPADO', '#7fe8ff');
      sfx('mnav', 0.8);
      return;
    }
    if (equipPart(item.id)) {
      setFlash(`${en ? 'EQUIPPED' : 'EQUIPADO'}: ${item.name}`, item.color);
    }
  } else if (item.kind === 'consumable') {
    const res = useConsumable(item.id);
    if (res.ok) setFlash(res.msg, item.color);
    else {
      setFlash(en ? 'OUT OF STOCK' : 'SEM UNIDADES', '#ff7b7b');
      sfx('mnav', 0.6);
    }
  } else if (item.kind === 'decor') {
    setFlash(en ? 'PLACE IN PLAYER ROOM [G]' : 'COLOQUE NA SALA DO JOGADOR [G]', '#ffe066');
    sfx('mnav', 0.9);
  } else {
    setFlash(en ? 'USE IN LAB WEAPON FORGE' : 'USE NA FORJA DO LABORATÓRIO', '#7fe8ff');
    sfx('mnav', 0.9);
  }
}

function switchTabIdx(dir) {
  const cur = BAG_TABS.findIndex((t) => t.id === activeTab);
  const next = (cur + dir + BAG_TABS.length) % BAG_TABS.length;
  activeTab = BAG_TABS[next].id;
  selIdx = 0;
  scrollOff = 0;
  sfx('cardsw');
}

function moveSel(dir) {
  const list = getItemsForTab(activeTab);
  if (!list.length) return;
  selIdx = (selIdx + dir + list.length) % list.length;
  const visible = 5;
  if (selIdx < scrollOff) scrollOff = selIdx;
  if (selIdx >= scrollOff + visible) scrollOff = selIdx - visible + 1;
  sfx('mnav');
}

export function bagKey(e) {
  if (!G.bagOpen) return false;
  const c = e.code;
  e.preventDefault();
  if (e.repeat && (c === 'Enter' || c === 'Space' || c === 'Escape' || c === 'KeyB' || c === 'KeyI')) return true;
  if (c === 'Escape' || c === 'Backspace' || c === 'KeyB' || c === 'KeyI' || KM[c] === 'S') {
    closeBag();
  } else if (c === 'ArrowUp' || c === 'KeyW') {
    moveSel(-1);
  } else if (c === 'ArrowDown' || c === 'KeyS') {
    moveSel(1);
  } else if (c === 'ArrowLeft' || c === 'KeyA') {
    switchTabIdx(-1);
  } else if (c === 'ArrowRight' || c === 'KeyD' || c === 'Tab') {
    switchTabIdx(1);
  } else if (c === 'Enter' || c === 'Space' || c === 'KeyZ' || KM[c] === 'J') {
    activateSelected();
  }
  return true;
}

export function bagPad(gp, B) {
  if (!G.bagOpen || !gp) return false;
  const ax = gp.axes[0] || 0;
  const ay = gp.axes[1] || 0;
  const up = ay < -0.5 || B(12);
  const dn = ay > 0.5 || B(13);
  const lt = ax < -0.5 || B(14) || B(4);
  const rt = ax > 0.5 || B(15) || B(5);
  const ok = B(0);
  const bk = B(1) || B(8) || B(9);
  if (up && !padPrev.up) moveSel(-1);
  if (dn && !padPrev.dn) moveSel(1);
  if (lt && !padPrev.lt) switchTabIdx(-1);
  if (rt && !padPrev.rt) switchTabIdx(1);
  if (ok && !padPrev.ok) activateSelected();
  if (bk && !padPrev.bk) closeBag();
  padPrev.up = up; padPrev.dn = dn; padPrev.lt = lt; padPrev.rt = rt; padPrev.ok = ok; padPrev.bk = bk;
  return true;
}

export function bagPointer(e) {
  const lp = lpt(e);
  const x = ((lp.x - G.CVR.x) * G.W) / Math.max(1, G.CVR.w);
  const y = ((lp.y - G.CVR.y) * G.H) / Math.max(1, G.CVR.h);
  const inRect = (r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

  if (!G.bagOpen) {
    if (canOpenBag() && inRect(bagRects.hudBtn)) {
      openBag();
      return true;
    }
    return false;
  }

  if (inRect(bagRects.close)) { closeBag(); return true; }
  for (const t of bagRects.tabs) {
    if (inRect(t)) {
      if (activeTab !== t.id) { activeTab = t.id; selIdx = 0; scrollOff = 0; sfx('cardsw'); }
      return true;
    }
  }
  for (const row of bagRects.rows) {
    if (inRect(row)) {
      if (selIdx === row.idx) activateSelected();
      else { selIdx = row.idx; sfx('mnav'); }
      return true;
    }
  }
  if (bagRects.box && !inRect(bagRects.box)) {
    closeBag();
    return true;
  }
  return true;
}

/**
 * Desenha o botão compacto [BOLSA B] no HUD das salas de hub (clicável em PC e celular).
 */
export function drawBagHudButton() {
  if (!canOpenBag() && !G.bagOpen) {
    bagRects.hudBtn = null;
    return;
  }
  const { W } = G;
  const en = CFG.lang === 'en';
  const bw = 62, bh = 16;
  const bx = W - bw - 6;
  const by = 32;
  bagRects.hudBtn = { x: bx - 2, y: by - 2, w: bw + 4, h: bh + 4 };

  R('rgba(8, 22, 40, 0.92)', bx, by, bw, bh);
  R('#52dcff', bx, by, bw, 1);
  R('#52dcff', bx, by + bh - 1, bw, 1);
  R('#52dcff', bx, by, 1, bh);
  R('#52dcff', bx + bw - 1, by, 1, bh);
  ptx(en ? 'BAG [B]' : 'BOLSA [B]', bx + bw / 2, by + 5, '#d8f6ff', 1);
}

/**
 * Desenha o modal completo da Bolsa (overlay lógico 512x288).
 */
export function drawBagModal() {
  if (!G.bagOpen) return;
  if (flashTick > 0) flashTick--;
  const { g, W, H } = G;
  const en = CFG.lang === 'en';

  g.fillStyle = 'rgba(2, 8, 18, 0.78)';
  g.fillRect(0, 0, W, H);

  const bw = Math.min(392, W - 14);
  const bh = 216;
  const bx = ((W - bw) / 2) | 0;
  const by = Math.max(8, ((Math.min(H, 288) - bh) / 2) | 0);
  bagRects.box = { x: bx, y: by, w: bw, h: bh };

  R('#071324', bx, by, bw, bh);
  R('#52dcff', bx, by, bw, 2);
  R('#52dcff', bx, by + bh - 2, bw, 2);
  R('#52dcff', bx, by, 2, bh);
  R('#52dcff', bx + bw - 2, by, 2, bh);

  // Cabeçalho
  ptx(en ? 'HUNTER INVENTORY BAG' : 'BOLSA DO CAÇADOR', bx + 10, by + 8, '#7fe8ff', 1, 'left');
  ptx(`${PROG.scrap}P  ${formatAttrNumber(PROG.attrPoints || 0)}PT`, bx + bw - 34, by + 8, '#ffe066', 1, 'right');

  const closeR = { x: bx + bw - 22, y: by + 5, w: 16, h: 13 };
  bagRects.close = closeR;
  R('#2c1420', closeR.x, closeR.y, closeR.w, closeR.h);
  R('#ff6b80', closeR.x, closeR.y, closeR.w, 1);
  R('#ff6b80', closeR.x, closeR.y + closeR.h - 1, closeR.w, 1);
  ptx('X', closeR.x + closeR.w / 2, closeR.y + 3, '#ffd0d8', 1);

  // 5 Abas de categoria
  const tabY = by + 22;
  const tabH = 14;
  const tabGap = 3;
  const tabW = Math.floor((bw - 20 - tabGap * (BAG_TABS.length - 1)) / BAG_TABS.length);
  bagRects.tabs = [];
  for (let i = 0; i < BAG_TABS.length; i++) {
    const t = BAG_TABS[i];
    const tx = bx + 10 + i * (tabW + tabGap);
    const act = activeTab === t.id;
    R(act ? '#123e60' : '#0b1b30', tx, tabY, tabW, tabH);
    R(act ? '#58f09c' : '#2a4d6e', tx, tabY + tabH - 1, tabW, 1);
    ptx(en ? t.en : t.pt, tx + tabW / 2, tabY + 4, act ? '#ffffff' : '#8cb4d4', 1);
    bagRects.tabs.push({ id: t.id, x: tx, y: tabY, w: tabW, h: tabH });
  }

  // Faixa compacta de resumo de Atributos (FOR AGI INT DEX LUK)
  const stY = by + 40;
  R('#0a1a2e', bx + 10, stY, bw - 20, 14);
  const segW = Math.floor((bw - 24) / ATTR_DEFS.length);
  for (let i = 0; i < ATTR_DEFS.length; i++) {
    const ad = ATTR_DEFS[i];
    const lv = (PROG.attributes && PROG.attributes[ad.id]) || 1;
    ptx(`${ad.short}:${lv}`, bx + 14 + i * segW, stY + 4, ad.color, 1, 'left');
  }

  // Lista paginada (5 itens visíveis)
  const list = getItemsForTab(activeTab);
  const visible = 5;
  if (selIdx >= list.length) selIdx = Math.max(0, list.length - 1);
  if (selIdx < scrollOff) scrollOff = selIdx;
  if (selIdx >= scrollOff + visible) scrollOff = Math.max(0, selIdx - visible + 1);

  const rowX = bx + 10;
  const rowW = bw - 20;
  const rowH = 24;
  const rowGap = 3;
  const listY = by + 58;
  bagRects.rows = [];

  if (!list.length) {
    ptx(en ? 'EMPTY CATEGORY' : 'CATEGORIA VAZIA', bx + bw / 2, listY + 42, '#7ba4bf', 1);
  } else {
    for (let v = 0; v < visible && scrollOff + v < list.length; v++) {
      const idx = scrollOff + v;
      const item = list[idx];
      const ry = listY + v * (rowH + rowGap);
      const sel = idx === selIdx;
      R(sel ? '#13314d' : '#0b192b', rowX, ry, rowW, rowH);
      R(sel ? item.color : '#223e5c', rowX, ry, 3, rowH);
      if (sel) {
        R('#52dcff', rowX, ry, rowW, 1);
        R('#52dcff', rowX, ry + rowH - 1, rowW, 1);
      }
      R('#07121e', rowX + 6, ry + 5, 28, 13);
      ptx(item.badge, rowX + 20, ry + 8, item.color, 1);
      ptx(item.name, rowX + 39, ry + 4, sel ? '#ffffff' : '#d8f0ff', 1, 'left');
      ptx(item.desc, rowX + 39, ry + 14, '#8db4d4', 1, 'left');
      ptx(item.tag, rowX + rowW - 6, ry + 8, item.equipped ? '#58f09c' : '#ffe066', 1, 'right');
      bagRects.rows.push({ idx, x: rowX, y: ry, w: rowW, h: rowH });
    }
  }

  // Rodapé / Mensagem de feedback
  const footY = by + bh - 16;
  if (flashTick > 0 && flashMsg) {
    ptx(flashMsg, bx + bw / 2, footY, flashCol, 1);
  } else {
    const hint = en
      ? 'UP/DN SELECT  •  ENTER EQUIP/USE  •  LT/RT TAB  •  ESC CLOSE'
      : '↑/↓ SELECIONAR  •  ENTER EQUIPAR/USAR  •  ←/→ ABA  •  B/ESC FECHAR';
    ptx(hint, bx + bw / 2, footY, '#7ea8c9', 1);
  }
}
