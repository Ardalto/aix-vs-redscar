/**
 * LabModalsUI — Interfaces 2.0 das estações do Laboratório Interativo (Fase 3):
 *  - 'attributes_hub': Central de Atributos Nv 1..50 + 4 Presets de Build + Comparação Atual->Próximo + Respec [R]
 *  - 'weapon_forge':   Forja de Armas (Aba FORJAR com preview visual + Aba FUSÃO ELEMENTAL com Overclock)
 *  - 'skill_training': Seleção de Desafios Cronometrados (Livre, DPS 15s, Perfect Release 30s, Troca de Rua 20s)
 *  - 'room_decor_hub': Oficina de Ornamentação com miniaturas pixel-art, filtros (TODOS/BLOCOS/PISO/PAREDE) e atalho IR P/ SALA
 */

import { G, R } from '../core/GameState.js';
import { CFG, KM } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { ptx } from '../core/PixelFont.js';
import { lpt } from '../core/ViewportManager.js';
import {
  PROG, PART_CATALOG, ELEMENTS, MAX_PART_LEVEL,
  upgradeAttribute, respecAttributes, applyAttributePreset,
  canCraftRecipe, craftWeapon, equipPart, fuseWeaponElement,
  canCraftDecor, craftDecor, syncActiveCharProg, getActiveCharId,
} from '../systems/ProgressionSystem.js';
import {
  ATTR_DEFS, ATTR_PRESETS, MAX_ATTR_LEVEL, getAttrUpgradeCost, formatAttrNumber,
  computeAttributeBonuses, getAttrDeltaPreview,
} from '../systems/AttributesSystem.js';
import {
  WEAPON_RECIPES, FUSION_CORES, DECOR_CATALOG, MATERIAL_CATALOG,
} from '../systems/RoomDecorSystem.js';

let _hooks = {
  onStartDrill: () => {},
  onCycleDummyElement: () => 'fire',
  getDummyElement: () => 'fire',
  onGoToPlayerRoom: () => {},
  onBackToLabTerminal: () => {},
};

export function setLabModalHooks(hooks = {}) {
  _hooks = Object.assign(_hooks, hooks);
}

let selIdx = 0;
let scrollOff = 0;
let forgeTab = 'craft'; // 'craft' | 'fusion'
let fusionCoreIdx = 0;
let decorFilter = 'all'; // 'all' | 'platform' | 'floor' | 'wall'
let flashTick = 0;
let flashMsg = '';
let flashCol = '#58f09c';
let modalRects = { box: null, close: null, backBtn: null, rows: [], tabs: [], chips: [], extraBtn: null };
const padPrev = { up: false, dn: false, lt: false, rt: false, ok: false, bk: false, sp: false };

const DECOR_LIST = Object.values(DECOR_CATALOG);

const TRAINING_MODES = [
  { id: 'free',     pt: 'TREINO LIVRE (DPS AO VIVO)',     en: 'FREE PRACTICE (LIVE DPS)',    descPt: 'ATIRE À VONTADE, TESTE CARGA E FRAQUEZA ELEMENTAL', descEn: 'SHOOT FREELY, TEST CHARGE & WEAKNESS',    col: '#7fe8ff' },
  { id: 'dps15',    pt: 'DESAFIO DPS CRONOMETRADO (15S)', en: 'TIMED DPS CHALLENGE (15S)',   descPt: 'CAUSE O MÁXIMO DE DANO EM 15s (RANK C..SSS + PTS)', descEn: 'DEAL MAX DAMAGE IN 15s (RANK C..SSS)',    col: '#ffe066' },
  { id: 'perfect',  pt: 'MESTRE PERFECT RELEASE (30S)',   en: 'PERFECT RELEASE MASTER (30S)',descPt: 'ACERTE 5 TIROS PERFECT RELEASE VERMELHOS (+6PT)',  descEn: 'LAND 5 RED PERFECT RELEASE SHOTS (+6PT)', col: '#ff4545' },
  { id: 'lane',     pt: 'TROCA DE RUA & PRECISÃO (20S)',  en: 'LANE SWITCH DRILL (20S)',     descPt: 'ALVO TELEPORTA ENTRE RUA 1 E RUA 2 — 8 HITS (+6PT)',descEn: 'TARGET TELEPORTS LANE 1/2 — 8 HITS',     col: '#e879f9' },
  { id: 'tutorial', pt: 'TUTORIAL BÁSICO 3D (MOVIMENTOS)',en: '3D BASIC TUTORIAL (MOVES)',   descPt: 'PRATIQUE PULO, DASH, PAREDE, CARGA E TROCA DE RUA', descEn: 'PRACTICE JUMP, DASH, WALL, CHARGE & LANE', col: '#58f09c' },
];

export function openLabModal(kind) {
  if (!kind || G.paused) return;
  G.labModal = kind;
  selIdx = 0;
  scrollOff = 0;
  flashTick = 0;
  flashMsg = '';
  for (const k in G.K) G.K[k] = 0;
  sfx('mnav', 1.25);
}

export function closeLabModal() {
  if (!G.labModal) return;
  G.labModal = null;
  flashTick = 0;
  sfx('mnav', 0.85);
}

function setFlash(msg, col = '#58f09c') {
  flashMsg = msg;
  flashCol = col;
  flashTick = 75;
}

