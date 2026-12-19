/**
 * CombatHUD — renderização das barras e retratos de Aix, Aiz e do chefe.
 */

import { G } from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { drawCombatScoreHUD } from '../systems/LeaderboardSystem.js';
import { getPlayerModifiers, getPlayerMaxHp } from '../systems/ProgressionSystem.js';
import { isPerfectChargeWindow } from '../entities/Player.js';
import { LANE_DEFS } from '../core/RushStage3D.js';
import { ptx } from '../core/PixelFont.js';

function chargeBarColor(ch, chMax, k) {
  if (ch >= chMax) {
    if (isPerfectChargeWindow(ch, chMax)) {
      return ['#ffffff', '#ffe066', '#ff2a2a'][(G.T >> 1) % 3];
    }
    return G.T % 6 < 3 ? '#ffffff' : '#ff2a2a';
  }
  return k >= 5 ? '#7fe0ff' : '#6ce6a8';
}

export function hudAix(x, y, life, ch) {
  const I = AssetLoader.getImage('hudAix');
  const P = AssetLoader.getImage('hudBarPlayer');
  if (!I || !I.naturalWidth) return;
  const f = (G.T % 260) >= 250 ? 3 : 0;
  G.g.drawImage(I, 124 * f, 0, 124, 77, x, y, 124, 77);
  if (P && P.naturalWidth) {
    const maxHp = Math.max(1, getPlayerMaxHp());
    const n = Math.ceil((Math.max(0, life) / maxHp) * 20 - 0.01);
    for (let i = 0; i < n && i < 20; i++) {
      const cx = x + 38 + 4 * i;
      if (i == 19) G.g.drawImage(P, 12, 0, 3, 3, cx, y + 8, 3, 3);
      else if (i == 18) G.g.drawImage(P, 6, 0, 3, 6, cx, y + 8, 3, 6);
      else G.g.drawImage(P, 0, 0, 3, 6, cx, y + 8, 3, 6);
    }
  }
  const chMax = getPlayerModifiers().charge2;
  const m = Math.floor((Math.min(chMax, Math.max(0, ch || 0)) / chMax) * 12);
  for (let k = 0; k < m; k++) {
    G.g.fillStyle = chargeBarColor(ch || 0, chMax, k);
    G.g.fillRect(x + 4, y + 62 - 2 * k, 4, 2);
  }
}

export function hudAiz(x, y, life, ch) {
  const I = AssetLoader.getImage('hudAiz');
  const P = AssetLoader.getImage('hudBarPlayer');
  if (!I || !I.naturalWidth) return;
  const per = 330;
  const cyc = ((G.T / per) | 0) % 3;
  const ph = G.T % per;
  let f = 0;
  if (ph >= 290) {
    const k = ((ph - 290) / 4) | 0;
    const sq = [[1, 2, 3, 3, 2, 1], [5, 6, 7, 7, 6, 5], [9, 10, 10, 9]][cyc];
    f = sq[Math.min(sq.length - 1, k)];
  }
  G.g.drawImage(I, 126 * f, 0, 126, 79, x, y, 126, 79);
  if (P && P.naturalWidth) {
    const maxHp = Math.max(1, getPlayerMaxHp());
    const n = Math.ceil((Math.max(0, life) / maxHp) * 20 - 0.01);
    for (let i = 0; i < n && i < 20; i++) {
      const cx = x + 38 + 4 * i;
      if (i == 19) G.g.drawImage(P, 12, 0, 3, 3, cx, y + 9, 3, 3);
      else if (i == 18) G.g.drawImage(P, 6, 0, 3, 6, cx, y + 9, 3, 6);
      else G.g.drawImage(P, 0, 0, 3, 6, cx, y + 9, 3, 6);
    }
  }
  const chMax = getPlayerModifiers().charge2;
  const m = Math.floor((Math.min(chMax, Math.max(0, ch || 0)) / chMax) * 12);
  for (let k = 0; k < m; k++) {
    G.g.fillStyle = chargeBarColor(ch || 0, chMax, k);
    G.g.fillRect(x + 4, y + 63 - 2 * k, 4, 2);
  }
}

export function hudPlFor(charObj, x, y, l, c) {
  (charObj && charObj.id == 'aiz' ? hudAiz : hudAix)(x, y, l, c);
}

export function hudPl(x, y, l, c) {
  hudPlFor(G.CUR, x, y, l, c);
}

export function drawP2CompactHUD(x = 4, y = 198) {
  if (!G.mp || !G.mp.active || !G.p2) return;
  const p2 = G.p2;
  const char2 = G.CUR2 || G.CH.aiz;
  const maxHp = Math.max(1, p2.maxHp || getPlayerMaxHp());
  const ratio = Math.max(0, Math.min(1, (p2.dh || 0) / maxHp));
  const bw = 114, bh = 28;

  G.g.fillStyle = 'rgba(6, 18, 36, 0.86)';
  G.g.fillRect(x, y, bw, bh);
  G.g.strokeStyle = '#38bdf8';
  G.g.lineWidth = 1;
  G.g.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);

  const label = p2.dead
    ? `P2 REVIVE ${Math.max(1, Math.ceil((p2.reviveTimer || 0) / 60))}S`
    : `P2 ${(char2 && char2.nome ? char2.nome : 'AIZ').toUpperCase()}`;
  ptx(label, x + 5, y + 4, p2.dead ? '#fde047' : '#7fe4ff', 1, 'left');

  G.g.fillStyle = 'rgba(255,255,255,0.14)';
  G.g.fillRect(x + 5, y + 15, bw - 10, 6);
  G.g.fillStyle = p2.dead ? '#64748b' : '#38bdf8';
  G.g.fillRect(x + 5, y + 15, Math.round((bw - 10) * ratio), 6);
}

