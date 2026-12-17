/**
 * InputManager — entrada unificada de teclado, ponteiro/toque e gamepad.
 * Respeita mapeamentos dinâmicos de ConfigManager e bloqueia inputs durante Poki ads.
 */

import { G } from './GameState.js';
import { AU } from './AudioEngine.js';
import { CFG, KM, KS, captureState, cfgOpen, optConfirm, renderCfg, updateLiveGamepadUI, applyInputDevice, $$ } from './ConfigManager.js';
import { fit, lpt, toggleOrient } from './ViewportManager.js';
import { initInputMode, setInputMode } from './InputHints.js';
import { PokiAdapter } from '../platform/PokiAdapter.js';
import { toggleRushCalibDrawer } from './RushStage3D.js';
import {
  pushDevCodeToken,
  mapKeyCodeToDevToken,
  pollGamepadDevCode,
} from './DevModeManager.js';
import {
  isConfirmMenuOpen,
  confirmMenuKey,
  confirmMenuPad,
  requestReturnToMenu,
  closeMobileDrawer,
  initConfirmMenuUI,
} from './SceneManager.js';
import {
  initGamepadListeners,
  onGamepadListChanged,
  getActiveGamepad,
  isRawButtonPressed,
  isActionPressed,
  readPadDirections,
  hasGamepadActivity,
  scanAnyNewGamepadBind,
} from './GamepadAdapter.js';

let _hooks = {
  menuKey: () => {},
  menuPad: () => {},
  menuPointer: () => {},
  confirmHallDialog: () => {},
  skipTutorial: () => {},
  tutorialPointer: () => {},
  isNearTerminal: () => false,
  openShop: () => {},
  shopKey: () => false,
  shopPad: () => false,
  shopPointer: () => false,
  toggleBag: () => {},
  bagKey: () => false,
  bagPad: () => false,
  bagPointer: () => false,
  labModalKey: () => false,
  labModalPad: () => false,
  labModalPointer: () => false,
  getNearestLabStation: () => null,
  activateLabStation: () => false,
  labRoomPointer: () => false,
  playerRoomKey: () => false,
  playerRoomPointer: () => false,
  toggleBuildMode: () => {},
  leaderboardPointer: () => false,
  cycleLeague: () => {},
  continueModalKey: () => false,
  continueModalPad: () => false,
  continueModalPointer: () => false,
  victoryKey: () => false,
  victoryPad: () => false,
  victoryPointer: () => false,
  startKey: () => {},
  toMenu: () => {},
  resetGameplay: () => {},
  startLab: null,
};

export function setInputHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export const GPA = () => getActiveGamepad(CFG.gdz);

export function rumble(ms, sm, wm) {
  try {
    const gp = GPA();
    const a = gp && gp.vibrationActuator;
    if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: sm, weakMagnitude: wm });
  } catch {}
}

export function setGP(v) {
  if (CFG.inputDevice === 'touch') {
    G.gpHide = 0;
    document.body.classList.remove('gp');
    document.body.classList.add('touch');
    return;
  }
  G.gpHide = v;
  document.body.classList.toggle('gp', !!v);
  fit();
}

export function clearInputs() {
  for (const k in G.K) G.K[k] = 0;
}