function getOwnedWeaponsList() {
  const out = [];
  for (const pid of Object.keys(PROG.ownedParts || {})) {
    const def = PART_CATALOG[pid];
    if (def && def.slot === 'weapon') out.push({ id: pid, def, st: PROG.ownedParts[pid] });
  }
  return out;
}

function getFilteredDecorList() {
  if (decorFilter === 'all') return DECOR_LIST;
  return DECOR_LIST.filter((d) => d.kind === decorFilter);
}

function listLength() {
  if (G.labModal === 'attributes_hub') return ATTR_DEFS.length;
  if (G.labModal === 'weapon_forge') return forgeTab === 'craft' ? WEAPON_RECIPES.length : getOwnedWeaponsList().length;
  if (G.labModal === 'skill_training') return TRAINING_MODES.length;
  if (G.labModal === 'room_decor_hub') return getFilteredDecorList().length;
  return 0;
}

function moveSel(dir) {
  const len = listLength();
  if (!len) return;
  selIdx = (selIdx + dir + len) % len;
  const vis = G.labModal === 'room_decor_hub' ? 4 : G.labModal === 'weapon_forge' ? 4 : len;
  if (selIdx < scrollOff) scrollOff = selIdx;
  if (selIdx >= scrollOff + vis) scrollOff = Math.max(0, selIdx - vis + 1);
  sfx('mnav');
}

function confirmSelected() {
  const en = CFG.lang === 'en';
  if (G.labModal === 'attributes_hub') {
    const def = ATTR_DEFS[selIdx];
    if (!def) return;
    const res = upgradeAttribute(def.id);
    if (res.ok) {
      setFlash(`${def.short} → NV ${res.newLevel}! (-${formatAttrNumber(res.cost)} PT)`, def.color);
    } else if (res.reason === 'max') {
      setFlash(en ? 'MAX LEVEL 50 REACHED' : 'NÍVEL MÁXIMO 50 ATINGIDO', '#7fe8ff');
      sfx('mnav', 0.7);
    } else {
      setFlash(en ? `NEED ${formatAttrNumber(res.cost)} PTS` : `PRECISA DE ${formatAttrNumber(res.cost)} PTS`, '#ff7b7b');
      sfx('mnav', 0.6);
    }
    return;
  }

  if (G.labModal === 'weapon_forge') {
    if (forgeTab === 'craft') {
      const rec = WEAPON_RECIPES[selIdx];
      if (!rec) return;
      const part = PART_CATALOG[rec.partId];
      if (PROG.ownedParts && PROG.ownedParts[rec.partId]) {
        equipPart(rec.partId);
        setFlash(`${en ? 'EQUIPPED' : 'EQUIPADA'}: ${en ? part.en : part.pt}`, '#58f09c');
        return;
      }
      const res = craftWeapon(rec.id);
      if (res.ok) {
        setFlash(`${en ? 'FORGED & EQUIPPED' : 'FORJADA E EQUIPADA'}: ${en ? part.en : part.pt}!`, '#ffe066');
      } else {
        setFlash(en ? 'NOT ENOUGH SCRAP / MATERIALS' : 'PEÇAS OU MATERIAIS INSUFICIENTES', '#ff7b7b');
        sfx('mnav', 0.6);
      }
    } else {
      const list = getOwnedWeaponsList();
      const entry = list[selIdx];
      const core = FUSION_CORES[fusionCoreIdx] || FUSION_CORES[0];
      if (!entry || !core) return;
      const res = fuseWeaponElement(entry.id, core.matId);
      if (res.ok) {
        setFlash(`${en ? 'FUSED!' : 'FUSÃO OK!'} NV${res.newLevel} • OVERCLOCK +${res.overclock}`, core.color);
      } else if (res.reason === 'max') {
        setFlash(en ? 'WEAPON AT MAX LV & OC' : 'ARMA JÁ NO NV E OVERCLOCK MÁX!', '#7fe8ff');
        sfx('mnav', 0.7);
      } else {
        setFlash(en ? `NEED 1 ${core.en} + ${core.scrapCost} SCRAP` : `PRECISA 1 ${core.pt} + ${core.scrapCost}P`, '#ff7b7b');
        sfx('mnav', 0.6);
      }
    }
    return;
  }

  if (G.labModal === 'skill_training') {
    const mode = TRAINING_MODES[selIdx];
    if (!mode) return;
    closeLabModal();
    _hooks.onStartDrill(mode.id);
    return;
  }

  if (G.labModal === 'room_decor_hub') {
    const list = getFilteredDecorList();
    const dec = list[selIdx];
    if (!dec) return;
    if (craftDecor(dec.id)) {
      const qty = (PROG.ownedDecor && PROG.ownedDecor[dec.id]) || 1;
      setFlash(`${en ? 'CRAFTED' : 'FABRICADO'}: ${en ? dec.en : dec.pt} (x${qty})`, dec.color);
    } else {
      setFlash(en ? 'NOT ENOUGH SCRAP / MATERIALS' : 'PEÇAS OU MATERIAIS INSUFICIENTES', '#ff7b7b');
      sfx('mnav', 0.6);
    }
  }
}

function handleRespec() {
  const en = CFG.lang === 'en';
  const refund = respecAttributes();
  if (refund > 0) setFlash(en ? `REFUNDED +${formatAttrNumber(refund)} PTS` : `DEVOLVIDOS +${formatAttrNumber(refund)} PTS`, '#ffe066');
  else setFlash(en ? 'ALREADY AT BASE STATS' : 'ATRIBUTOS JÁ ESTÃO NO BASE', '#7fe8ff');
}

