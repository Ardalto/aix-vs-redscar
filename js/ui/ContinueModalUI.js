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

  // Fundo dramático escurecido com vinheta carmesim
  g.fillStyle = `rgba(4, 3, 10, ${(0.76 * ease).toFixed(3)})`;
  g.fillRect(0, 0, hdW, hdH);

  const vig = g.createRadialGradient(hdW * 0.5, hdH * 0.5, hdH * 0.12, hdW * 0.5, hdH * 0.5, hdW * 0.65);
  vig.addColorStop(0, 'rgba(120, 10, 24, 0.10)');
  vig.addColorStop(1, 'rgba(90, 6, 16, 0.45)');
  g.fillStyle = vig;
  g.fillRect(0, 0, hdW, hdH);

  // Painel central chanfrado
  const pw = Math.min(580, hdW - 48);
  const ph = 370;
  const px = (hdW - pw) * 0.5;
  const py = (hdH - ph) * 0.5 + (1 - ease) * 28;
  const cut = 20;

  g.globalAlpha = ease;
  g.beginPath();
  g.moveTo(px + cut, py);
  g.lineTo(px + pw - cut, py);
  g.lineTo(px + pw, py + cut);
  g.lineTo(px + pw, py + ph - cut);
  g.lineTo(px + pw - cut, py + ph);
  g.lineTo(px + cut, py + ph);
  g.lineTo(px, py + ph - cut);
  g.lineTo(px, py + cut);
  g.closePath();

  const panelGrad = g.createLinearGradient(px, py, px, py + ph);
  panelGrad.addColorStop(0, 'rgba(18, 10, 24, 0.96)');
  panelGrad.addColorStop(0.55, 'rgba(10, 14, 28, 0.96)');
  panelGrad.addColorStop(1, 'rgba(18, 8, 20, 0.96)');
  g.fillStyle = panelGrad;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = '#ff3b4e';
  g.stroke();

  // Linha técnica superior + brilho
  g.fillStyle = 'rgba(255, 59, 78, 0.22)';
  g.fillRect(px + 22, py + 76, pw - 44, 2);

  // Título CONTINUE?
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 44px AixPixel, "Segoe UI", monospace';
  g.fillStyle = 'rgba(255, 42, 66, 0.55)';
  g.fillText('CONTINUE?', hdW * 0.5 + 3, py + 44 + 3);
  g.fillStyle = '#ffffff';
  g.fillText('CONTINUE?', hdW * 0.5, py + 44);

  // Subtítulo de vidas
  g.font = '700 15px AixPixel, "Segoe UI", monospace';
  g.fillStyle = '#fca5a5';
  g.fillText(
    en ? `REMAINING LIVES: ${lives} / ${maxLives}` : `VIDAS RESTANTES: ${lives} / ${maxLives}`,
    hdW * 0.5,
    py + 104
  );

  // 3 ícones de vida usando o PNG da cabeça do personagem (head_aix.png / head_aiz.png)
  const iconSize = 72;
  const gap = 36;
  const totalW = maxLives * iconSize + (maxLives - 1) * gap;
  const startX = hdW * 0.5 - totalW * 0.5;
  const iconY = py + 130;

  for (let i = 0; i < maxLives; i++) {
    const alive = i < lives;
    const ix = startX + i * (iconSize + gap);
    const bob = alive ? Math.sin(t * 0.09 + i * 0.9) * 3 : 0;
    const cx = ix + iconSize * 0.5;
    const cy = iconY + iconSize * 0.5 + bob;

    g.save();
    // Aura circular por trás do PNG da cabeça
    g.beginPath();
    g.arc(cx, cy, iconSize * 0.5 + 6, 0, Math.PI * 2);
    if (alive) {
      g.fillStyle = accentGlow;
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = accent;
      g.stroke();
    } else {
      g.fillStyle = 'rgba(24, 24, 34, 0.72)';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = 'rgba(120, 130, 150, 0.35)';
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
      g.arc(cx, cy, 24, 0, Math.PI * 2);
      g.fill();
    }

    // Marca de vida já gasta
    if (!alive) {
      g.strokeStyle = 'rgba(255, 68, 88, 0.85)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(ix + 14, iconY + 14);
      g.lineTo(ix + iconSize - 14, iconY + iconSize - 14);
      g.moveTo(ix + iconSize - 14, iconY + 14);
      g.lineTo(ix + 14, iconY + iconSize - 14);
      g.stroke();
    }
    g.restore();
  }

  // Aviso de retorno direto para a sala do chefe
  g.font = '400 13px "Segoe UI", system-ui, sans-serif';
  g.fillStyle = '#cbd5e1';
  g.fillText(
    en
      ? 'Continuing restarts directly inside RedScar\'s Boss Arena'
      : 'Ao continuar, você reinicia direto na sala do chefe RedScar',
    hdW * 0.5,
    py + 228
  );

  // Botões CONTINUAR / DESISTIR
  _btnRects = [];
  const btnW = Math.min(220, (pw - 76) * 0.5);
  const btnH = 54;
  const btnGap = 24;
  const bx0 = hdW * 0.5 - btnW - btnGap * 0.5;
  const bx1 = hdW * 0.5 + btnGap * 0.5;
  const by = py + 258;

  const buttons = [
    {
      choice: 0,
      x: bx0,
      label: en ? 'CONTINUE' : 'CONTINUAR',
      borderOn: '#58f09c',
      bgOn: 'rgba(14, 72, 58, 0.92)',
      txtOn: '#e6fff2',
    },
    {
      choice: 1,
      x: bx1,
      label: en ? 'GIVE UP' : 'DESISTIR',
      borderOn: '#ff5266',
      bgOn: 'rgba(92, 18, 30, 0.92)',
      txtOn: '#ffe4e8',
    },
  ];

  for (const b of buttons) {
    const sel = (G.continueModal.choice | 0) === b.choice;
    const pulse = sel ? 0.5 + 0.5 * Math.sin(t * 0.16) : 0;
    g.save();
    g.fillStyle = sel ? b.bgOn : 'rgba(12, 20, 36, 0.88)';
    g.fillRect(b.x, by, btnW, btnH);
    g.lineWidth = sel ? 3 : 1.5;
    g.strokeStyle = sel ? b.borderOn : 'rgba(100, 130, 165, 0.45)';
    g.strokeRect(b.x, by, btnW, btnH);
    if (sel) {
      g.fillStyle = `rgba(255, 255, 255, ${(0.06 + pulse * 0.08).toFixed(3)})`;
      g.fillRect(b.x + 2, by + 2, btnW - 4, btnH - 4);
    }
    g.font = '700 18px AixPixel, "Segoe UI", monospace';
    g.fillStyle = sel ? b.txtOn : '#94a3b8';
    g.fillText((sel ? '▶ ' : '') + b.label, b.x + btnW * 0.5, by + btnH * 0.5 + 1);
    g.restore();

    _btnRects.push({ choice: b.choice, x: b.x, y: by, w: btnW, h: btnH });
  }

  // Dica de controles
  g.font = '600 13px "Segoe UI", system-ui, sans-serif';
  g.fillStyle = 'rgba(203, 213, 225, 0.92)';
  g.fillText(
    en
      ? '← / → Select  •  Enter / Click Confirm'
      : '← / → Selecionar  •  Enter / Clique Confirmar',
    hdW * 0.5,
    py + ph - 22
  );

  g.restore();
}