export function pollPad() {
  if (PokiAdapter.inBreak) return;

  // Atualiza ao vivo a tela de Opções > Joystick mesmo quando nenhum botão foi apertado ainda
  if (cfgOpen()) {
    updateLiveGamepadUI();
  }

  // Captura universal de remapeamento (qualquer botão 0..31, POV Hat ou eixo em qualquer slot conectado!)
  if (captureState.capG) {
    const hitBind = scanAnyNewGamepadBind(G.PG);
    if (hitBind) {
      captureState.capG(hitBind.bind);
    }
    return;
  }

  const gp = GPA();
  if (!gp) {
    if (G.gpHide && CFG.inputDevice !== 'gp') setGP(0);
    return;
  }
  const B = (i) => isRawButtonPressed(gp, i);
  const A = (a) => isActionPressed(gp, CFG.gp[a], CFG.gdz);
  const dirs = readPadDirections(gp, CFG.gdz, CFG.gp);
  const PG = G.PG;

  // Monitora o código secreto do Modo Desenvolvedor em qualquer tela via Joystick
  pollGamepadDevCode(gp, B, dirs);

  if (isConfirmMenuOpen()) {
    setInputMode('gp', gp);
    confirmMenuPad(gp, B, dirs);
    return;
  }

  if (cfgOpen()) {
    const bb = B(1) || A('O');
    if (bb && !PG.cb) {
      optConfirm();
      PG.mback = true;
      PG.mok = true;
    }
    PG.cb = bb;
    PG.mok = PG.mok || B(0) || B(9) || A('J') || A('P');
    return;
  }

  if (G.scene == 'title') {
    if (hasGamepadActivity(gp, CFG.gdz)) setInputMode('gp', gp);
    _hooks.menuPad(gp, B);
    return;
  }

  if (G.scene == 'play' && _hooks.continueModalPad(gp, B)) {
    setInputMode('gp', gp);
    return;
  }

  if (G.scene == 'play' && _hooks.victoryPad(gp, B)) {
    setInputMode('gp', gp);
    return;
  }

  if (G.scene == 'play' && G.bagOpen) {
    setInputMode('gp', gp);
    _hooks.bagPad(gp, B);
    return;
  }

  if (G.scene == 'play' && G.labModal) {
    setInputMode('gp', gp);
    _hooks.labModalPad(gp, B);
    return;
  }

  if (G.scene == 'play' && G.shopOpen) {
    setInputMode('gp', gp);
    _hooks.shopPad(gp, B);
    return;
  }

  const upDn = dirs.U || dirs.DN;
  if (upDn && !PG.upDn) {
    if (_hooks.isNearTerminal()) {
      setInputMode('gp', gp);
      _hooks.openShop();
      PG.upDn = upDn;
      return;
    }
    const labSt = _hooks.getNearestLabStation();
    if (labSt) {
      setInputMode('gp', gp);
      _hooks.activateLabStation(labSt);
      PG.upDn = upDn;
      return;
    }
  }
  PG.upDn = upDn;

  const lanePressed = A('LANE') || (B(4) && !A('S'));
  const jumpPressed = A('J') || (CFG.gpUpJump && dirs.U && !A('D'));

  const n = {
    L: dirs.L,
    R: dirs.R,
    U: dirs.U,
    DN: dirs.DN,
    J: jumpPressed,
    D: A('D'),
    S: A('S'),
    LANE: lanePressed,
  };
  let act = 0;
  for (const k in n) {
    if (n[k] !== !!PG[k]) {
      G.K[k] = n[k] ? 1 : 0;
      act = 1;
    }
    PG[k] = n[k];
  }
  const st = A('P');
  const bk = A('O');
  const ab = A('J') || B(0);
  if (st && !PG.st) { act = 1; _hooks.startKey(); }
  if (bk && !PG.bk) {
    act = 1;
    if (G.scene == 'play' && G.ph == 'tutorial') _hooks.skipTutorial();
    else if (G.scene == 'play') requestReturnToMenu();
    else _hooks.toMenu();
  }
  if (ab && !PG.ab && (G.scene != 'play' || G.over > 90)) _hooks.startKey();
  PG.st = st;
  PG.bk = bk;
  PG.ab = ab;
  if (act) setInputMode('gp', gp);
  if (act && !G.gpHide && CFG.inputDevice !== 'touch') setGP(1);
}

