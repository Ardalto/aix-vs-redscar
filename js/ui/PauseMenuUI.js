/**
 * PauseMenuUI — Menu de Pausa interativo em HD nativo (1280x720 / 720x1280).
 * - Substitui a faixa antiga com teclas extras (BACKSPACE/ESC/T) por botões selecionáveis
 *   usando apenas as teclas comuns do jogo (↑/↓ ou W/S + Enter/Z/Espaço, Gamepad, Mouse ou Toque).
 * - Sempre reseta transformações e opacidade do contexto para nunca falhar após voltar ao menu.
 */

import { G } from '../core/GameState.js';
import { CFG, cfgOpen } from '../core/ConfigManager.js';
import { readPadDirections, isActionPressed } from '../core/GamepadAdapter.js';
import { sfx } from '../core/AudioEngine.js';
import { canvasPoint } from '../core/ViewportManager.js';

let _hooks = {
  onResume: () => {},
  onRestart: () => {},
  onOptions: () => {},
  onMainMenu: () => {},
};

let _choice = 0;
let _tick = 0;
let _btnRects = [];
const _padPrev = { up: false, dn: false, ok: false };

export function setPauseMenuHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function resetPauseMenuState() {
  _choice = 0;
  _tick = 0;
  _btnRects = [];
  _padPrev.up = false;
  _padPrev.dn = false;
  _padPrev.ok = false;
}

function getPauseItems() {
  const en = CFG.lang === 'en';
  return [
    { id: 'resume',  label: en ? 'RESUME'    : 'CONTINUAR',      accent: '#58f09c' },
    { id: 'restart', label: en ? 'RESTART'   : 'REINICIAR',      accent: '#38bdf8' },
    { id: 'options', label: en ? 'OPTIONS'   : 'OPÇÕES',         accent: '#fde047' },
    { id: 'menu',    label: en ? 'MAIN MENU' : 'MENU PRINCIPAL', accent: '#fb7185' },
  ];
}

function executeChoice(idx) {
  const items = getPauseItems();
  const item = items[idx] || items[0];
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    try { document.activeElement.blur(); } catch {}
  }
  if (item.id === 'resume') {
    sfx('pause');
    _hooks.onResume();
  } else if (item.id === 'restart') {
    sfx('start');
    _hooks.onRestart();
  } else if (item.id === 'options') {
    sfx('mok');
    _hooks.onOptions();
  } else if (item.id === 'menu') {
    sfx('mnav', 1.1);
    _hooks.onMainMenu();
  }
}

export function pauseMenuKey(e) {
  if (G.scene !== 'play' || !G.paused || G.confirmMenuOpen || cfgOpen()) return false;
  const c = e.code;
  const items = getPauseItems();

  if (c === 'ArrowUp' || c === 'KeyW') {
    e.preventDefault();
    if (!e.repeat) {
      _choice = (_choice - 1 + items.length) % items.length;
      sfx('mnav');
    }
    return true;
  }
  if (c === 'ArrowDown' || c === 'KeyS') {
    e.preventDefault();
    if (!e.repeat) {
      _choice = (_choice + 1) % items.length;
      sfx('mnav');
    }
    return true;
  }
  if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space' || c === 'KeyZ' || c === 'KeyJ') {
    e.preventDefault();
    if (!e.repeat) {
      executeChoice(_choice);
    }
    return true;
  }
  // Enquanto pausado, bloqueia teclas de gameplay/atalhos soltos para evitar ações acidentais
  return true;
}

export function pauseMenuPad(gp, B) {
  if (G.scene !== 'play' || !G.paused || G.confirmMenuOpen || cfgOpen() || !gp) return false;
  const dirs = readPadDirections(gp, CFG.gdz, CFG.gp);
  const up = !!dirs.U;
  const dn = !!dirs.DN;
  const ok = !!(
    isActionPressed(gp, CFG.gp.J, CFG.gdz) ||
    isActionPressed(gp, CFG.gp.P, CFG.gdz) ||
    B(0) ||
    B(9)
  );
  const items = getPauseItems();

  if (up && !_padPrev.up) {
    _choice = (_choice - 1 + items.length) % items.length;
    sfx('mnav');
  } else if (dn && !_padPrev.dn) {
    _choice = (_choice + 1) % items.length;
    sfx('mnav');
  } else if (ok && !_padPrev.ok) {
    executeChoice(_choice);
  }

  _padPrev.up = up;
  _padPrev.dn = dn;
  _padPrev.ok = ok;
  return true;
}

export function pauseMenuHover(e) {
  if (G.scene !== 'play' || !G.paused || G.confirmMenuOpen || cfgOpen()) return false;
  if (!e || e.pointerType === 'touch' || !_btnRects.length) return false;
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const pt = canvasPoint(e, hdW, hdH);
  for (const r of _btnRects) {
    if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
      if (_choice !== r.index) {
        _choice = r.index;
        sfx('mnav');
      }
      return true;
    }
  }
  return false;
}