function handleApplyPreset(presetId) {
  const en = CFG.lang === 'en';
  const pr = ATTR_PRESETS.find((p) => p.id === presetId);
  const res = applyAttributePreset(presetId);
  if (res.levelsGained > 0) {
    setFlash(`${en ? pr.en : pr.pt}: +${res.levelsGained} NVS (-${formatAttrNumber(res.spent)} PT)`, pr.color);
  } else {
    setFlash(en ? 'NOT ENOUGH PTS FOR PRESET' : 'PONTOS INSUFICIENTES P/ PRESET', '#ff7b7b');
  }
}

export function labModalKey(e) {
  if (!G.labModal) return false;
  const c = e.code;
  e.preventDefault();
  if (e.repeat && (c === 'Enter' || c === 'Space' || c === 'Escape' || c === 'KeyR' || c === 'Tab')) return true;
  if (c === 'Escape' || c === 'Backspace' || c === 'KeyE' || KM[c] === 'S') {
    closeLabModal();
  } else if (c === 'ArrowUp' || c === 'KeyW') {
    moveSel(-1);
  } else if (c === 'ArrowDown' || c === 'KeyS') {
    moveSel(1);
  } else if (c === 'Tab' && G.labModal === 'weapon_forge') {
    forgeTab = forgeTab === 'craft' ? 'fusion' : 'craft';
    selIdx = 0; scrollOff = 0; sfx('cardsw');
  } else if ((c === 'ArrowLeft' || c === 'KeyA') && G.labModal === 'weapon_forge') {
    if (forgeTab === 'fusion') {
      fusionCoreIdx = (fusionCoreIdx + FUSION_CORES.length - 1) % FUSION_CORES.length;
      sfx('mnav');
    } else {
      forgeTab = 'fusion'; selIdx = 0; scrollOff = 0; sfx('cardsw');
    }
  } else if ((c === 'ArrowRight' || c === 'KeyD') && G.labModal === 'weapon_forge') {
    if (forgeTab === 'fusion') {
      fusionCoreIdx = (fusionCoreIdx + 1) % FUSION_CORES.length;
      sfx('mnav');
    } else {
      forgeTab = 'fusion'; selIdx = 0; scrollOff = 0; sfx('cardsw');
    }
  } else if (c === 'Enter' || c === 'Space' || c === 'KeyZ' || KM[c] === 'J') {
    confirmSelected();
  } else if (c === 'KeyR' && G.labModal === 'attributes_hub') {
    handleRespec();
  }
  return true;
}

export function labModalPad(gp, B) {
  if (!G.labModal || !gp) return false;
  const ax = gp.axes[0] || 0;
  const ay = gp.axes[1] || 0;
  const up = ay < -0.5 || B(12);
  const dn = ay > 0.5 || B(13);
  const lt = ax < -0.5 || B(14) || B(4);
  const rt = ax > 0.5 || B(15) || B(5);
  const ok = B(0);
  const bk = B(1) || B(8) || B(9);
  const sp = B(3);
  if (up && !padPrev.up) moveSel(-1);
  if (dn && !padPrev.dn) moveSel(1);
  if (lt && !padPrev.lt && G.labModal === 'weapon_forge') {
    if (forgeTab === 'fusion') fusionCoreIdx = (fusionCoreIdx + FUSION_CORES.length - 1) % FUSION_CORES.length;
    else { forgeTab = 'fusion'; selIdx = 0; scrollOff = 0; }
    sfx('cardsw');
  }
  if (rt && !padPrev.rt && G.labModal === 'weapon_forge') {
    if (forgeTab === 'fusion') fusionCoreIdx = (fusionCoreIdx + 1) % FUSION_CORES.length;
    else { forgeTab = 'fusion'; selIdx = 0; scrollOff = 0; }
    sfx('cardsw');
  }
  if (ok && !padPrev.ok) confirmSelected();
  if (bk && !padPrev.bk) closeLabModal();
  if (sp && !padPrev.sp && G.labModal === 'attributes_hub') handleRespec();
  padPrev.up = up; padPrev.dn = dn; padPrev.lt = lt; padPrev.rt = rt; padPrev.ok = ok; padPrev.bk = bk; padPrev.sp = sp;
  return true;
}

