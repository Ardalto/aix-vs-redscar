/**
 * UpgradeShopUI — Sala de Reparo / Laboratório pixel art na Leaderboard Room.
 * Possui 2 abas:
 *  - PEÇAS: os 5 slots (Capacete, Peitoral, Braços, Pernas, Arma) com elemento,
 *           troca de peças dropadas e barra de desenvolvimento (XP automático por uso).
 *  - EVOLUCAO: Árvore de Evolução permanente (Buster, Carga, Blindagem, Propulsor).
 */

import { G, LB_FLOOR, R } from '../core/GameState.js';
import { CFG, KM } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { ptw, ptx } from '../core/PixelFont.js';
import { lpt } from '../core/ViewportManager.js';
import { clientEventToBackWallLogical, backWallXToPlayerX } from '../core/RushStage3D.js';
import {
  PROG,
  UPGRADES,
  PART_SLOTS,
  ELEMENTS,
  MAX_PART_LEVEL,
  xpForNextLevel,
  getUpgradeLevel,
  getUpgradeCost,
  canAffordAnyUpgrade,
  purchaseUpgrade,
  getEquippedPart,
  getOwnedPartsBySlot,
  equipPart,
  getArmorSetSynergy,
  getDirectPartUpgradeCost,
  upgradePartWithScrap,
  getPlayerModifiers,
} from '../systems/ProgressionSystem.js';
import { spr } from '../entities/Player.js';
import { getPlayerProfile } from '../systems/LeaderboardSystem.js';

export const TERMINAL_X = 60;
const TERMINAL_W = 28;
const TERMINAL_H = 48;

let activeTab = 'parts'; // 'parts' | 'evo'
let selIdx = 0;
let flashTick = 0;
let flashMsg = '';
let flashCol = '#58f09c';
let shopRects = { rows: [], upBtns: [], tabs: [], close: null, box: null };
const padPrev = { up: false, dn: false, lt: false, rt: false, ok: false, bk: false };
let _shopHooks = { onEnterLabScene: () => {} };

export function setUpgradeShopHooks(hooks = {}) {
  _shopHooks = Object.assign(_shopHooks, hooks);
}

export function activateLeaderboardLabTerminal() {
  if (G.ph !== 'corr' || G.rin || G.paused || G.shopOpen || G.labModal || G.bagOpen) return false;
  for (const k in G.K) G.K[k] = 0;
  sfx('door', 1.15, 0.65);
  _shopHooks.onEnterLabScene();
  return true;
}

function currentListLen() {
  return activeTab === 'parts' ? PART_SLOTS.length : UPGRADES.length;
}

export function isNearUpgradeTerminal() {
  const termPlayerX = backWallXToPlayerX(TERMINAL_X, 'corr');
  return (
    G.scene === 'play' &&
    G.ph === 'corr' &&
    !G.rin &&
    !G.paused &&
    G.p &&
    Math.abs(G.p.x - termPlayerX) <= 30
  );
}

export function openUpgradeShop() {
  // Na Leaderboard Room, o Terminal do Laboratório transporta o jogador para a Cena 3D do Laboratório 2.0
  if (G.ph === 'corr') {
    activateLeaderboardLabTerminal();
    return;
  }
  if (G.shopOpen || G.ph !== 'lab_room' || G.paused) return;
  G.shopOpen = true;
  selIdx = 0;
  flashTick = 0;
  flashMsg = '';
  for (const k in G.K) G.K[k] = 0;
  sfx('mnav', 1.25);
}

export function closeUpgradeShop() {
  if (!G.shopOpen) return;
  G.shopOpen = false;
  flashTick = 0;
  sfx('mnav', 0.85);
}

function switchTab(tab) {
  if (activeTab === tab) return;
  activeTab = tab;
  selIdx = 0;
  flashTick = 0;
  sfx('cardsw');
}

