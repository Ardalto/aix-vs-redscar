/**
 * DevModeManager — Modo Desenvolvedor Secreto.
 * O jogo inicia sempre em modo jogador limpo (G.devMode = false), ocultando
 * ferramentas de calibração 3D e Sala de Testes.
 *
 * Código secreto (Teclado, Touchscreen e Joystick):
 *   CIMA, CIMA, BAIXO, BAIXO, BOLA, QUADRADO, TRIÂNGULO, TRIÂNGULO
 *   (['U', 'U', 'D', 'D', 'CIRCLE', 'SQUARE', 'TRIANGLE', 'TRIANGLE'])
 *
 * Mapeamentos aceitos:
 *  - Teclado: ↑/W (Cima), ↓/S (Baixo), C/O/B (Bola), X/Q (Quadrado), Z/T/Y (Triângulo)
 *  - Touch:   Analógico virtual ↑/↓ (ou swipe) + #fB (Bola), #fL (Quadrado), #fT (Triângulo)
 *  - Joystick: D-pad/Analógico ↑/↓ + ○/B (Bola), □/X (Quadrado), △/Y (Triângulo)
 */

import { G } from './GameState.js';
import { sfx } from './AudioEngine.js';
import { setRushCalibVisible } from './RushStage3D.js';

const DEV_CODE = ['U', 'U', 'D', 'D', 'CIRCLE', 'SQUARE', 'TRIANGLE', 'TRIANGLE'];
const TIMEOUT_MS = 4500;

let _buf = [];
let _lastTs = 0;
let _toastTimer = null;
let _onToggleCb = null;

export function setDevModeToggleCallback(fn) {
  _onToggleCb = typeof fn === 'function' ? fn : null;
}

export function showDevToast(text, active = true) {
  const el = document.getElementById('dev-toast');
  if (!el) return;
  el.textContent = text;
  el.style.borderColor = active ? '#ffe066' : '#7fe8ff';
  el.style.color = active ? '#fff2b2' : '#d6f4ff';
  el.classList.add('show');
  if (_toastTimer) clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, 2600);
}

export function setDevMode(enabled, silent = false) {
  G.devMode = !!enabled;
  setRushCalibVisible(G.scene === 'play' && G.devMode);
  const labEl = document.getElementById('lab');
  const sndEl = document.getElementById('snd');
  if (!G.devMode) {
    if (labEl) labEl.style.display = 'none';
    if (sndEl) sndEl.style.display = 'none';
    if (G.lab) G.lab = 0;
  }
  if (_onToggleCb) _onToggleCb(G.devMode);
  if (!silent) {
    sfx(G.devMode ? 'oconn' : 'mnav', G.devMode ? 1.15 : 0.85);
    if (G.devMode) sfx('mok');
    showDevToast(
      G.devMode
        ? 'MODO DESENVOLVEDOR ATIVADO (CALIBRAÇÃO & LAB)'
        : 'MODO DESENVOLVEDOR DESATIVADO',
      G.devMode
    );
  }
}

export function pushDevCodeToken(token) {
  if (!token) return false;
  const now = performance.now();
  if (now - _lastTs > TIMEOUT_MS) {
    _buf.length = 0;
  }
  _lastTs = now;
  _buf.push(token);
  if (_buf.length > DEV_CODE.length) {
    _buf.shift();
  }
  if (_buf.length === DEV_CODE.length) {
    let ok = true;
    for (let i = 0; i < DEV_CODE.length; i++) {
      if (_buf[i] !== DEV_CODE[i]) { ok = false; break; }
    }
    if (ok) {
      _buf.length = 0;
      setDevMode(!G.devMode);
      return true;
    }
  }
  return false;
}

export function mapKeyCodeToDevToken(code) {
  if (code === 'ArrowUp' || code === 'KeyW') return 'U';
  if (code === 'ArrowDown' || code === 'KeyS') return 'D';
  if (code === 'KeyC' || code === 'KeyO' || code === 'KeyB') return 'CIRCLE';
  if (code === 'KeyX' || code === 'KeyQ') return 'SQUARE';
  if (code === 'KeyZ' || code === 'KeyT' || code === 'KeyY') return 'TRIANGLE';
  return null;
}

const _padDevPrev = { U: false, D: false, CIRCLE: false, SQUARE: false, TRIANGLE: false };

/**
 * Monitora botões do Joystick para o código secreto (compatível com Standard XInput/PS/Xbox/Nintendo
 * e controles DirectInput 2.4GHz Wireless).
 */
export function pollGamepadDevCode(gp, B, dirs) {
  if (!gp) return;
  const isStd = gp.mapping === 'standard';
  const cur = {
    U: !!(dirs && dirs.U),
    D: !!(dirs && dirs.DN),
    CIRCLE: !!B(1),
    SQUARE: isStd ? !!B(2) : !!B(3),
    TRIANGLE: isStd ? !!B(3) : !!B(0),
  };
  for (const tok of ['U', 'D', 'CIRCLE', 'SQUARE', 'TRIANGLE']) {
    if (cur[tok] && !_padDevPrev[tok]) {
      pushDevCodeToken(tok);
    }
    _padDevPrev[tok] = cur[tok];
  }
}
