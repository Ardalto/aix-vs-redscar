/**
 * ContinueModalUI — Pop-up "CONTINUE?" ao morrer na sala do chefe.
 * Exibe as 3 vidas usando o PNG oficial da cabeça do personagem ativo (head_aix.png / head_aiz.png).
 * Ao escolher CONTINUAR, consome 1 vida e reinicia o jogador direto na sala do chefe.
 */

import { G } from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { readPadDirections, isActionPressed } from '../core/GamepadAdapter.js';
import { sfx } from '../core/AudioEngine.js';
import { lpt } from '../core/ViewportManager.js';

let _hooks = {
  onContinueBoss: () => {},
  onGiveUp: () => {},
};

let _btnRects = [];

export function setContinueModalHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function getPlayerHeadImage() {
  const isAiz = G.CUR && G.CUR.id === 'aiz';
  const img = AssetLoader.getImage(isAiz ? 'headAiz' : 'headAix');
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

export function openContinueModal() {
  G.continueModal = {
    active: true,
    choice: 0, // 0 = SIM (Continuar), 1 = NÃO (Desistir)
    timer: 0,
  };
  _btnRects = [];
}

export function closeContinueModal() {
  if (G.continueModal) G.continueModal.active = false;
  _btnRects = [];
}

export function isContinueModalOpen() {
  return !!(G.continueModal && G.continueModal.active);
}

export function stepContinueModal() {
  if (!isContinueModalOpen()) return;
  G.continueModal.timer = (G.continueModal.timer || 0) + 1;
}

function confirmSelection() {
  if (!isContinueModalOpen()) return;
  const choice = G.continueModal.choice | 0;
  closeContinueModal();
  if (choice === 0 && G.continues > 0) {
    G.continues = Math.max(0, G.continues - 1);
    sfx('start');
    _hooks.onContinueBoss();
  } else {
    sfx('mback');
    _hooks.onGiveUp();
  }
}

export function continueModalKey(e) {
  if (!isContinueModalOpen()) return false;
  if (G.continueModal.timer < 12) return true;
  const c = e.code;
  if (c === 'ArrowLeft' || c === 'KeyA' || c === 'ArrowUp' || c === 'KeyW') {
    e.preventDefault();
    if (G.continueModal.choice !== 0) {
      G.continueModal.choice = 0;
      sfx('mnav');
    }
    return true;
  }
  if (c === 'ArrowRight' || c === 'KeyD' || c === 'ArrowDown' || c === 'KeyS') {
    e.preventDefault();
    if (G.continueModal.choice !== 1) {
      G.continueModal.choice = 1;
      sfx('mnav');
    }
    return true;
  }
  if ((c === 'Enter' || c === 'Space' || c === 'KeyZ' || c === 'KeyJ') && !e.repeat) {
    e.preventDefault();
    confirmSelection();
    return true;
  }
  if (c === 'Escape' && !e.repeat) {
    e.preventDefault();
    G.continueModal.choice = 1;
    confirmSelection();
    return true;
  }
  return true;
}

export function continueModalPad(gp, B) {
  if (!isContinueModalOpen()) return false;
  if (G.continueModal.timer < 12) return true;
  const PG = G.PG;
  const dirs = readPadDirections(gp, CFG.gdz, CFG.gp);
  const left = dirs.L || dirs.U;
  const right = dirs.R || dirs.DN;
  const ok = isActionPressed(gp, CFG.gp.J, CFG.gdz) || isActionPressed(gp, CFG.gp.P, CFG.gdz) || B(0) || B(9) || B(7) || (CFG.gpProfile === 'retro' && isActionPressed(gp, CFG.gp.S, CFG.gdz));
  const back = isActionPressed(gp, CFG.gp.O, CFG.gdz) || B(1) || B(8) || B(6);

  if (left && !PG.cmL) {
    G.continueModal.choice = 0;
    sfx('mnav');
  } else if (right && !PG.cmR) {
    G.continueModal.choice = 1;
    sfx('mnav');
  } else if (ok && !PG.cmOk) {
    confirmSelection();
  } else if (back && !PG.cmBack) {
    G.continueModal.choice = 1;
    confirmSelection();
  }
  PG.cmL = left;
  PG.cmR = right;
  PG.cmOk = ok;
  PG.cmBack = back;
  return true;
}

export function continueModalPointer(e) {
  if (!isContinueModalOpen()) return false;
  if (G.continueModal.timer < 10) return true;
  const lp = lpt(e);
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const hx = ((lp.x - G.CVR.x) * hdW) / Math.max(1, G.CVR.w);
  const hy = ((lp.y - G.CVR.y) * hdH) / Math.max(1, G.CVR.h);

  for (const r of _btnRects) {
    if (hx >= r.x && hx <= r.x + r.w && hy >= r.y && hy <= r.y + r.h) {
      G.continueModal.choice = r.choice;
      confirmSelection();
      return true;
    }
  }
  return true;
}

/**
 * Desenha o pop-up CONTINUE? em resolução HD nativa (1280x720 / 720x1280) sobre o canvas principal.
 */
export function drawContinueModalHD(g) {
  if (!isContinueModalOpen()) return;
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const en = CFG.lang === 'en';
  const t = G.continueModal.timer || 0;
  const enter = Math.min(1, t / 18);
  const ease = 1 - Math.pow(1 - enter, 3);
  const maxLives = G.maxContinues || 3;
  const lives = Math.max(0, Math.min(maxLives, G.continues | 0));
  const headImg = getPlayerHeadImage();
  const isAiz = G.CUR && G.CUR.id === 'aiz';
  const accent = isAiz ? '#38bdf8' : '#f472b6';
  const accentGlow = isAiz ? 'rgba(56, 189, 248, 0.42)' : 'rgba(244, 114, 182, 0.42)';

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);

  // Sem fundo opaco e sem borda laranja/vermelha — elementos flutuando diretamente sobre a arena
  const pw = Math.min(540, hdW - 48);
  const ph = 330;
  const floatY = Math.sin(t * 0.055) * 5;
  const py = (hdH - ph) * 0.5 + (1 - ease) * 24 + floatY;

  g.globalAlpha = ease;

  // Título CONTINUE? flutuante com sombra suave
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 42px AixPixel, "Segoe UI", monospace';
  g.shadowColor = 'rgba(0, 0, 0, 0.85)';
  g.shadowBlur = 14;
  g.fillStyle = 'rgba(0, 0, 0, 0.58)';
  g.fillText('CONTINUE?', hdW * 0.5 + 3, py + 42 + 3);
  g.fillStyle = '#ffffff';
  g.fillText('CONTINUE?', hdW * 0.5, py + 42);

  // Subtítulo de vidas
  g.font = '700 14px AixPixel, "Segoe UI", monospace';
  g.fillStyle = '#e2f2ff';
  g.fillText(
    en ? `REMAINING LIVES: ${lives} / ${maxLives}` : `VIDAS RESTANTES: ${lives} / ${maxLives}`,
    hdW * 0.5,
    py + 88
  );

  // 3 ícones de vida flutuantes usando o PNG da cabeça do personagem (head_aix.png / head_aiz.png)
  const iconSize = 68;
  const gap = 34;
  const totalW = maxLives * iconSize + (maxLives - 1) * gap;
  const startX = hdW * 0.5 - totalW * 0.5;
  const iconY = py + 114;

  for (let i = 0; i < maxLives; i++) {
    const alive = i < lives;
    const ix = startX + i * (iconSize + gap);
    const bob = alive ? Math.sin(t * 0.09 + i * 0.9) * 4 : 0;
    const cx = ix + iconSize * 0.5;
    const cy = iconY + iconSize * 0.5 + bob;

    g.save();
    g.shadowColor = alive ? accentGlow : 'rgba(0,0,0,0.6)';
    g.shadowBlur = alive ? 18 : 6;
    g.beginPath();
    g.arc(cx, cy, iconSize * 0.5 + 5, 0, Math.PI * 2);
    if (alive) {
      g.fillStyle = 'rgba(8, 16, 32, 0.32)';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = accent;
      g.stroke();
    } else {
      g.fillStyle = 'rgba(18, 22, 34, 0.35)';
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      g.stroke();
    }

    if (headImg) {
      g.imageSmoothingEnabled = false;
      if (!alive) g.globalAlpha = 0.24 * ease;
      g.drawImage(headImg, ix, iconY + bob, iconSize, iconSize);
      g.globalAlpha = ease;
    } else {
      g.fillStyle = alive ? accent : '#475569';
      g.beginPath();
      g.arc(cx, cy, 22, 0, Math.PI * 2);
      g.fill();
    }

    if (!alive) {
      g.strokeStyle = 'rgba(255, 82, 102, 0.82)';
      g.lineWidth = 3.5;
      g.beginPath();
      g.moveTo(ix + 14, iconY + 14);
      g.lineTo(ix + iconSize - 14, iconY + iconSize - 14);
      g.moveTo(ix + iconSize - 14, iconY + 14);
      g.lineTo(ix + 14, iconY + iconSize - 14);
      g.stroke();
    }
    g.restore();
  }

  // Aviso discreto de retorno direto para a sala do chefe
  g.font = '600 12px "Segoe UI", system-ui, sans-serif';
  g.fillStyle = '#e2e8f0';
  g.fillText(
    en
      ? 'Continuing restarts directly inside RedScar\'s Boss Arena'
      : 'Ao continuar, você reinicia direto na sala do chefe RedScar',
    hdW * 0.5,
    py + 206
  );

  // Botões flutuantes menores (texto reduzido)
  _btnRects = [];
  const btnW = Math.min(176, (pw - 64) * 0.5);
  const btnH = 40;
  const btnGap = 22;
  const bx0 = hdW * 0.5 - btnW - btnGap * 0.5;
  const bx1 = hdW * 0.5 + btnGap * 0.5;
  const by = py + 232;

  const buttons = [
    {
      choice: 0,
      x: bx0,
      label: en ? 'CONTINUE' : 'CONTINUAR',
      borderOn: '#58f09c',
      bgOn: 'rgba(12, 64, 52, 0.62)',
      txtOn: '#ecfff5',
    },
    {
      choice: 1,
      x: bx1,
      label: en ? 'GIVE UP' : 'DESISTIR',
      borderOn: '#94a3b8',
      bgOn: 'rgba(30, 41, 59, 0.62)',
      txtOn: '#f1f5f9',
    },
  ];

  for (const b of buttons) {
    const sel = (G.continueModal.choice | 0) === b.choice;
    const pulse = sel ? 0.5 + 0.5 * Math.sin(t * 0.16) : 0;
    const bFloat = sel ? -2 : 0;
    g.save();
    g.shadowColor = sel ? 'rgba(0, 0, 0, 0.72)' : 'rgba(0, 0, 0, 0.45)';
    g.shadowBlur = sel ? 14 : 8;
    g.fillStyle = sel ? b.bgOn : 'rgba(8, 16, 30, 0.36)';
    g.fillRect(b.x, by + bFloat, btnW, btnH);
    g.lineWidth = sel ? 2 : 1;
    g.strokeStyle = sel ? b.borderOn : 'rgba(203, 213, 225, 0.38)';
    g.strokeRect(b.x, by + bFloat, btnW, btnH);
    if (sel) {
      g.fillStyle = `rgba(255, 255, 255, ${(0.05 + pulse * 0.07).toFixed(3)})`;
      g.fillRect(b.x + 2, by + bFloat + 2, btnW - 4, btnH - 4);
    }
    g.font = '700 13px AixPixel, "Segoe UI", monospace';
    g.fillStyle = sel ? b.txtOn : '#cbd5e1';
    g.fillText((sel ? '▶ ' : '') + b.label, b.x + btnW * 0.5, by + bFloat + btnH * 0.5 + 1);
    g.restore();

    _btnRects.push({ choice: b.choice, x: b.x, y: by + bFloat, w: btnW, h: btnH });
  }

  // Dica de controles
  g.font = '600 11px "Segoe UI", system-ui, sans-serif';
  g.fillStyle = 'rgba(226, 232, 240, 0.85)';
  g.fillText(
    en
      ? '← / → Select  •  Enter / Click Confirm'
      : '← / → Selecionar  •  Enter / Clique Confirmar',
    hdW * 0.5,
    py + 292
  );

  g.restore();
}