function cycleSlotPart(slotIdx, dir = 1) {
  const sl = PART_SLOTS[slotIdx];
  if (!sl) return;
  const owned = getOwnedPartsBySlot(sl.id);
  const en = CFG.lang === 'en';
  if (owned.length <= 1) {
    flashMsg = en ? 'DEFEAT BOSSES FOR MORE PARTS' : 'DERROTE CHEFES P/ MAIS PEÇAS';
    flashCol = '#7fe8ff';
    flashTick = 60;
    sfx('mnav', 0.75);
    return;
  }
  const curIdx = Math.max(0, owned.findIndex((p) => p.equipped));
  const nextIdx = (curIdx + dir + owned.length) % owned.length;
  const nextPart = owned[nextIdx];
  if (equipPart(nextPart.id)) {
    flashMsg = `${en ? 'EQUIPPED' : 'EQUIPADO'}: ${en ? nextPart.en : nextPart.pt}`;
    flashCol = (ELEMENTS[nextPart.element] && ELEMENTS[nextPart.element].color) || '#58f09c';
    flashTick = 65;
  }
}

function tryConfirmSelected() {
  if (activeTab === 'parts') {
    cycleSlotPart(selIdx, 1);
    return;
  }
  const u = UPGRADES[selIdx];
  if (!u) return;
  const en = CFG.lang === 'en';
  const cost = getUpgradeCost(u.id);
  if (cost === null) {
    flashMsg = en ? 'ALREADY MAX LEVEL' : 'NIVEL MAXIMO ATINGIDO';
    flashCol = '#7fe8ff';
    flashTick = 50;
    sfx('mnav', 0.7);
    return;
  }
  if (purchaseUpgrade(u.id)) {
    flashMsg = en ? 'UPGRADE INSTALLED!' : 'MELHORIA INSTALADA!';
    flashCol = '#58f09c';
    flashTick = 65;
  } else {
    flashMsg = en ? 'NOT ENOUGH PARTS' : 'PEÇAS INSUFICIENTES';
    flashCol = '#ff7b7b';
    flashTick = 55;
    sfx('mnav', 0.6);
  }
}

function tryUpgradeSelectedPart() {
  const sl = PART_SLOTS[selIdx];
  const eq = sl && getEquippedPart(sl.id);
  if (!eq) return;
  const en = CFG.lang === 'en';
  const res = upgradePartWithScrap(eq.id);
  if (res.ok) {
    flashMsg = `${en ? 'UPGRADED' : 'APRIMORADO'}: ${en ? eq.en : eq.pt} → NV${res.newLevel}!`;
    flashCol = '#58f09c';
    flashTick = 65;
  } else if (res.reason === 'max') {
    flashMsg = en ? 'PART ALREADY MAX LV' : 'PEÇA JÁ ESTÁ NO NV MÁXIMO';
    flashCol = '#7fe8ff';
    flashTick = 50;
    sfx('mnav', 0.7);
  } else {
    flashMsg = en ? `NEED ${res.cost} SCRAP` : `PRECISA DE ${res.cost} PEÇAS`;
    flashCol = '#ff7b7b';
    flashTick = 55;
    sfx('mnav', 0.6);
  }
}

export function shopKey(e) {
  if (!G.shopOpen) return false;
  const c = e.code;
  e.preventDefault();
  if (e.repeat && (c === 'Enter' || c === 'Space' || c === 'Escape' || c === 'KeyZ' || c === 'KeyX' || c === 'KeyE' || c === 'KeyU' || c === 'Tab')) {
    return true;
  }
  const len = currentListLen();
  if (c === 'Tab') {
    switchTab(activeTab === 'parts' ? 'evo' : 'parts');
  } else if (c === 'ArrowUp' || c === 'KeyW') {
    selIdx = (selIdx + len - 1) % len;
    sfx('mnav');
  } else if (c === 'ArrowDown' || c === 'KeyS') {
    selIdx = (selIdx + 1) % len;
    sfx('mnav');
  } else if (c === 'ArrowLeft' || c === 'KeyA') {
    if (activeTab === 'parts') cycleSlotPart(selIdx, -1);
    else switchTab('parts');
  } else if (c === 'ArrowRight' || c === 'KeyD') {
    if (activeTab === 'parts') cycleSlotPart(selIdx, 1);
    else switchTab('parts');
  } else if (c === 'KeyU' && activeTab === 'parts') {
    tryUpgradeSelectedPart();
  } else if (c === 'Enter' || c === 'Space' || c === 'KeyZ' || KM[c] === 'J') {
    tryConfirmSelected();
  } else if (c === 'Escape' || c === 'Backspace' || c === 'KeyX' || c === 'KeyE' || KM[c] === 'S') {
    closeUpgradeShop();
  }
  return true;
}