export function labModalPointer(e) {
  if (!G.labModal) return false;
  const lp = lpt(e);
  const x = ((lp.x - G.CVR.x) * G.W) / Math.max(1, G.CVR.w);
  const y = ((lp.y - G.CVR.y) * G.H) / Math.max(1, G.CVR.h);
  const inRect = (r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

  if (inRect(modalRects.close)) { closeLabModal(); return true; }
  for (const t of modalRects.tabs || []) {
    if (inRect(t)) {
      if (G.labModal === 'weapon_forge') {
        forgeTab = t.id; selIdx = 0; scrollOff = 0; sfx('cardsw');
      } else if (G.labModal === 'room_decor_hub') {
        decorFilter = t.id; selIdx = 0; scrollOff = 0; sfx('cardsw');
      }
      return true;
    }
  }
  for (const ch of modalRects.chips || []) {
    if (inRect(ch)) {
      if (G.labModal === 'attributes_hub') handleApplyPreset(ch.id);
      else if (G.labModal === 'weapon_forge') { fusionCoreIdx = ch.idx; sfx('mnav'); }
      return true;
    }
  }
  if (inRect(modalRects.extraBtn)) {
    if (G.labModal === 'attributes_hub') handleRespec();
    else if (G.labModal === 'skill_training') {
      const el = _hooks.onCycleDummyElement();
      setFlash(`ELEMENTO DO BONECO: ${(ELEMENTS[el] && ELEMENTS[el].pt) || el}`, (ELEMENTS[el] && ELEMENTS[el].color) || '#7fe8ff');
    } else if (G.labModal === 'room_decor_hub') {
      closeLabModal();
      _hooks.onGoToPlayerRoom();
    }
    return true;
  }
  for (const row of modalRects.rows) {
    if (inRect(row)) {
      if (selIdx === row.idx) confirmSelected();
      else { selIdx = row.idx; sfx('mnav'); }
      return true;
    }
  }
  if (modalRects.box && !inRect(modalRects.box)) {
    closeLabModal();
    return true;
  }
  return true;
}

function formatMatNeeds(mats) {
  const parts = [];
  for (const [id, qty] of Object.entries(mats || {})) {
    const have = (PROG.materials && PROG.materials[id]) || 0;
    const def = MATERIAL_CATALOG[id];
    const lbl = def ? def.pt.split(' ')[0].slice(0, 5) : id.slice(0, 4);
    parts.push(`${lbl}:${have}/${qty}`);
  }
  return parts.join(' ');
}

function drawWeaponPixelPreview(part, x, y, w, h) {
  const el = (part && ELEMENTS[part.element]) || ELEMENTS.neutral;
  R('#06111e', x, y, w, h);
  R(el.color, x, y, w, 1);
  R(el.color, x, y + h - 1, w, 1);
  const cx = (x + w / 2) | 0;
  const cy = (y + h / 2) | 0;
  if (part && part.weaponKind === 'sword') {
    // Espada energética 16-bit
    R('#283c54', cx - 18, cy - 2, 8, 5);
    R('#ffe066', cx - 10, cy - 5, 3, 11);
    R(el.color, cx - 7, cy - 3, 24, 6);
    R('#ffffff', cx - 5, cy - 1, 20, 2);
  } else {
    // Canhão Buster 16-bit
    R('#1e324a', cx - 18, cy - 7, 22, 14);
    R('#3e5e80', cx - 16, cy - 5, 16, 4);
    R(el.color, cx - 10, cy - 1, 10, 4);
    R('#142236', cx + 4, cy - 5, 8, 10);
    R(el.color, cx + 12, cy - 4, 6, 8);
    R('#ffffff', cx + 14, cy - 2, 4, 4);
  }
}

function drawDecorThumb(def, x, y, w, h) {
  R('#061220', x, y, w, h);
  R(def.color, x, y, w, 1);
  R(def.color, x, y + h - 1, w, 1);
  const cx = (x + w / 2) | 0;
  const cy = (y + h / 2) | 0;
  if (def.kind === 'platform') {
    R('#15325c', x + 4, cy - 3, w - 8, 7);
    R(def.color, x + 4, cy - 3, w - 8, 2);
  } else if (def.id === 'star_window') {
    R('#040a18', x + 4, y + 4, w - 8, h - 8);
    R('#38bdf8', x + w - 11, y + 6, 4, 4);
    R('#ffffff', x + 7, y + 7, 2, 2);
    R('#ffffff', x + 13, y + 12, 2, 2);
  } else if (def.id === 'poster_redscar') {
    R('#4a141c', x + 6, y + 3, w - 12, h - 6);
    R('#ff5a3c', cx - 4, cy - 4, 8, 6);
    R('#ffe066', cx - 3, cy - 2, 6, 2);
  } else if (def.id === 'plasma_lamp') {
    R(def.color, cx - 2, y + 4, 4, h - 8);
    R('#ffffff', cx - 1, y + 5, 2, h - 10);
  } else if (def.id === 'orbby_banner') {
    R('#0d2638', x + 4, cy - 5, w - 8, 10);
    R('#58f09c', x + 6, cy - 1, w - 12, 2);
  } else if (def.id === 'cyber_sofa') {
    R('#1d3d63', x + 4, cy - 2, w - 8, 8);
    R(def.color, x + 5, cy + 5, w - 10, 2);
  } else if (def.id === 'tech_desk') {
    R('#091b2a', x + 5, y + 5, 8, 6);
    R('#091b2a', x + 15, y + 5, 8, 6);
    R('#58f09c', x + 6, y + 6, 6, 1);
    R('#52dcff', x + 16, y + 6, 6, 1);
    R('#273b54', x + 4, cy + 3, w - 8, 3);
  } else if (def.id === 'armor_stand') {
    R('#ffe066', cx - 3, y + 4, 6, 4);
    R('#38bdf8', cx - 5, y + 9, 10, 7);
    R('#38bdf8', cx - 4, y + 17, 3, 4);
    R('#38bdf8', cx + 1, y + 17, 3, 4);
  } else if (def.id === 'holo_trophy') {
    R('#fbbf24', cx - 4, y + 5, 8, 7);
    R('#ffe878', cx - 2, y + 12, 4, 4);
    R('#fbbf24', cx - 5, y + 16, 10, 3);
  } else if (def.id === 'neon_plant') {
    R('#2b3c54', cx - 4, y + 14, 8, 6);
    R('#34d399', cx - 6, y + 7, 12, 6);
    R('#a7f3d0', cx - 3, y + 4, 6, 4);
  } else {
    R('#25153d', cx - 5, y + 3, 10, h - 6);
    R('#e879f9', cx - 5, y + 3, 10, 2);
    R('#58f09c', cx - 3, y + 8, 6, 5);
  }
}

export function drawLabModal() {
  if (!G.labModal) return;
  if (flashTick > 0) flashTick--;
  const { g, W, H } = G;
  const en = CFG.lang === 'en';

  g.fillStyle = 'rgba(2, 8, 18, 0.80)';
  g.fillRect(0, 0, W, H);

  const bw = Math.min(436, W - 10);
  const bh = G.labModal === 'attributes_hub' ? 242 : 232;
  const bx = ((W - bw) / 2) | 0;
  const by = Math.max(4, ((Math.min(H, 288) - bh) / 2) | 0);
  modalRects = { box: { x: bx, y: by, w: bw, h: bh }, close: null, backBtn: null, rows: [], tabs: [], chips: [], extraBtn: null };

  const accent = G.labModal === 'attributes_hub' ? '#58f09c'
    : G.labModal === 'weapon_forge' ? '#ff8a3d'
      : G.labModal === 'skill_training' ? '#ffe066'
        : '#e879f9';

  R('#071324', bx, by, bw, bh);
  R(accent, bx, by, bw, 2);
  R(accent, bx, by + bh - 2, bw, 2);
  R(accent, bx, by, 2, bh);
  R(accent, bx + bw - 2, by, 2, bh);

  const closeR = { x: bx + bw - 22, y: by + 5, w: 16, h: 13 };
  modalRects.close = closeR;
  R('#2c1420', closeR.x, closeR.y, closeR.w, closeR.h);
  R('#ff6b80', closeR.x, closeR.y, closeR.w, 1);
  R('#ff6b80', closeR.x, closeR.y + closeR.h - 1, closeR.w, 1);
  ptx('X', closeR.x + closeR.w / 2, closeR.y + 3, '#ffd0d8', 1);

  if (G.labModal === 'attributes_hub') {
    const charId = getActiveCharId();
    syncActiveCharProg();
    const charLabel = charId.toUpperCase();
    ptx(
      en ? `ATTRIBUTES [${charLabel} LV ${PROG.level}]` : `ATRIBUTOS [${charLabel} NV ${PROG.level}]`,
      bx + 10, by + 7, '#58f09c', 1, 'left'
    );
    ptx(`${en ? 'PTS' : 'PONTOS'}: ${formatAttrNumber(PROG.attrPoints || 0)}`, bx + bw - 30, by + 7, '#ffe066', 1, 'right');

    // Faixa de Presets de Build (1 clique distribui pontos disponíveis)
    const pY = by + 20;
    const pW = Math.floor((bw - 20 - 9) / ATTR_PRESETS.length);
    for (let i = 0; i < ATTR_PRESETS.length; i++) {
      const pr = ATTR_PRESETS[i];
      const px = bx + 10 + i * (pW + 3);
      R('#0d2036', px, pY, pW, 12);
      R(pr.color, px, pY + 11, pW, 1);
      ptx(en ? pr.en : pr.pt, px + pW / 2, pY + 2, pr.color, 1);
      modalRects.chips.push({ id: pr.id, x: px, y: pY, w: pW, h: 12 });
    }

    // Preview ao vivo Atual -> Próximo do atributo selecionado
    const selDef = ATTR_DEFS[selIdx] || ATTR_DEFS[0];
    const deltaStr = getAttrDeltaPreview(PROG.attributes, selDef.id, charId);
    R('#0a1c30', bx + 10, by + 35, bw - 20, 13);
    ptx(`${selDef.short}: ${deltaStr}`, bx + bw / 2, by + 38, selDef.color, 1);

    const rowX = bx + 10, rowW = bw - 20, rowH = 23, gap = 2, y0 = by + 51;
    for (let i = 0; i < ATTR_DEFS.length; i++) {
      const def = ATTR_DEFS[i];
      const lv = Math.max(0, (PROG.attributes && PROG.attributes[def.id]) | 0);
      const cost = getAttrUpgradeCost(lv);
      const canBuy = cost !== null && (PROG.attrPoints || 0) >= cost;
      const ry = y0 + i * (rowH + gap);
      const sel = i === selIdx;

      R(sel ? '#13324d' : '#0b192b', rowX, ry, rowW, rowH);
      R(def.color, rowX, ry, 4, rowH);
      if (sel) {
        R('#58f09c', rowX, ry, rowW, 1);
        R('#58f09c', rowX, ry + rowH - 1, rowW, 1);
      }

      ptx(`${def.short} ${en ? def.nameEn : def.namePt}`, rowX + 9, ry + 3, def.color, 1, 'left');
      ptx(en ? def.descEn : def.descPt, rowX + 9, ry + 13, '#8cb4d4', 1, 'left');

      const barX = rowX + rowW - 140, barY = ry + 13, barW = 68, barH = 5;
      R('#07101c', barX, barY, barW, barH);
      const fw = Math.round(((lv / MAX_ATTR_LEVEL) * (barW - 2)));
      if (fw > 0) R(def.color, barX + 1, barY + 1, fw, barH - 2);
      ptx(`NV ${lv}/${MAX_ATTR_LEVEL}`, barX + barW / 2, ry + 3, '#ffffff', 1);

      const tag = cost === null ? 'MAX' : `+1 (${formatAttrNumber(cost)})`;
      R(canBuy ? '#134a36' : '#1b2434', rowX + rowW - 66, ry + 4, 60, 14);
      ptx(tag, rowX + rowW - 36, ry + 8, canBuy ? '#58f09c' : '#8598ad', 1);

      modalRects.rows.push({ idx: i, x: rowX, y: ry, w: rowW, h: rowH });
    }

    const rb = { x: bx + 10, y: by + bh - 27, w: 92, h: 13 };
    modalRects.extraBtn = rb;
    R('#241830', rb.x, rb.y, rb.w, rb.h);
    R('#e879f9', rb.x, rb.y, rb.w, 1);
    R('#e879f9', rb.x, rb.y + rb.h - 1, rb.w, 1);
    ptx(en ? 'RESPEC [R]' : 'RESETAR [R]', rb.x + rb.w / 2, rb.y + 3, '#f5c2ff', 1);

    const b = computeAttributeBonuses(PROG.attributes, charId);
    const coreTxt = b.bossGearActive ? `EN+${Math.round(b.bossGearBonusPct * 100)}%` : 'EN:OFF';
    ptx(
      `HP:${32 + b.maxHpBonus} ATQ+${Math.round(b.atkPct * 100)}% VEL+${Math.round(b.spdPct * 100)}% ${coreTxt}`,
      bx + bw - 10, by + bh - 24, '#9eeeff', 1, 'right'
    );
  } else if (G.labModal === 'weapon_forge') {
    ptx(en ? 'WEAPON FORGE 2.0' : 'FORJA DE ARMAS 2.0', bx + 10, by + 7, '#ff8a3d', 1, 'left');
    ptx(`${PROG.scrap}P`, bx + bw - 30, by + 7, '#ffe066', 1, 'right');

    // Abas: FORJAR | FUSÃO ELEMENTAL
    const tDefs = [
      { id: 'craft',  pt: 'FORJAR ARMAS',    en: 'CRAFT WEAPONS' },
      { id: 'fusion', pt: 'FUSÃO ELEMENTAL', en: 'ELEM. FUSION'  },
    ];
    for (let i = 0; i < tDefs.length; i++) {
      const td = tDefs[i];
      const tx = bx + 10 + i * 114;
      const on = forgeTab === td.id;
      R(on ? '#3c2214' : '#0b1b30', tx, by + 20, 110, 14);
      R(on ? '#ff8a3d' : '#2a4d6e', tx, by + 33, 110, 1);
      ptx(en ? td.en : td.pt, tx + 55, by + 24, on ? '#ffffff' : '#8cb4d4', 1);
      modalRects.tabs.push({ id: td.id, x: tx, y: by + 20, w: 110, h: 14 });
    }

    if (forgeTab === 'craft') {
      const vis = 4;
      if (selIdx >= WEAPON_RECIPES.length) selIdx = 0;
      if (selIdx < scrollOff) scrollOff = selIdx;
      if (selIdx >= scrollOff + vis) scrollOff = Math.max(0, selIdx - vis + 1);
      const rowX = bx + 10, rowW = bw - 20, rowH = 38, gap = 3, y0 = by + 38;
      for (let v = 0; v < vis && scrollOff + v < WEAPON_RECIPES.length; v++) {
        const idx = scrollOff + v;
        const rec = WEAPON_RECIPES[idx];
        const part = PART_CATALOG[rec.partId];
        const el = ELEMENTS[part.element] || ELEMENTS.neutral;
        const owned = !!(PROG.ownedParts && PROG.ownedParts[rec.partId]);
        const eq = PROG.equipped && PROG.equipped.weapon === rec.partId;
        const craftable = canCraftRecipe(rec);
        const ry = y0 + v * (rowH + gap);
        const sel = idx === selIdx;

        R(sel ? '#242038' : '#0b192b', rowX, ry, rowW, rowH);
        R(el.color, rowX, ry, 4, rowH);
        if (sel) {
          R('#ff8a3d', rowX, ry, rowW, 1);
          R('#ff8a3d', rowX, ry + rowH - 1, rowW, 1);
        }

        drawWeaponPixelPreview(part, rowX + 8, ry + 5, 44, 28);
        ptx(`[${el.badge}] ${en ? part.en : part.pt}`, rowX + 58, ry + 4, el.color, 1, 'left');
        ptx(en ? part.descEn : part.descPt, rowX + 58, ry + 15, '#c4dff5', 1, 'left');
        ptx(
          owned ? (en ? 'OWNED — EQUIP NOW' : 'FORJADA — CLIQUE P/ EQUIPAR') : `${rec.scrapCost}P  ${formatMatNeeds(rec.materials)}`,
          rowX + 58, ry + 26, owned ? '#58f09c' : '#ffe066', 1, 'left'
        );

        const actTxt = eq ? (en ? 'EQUIPPED' : 'EQUIPADA') : owned ? (en ? 'EQUIP' : 'EQUIPAR') : (en ? 'FORGE' : 'FORJAR');
        R(eq ? '#114034' : craftable || owned ? '#402612' : '#1b2230', rowX + rowW - 64, ry + 10, 58, 17);
        ptx(actTxt, rowX + rowW - 35, ry + 15, eq ? '#58f09c' : craftable || owned ? '#ffe066' : '#7f92a8', 1);

        modalRects.rows.push({ idx, x: rowX, y: ry, w: rowW, h: rowH });
      }
    } else {
      // Aba FUSÃO ELEMENTAL: escolhe núcleo + arma possuída para +NV & Overclock!
      const cY = by + 38;
      const cW = Math.floor((bw - 20 - 9) / FUSION_CORES.length);
      for (let i = 0; i < FUSION_CORES.length; i++) {
        const core = FUSION_CORES[i];
        const cx = bx + 10 + i * (cW + 3);
        const have = (PROG.materials && PROG.materials[core.matId]) || 0;
        const on = i === fusionCoreIdx;
        R(on ? '#1d324d' : '#0b192b', cx, cY, cW, 18);
        R(on ? core.color : '#294462', cx, cY + 17, cW, 1);
        ptx(`${core.pt.split(' ')[1] || core.pt.slice(0, 5)} x${have}`, cx + cW / 2, cY + 5, have > 0 ? core.color : '#687d94', 1);
        modalRects.chips.push({ idx: i, x: cx, y: cY, w: cW, h: 18 });
      }

      const list = getOwnedWeaponsList();
      const core = FUSION_CORES[fusionCoreIdx] || FUSION_CORES[0];
      const vis = 4;
      if (selIdx >= list.length) selIdx = Math.max(0, list.length - 1);
      if (selIdx < scrollOff) scrollOff = selIdx;
      if (selIdx >= scrollOff + vis) scrollOff = Math.max(0, selIdx - vis + 1);
      const rowX = bx + 10, rowW = bw - 20, rowH = 33, gap = 3, y0 = by + 60;
      for (let v = 0; v < vis && scrollOff + v < list.length; v++) {
        const idx = scrollOff + v;
        const entry = list[idx];
        const el = ELEMENTS[entry.def.element] || ELEMENTS.neutral;
        const oc = (PROG.overclockedWeapons && PROG.overclockedWeapons[entry.id]) || 0;
        const ry = y0 + v * (rowH + gap);
        const sel = idx === selIdx;

        R(sel ? '#1b2b44' : '#0b192b', rowX, ry, rowW, rowH);
        R(el.color, rowX, ry, 4, rowH);
        if (sel) {
          R(core.color, rowX, ry, rowW, 1);
          R(core.color, rowX, ry + rowH - 1, rowW, 1);
        }
        drawWeaponPixelPreview(entry.def, rowX + 8, ry + 4, 40, 25);
        ptx(`${en ? entry.def.en : entry.def.pt}  NV${entry.st.level}/${MAX_PART_LEVEL}`, rowX + 54, ry + 5, el.color, 1, 'left');
        ptx(`OVERCLOCK: +${oc}/3 (+${oc * 8}% ATQ) • CUSTO: 1 ${core.pt} + ${core.scrapCost}P`, rowX + 54, ry + 18, '#b8d8f0', 1, 'left');

        const canFuse = ((PROG.materials && PROG.materials[core.matId]) || 0) >= 1 && PROG.scrap >= core.scrapCost && !(entry.st.level >= MAX_PART_LEVEL && oc >= 3);
        R(canFuse ? '#382214' : '#1b2230', rowX + rowW - 62, ry + 8, 56, 17);
        ptx(en ? 'FUSE +' : 'FUNDIR +', rowX + rowW - 34, ry + 13, canFuse ? core.color : '#7b8fa6', 1);
        modalRects.rows.push({ idx, x: rowX, y: ry, w: rowW, h: rowH });
      }
    }
  } else if (G.labModal === 'skill_training') {
    ptx(en ? 'SKILL TRAINING & TIMED DRILLS' : 'TREINO DE HABILIDADES & DESAFIOS', bx + 10, by + 7, '#ffe066', 1, 'left');
    const recs = PROG.labRecords || {};
    R('#0a1c30', bx + 10, by + 22, bw - 20, 16);
    ptx(
      `RECORDE DPS 15S: ${recs.bestDps15s || 0}  •  PERFECT: ${recs.perfectDrillCleared ? 'OK' : '--'}  •  RUAS: ${recs.laneDrillCleared ? 'OK' : '--'}`,
      bx + bw / 2, by + 26, '#9eeeff', 1
    );

    const rowX = bx + 10, rowW = bw - 20, rowH = 29, gap = 2, y0 = by + 40;
    for (let i = 0; i < TRAINING_MODES.length; i++) {
      const m = TRAINING_MODES[i];
      const ry = y0 + i * (rowH + gap);
      const sel = i === selIdx;
      R(sel ? '#1a2e48' : '#0b192b', rowX, ry, rowW, rowH);
      R(m.col, rowX, ry, 4, rowH);
      if (sel) {
        R(m.col, rowX, ry, rowW, 1);
        R(m.col, rowX, ry + rowH - 1, rowW, 1);
      }
      ptx(en ? m.en : m.pt, rowX + 10, ry + 4, m.col, 1, 'left');
      ptx(en ? m.descEn : m.descPt, rowX + 10, ry + 15, '#b8d8f0', 1, 'left');
      R('#143a2e', rowX + rowW - 60, ry + 6, 54, 16);
      ptx(en ? 'START' : 'INICIAR', rowX + rowW - 33, ry + 10, '#58f09c', 1);
      modalRects.rows.push({ idx: i, x: rowX, y: ry, w: rowW, h: rowH });
    }

    const curEl = ELEMENTS[_hooks.getDummyElement()] || ELEMENTS.fire;
    const eb = { x: bx + 10, y: by + bh - 30, w: 176, h: 14 };
    modalRects.extraBtn = eb;
    R('#102338', eb.x, eb.y, eb.w, eb.h);
    R(curEl.color, eb.x, eb.y, eb.w, 1);
    R(curEl.color, eb.x, eb.y + eb.h - 1, eb.w, 1);
    ptx(`ELEMENTO BONECO: ${curEl.pt} ↻`, eb.x + eb.w / 2, eb.y + 4, curEl.color, 1);
  } else if (G.labModal === 'room_decor_hub') {
    ptx(en ? 'ROOM DECOR FABRICATOR 2.0' : 'OFICINA DE ORNAMENTAÇÃO 2.0', bx + 10, by + 7, '#e879f9', 1, 'left');
    ptx(`${PROG.scrap}P`, bx + bw - 30, by + 7, '#ffe066', 1, 'right');

    // Filtros de categoria (TODOS | BLOCOS | PISO | PAREDE) + Botão IR P/ SALA ->
    const fDefs = [
      { id: 'all',      pt: 'TODOS',  en: 'ALL'    },
      { id: 'platform', pt: 'BLOCOS', en: 'BLOCKS' },
      { id: 'floor',    pt: 'PISO',   en: 'FLOOR'  },
      { id: 'wall',     pt: 'PAREDE', en: 'WALL'   },
    ];
    for (let i = 0; i < fDefs.length; i++) {
      const fd = fDefs[i];
      const fx = bx + 10 + i * 62;
      const on = decorFilter === fd.id;
      R(on ? '#371b52' : '#0b1b30', fx, by + 20, 58, 13);
      R(on ? '#e879f9' : '#2a4d6e', fx, by + 32, 58, 1);
      ptx(en ? fd.en : fd.pt, fx + 29, by + 23, on ? '#ffffff' : '#9ab4d0', 1);
      modalRects.tabs.push({ id: fd.id, x: fx, y: by + 20, w: 58, h: 13 });
    }
    const goR = { x: bx + bw - 96, y: by + 20, w: 86, h: 13 };
    modalRects.extraBtn = goR;
    R('#153b32', goR.x, goR.y, goR.w, goR.h);
    R('#58f09c', goR.x, goR.y + 12, goR.w, 1);
    ptx(en ? 'GO TO ROOM →' : 'IR P/ SALA →', goR.x + goR.w / 2, goR.y + 3, '#8affbe', 1);

    const list = getFilteredDecorList();
    const vis = 4;
    if (selIdx >= list.length) selIdx = Math.max(0, list.length - 1);
    if (selIdx < scrollOff) scrollOff = selIdx;
    if (selIdx >= scrollOff + vis) scrollOff = Math.max(0, selIdx - vis + 1);
    const rowX = bx + 10, rowW = bw - 20, rowH = 38, gap = 3, y0 = by + 38;
    for (let v = 0; v < vis && scrollOff + v < list.length; v++) {
      const idx = scrollOff + v;
      const dec = list[idx];
      const owned = (PROG.ownedDecor && PROG.ownedDecor[dec.id]) || 0;
      const canMake = canCraftDecor(dec.id);
      const ry = y0 + v * (rowH + gap);
      const sel = idx === selIdx;

      R(sel ? '#25183d' : '#0b192b', rowX, ry, rowW, rowH);
      R(dec.color, rowX, ry, 4, rowH);
      if (sel) {
        R('#e879f9', rowX, ry, rowW, 1);
        R('#e879f9', rowX, ry + rowH - 1, rowW, 1);
      }

      drawDecorThumb(dec, rowX + 8, ry + 5, 28, 28);
      const kindTag = dec.kind === 'platform' ? 'PLAT' : dec.kind === 'wall' ? 'PAR' : 'PISO';
      ptx(`[${kindTag}] ${en ? dec.en : dec.pt} (x${owned})`, rowX + 42, ry + 5, dec.color, 1, 'left');
      ptx(en ? dec.descEn : dec.descPt, rowX + 42, ry + 16, '#c4dff5', 1, 'left');
      const matsStr = formatMatNeeds(dec.materials);
      ptx(`${dec.scrapCost}P ${matsStr}`, rowX + 42, ry + 26, '#ffe066', 1, 'left');

      R(canMake ? '#391c52' : '#1b2230', rowX + rowW - 60, ry + 10, 54, 17);
      ptx(en ? 'MAKE +1' : 'CRIAR +1', rowX + rowW - 33, ry + 15, canMake ? '#f5b8ff' : '#7f92a8', 1);

      modalRects.rows.push({ idx, x: rowX, y: ry, w: rowW, h: rowH });
    }
  }

  const footY = by + bh - 12;
  if (flashTick > 0 && flashMsg) {
    ptx(flashMsg, bx + bw / 2, footY, flashCol, 1);
  } else {
    ptx(
      en ? 'UP/DN SELECT • ENTER/TAP CONFIRM • TAB SWITCH • ESC CLOSE' : '↑/↓ SELECIONAR • ENTER/TOCAR CONFIRMAR • TAB ABA • ESC FECHAR',
      bx + bw / 2, footY, '#7ea8c9', 1
    );
  }
}