export function pauseMenuPointer(e) {
  if (G.scene !== 'play' || !G.paused || G.confirmMenuOpen || cfgOpen()) return false;
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const pt = canvasPoint(e, hdW, hdH);
  const pad = 6;
  for (const r of _btnRects) {
    if (pt.x >= r.x - pad && pt.x <= r.x + r.w + pad && pt.y >= r.y - pad && pt.y <= r.y + r.h + pad) {
      if (e && e.preventDefault) e.preventDefault();
      _choice = r.index;
      executeChoice(r.index);
      return true;
    }
  }
  return true;
}

function drawRoundedRect(g, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

export function drawPauseMenuHD(g) {
  if (G.scene !== 'play' || !G.paused || G.confirmMenuOpen || cfgOpen()) return;
  _tick++;

  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const isPort = hdH > hdW;
  const en = CFG.lang === 'en';
  const items = getPauseItems();

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';

  // Fundo escuro translúcido sobre o jogo congelado
  g.fillStyle = 'rgba(3, 9, 20, 0.70)';
  g.fillRect(0, 0, hdW, hdH);

  const panelW = isPort ? Math.min(hdW - 64, 460) : 440;
  const btnH = 54;
  const btnGap = 14;
  const panelH = 128 + items.length * (btnH + btnGap) + 34;
  const px = Math.round((hdW - panelW) * 0.5);
  const py = Math.round((hdH - panelH) * 0.5);

  // Painel Sci-Fi principal
  drawRoundedRect(g, px, py, panelW, panelH, 16);
  const bgGrad = g.createLinearGradient(px, py, px, py + panelH);
  bgGrad.addColorStop(0, 'rgba(7, 24, 48, 0.96)');
  bgGrad.addColorStop(1, 'rgba(4, 13, 28, 0.98)');
  g.fillStyle = bgGrad;
  g.fill();

  g.shadowColor = 'rgba(56, 189, 248, 0.45)';
  g.shadowBlur = 20;
  g.lineWidth = 2.4;
  g.strokeStyle = '#38bdf8';
  g.stroke();
  g.shadowBlur = 0;

  // Barra superior de destaque
  g.fillStyle = '#38bdf8';
  g.fillRect(px + 28, py, panelW - 56, 3);

  // Título PAUSA
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 34px Impact, "Arial Black", "Segoe UI", sans-serif';
  g.fillStyle = '#e8f7ff';
  g.shadowColor = 'rgba(56, 189, 248, 0.5)';
  g.shadowBlur = 12;
  g.fillText(en ? 'PAUSED' : 'PAUSA', hdW * 0.5, py + 50);
  g.shadowBlur = 0;

  // Linha divisória sutil
  g.fillStyle = 'rgba(125, 211, 252, 0.28)';
  g.fillRect(px + 34, py + 78, panelW - 68, 1.5);

  // Botões selecionáveis
  _btnRects = [];
  const btnW = panelW - 68;
  const bx = px + 34;
  const startY = py + 98;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const by = startY + i * (btnH + btnGap);
    const sel = i === _choice;
    const pulse = sel ? 0.5 + 0.5 * Math.sin(_tick * 0.14) : 0;

    g.save();
    drawRoundedRect(g, bx, by, btnW, btnH, 10);
    g.fillStyle = sel ? 'rgba(16, 62, 108, 0.95)' : 'rgba(9, 25, 48, 0.82)';
    g.fill();
    g.lineWidth = sel ? 2.4 : 1.3;
    g.strokeStyle = sel ? it.accent : 'rgba(125, 211, 252, 0.30)';
    if (sel) {
      g.shadowColor = it.accent;
      g.shadowBlur = 10 + pulse * 6;
    }
    g.stroke();
    g.shadowBlur = 0;

    if (sel) {
      g.fillStyle = `rgba(255, 255, 255, ${(0.04 + pulse * 0.06).toFixed(3)})`;
      g.fill();
    }

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 18px "Segoe UI", system-ui, sans-serif';
    g.fillStyle = sel ? '#ffffff' : '#cbd5e1';
    g.fillText((sel ? '▶  ' : '') + it.label, bx + btnW * 0.5, by + btnH * 0.5 + 1);
    g.restore();

    _btnRects.push({ index: i, x: bx, y: by, w: btnW, h: btnH });
  }

  // Dica limpa de navegação com as teclas comuns do jogo (sem atalhos extras)
  g.font = '600 13px "Segoe UI", system-ui, sans-serif';
  g.fillStyle = 'rgba(148, 197, 232, 0.85)';
  g.fillText(
    en
      ? '↑ / ↓ Select  •  Confirm / Click / Tap'
      : '↑ / ↓ Escolher  •  Confirmar / Clique / Toque',
    hdW * 0.5,
    py + panelH - 22
  );

  g.restore();
}
