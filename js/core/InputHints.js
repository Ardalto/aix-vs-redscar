/**
 * InputHints — detecção automática do dispositivo de entrada ativo (teclado, gamepad Xbox/PS/Nintendo ou toque)
 * e renderização de badges pixel art dinâmicos sincronizados com CFG (Opções).
 */

import { G } from './GameState.js';
import { CFG } from './ConfigManager.js';
import { ptw, ptx } from './PixelFont.js';
import { resolveGamepadProfile, formatGamepadBind } from './GamepadAdapter.js';

const GP_LABELS = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'L3', 'R3', '↑', '↓', '←', '→'],
  ps: ['×', 'O', 'SQ', 'TR', 'L1', 'R1', 'L2', 'R2', 'SHAR', 'OPT', 'L3', 'R3', '↑', '↓', '←', '→'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', 'L3', 'R3', '↑', '↓', '←', '→'],
  generic24: ['B1', 'B2', 'B3', 'B4', 'L1', 'R1', 'L2', 'R2', 'SEL', 'STR', 'L3', 'R3', '↑', '↓', '←', '→'],
  retro: ['F1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'SEL', 'STR', 'B11', 'B12', '↑', '↓', '←', '→'],
};

const XBOX_COLORS = {
  0: ['#2fb858', '#155c2b'],
  1: ['#e04545', '#6e1919'],
  2: ['#3d8bff', '#184285'],
  3: ['#e6b830', '#70550e'],
};

const PS_COLORS = {
  0: ['#5ba4ff', '#1c3e75'],
  1: ['#ff6b6b', '#751f24'],
  2: ['#f080d0', '#6e235c'],
  3: ['#4be098', '#145e3c'],
};

const SHORT_KEY = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'ESPACO',
  ShiftLeft: 'SHIFT',
  ShiftRight: 'SHIFT',
  ControlLeft: 'CTRL',
  ControlRight: 'CTRL',
  AltLeft: 'ALT',
  AltRight: 'ALT',
  Enter: 'ENTER',
  Escape: 'ESC',
  Backspace: 'BKSP',
  Tab: 'TAB',
};

export function detectGamepadFamily(gp) {
  return resolveGamepadProfile(gp, CFG.gpProfile || 'auto');
}

export function initInputMode() {
  const dev = CFG.inputDevice || 'auto';
  if (dev === 'touch') {
    G.inputMode = 'touch';
  } else if (dev === 'gp') {
    G.inputMode = 'gp';
  } else if (dev === 'kb') {
    G.inputMode = 'kb';
  } else {
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
    const touch = coarse || (typeof window !== 'undefined' && 'ontouchstart' in window);
    G.inputMode = touch ? 'touch' : 'kb';
  }
  G.gpFamily = CFG.gpProfile && CFG.gpProfile !== 'auto' ? CFG.gpProfile : 'xbox';
}

export function setInputMode(mode, gp) {
  const dev = CFG.inputDevice || 'auto';
  if (dev !== 'auto' && mode !== dev) {
    if (mode === 'gp' && gp) G.gpFamily = detectGamepadFamily(gp);
    return;
  }
  if (mode === 'gp') {
    G.inputMode = 'gp';
    G.gpFamily = detectGamepadFamily(gp);
  } else if (mode === 'touch') {
    G.inputMode = 'touch';
  } else {
    G.inputMode = 'kb';
  }
}

export function deviceLabel() {
  const en = CFG.lang === 'en';
  if (G.inputMode === 'touch') return en ? 'TOUCH' : 'TOQUE';
  if (G.inputMode === 'gp') {
    if (G.gpFamily === 'ps') return 'PLAYSTATION';
    if (G.gpFamily === 'nintendo') return 'NINTENDO';
    if (G.gpFamily === 'retro') return 'RETRO / ATARI';
    if (G.gpFamily === 'generic24') return 'JOYSTICK 2.4GHZ';
    return en ? 'GAMEPAD' : 'CONTROLE';
  }
  return en ? 'KEYBOARD' : 'TECLADO';
}

function formatKeyShort(code) {
  if (!code) return '?';
  if (SHORT_KEY[code]) {
    if (code === 'Space' && CFG.lang === 'en') return 'SPACE';
    return SHORT_KEY[code];
  }
  return String(code)
    .replace(/^Key/, '')
    .replace(/^Digit/, '')
    .replace(/^Numpad/, 'N')
    .toUpperCase();
}

