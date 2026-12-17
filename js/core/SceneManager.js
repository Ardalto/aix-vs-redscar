/**
 * SceneManager — coordena transições de alto nível (title / play / pause / restart),
 * sincroniza PokiAdapter (gameplayStart / gameplayStop) e emite eventos no EventBus.
 */

import { G } from './GameState.js';
import { AU, sfx } from './AudioEngine.js';
import { useSize } from './ViewportManager.js';
import { openCfg, $$ } from './ConfigManager.js';
import { EventBus, EVENTS } from './EventBus.js';
import { PokiAdapter } from '../platform/PokiAdapter.js';
import { setRushCalibVisible } from './RushStage3D.js';
import { isContinueModalOpen } from '../ui/ContinueModalUI.js';
import { isVictoryUIOpen } from '../ui/VictoryResultsUI.js';

let _hooks = {
  resetGameplay: () => {},
  menuInput: () => {},
  orbReset: () => {},
  startLab: null,
  labShow: () => {},
};

export function setSceneHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function show(nextScene) {
  if (typeof nextScene === 'string') G.scene = nextScene;
  useSize(G.scene == 'play');
  document.body.classList.toggle('menu', G.scene == 'title');
  const menuEl = $$('menu');
  const m1 = $$('m1');
  const m2 = $$('m2');
  if (menuEl) menuEl.style.display = G.scene == 'play' ? 'none' : 'flex';
  if (m1) m1.style.display = G.scene == 'title' ? 'flex' : 'none';
  if (m2) m2.style.display = G.scene == 'help' ? 'flex' : 'none';
  setRushCalibVisible(G.scene === 'play');
  if (_hooks.labShow) _hooks.labShow();
}

export function startKey() {
  if (G.scene == 'title') {
    _hooks.menuInput('ok');
    return;
  }
  if (isContinueModalOpen() || isVictoryUIOpen()) {
    return;
  }
  if (G.over > 90) {
    if (G.lab && _hooks.startLab) {
      _hooks.startLab();
    } else {
      _hooks.resetGameplay();
      PokiAdapter.gameplayStart();
      EventBus.emit(EVENTS.RUN_STARTED, { reason: 'restart', character: G.CUR ? G.CUR.id : 'aix' });
    }
    return;
  }
  G.paused = !G.paused;
  sfx('pause');
  AU.duck(G.paused);
  if (G.paused) {
    PokiAdapter.gameplayStop();
    EventBus.emit(EVENTS.GAME_PAUSED, { scene: G.scene, ph: G.ph });
  } else {
    PokiAdapter.gameplayStart();
    EventBus.emit(EVENTS.GAME_RESUMED, { scene: G.scene, ph: G.ph });
  }
}

export function fight() {
  sfx('start');
  _hooks.resetGameplay();
  G.paused = false;
  G.scene = 'play';
  show();
  PokiAdapter.gameplayStart();
  EventBus.emit(EVENTS.RUN_STARTED, { reason: 'direct', character: G.CUR ? G.CUR.id : 'aix' });
}

export function toMenu() {
  const wasPlaying = G.scene == 'play';
  G.scene = 'title';
  G.paused = false;
  G.shopOpen = false;
  G.lab = 0;
  if (G.MS) {
    G.MS.scr = 'main';
    G.MS.sel = 0;
    G.MS.cine = null;
  }
  _hooks.orbReset();
  show();
  if (wasPlaying) {
    PokiAdapter.gameplayStop();
    EventBus.emit(EVENTS.RUN_FINISHED, { reason: 'menu', win: !!G.win });
  }
  if (G.fromOpt) {
    G.fromOpt = 0;
    openCfg('ctl', true);
  }
}
