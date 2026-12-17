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
  requestAnimationFrame(tick);
}

function tick(t) {
  if (_hooks.pollInput) _hooks.pollInput();
  _acc += Math.min(50, Math.max(0, t - _last));
  _last = t;

  const frozen = G.paused || PokiAdapter.inBreak;
  if (G.scene != 'play' || frozen) AU.stop('charge');
  if (G.scene != 'play') AU.music(0);

  while (_acc >= 16.667) {
    if (!PokiAdapter.inBreak) {
      if (G.scene == 'play' && !G.paused && _hooks.stepPlay) _hooks.stepPlay();
      else if (G.scene == 'title' && _hooks.stepMenu) _hooks.stepMenu();
    }
    _acc -= 16.667;
  }

  if (G.scene == 'title') {
    setRes(G.INGAME ? 1 : 2);
    if (_hooks.drawMenu) _hooks.drawMenu();
  } else {
    setRes(1);
    if (_hooks.drawPlay) _hooks.drawPlay();
  }

  requestAnimationFrame(tick);
}