function touchButtonForAction(act) {
  const map = [
    ['t', 'Y'],
    ['l', 'X'],
    ['b', 'B'],
  ];
  for (const [slot, letter] of map) {
    if (CFG.tc[slot] === act) {
      if (CFG.tc.nm) {
        const names = CFG.lang === 'en'
          ? { J: 'JUMP', S: 'SHOT', D: 'DASH' }
          : { J: 'PULO', S: 'TIRO', D: 'DASH' };
        return names[act] || letter;
      }
      return letter;
    }
  }
  return '?';
}

/**
 * Retorna os badges de controle para uma ação ('MOVE', 'L', 'R', 'J', 'S', 'D', 'SKIP', 'P').
 * Cada badge tem { label, kind: 'key'|'gp'|'touch', gpIdx?, family? }.
 */
export function getActionBadges(action) {
  const mode = G.inputMode || 'kb';
  const en = CFG.lang === 'en';

  if (action === 'SKIP') {
    if (mode === 'gp') {
      const fam = G.gpFamily || 'xbox';
      const lbl = (GP_LABELS[fam] || GP_LABELS.xbox)[8] || 'SEL';
      return [{ label: lbl, kind: 'gp', gpIdx: 8, family: fam }];
    }
    if (mode === 'touch') return [{ label: en ? 'TAP SKIP' : 'TOQUE PULAR', kind: 'touch' }];
    return [{ label: 'TAB', kind: 'key' }];
  }

  if (action === 'MOVE') {
    if (mode === 'gp') {
      return [
        { label: en ? 'STICK' : 'ANALOG', kind: 'gp', gpIdx: -1, family: G.gpFamily },
        { label: '← →', kind: 'gp', gpIdx: -1, family: G.gpFamily },
      ];
    }
    if (mode === 'touch') {
      const side = CFG.tc.lh ? (en ? 'R STICK' : 'ANALOG DIR') : (en ? 'L STICK' : 'ANALOG ESQ');
      return [{ label: side, kind: 'touch' }];
    }
    const l0 = formatKeyShort((CFG.kb.L || [])[0]);
    const r0 = formatKeyShort((CFG.kb.R || [])[0]);
    const badges = [{ label: `${l0} / ${r0}`, kind: 'key' }];
    const l1 = (CFG.kb.L || [])[1];
    const r1 = (CFG.kb.R || [])[1];
    if (l1 && r1) badges.push({ label: `${formatKeyShort(l1)} / ${formatKeyShort(r1)}`, kind: 'key' });
    return badges;
  }

  if (mode === 'gp') {
    const fam = G.gpFamily || 'xbox';
    const arr = CFG.gp[action] || [];
    const bind = arr.length ? arr[0] : 0;
    const isNum = typeof bind === 'number';
    const lbl = isNum
      ? ((GP_LABELS[fam] || GP_LABELS.xbox)[bind] || ('B' + (bind + 1)))
      : formatGamepadBind(bind, fam, en).toUpperCase().slice(0, 8);
    return [{ label: lbl, kind: 'gp', gpIdx: isNum ? bind : -1, family: fam }];
  }

  if (mode === 'touch') {
    if (action === 'L' || action === 'R') {
      return [{ label: action === 'L' ? '←' : '→', kind: 'touch' }];
    }
    return [{ label: touchButtonForAction(action), kind: 'touch' }];
  }

  const codes = CFG.kb[action] || [];
  if (!codes.length) return [{ label: '?', kind: 'key' }];
  return [{ label: formatKeyShort(codes[0]), kind: 'key' }];
}