export function shopPad(gp, B) {
  if (!G.shopOpen || !gp) return false;
  const ax = gp.axes[0] || 0;
  const ay = gp.axes[1] || 0;
  const up = ay < -0.5 || B(12);
  const dn = ay > 0.5 || B(13);
  const lt = ax < -0.5 || B(14) || B(4);
  const rt = ax > 0.5 || B(15) || B(5);
  const ok = B(0);
  const bk = B(1) || B(8) || B(9);
  const len = currentListLen();
  if (up && !padPrev.up) { selIdx = (selIdx + len - 1) % len; sfx('mnav'); }
  if (dn && !padPrev.dn) { selIdx = (selIdx + 1) % len; sfx('mnav'); }
  if (lt && !padPrev.lt) {
    if (B(4)) switchTab('parts');
    else if (activeTab === 'parts') cycleSlotPart(selIdx, -1);
    else switchTab('parts');
  }
  if (rt && !padPrev.rt) {
    if (B(5)) switchTab('evo');
    else if (activeTab === 'parts') cycleSlotPart(selIdx, 1);
    else switchTab('parts');
  }
  if (ok && !padPrev.ok) tryConfirmSelected();
  if (bk && !padPrev.bk) closeUpgradeShop();
  padPrev.up = up; padPrev.dn = dn; padPrev.lt = lt; padPrev.rt = rt; padPrev.ok = ok; padPrev.bk = bk;
  return true;
}

export function shopPointer(e) {
  const lp = lpt(e);
  const x = ((lp.x - G.CVR.x) * G.W) / G.CVR.w;
  const y = ((lp.y - G.CVR.y) * G.H) / G.CVR.h;

  if (!G.shopOpen) {
    if (G.ph === 'corr' && !G.rin && !G.paused && !G.labModal) {
      const bw = clientEventToBackWallLogical(e);
      const tx = TERMINAL_X - (TERMINAL_W >> 1);
      const ty = LB_FLOOR - TERMINAL_H;
      // Área clicável abrange o terminal físico E o balão flutuante acima dele
      const inTerminal = bw.x >= tx - 10 && bw.x <= tx + TERMINAL_W + 10 && bw.y >= ty - 18 && bw.y <= LB_FLOOR + 8;
      const inBalloon = bw.x >= 4 && bw.x <= 126 && bw.y >= ty - 46 && bw.y <= ty;
      if (inTerminal || inBalloon) {
        activateLeaderboardLabTerminal();
        return true;
      }
    }
    return false;
  }

  const inRect = (r) => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  if (inRect(shopRects.close)) {
    closeUpgradeShop();
    return true;
  }
  for (const t of shopRects.tabs) {
    if (inRect(t)) {
      switchTab(t.id);
      return true;
    }
  }
  for (const ub of shopRects.upBtns || []) {
    if (inRect(ub)) {
      selIdx = ub.idx;
      tryUpgradeSelectedPart();
      return true;
    }
  }
  for (let i = 0; i < shopRects.rows.length; i++) {
    if (inRect(shopRects.rows[i])) {
      if (selIdx === i) tryConfirmSelected();
      else { selIdx = i; sfx('mnav'); }
      return true;
    }
  }
  if (shopRects.box && !inRect(shopRects.box)) {
    closeUpgradeShop();
    return true;
  }
  return true;
}