export function initInputListeners() {
  initInputMode();
  initGamepadListeners();
  applyInputDevice();
  onGamepadListChanged((reason, gp) => {
    if (reason === 'connected' || reason === 'switched') {
      if (CFG.inputDevice === 'auto' || CFG.inputDevice === 'gp') {
        setInputMode('gp', gp);
      }
    }
    if (cfgOpen()) updateLiveGamepadUI();
  });
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) =>
    addEventListener(ev, () => AU.init(), { passive: true })
  );

  addEventListener('touchstart', () => {
    setInputMode('touch');
    if (G.gpHide) setGP(0);
  }, { passive: true });

  addEventListener('keydown', (e) => {
    setInputMode('kb');
    if (PokiAdapter.inBreak) return;
    if (!e.repeat && !captureState.capK && !(G.scene === 'title' && G.MS && G.MS.scr === 'reg')) {
      const devTok = mapKeyCodeToDevToken(e.code);
      if (devTok) pushDevCodeToken(devTok);
    }
    if (isConfirmMenuOpen()) {
      confirmMenuKey(e);
      return;
    }
    if (captureState.capK) {
      e.preventDefault();
      if (!e.repeat) captureState.capK(e.code);
      return;
    }
    if (cfgOpen()) {
      if (e.code == 'Escape') {
        e.preventDefault();
        if (captureState.capG) {
          captureState.capG = null;
          renderCfg('ctl', false);
        } else {
          optConfirm();
        }
      }
      return;
    }
    if (G.scene == 'title') {
      _hooks.menuKey(e);
      return;
    }
    if (G.scene == 'play' && _hooks.continueModalKey(e)) {
      return;
    }
    if (G.scene == 'play' && _hooks.victoryKey(e)) {
      return;
    }
    if (G.scene == 'play' && G.bagOpen) {
      _hooks.bagKey(e);
      return;
    }
    if (G.scene == 'play' && G.labModal) {
      _hooks.labModalKey(e);
      return;
    }
    if (G.scene == 'play' && G.shopOpen) {
      _hooks.shopKey(e);
      return;
    }
    if (G.scene == 'play' && G.ph == 'player_room' && G.buildMode) {
      _hooks.playerRoomKey(e);
      return;
    }
    if (G.scene == 'play' && !e.repeat && (e.code == 'KeyB' || e.code == 'KeyI')) {
      e.preventDefault();
      _hooks.toggleBag();
      return;
    }
    if (G.scene == 'play' && G.ph == 'player_room' && !e.repeat && e.code == 'KeyG') {
      e.preventDefault();
      _hooks.toggleBuildMode();
      return;
    }
    if (G.scene == 'play' && G.ph == 'corr' && !G.shopOpen && e.code == 'KeyQ' && !e.repeat) {
      e.preventDefault();
      _hooks.cycleLeague(1);
      return;
    }
    if (G.scene == 'play' && (e.code == 'KeyE' || e.code == 'ArrowDown') && !e.repeat) {
      if (_hooks.isNearTerminal()) {
        e.preventDefault();
        _hooks.openShop();
        return;
      }
      const labSt = _hooks.getNearestLabStation();
      if (labSt) {
        e.preventDefault();
        _hooks.activateLabStation(labSt);
        return;
      }
    }
    if (G.scene == 'play' && G.hallDialog.active && e.code == 'Enter' && !e.repeat) {
      e.preventDefault();
      _hooks.confirmHallDialog();
      return;
    }
    if (G.scene == 'play' && G.hallDialog.active && e.code == 'Escape' && !e.repeat) {
      e.preventDefault();
      G.hallDialog.choice = 1;
      _hooks.confirmHallDialog();
      return;
    }
    if (G.scene == 'play' && G.ph == 'tutorial' && e.code == 'Tab' && !e.repeat) {
      e.preventDefault();
      _hooks.skipTutorial();
      return;
    }
    if (G.scene == 'play' && G.ph != 'tutorial' && e.code == 'Tab' && !e.repeat) {
      e.preventDefault();
      toggleRushCalibDrawer();
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') G.K.U = 1;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') G.K.DN = 1;
    const k = KM[e.code];
    const sp = KS[e.code];
    if (k) {
      G.K[k] = 1;
      e.preventDefault();
    }
    if (sp == 'M') AU.mute();
    if (sp == 'P' && !e.repeat) _hooks.startKey();
    if (sp == 'T' && G.scene == 'play') _hooks.resetGameplay();
    if (sp == 'O' && G.scene == 'play' && !e.repeat) requestReturnToMenu();
    if (e.code == 'Enter' && sp != 'P' && G.scene != 'play' && !e.repeat) _hooks.startKey();
  });

  addEventListener('keyup', (e) => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') G.K.U = 0;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') G.K.DN = 0;
    const k = KM[e.code];
    if (k) G.K[k] = 0;
  });

  document.querySelectorAll('button[data-k]').forEach((b) => {
    const up = () => {
      G.K[b._k] = 0;
      b.classList.remove('on');
    };
    b.onpointerdown = (e) => {
      if (PokiAdapter.inBreak) return;
      b._k = b.dataset.k;
      G.K[b._k] = 1;
      b.classList.add('on');
      b.setPointerCapture(e.pointerId);
      // Código secreto do Modo Desenvolvedor via Touchscreen (Bola=#fB, Quadrado=#fL, Triângulo=#fT)
      if (b.id === 'fB') pushDevCodeToken('CIRCLE');
      else if (b.id === 'fL') pushDevCodeToken('SQUARE');
      else if (b.id === 'fT') pushDevCodeToken('TRIANGLE');
    };
    b.onpointerup = b.onpointercancel = up;
  });

  G.cv.onpointerdown = (e) => {
    if (PokiAdapter.inBreak) return;
    if (e && e.pointerType === 'touch') {
      setInputMode('touch');
      if (G.gpHide) setGP(0);
    }
    if (G.scene == 'title') {
      _hooks.menuPointer(e);
      return;
    }
    if (G.scene == 'play') {
      if (_hooks.continueModalPointer(e)) return;
      if (_hooks.victoryPointer(e)) return;
      if (G.bagOpen && _hooks.bagPointer(e)) return;
      if (G.labModal && _hooks.labModalPointer(e)) return;
      if (G.shopOpen && _hooks.shopPointer(e)) return;
      if (_hooks.bagPointer(e)) return;
      if (G.ph == 'player_room' && _hooks.playerRoomPointer(e)) return;
      if (G.ph == 'lab_room' && _hooks.labRoomPointer(e)) return;
      if (G.ph == 'corr') {
        if (_hooks.shopPointer(e)) return;
        if (_hooks.leaderboardPointer(e)) return;
      }
      if (G.ph == 'tutorial') {
        _hooks.tutorialPointer(e);
        return;
      }
    }
    if (G.hallDialog.active) {
      const pos = lpt(e);
      const lx = ((pos.x - G.CVR.x) * G.W) / Math.max(1, G.CVR.w);
      G.hallDialog.choice = lx < G.W / 2 ? 0 : 1;
      _hooks.confirmHallDialog();
      return;
    }
    if (G.over > 90) {
      if (G.lab && _hooks.startLab) _hooks.startLab();
      else _hooks.resetGameplay();
    }
  };

  initConfirmMenuUI();

  if ($$('sta')) $$('sta').onclick = () => _hooks.startKey();
  if ($$('sel')) $$('sel').onclick = () => requestReturnToMenu();
  if ($$('rst')) $$('rst').onclick = () => { if (G.scene == 'play') { _hooks.resetGameplay(); G.paused = false; } };
  if ($$('max')) $$('max').onclick = () => toggleOrient();

  // Menu mobile (3 barrinhas no topo direito: START, SELECT com confirmação, GIRAR, REINICIAR)
  const mobBtn = $$('mob-menu-btn');
  const mobDrw = $$('mob-menu-drawer');
  if (mobBtn && mobDrw) {
    mobBtn.onclick = (e) => {
      e.stopPropagation();
      const willOpen = !mobDrw.classList.contains('open');
      mobBtn.classList.toggle('open', willOpen);
      mobBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      mobDrw.classList.toggle('open', willOpen);
      mobDrw.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
    };
  }
  if ($$('mob-sta')) $$('mob-sta').onclick = () => { closeMobileDrawer(); _hooks.startKey(); };
  if ($$('mob-sel')) $$('mob-sel').onclick = () => { closeMobileDrawer(); requestReturnToMenu(); };
  if ($$('mob-max')) $$('mob-max').onclick = () => { closeMobileDrawer(); toggleOrient(); };
  if ($$('mob-rst')) $$('mob-rst').onclick = () => {
    closeMobileDrawer();
    if (G.scene == 'play') { _hooks.resetGameplay(); G.paused = false; }
  };

  // Virtual stick (inclui detecção de ↑/↓ para o código secreto no touch)
  const st = $$('stick');
  const kn = $$('knob');
  if (st && kn) {
    let sd = 0;
    let prevVert = 0;
    const mv = (e) => {
      const r = st.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      if (G.ROT) {
        const q = dx; dx = dy; dy = -q;
      }
      const m = r.width / 2 - 14;
      const k = Math.min(1, m / (Math.hypot(dx, dy) || 1));
      kn.style.transform = 'translate(' + dx * k + 'px,' + dy * k + 'px)';
      G.K.L = dx < -r.width * CFG.tc.dz ? 1 : 0;
      G.K.R = dx > r.width * CFG.tc.dz ? 1 : 0;
      const curVert = dy < -r.height * 0.28 ? -1 : dy > r.height * 0.28 ? 1 : 0;
      if (curVert !== prevVert) {
        if (curVert === -1) pushDevCodeToken('U');
        else if (curVert === 1) pushDevCodeToken('D');
        prevVert = curVert;
      }
      G.K.U = curVert === -1 ? 1 : 0;
      G.K.DN = curVert === 1 ? 1 : 0;
    };
    st.onpointerdown = (e) => { sd = 1; st.setPointerCapture(e.pointerId); mv(e); };
    st.onpointermove = (e) => { if (sd) mv(e); };
    st.onpointerup = st.onpointercancel = () => {
      sd = 0; prevVert = 0;
      G.K.L = G.K.R = G.K.U = G.K.DN = 0;
      kn.style.transform = '';
    };
  }
}