function drawPSSymbol(g, sym, cx, cy, col) {
  g.fillStyle = col;
  if (sym === '×') {
    for (let i = -2; i <= 2; i++) {
      g.fillRect((cx + i) | 0, (cy + i) | 0, 1, 1);
      g.fillRect((cx + i) | 0, (cy - i) | 0, 1, 1);
    }
  } else if (sym === 'O') {
    g.fillRect((cx - 2) | 0, (cy - 3) | 0, 5, 1);
    g.fillRect((cx - 2) | 0, (cy + 3) | 0, 5, 1);
    g.fillRect((cx - 3) | 0, (cy - 2) | 0, 1, 5);
    g.fillRect((cx + 3) | 0, (cy - 2) | 0, 1, 5);
  } else if (sym === 'SQ') {
    g.fillRect((cx - 2) | 0, (cy - 2) | 0, 5, 1);
    g.fillRect((cx - 2) | 0, (cy + 2) | 0, 5, 1);
    g.fillRect((cx - 2) | 0, (cy - 2) | 0, 1, 5);
    g.fillRect((cx + 2) | 0, (cy - 2) | 0, 1, 5);
  } else if (sym === 'TR') {
    g.fillRect(cx | 0, (cy - 3) | 0, 1, 1);
    g.fillRect((cx - 1) | 0, (cy - 2) | 0, 1, 1);
    g.fillRect((cx + 1) | 0, (cy - 2) | 0, 1, 1);
    g.fillRect((cx - 2) | 0, (cy - 1) | 0, 1, 2);
    g.fillRect((cx + 2) | 0, (cy - 1) | 0, 1, 2);
    g.fillRect((cx - 3) | 0, (cy + 1) | 0, 7, 1);
  }
}

export function measureBadge(badge) {
  const isPSSym = badge.kind === 'gp' && badge.family === 'ps' && badge.gpIdx >= 0 && badge.gpIdx <= 3;
  if (isPSSym) return 15;
  return Math.max(15, Math.ceil(ptw(badge.label, 1)) + 8);
}

/**
 * Desenha um badge pixel art centrado em Y (altura fixa 13 px) começando em x.
 * Retorna a largura total desenhada.
 */
export function drawBadge(badge, x, y) {
  const { g } = G;
  const w = measureBadge(badge);
  const h = 13;
  const rx = x | 0;
  const ry = y | 0;
  const isPSSym = badge.kind === 'gp' && badge.family === 'ps' && badge.gpIdx >= 0 && badge.gpIdx <= 3;

  let fill = '#182b45';
  let border = '#7fe8ff';
  let textCol = '#ffffff';

  if (badge.kind === 'gp' && badge.gpIdx >= 0 && badge.gpIdx <= 3) {
    if (badge.family === 'ps') {
      const c = PS_COLORS[badge.gpIdx];
      fill = c[1];
      border = c[0];
      textCol = c[0];
    } else if (badge.family === 'xbox') {
      const c = XBOX_COLORS[badge.gpIdx];
      fill = c[1];
      border = c[0];
      textCol = '#ffffff';
    } else {
      fill = '#232c3d';
      border = '#b8d4f2';
    }
  } else if (badge.kind === 'touch') {
    fill = '#251a44';
    border = '#ff8fe0';
    textCol = '#ffe6fa';
  }

  // Sombra inferior 1px estilo tecla física
  g.fillStyle = '#070e1a';
  g.fillRect(rx + 1, ry + h, w - 2, 2);

  // Corpo pixel art com cantos cortados de 1px
  g.fillStyle = border;
  g.fillRect(rx + 1, ry, w - 2, h);
  g.fillRect(rx, ry + 1, w, h - 2);
  g.fillStyle = fill;
  g.fillRect(rx + 1, ry + 1, w - 2, h - 2);
  g.fillStyle = 'rgba(255,255,255,.16)';
  g.fillRect(rx + 2, ry + 1, w - 4, 1);

  if (isPSSym) {
    drawPSSymbol(g, badge.label, rx + (w >> 1), ry + (h >> 1), textCol);
  } else {
    ptx(badge.label, rx + w / 2, ry + 3, textCol, 1);
  }
  return w;
}

export function drawBadgeRow(badges, centerX, y, sepText) {
  const sep = sepText || '';
  const sepW = sep ? Math.ceil(ptw(sep, 1)) + 4 : 4;
  let total = 0;
  for (let i = 0; i < badges.length; i++) {
    total += measureBadge(badges[i]);
    if (i < badges.length - 1) total += sepW;
  }
  let x = (centerX - total / 2) | 0;
  for (let i = 0; i < badges.length; i++) {
    x += drawBadge(badges[i], x, y);
    if (i < badges.length - 1) {
      if (sep) ptx(sep, x + sepW / 2, y + 3, '#8fb8d8', 1);
      x += sepW;
    }
  }
}