function drawGearIcon(x, y) {
  R('#d4951a', x + 1, y + 1, 5, 5);
  R('#ffe066', x + 2, y, 3, 7);
  R('#ffe066', x, y + 2, 7, 3);
  R('#102033', x + 2, y + 2, 3, 3);
}

/**
 * Desenha o terminal físico da Sala de Reparo / Laboratório na Leaderboard Room.
 */
export function drawUpgradeTerminal() {
  const { T } = G;
  const x = (TERMINAL_X - (TERMINAL_W >> 1)) | 0;
  const y = (LB_FLOOR - TERMINAL_H) | 0;
  const avail = canAffordAnyUpgrade();

  R('#1a2538', x - 2, LB_FLOOR - 6, TERMINAL_W + 4, 6);
  R('#4f6685', x - 1, LB_FLOOR - 6, TERMINAL_W + 2, 1);

  R('#25364d', x, y + 6, TERMINAL_W, TERMINAL_H - 12);
  R('#486382', x + 1, y + 7, TERMINAL_W - 2, 2);
  R('#111b2a', x, y + 6, 1, TERMINAL_H - 12);
  R('#111b2a', x + TERMINAL_W - 1, y + 6, 1, TERMINAL_H - 12);

  R('#1b2c42', x + 2, y, TERMINAL_W - 4, 7);
  R(avail ? '#ffd84d' : '#4ec9ff', x + 4, y + 2, TERMINAL_W - 8, 2);

  R('#061824', x + 3, y + 10, TERMINAL_W - 6, 18);
  const pulse = (T >> 4) & 1;
  R(avail ? (pulse ? '#ffe066' : '#58f09c') : '#42d8ff', x + 4, y + 11, TERMINAL_W - 8, 1);
  drawGearIcon(x + 10, y + 16);
  R('#1b3c54', x + 5, y + 25, TERMINAL_W - 10, 1);

  R('#152236', x + 3, y + 31, TERMINAL_W - 6, 9);
  for (let i = 0; i < 4; i++) {
    R(i === ((T >> 4) % 4) ? '#58f09c' : '#325375', x + 5 + i * 5, y + 34, 3, 2);
  }

  if (G.ph === 'corr' && !G.shopOpen && !G.labModal) {
    const en = CFG.lang === 'en';
    const near = isNearUpgradeTerminal();
    const bob = Math.round(Math.sin(T * 0.10) * 2);
    const blink = (T % 48) < 28;
    const { g } = G;

    // Balão chamativo flutuando sobre o Terminal do Laboratório ("Clique aqui e descubra mais")
    const bw = 114;
    const bh = near ? 31 : 25;
    const bx = 6;
    const by = (y - bh - 10 + bob) | 0;
    const borderCol = near ? '#ffe066' : blink ? '#52dcff' : '#7fe8ff';

    // Sombra suave do balão
    g.fillStyle = 'rgba(2, 8, 18, 0.55)';
    g.fillRect(bx + 2, by + 2, bw, bh);

    // Corpo do balão com borda luminosa
    R('rgba(7, 20, 40, 0.96)', bx, by, bw, bh);
    R(borderCol, bx, by, bw, 1);
    R(borderCol, bx, by + bh - 1, bw, 1);
    R(borderCol, bx, by, 1, bh);
    R(borderCol, bx + bw - 1, by, 1, bh);
    // Detalhe brilhante no topo interno
    R('rgba(82, 220, 255, 0.25)', bx + 2, by + 1, bw - 4, 2);

    // Pontinha (triângulo) do balão apontando exatamente para o terminal (TERMINAL_X = 60)
    const tipX = TERMINAL_X | 0;
    const tipBaseY = by + bh;
    g.fillStyle = 'rgba(7, 20, 40, 0.96)';
    g.beginPath();
    g.moveTo(tipX - 5, tipBaseY - 1);
    g.lineTo(tipX + 5, tipBaseY - 1);
    g.lineTo(tipX, tipBaseY + 6);
    g.closePath();
    g.fill();
    g.strokeStyle = borderCol;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(tipX - 5, tipBaseY);
    g.lineTo(tipX, tipBaseY + 6);
    g.lineTo(tipX + 5, tipBaseY);
    g.stroke();

    // Frase do balão: "Clique aqui e descubra mais"
    ptx(en ? 'CLICK HERE AND' : 'CLIQUE AQUI', bx + bw / 2, by + 4, '#ffe878', 1);
    ptx(en ? 'DISCOVER MORE!' : 'E DESCUBRA MAIS', bx + bw / 2, by + 14, '#ffffff', 1);

    if (near) {
      const hint = G.inputMode === 'touch'
        ? (en ? 'TAP TERMINAL' : 'TOCAR')
        : G.inputMode === 'gp'
          ? '↑ / ↓'
          : 'E / ↓ / CLIQUE';
      ptx(hint, bx + bw / 2, by + 22, '#58f09c', 1);
    }
  }
}

