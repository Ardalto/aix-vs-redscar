/**
 * ViewportManager — casca da tela (16:9 paisagem / 9:16 retrato), escala pixel art e fullscreen.
 * Corrigido para mobile (Android/iOS): usa visualViewport/clientWidth reais, posicionamento exato
 * em pixels ao rotacionar e re-fit em múltiplos passos para evitar zoom-in ou recorte no fullscreen.
 */

import { G } from './GameState.js';

let _relayoutCb = null;
let _layoutResetCb = null;
let _fsBusy = false;
let _fitTimers = [];

export function setViewportCallbacks({ onRelayout, onLayoutChange } = {}) {
  if (typeof onRelayout === 'function') _relayoutCb = onRelayout;
  if (typeof onLayoutChange === 'function') _layoutResetCb = onLayoutChange;
}

/**
 * Retorna a largura e altura reais da área visível do navegador (imune ao bug de
 * innerWidth/innerHeight desatualizados durante transição de fullscreen e rotação mobile).
 */
export function getViewportSize() {
  const vv = window.visualViewport;
  const de = document.documentElement;
  const cw = Math.round((de && de.clientWidth) || window.innerWidth || 1280);
  const ch = Math.round((de && de.clientHeight) || window.innerHeight || 720);
  let w = cw;
  let h = ch;
  if (vv && vv.width > 0 && vv.height > 0) {
    // Usa o menor entre visualViewport e clientWidth para nunca estourar a área visível (evita zoom-in/recorte mobile)
    w = Math.round(cw > 0 ? Math.min(cw, vv.width) : vv.width);
    h = Math.round(ch > 0 ? Math.min(ch, vv.height) : vv.height);
  }
  return { w: Math.max(240, w), h: Math.max(240, h) };
}

export const lpt = (e) => {
  if (!G.ROT) return { x: e.clientX, y: e.clientY };
  const { w } = getViewportSize();
  return { x: e.clientY, y: w - e.clientX };
};

/**
 * Converte um PointerEvent/MouseEvent diretamente para o espaço de coordenadas
 * (spaceW x spaceH) do canvas principal usando getBoundingClientRect() real,
 * funcionando com precisão tanto em PC quanto em celular (normal ou rotacionado 90°).
 */
export function canvasPoint(e, spaceW, spaceH) {
  const cv = G.cv;
  if (cv && typeof cv.getBoundingClientRect === 'function') {
    const r = cv.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      if (!G.ROT) {
        return {
          x: ((e.clientX - r.left) * spaceW) / r.width,
          y: ((e.clientY - r.top) * spaceH) / r.height,
        };
      }
      // Quando #app está rotacionado +90° (transform: rotate(90deg)),
      // +X local aponta para baixo (r.top -> r.bottom) e +Y local aponta para a esquerda (r.right -> r.left).
      return {
        x: ((e.clientY - r.top) * spaceW) / r.height,
        y: ((r.right - e.clientX) * spaceH) / r.width,
      };
    }
  }
  const lp = lpt(e);
  return {
    x: ((lp.x - G.CVR.x) * spaceW) / Math.max(1, G.CVR.w),
    y: ((lp.y - G.CVR.y) * spaceH) / Math.max(1, G.CVR.h),
  };
}

export const gameSize = () =>
  G.PORT
    ? { w: 288, h: Math.max(512, Math.min(580, Math.ceil((288 * G.AH) / G.AW))) }
    : { w: 512, h: 288 };

export const menuSize = () =>
  G.PORT
    ? { w: 224, h: Math.max(398, Math.min(560, Math.ceil((224 * G.AH) / G.AW))) }
    : { w: 398, h: 224 };

export function setRes(k) {
  const hdW = G.PORT ? 720 : 1280;
  const hdH = G.PORT ? Math.max(1280, Math.min(1440, Math.round((720 * Math.max(1, G.AH)) / Math.max(1, G.AW)))) : 720;
  G.HD_W = hdW;
  G.HD_H = hdH;
  if (G.cv.width !== hdW || G.cv.height !== hdH) {
    G.cv.width = hdW;
    G.cv.height = hdH;
  }
  G.RES = k || 1;
  G.g.setTransform(1, 0, 0, 1, 0, 0);
  G.g.imageSmoothingEnabled = false;
}

export function relayout() {
  setRes(G.RES);
  if (_relayoutCb) _relayoutCb();
}

