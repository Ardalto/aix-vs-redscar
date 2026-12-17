/**
 * GameLoop — único loop central de requestAnimationFrame com passo fixo (60 Hz).
 */

import { G } from './GameState.js';
import { AU } from './AudioEngine.js';
import { setRes } from './ViewportManager.js';
import { PokiAdapter } from '../platform/PokiAdapter.js';

let _running = false;
let _last = 0;
let _acc = 0;
let _avgFrameMs = 16.67;
let _lowPerfHold = 0;
const _isLikelyWeakDevice =
  (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) <= 4) ||
  (typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches);
let _hooks = {
  pollInput: null,
  stepPlay: null,
  stepMenu: null,
  drawPlay: null,
  drawMenu: null,
};

export function startGameLoop(hooks) {
  _hooks = hooks;
  if (_running) return;
  _running = true;
  _last = performance.now();
  _acc = 0;
  _avgFrameMs = 16.67;
  requestAnimationFrame(tick);
}

function tick(t) {
  const rawDt = Math.max(0, t - _last);
  _last = t;

  // Monitor adaptativo de desempenho (ativa G.lowPerf automaticamente em aparelhos fracos ou sob pico de habilidades)
  if (rawDt > 0 && rawDt < 120) {
    _avgFrameMs = _avgFrameMs * 0.92 + rawDt * 0.08;
    const enterThresh = _isLikelyWeakDevice ? 21.5 : 25.0;
    const exitThresh = _isLikelyWeakDevice ? 17.0 : 18.2;
    if (_avgFrameMs > enterThresh) {
      G.lowPerf = true;
      _lowPerfHold = 180;
    } else if (G.lowPerf) {
      if (_lowPerfHold > 0) _lowPerfHold--;
      else if (_avgFrameMs < exitThresh) G.lowPerf = false;
    }
  }

  if (_hooks.pollInput) _hooks.pollInput();
  _acc += Math.min(36, rawDt);

  const frozen = G.paused || PokiAdapter.inBreak;
  if (G.scene != 'play' || frozen) AU.stop('charge');
  if (G.scene != 'play') AU.music(0);

  // Limita a 2 substeps por frame para evitar spiral-of-death em celulares e máquinas fracas
  let steps = 0;
  while (_acc >= 16.667 && steps < 2) {
    if (!PokiAdapter.inBreak) {
      if (G.scene == 'play' && !G.paused && _hooks.stepPlay) _hooks.stepPlay();
      else if (G.scene == 'title' && _hooks.stepMenu) _hooks.stepMenu();
    }
    _acc -= 16.667;
    steps++;
  }
  if (_acc > 33.4) _acc = 0;

  if (G.scene == 'title') {
    setRes(G.INGAME ? 1 : 2);
    if (_hooks.drawMenu) _hooks.drawMenu();
  } else {
    setRes(1);
    if (_hooks.drawPlay) _hooks.drawPlay();
  }

  requestAnimationFrame(tick);
}