/**
 * Faixa compacta no topo direito da Leaderboard Room com Nome cadastrado, Nível, barra de XP e Peças.
 */
export function drawProgressionBadge() {
  if (G.ph !== 'corr' && G.ph !== 'open' && G.ph !== 'lab_room' && G.ph !== 'player_room') return;
  const { g, W } = G;
  const bw = 152, bh = 25, bx = W - bw - 6, by = 4;
  g.fillStyle = 'rgba(7, 18, 34, 0.90)';
  g.fillRect(bx, by, bw, bh);
  g.fillStyle = '#4888b8';
  g.fillRect(bx, by, bw, 1);
  g.fillRect(bx, by + bh - 1, bw, 1);
  g.fillRect(bx, by, 1, bh);
  g.fillRect(bx + bw - 1, by, 1, bh);

  const en = CFG.lang === 'en';
  const prof = getPlayerProfile();
  ptx(`${prof.name.slice(0, 8)} ${en ? 'LV' : 'NV'}${PROG.level}`, bx + 5, by + 3, '#7fe8ff', 1, 'left');
  const scStr = String(PROG.scrap);
  const scW = Math.ceil(ptw(scStr, 1));
  drawGearIcon((bx + bw - 5 - scW - 10) | 0, by + 3);
  ptx(scStr, bx + bw - 5, by + 3, '#ffe066', 1, 'right');

  const barX = bx + 5, barY = by + 15, barW = bw - 10, barH = 5;
  const need = xpForNextLevel(PROG.level);
  const fill = Math.max(0, Math.min(barW - 2, Math.round((PROG.xp / need) * (barW - 2))));
  R('#0b1626', barX, barY, barW, barH);
  if (fill > 0) R('#58f09c', barX + 1, barY + 1, fill, barH - 2);
}

/**
 * Modal pixel art da Sala de Reparo / Laboratório (Peças 5 Slots + Árvore de Evolução).
 */