export function fit() {
  try {
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
  } catch {}

  const { w: vw, h: vh } = getViewportSize();
  // Decide rotação apenas pela geometria REAL da viewport (nunca por flag otimista de lockOrient)
  G.ROT = !G.PORT && vh > vw * 1.05 ? 1 : 0;
  G.AW = G.ROT ? vh : vw;
  G.AH = G.ROT ? vw : vh;

  const app = document.getElementById('app');
  if (app) {
    app.style.width = G.AW + 'px';
    app.style.height = G.AH + 'px';
    app.style.top = '0px';
    app.classList.toggle('rot', !!G.ROT);
    if (G.ROT) {
      app.style.left = vw + 'px';
      app.style.transformOrigin = '0 0';
      app.style.transform = 'rotate(90deg)';
    } else {
      app.style.left = '0px';
      app.style.transform = 'none';
    }
  }

  const sz = gameSize();
  if (sz.w !== G.W || sz.h !== G.H) {
    G.W = sz.w;
    G.H = sz.h;
    relayout();
  } else {
    setRes(G.RES);
  }

  const s = Math.min(G.AW / G.HD_W, G.AH / G.HD_H);
  const w = Math.max(1, Math.floor(G.HD_W * s));
  const h = Math.max(1, Math.floor(G.HD_H * s));
  const lx = ((G.AW - w) / 2) | 0;
  const ly = ((G.AH - h) / 2) | 0;
  G.cv.style.width = w + 'px';
  G.cv.style.height = h + 'px';
  G.cv.style.left = lx + 'px';
  G.cv.style.top = ly + 'px';
  G.CVR = { x: lx, y: ly, w, h };

  document.documentElement.style.setProperty(
    '--u',
    Math.max(0.7, Math.min(1.4, G.PORT ? G.AW / 390 : G.AH / 400)).toFixed(3)
  );
}

/**
 * Reaplica fit() em múltiplos instantes após transições de fullscreen ou rotação mobile,
 * garantindo que o canvas nunca fique preso em dimensões intermediárias / zoom-in.
 */
export function syncFullscreenUI() {
  const fs = isFullscreen();
  const btn = document.getElementById('mob-fs-btn');
  if (btn) {
    btn.classList.toggle('active', fs);
    btn.setAttribute('aria-pressed', fs ? 'true' : 'false');
  }
}

export function scheduleFit() {
  syncFullscreenUI();
  for (const id of _fitTimers) clearTimeout(id);
  _fitTimers = [];
  fit();
  requestAnimationFrame(fit);
  for (const ms of [80, 220, 450]) {
    _fitTimers.push(setTimeout(fit, ms));
  }
}

export function useSize(inGame) {
  G.INGAME = inGame;
  fit();
}

export function isFullscreen() {
  return !!(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.msFullscreenElement
  );
}

export function lockOrient(m) {
  try {
    const o = screen.orientation;
    if (o && o.lock) return o.lock(m).then(() => true, () => false);
  } catch {}
  return Promise.resolve(false);
}

export async function goFull() {
  if (_fsBusy) return;
  _fsBusy = true;
  const de = document.documentElement;
  const app = document.getElementById('app');
  try {
    if (!isFullscreen()) {
      const target = de || app;
      if (target && target.requestFullscreen) {
        await target.requestFullscreen({ navigationUI: 'hide' });
      } else if (target && target.webkitRequestFullscreen) {
        target.webkitRequestFullscreen();
      } else if (target && target.msRequestFullscreen) {
        target.msRequestFullscreen();
      }
    }
  } catch {}
  try {
    if (isFullscreen()) {
      G.ORLOCK = await lockOrient(G.PORT ? 'portrait' : 'landscape');
    }
  } catch {}
  _fsBusy = false;
  scheduleFit();
}

export async function exitFull() {
  if (_fsBusy) return;
  _fsBusy = true;
  try {
    if (document.exitFullscreen && document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (document.webkitExitFullscreen && document.webkitFullscreenElement) {
      document.webkitExitFullscreen();
    } else if (document.msExitFullscreen && document.msFullscreenElement) {
      document.msExitFullscreen();
    }
  } catch {}
  G.ORLOCK = false;
  _fsBusy = false;
  scheduleFit();
}

export function toggleFullscreen() {
  if (isFullscreen()) {
    return exitFull();
  }
  G.FSDONE = 1;
  return goFull();
}

export function setLayout(mode) {
  const np = mode == 'port';
  if (np === G.PORT) return;
  G.PORT = np;
  document.body.classList.toggle('port', G.PORT);
  fit();
  if (_layoutResetCb) _layoutResetCb();
  scheduleFit();
}

export function toggleOrient() {
  setLayout(G.PORT ? 'land' : 'port');
  if (isFullscreen()) {
    lockOrient(G.PORT ? 'portrait' : 'landscape').finally(scheduleFit);
  }
}

export function initViewportListeners() {
  const isTouchDevice = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouchDevice) {
    document.body.classList.add('touch');
  }
  addEventListener('touchstart', () => document.body.classList.add('touch'), { passive: true });
  document.addEventListener('fullscreenchange', scheduleFit);
  document.addEventListener('webkitfullscreenchange', scheduleFit);
  addEventListener('resize', scheduleFit);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleFit);
    window.visualViewport.addEventListener('scroll', fit);
  }
  addEventListener('orientationchange', scheduleFit);
  scheduleFit();
}