export function hudBoss(x, y, life, pr) {
  const I = AssetLoader.getImage('hudBoss');
  const P = AssetLoader.getImage('hudBarBoss');
  if (!I || !I.naturalWidth) return;
  G.g.drawImage(I, x, y);
  if (P && P.naturalWidth) {
    const bossMax = Math.max(40, (G.v && G.v.maxHp) || 40);
    const n = Math.ceil((Math.max(0, life) / bossMax) * 22 - 0.01);
    for (let i = 0; i < n && i < 22; i++) {
      const cx = x + 95 - 4 * i;
      if (i == 21) {
        G.g.save(); G.g.translate(cx + 3, y + 7); G.g.scale(-1, 1);
        G.g.drawImage(P, 12, 0, 3, 3, 0, 0, 3, 3);
        G.g.restore();
      } else if (i == 20) {
        G.g.save(); G.g.translate(cx + 3, y + 7); G.g.scale(-1, 1);
        G.g.drawImage(P, 6, 0, 3, 6, 0, 0, 3, 6);
        G.g.restore();
      } else {
        G.g.drawImage(P, 0, 0, 3, 6, cx, y + 7, 3, 6);
      }
    }
  }
  const m = G.v.rage ? 12 : Math.min(11, Math.floor(pr || 0));
  for (let k = 0; k < m; k++) {
    G.g.fillStyle = G.v.rage ? (G.T % 8 < 4 ? '#ff7cff' : '#b44aff') : '#b44aff';
    G.g.fillRect(x + 120, y + 61 - 2 * k, 4, 2);
  }
}

export function drawLaneBadge(x = 4, y = 84) {
  if (!G.p || G.ph === 'hall') return;
  const laneId = G.p.targetLane != null ? G.p.targetLane : 0;
  const lane = LANE_DEFS[laneId] || LANE_DEFS[0];
  const bw = 92, bh = 12;
  G.g.fillStyle = laneId === 1 ? 'rgba(58, 16, 68, 0.85)' : 'rgba(8, 30, 48, 0.85)';
  G.g.fillRect(x, y, bw, bh);
  G.g.fillStyle = lane.cor;
  G.g.fillRect(x, y, bw, 1);
  G.g.fillRect(x, y + bh - 1, bw, 1);
  G.g.fillRect(x, y, 2, bh);
  ptx(laneId === 1 ? 'RUA 2 - FUNDO' : 'RUA 1 - FRENTE', x + bw / 2, y + 3, lane.cor, 1);
}

export function drawLivesBadge(x = 4, y = 98) {
  if (G.ph !== 'boss' || G.lab) return;
  const isAiz = G.CUR && G.CUR.id === 'aiz';
  const head = AssetLoader.getImage(isAiz ? 'headAiz' : 'headAix');
  const lives = Math.max(0, G.continues | 0);
  const bw = 48, bh = 16;
  G.g.fillStyle = 'rgba(10, 14, 28, 0.84)';
  G.g.fillRect(x, y, bw, bh);
  G.g.fillStyle = lives > 0 ? '#58f09c' : '#ff4545';
  G.g.fillRect(x, y, bw, 1);
  G.g.fillRect(x, y + bh - 1, bw, 1);
  G.g.fillRect(x, y, 2, bh);
  if (head && head.complete && head.naturalWidth) {
    G.g.drawImage(head, x + 4, y + 1, 14, 14);
  }
  ptx(`x${lives}`, x + 23, y + 4, lives > 0 ? '#ffffff' : '#ff6b7a', 1, 'left');
}

export function drawFieldEncounterBadge() {
  if (G.ph !== 'boss' || !G.encounter) return;
  const enc = G.encounter;
  const bw = 136, bh = 22;
  const x = G.W - bw - 4;
  const y = 84;
  G.g.fillStyle = 'rgba(6, 16, 32, 0.86)';
  G.g.fillRect(x, y, bw, bh);
  G.g.fillStyle = enc.color || '#fb923c';
  G.g.fillRect(x, y, bw, 1);
  G.g.fillRect(x, y + bh - 1, bw, 1);
  G.g.fillRect(x + bw - 2, y, 2, bh);
  ptx(`FIELD ${enc.fieldNum} • DIFF ${enc.effectiveDiff.toFixed(2)}`, x + bw / 2, y + 3, '#e2f2ff', 1);
  ptx(enc.badgePt, x + bw / 2, y + 12, enc.color || '#fde047', 1);
}

export function drawHUD() {
  hudPl(4, 4, G.p.dh, G.p.charge);
  drawLaneBadge(4, 83);
  if (G.ph == 'boss') {
    drawLivesBadge(4, 98);
    hudBoss(G.W - 144, 4, G.v.dh, G.v.pr);
    drawFieldEncounterBadge();
    drawCombatScoreHUD();
  }
  if (G.mp && G.mp.active && G.p2) {
    drawP2CompactHUD(4, G.H - 34);
  }
}