export function drawUpgradeShop() {
  if (!G.shopOpen) return;
  if (flashTick > 0) flashTick--;
  const { g, W, H } = G;
  const en = CFG.lang === 'en';

  g.fillStyle = 'rgba(3, 8, 18, 0.80)';
  g.fillRect(0, 0, W, H);

  const bw = Math.min(436, W - 12);
  const bh = 222;
  const bx = ((W - bw) / 2) | 0;
  const by = Math.max(6, ((Math.min(H, 288) - bh) / 2) | 0);
  shopRects = { rows: [], upBtns: [], tabs: [], close: null, box: { x: bx, y: by, w: bw, h: bh } };

  R('#091628', bx, by, bw, bh);
  R('#4ec9ff', bx, by, bw, 2);
  R('#4ec9ff', bx, by + bh - 2, bw, 2);
  R('#4ec9ff', bx, by, 2, bh);
  R('#4ec9ff', bx + bw - 2, by, 2, bh);

  // Cabeçalho da Estação Cápsula de Armaduras + Abas + Fechar
  ptx(en ? 'ARMOR CAPSULE' : 'CÁPSULA ARMADURAS', bx + 8, by + 7, '#7fe8ff', 1, 'left');

  const tabW = 74, tabH = 14, tabY = by + 5;
  const t1x = bx + 132;
  const t2x = t1x + tabW + 4;
  const tabsDef = [
    { id: 'parts', x: t1x, y: tabY, w: tabW, h: tabH, label: en ? 'PARTS (5)' : 'PEÇAS (5)' },
    { id: 'evo',   x: t2x, y: tabY, w: tabW, h: tabH, label: en ? 'EVOLUTION' : 'EVOLUCAO' },
  ];
  for (const tb of tabsDef) {
    shopRects.tabs.push(tb);
    const on = activeTab === tb.id;
    R(on ? '#16426b' : '#0e1f36', tb.x, tb.y, tb.w, tb.h);
    R(on ? '#7fe8ff' : '#2a4a6e', tb.x, tb.y, tb.w, 1);
    R(on ? '#7fe8ff' : '#2a4a6e', tb.x, tb.y + tb.h - 1, tb.w, 1);
    ptx(tb.label, tb.x + tb.w / 2, tb.y + 3, on ? '#ffffff' : '#85adc9', 1);
  }

  const closeW = 44, closeH = 14, closeX = bx + bw - closeW - 6, closeY = by + 5;
  shopRects.close = { x: closeX, y: closeY, w: closeW, h: closeH };
  R('#1a2c44', closeX, closeY, closeW, closeH);
  R('#e06a6a', closeX, closeY, closeW, 1);
  R('#e06a6a', closeX, closeY + closeH - 1, closeW, 1);
  ptx(en ? 'EXIT' : 'SAIR', closeX + closeW / 2, closeY + 3, '#ffd4d4', 1);

  // Faixa de status do jogador (Personagem + NV + Sinergia de Set + Peças)
  const prof = getPlayerProfile();
  const charTag = G.CUR ? G.CUR.nome.toUpperCase() : 'AIX';
  const syn = getArmorSetSynergy();
  const synCol = (ELEMENTS[syn.element] && ELEMENTS[syn.element].color) || '#7fe8ff';
  R('#0d2238', bx + 6, by + 22, bw - 12, 16);
  ptx(`${charTag} ${en ? 'LV' : 'NV'}${PROG.level} (${prof.name.slice(0, 6)}) • ${en ? syn.labelEn : syn.labelPt}`, bx + 10, by + 26, syn.bonusPct > 0 ? synCol : '#8be6ff', 1, 'left');
  const pTxt = `${PROG.scrap}`;
  const pW = Math.ceil(ptw(pTxt, 1));
  drawGearIcon((bx + bw - 11 - pW - 10) | 0, by + 26);
  ptx(pTxt, bx + bw - 11, by + 26, '#ffe066', 1, 'right');

  if (activeTab === 'parts') {
    // Painel esquerdo: Preview Ao Vivo da Cápsula de Estase + Stats Totais
    const pvX = bx + 6, pvY = by + 42, pvW = 88, pvH = 154;
    const mods = getPlayerModifiers();
    const wEl = ELEMENTS[mods.weaponElement] || ELEMENTS.neutral;
    R('#071321', pvX, pvY, pvW, pvH);
    R(wEl.color, pvX, pvY, pvW, 1);
    R(wEl.color, pvX, pvY + pvH - 1, pvW, 1);
    R('#1d3d5e', pvX, pvY, 1, pvH);
    R('#1d3d5e', pvX + pvW - 1, pvY, 1, pvH);

    // Tubo de vidro + feixe scanner + sprite real do personagem
    R('#0b2238', pvX + 8, pvY + 8, pvW - 16, 78);
    g.fillStyle = 'rgba(56, 189, 248, 0.14)';
    g.fillRect(pvX + 10, pvY + 10, pvW - 20, 74);
    const scanY = pvY + 12 + ((G.T * 1.2) % 68);
    g.fillStyle = wEl.color;
    g.globalAlpha = 0.55;
    g.fillRect(pvX + 10, scanY | 0, pvW - 20, 2);
    g.globalAlpha = 1;
    if (G.CUR && G.CUR.at && G.CUR.at.naturalWidth && G.CUR.fr && G.CUR.fr.idle) {
      const fi = ((G.T >> 3) % G.CUR.idleN) | 0;
      spr(G.CUR.fr.idle[fi], (pvX + pvW / 2) | 0, pvY + 76, 0, G.CUR.at, 1.35);
    }
    ptx(G.CUR ? G.CUR.nome.toUpperCase() : 'AIX', pvX + pvW / 2, pvY + 90, '#ffffff', 1);
    ptx(`ELEM: ${wEl.badge}`, pvX + pvW / 2, pvY + 101, wEl.color, 1);
    ptx(`ATQ x${mods.dmgMult.toFixed(2)}`, pvX + pvW / 2, pvY + 114, '#ff8a75', 1);
    ptx(`DEF -${Math.round((1 - mods.dmgTakenMult) * 100)}%`, pvX + pvW / 2, pvY + 125, '#58f09c', 1);
    ptx(`VEL ${mods.runSpd.toFixed(1)}`, pvX + pvW / 2, pvY + 136, '#7fe8ff', 1);
    ptx(`CRIT ${Math.round((mods.critChance || 0.04) * 100)}%`, pvX + pvW / 2, pvY + 146, '#ffe066', 1);

    // 5 slots de peças à direita do preview
    const listX = pvX + pvW + 6;
    const rw = bx + bw - listX - 6;
    for (let i = 0; i < PART_SLOTS.length; i++) {
      const sl = PART_SLOTS[i];
      const eq = getEquippedPart(sl.id);
      const owned = getOwnedPartsBySlot(sl.id);
      const sel = i === selIdx;
      const rx = listX;
      const ry = by + 42 + i * 31;
      const rh = 28;
      shopRects.rows.push({ x: rx, y: ry, w: rw, h: rh });

      R(sel ? '#143354' : '#0d1f35', rx, ry, rw, rh);
      R(sel ? '#7fe8ff' : '#264466', rx, ry, rw, 1);
      R(sel ? '#7fe8ff' : '#264466', rx, ry + rh - 1, rw, 1);

      const elem = (eq && ELEMENTS[eq.element]) || ELEMENTS.neutral;
      const slotLbl = en ? sl.shortEn : sl.shortPt;
      const partName = eq ? (en ? eq.en : eq.pt) : '---';
      const bossLocked = !!(eq && eq.bossId && !mods.bossGearActive);
      const partDesc = bossLocked
        ? (en ? 'SEALED — ACTIVATE CORE (EN) LV1+' : 'SELADO — ATIVE NÚCLEO (EN) NV1+')
        : (eq ? (en ? eq.descEn : eq.descPt) : '');

      // Slot + Nome + Badge + Contagem
      ptx((sel ? '>' : ' ') + `${slotLbl}:${partName}`, rx + 4, ry + 3, sel ? '#ffffff' : '#c6e2f7', 1, 'left');
      R('#071321', rx + rw - 92, ry + 3, 24, 9);
      ptx(elem.badge, rx + rw - 80, ry + 4, elem.color, 1);

      const countStr = owned.length > 1 ? `<${owned.length}>` : '[1]';
      ptx(countStr, rx + rw - 52, ry + 3, owned.length > 1 ? '#ffe066' : '#6d8299', 1, 'right');

      // Botão clicável [+NV] para aprimoramento direto com Peças
      if (eq) {
        const upCost = getDirectPartUpgradeCost(eq.id);
        const ub = { x: rx + rw - 46, y: ry + 3, w: 43, h: 12, idx: i };
        shopRects.upBtns.push(ub);
        const canUp = upCost !== null && PROG.scrap >= upCost;
        R(upCost === null ? '#122234' : canUp ? '#134a36' : '#1b2434', ub.x, ub.y, ub.w, ub.h);
        R(upCost === null ? '#385878' : canUp ? '#58f09c' : '#3a4a5e', ub.x, ub.y, ub.w, 1);
        ptx(upCost === null ? 'MAX' : `+NV ${upCost}`, ub.x + ub.w / 2, ub.y + 3, upCost === null ? '#7fe8ff' : canUp ? '#58f09c' : '#7b8fa6', 1);
      }

      // Linha 2: Descrição + Nível + Barra de XP
      ptx(partDesc, rx + 8, ry + 16, '#7da7c7', 1, 'left');
      if (eq) {
        const lvTxt = eq.level >= MAX_PART_LEVEL ? 'MAX' : `${en ? 'LV' : 'NV'}${eq.level}`;
        ptx(lvTxt, rx + rw - 64, ry + 16, eq.level >= MAX_PART_LEVEL ? '#ffe066' : '#58f09c', 1, 'right');
        const bxBar = rx + rw - 60, byBar = ry + 17, bwBar = 56, bhBar = 6;
        R('#08121f', bxBar, byBar, bwBar, bhBar);
        const ratio = eq.level >= MAX_PART_LEVEL ? 1 : Math.max(0, Math.min(1, eq.xp / Math.max(1, eq.nextXp)));
        const fw = Math.round((bwBar - 2) * ratio);
        if (fw > 0) R(elem.color, bxBar + 1, byBar + 1, fw, bhBar - 2);
      }
    }
  } else {
    // Aba Árvore de Evolução (4 upgrades permanentes)
    for (let i = 0; i < UPGRADES.length; i++) {
      const u = UPGRADES[i];
      const lv = getUpgradeLevel(u.id);
      const cost = getUpgradeCost(u.id);
      const afford = cost !== null && PROG.scrap >= cost;
      const sel = i === selIdx;
      const rx = bx + 6;
      const ry = by + 44 + i * 33;
      const rw = bw - 12;
      const rh = 28;
      shopRects.rows.push({ x: rx, y: ry, w: rw, h: rh });

      R(sel ? '#143354' : '#0d1f35', rx, ry, rw, rh);
      R(sel ? '#7fe8ff' : '#264466', rx, ry, rw, 1);
      R(sel ? '#7fe8ff' : '#264466', rx, ry + rh - 1, rw, 1);

      const [name, desc] = en ? u.en : u.pt;
      ptx((sel ? '> ' : '  ') + name, rx + 6, ry + 5, sel ? '#ffffff' : '#c6e2f7', 1, 'left');
      ptx(desc, rx + 18, ry + 16, '#7da7c7', 1, 'left');

      const pipX0 = rx + rw - 92;
      for (let k = 0; k < u.max; k++) {
        R('#091322', pipX0 + k * 9, ry + 9, 7, 7);
        R(k < lv ? '#58f09c' : '#2a4563', pipX0 + k * 9 + 1, ry + 10, 5, 5);
      }
      if (cost === null) {
        ptx('MAX', rx + rw - 8, ry + 9, '#7fe8ff', 1, 'right');
      } else {
        ptx(`${cost}`, rx + rw - 8, ry + 9, afford ? '#58f09c' : '#6d8299', 1, 'right');
      }
    }
  }

  // Rodapé / Mensagem de feedback
  const fy = by + bh - 18;
  if (flashTick > 0 && flashMsg) {
    ptx(flashMsg, bx + bw / 2, fy + 3, flashCol, 1);
  } else {
    const foot = activeTab === 'parts'
      ? (en ? 'TAB: EVO  ←/→: SWAP  [U]: +LV SCRAP  ESC: EXIT' : 'TAB: EVOLUCAO  ←/→: TROCAR  [U]: +NV PEÇAS  ESC: SAIR')
      : (en ? 'TAB: PARTS  ENTER/Z: BUY  ESC: EXIT' : 'TAB: PEÇAS  ENTER/Z: COMPRAR  ESC: SAIR');
    ptx(foot, bx + bw / 2, fy + 3, '#8db4d4', 1);
  }
}
