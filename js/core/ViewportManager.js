/**
 * ViewportManager — casca da tela (16:9 paisagem / 9:16 retrato), escala pixel art e fullscreen.
 */

import { G } from './GameState.js';

let _relayoutCb = null;
let _layoutResetCb = null;

export function setViewportCallbacks({ onRelayout, onLayoutChange } = {}) {
  if (typeof onRelayout === 'function') _relayoutCb = onRelayout;
  if (typeof onLayoutChange === 'function') _layoutResetCb = onLayoutChange;
}

export const lpt = (e) =>
  G.ROT ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };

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
  G.ROT = !G.PORT && !G.ORLOCK && innerHeight > innerWidth * 1.05 ? 1 : 0;
  G.AW = G.ROT ? innerHeight : innerWidth;
  G.AH = G.ROT ? innerWidth : innerHeight;
  const app = document.getElementById('app');
  if (app) {
    app.style.width = G.AW + 'px';
    app.style.height = G.AH + 'px';
    app.classList.toggle('rot', !!G.ROT);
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
  const w = Math.floor(G.HD_W * s);
  const h = Math.floor(G.HD_H * s);
  G.cv.style.width = w + 'px';
  G.cv.style.height = h + 'px';
  G.cv.style.left = (((G.AW - w) / 2) | 0) + 'px';
  G.cv.style.top = (((G.AH - h) / 2) | 0) + 'px';
  G.CVR = { x: ((G.AW - w) / 2) | 0, y: ((G.AH - h) / 2) | 0, w, h };
  document.documentElement.style.setProperty(
    '--u',
    Math.max(0.7, Math.min(1.4, G.PORT ? G.AW / 390 : G.AH / 400)).toFixed(3)
  );
}

export function useSize(inGame) {
  G.INGAME = inGame;
  fit();
}

export function lockOrient(m) {
  try {
    const o = screen.orientation;
    if (o && o.lock) return o.lock(m).then(() => true, () => false);
  } catch {}
  return Promise.resolve(false);
}

export async function goFull() {
  const de = document.documentElement;
  const app = document.getElementById('app');
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
  try {
    if (!fsEl) {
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
  try { window.scrollTo(0, 1); } catch {}
  G.ORLOCK = await lockOrient(G.PORT ? 'portrait' : 'landscape');
  fit();
}

export function setLayout(mode) {
  const np = mode == 'port';
  if (np === G.PORT) return;
  G.PORT = np;
  document.body.classList.toggle('port', G.PORT);
  fit();
  if (_layoutResetCb) _layoutResetCb();
  fit();
}

export function toggleOrient() {
  setLayout(G.PORT ? 'land' : 'port');
  G.FSDONE = 1;
  goFull();
}

export function initViewportListeners() {
  const isTouchDevice = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const tryAutoFull = () => {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
    if (!G.FSDONE || (isTouchDevice && !fsEl)) {
      G.FSDONE = 1;
      goFull();
    }
  };
  ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'].forEach((ev) =>
    addEventListener(ev, tryAutoFull, { passive: true })
  );
  document.addEventListener('fullscreenchange', () => setTimeout(fit, 120));
  document.addEventListener('webkitfullscreenchange', () => setTimeout(fit, 120));
  if (isTouchDevice) {
    document.body.classList.add('touch');
  }
  addEventListener('touchstart', () => document.body.classList.add('touch'), { passive: true });
  addEventListener('resize', fit);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
  addEventListener('orientationchange', () => setTimeout(fit, 150));
  fit();
}
