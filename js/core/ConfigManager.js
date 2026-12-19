/**
 * ConfigManager — preferências do usuário (controles, áudio, idioma).
 * Preserva intacta a chave localStorage 'aixControles1'.
 * Suporta escolha explícita de dispositivo (Automático / Teclado / Touchscreen / Joystick),
 * perfis de joystick (Xbox, PlayStation, Nintendo, Wireless 2.4GHz DirectInput, Retrô/Atari)
 * e remapeamento ao vivo de botões, D-Pad POV Hat e eixos analógicos.
 */

import { G } from './GameState.js';
import { AU, sfx } from './AudioEngine.js';
import { fit, setLayout } from './ViewportManager.js';
import {
  GAMEPAD_PROFILES,
  getConnectedGamepads,
  getActiveGamepad,
  setPreferredGamepadIndex,
  recalibrateGamepadNeutral,
  resolveGamepadProfile,
  formatGamepadBind,
  describeLiveGamepadState,
} from './GamepadAdapter.js';

export const CFGKEY = 'aixControles1';
export const $$ = (id) => document.getElementById(id);

export const DEFCFG = () => ({
  inputDevice: 'auto', // 'auto' | 'kb' | 'touch' | 'gp'
  gpProfile: 'auto',   // 'auto' | 'xbox' | 'ps' | 'nintendo' | 'generic24' | 'retro'
  gpIndex: -1,         // -1 = automático (multi-slot)
  gpUpJump: false,     // Modo Atari / Retrô: empurrar para Cima pula
  kb: {
    L: ['ArrowLeft', 'KeyA'],
    R: ['ArrowRight', 'KeyD'],
    J: ['KeyZ', 'ArrowUp', 'KeyW'],
    S: ['KeyX', 'KeyK'],
    D: ['KeyC', 'ShiftLeft'],
    LANE: ['KeyF'],
    P: ['Enter'],
    O: ['Backspace'],
    T: ['KeyR'],
    M: ['KeyM'],
  },
  gp: {
    L: [14],
    R: [15],
    U: [12],
    DN: [13],
    J: [0],
    S: [3, 1, 2, 6],
    D: [2, 5, 7],
    LANE: [4],
    P: [9],
    O: [8],
  },
  gdz: 0.35,
  tc: { t: 'S', l: 'D', b: 'J', lh: 0, sc: 1, op: 0.9, dz: 0.12, nm: 0 },
  vol: { g: 0.3, e: 0.3, m: 0.4 },
  volV3: true,
  escFsV1: true,
  lang: 'pt',
  df: 'n',
  ch: 'aix',
});

export let CFG = DEFCFG();
let OPTLIVE = 0;
let CFGSNAP = '';

try {
  CFG = JSON.parse(localStorage.getItem(CFGKEY)) || DEFCFG();
} catch {
  CFG = DEFCFG();
}

(function normalizeCFG() {
  const d = DEFCFG();
  const needsVolMigration = CFG.volV3 !== true;
  const needsEscFsMigration = CFG.escFsV1 !== true;
  for (const k in d) if (CFG[k] == null) CFG[k] = d[k];
  for (const k in d.kb) if (!Array.isArray(CFG.kb[k])) CFG.kb[k] = d.kb[k];
  for (const k in d.gp) if (!Array.isArray(CFG.gp[k])) CFG.gp[k] = d.gp[k];
  for (const k in d.tc) if (CFG.tc[k] == null) CFG.tc[k] = d.tc[k];
  if (needsVolMigration) {
    CFG.vol = { g: 0.3, e: 0.3, m: 0.4 };
    CFG.volV3 = true;
  }
  // ESC é reservado exclusivamente para alternar Tela Cheia (nunca volta ao menu);
  // ENTER garante Start/Pause e Backspace assume Select/Menu.
  if (needsEscFsMigration) {
    for (const k in CFG.kb) {
      if (Array.isArray(CFG.kb[k])) CFG.kb[k] = CFG.kb[k].filter((code) => code !== 'Escape');
    }
    if (!CFG.kb.O || !CFG.kb.O.length) CFG.kb.O = ['Backspace'];
    if (!CFG.kb.P || !CFG.kb.P.includes('Enter')) CFG.kb.P = ['Enter'];
    CFG.escFsV1 = true;
  }
  if (needsVolMigration || needsEscFsMigration) {
    try { localStorage.setItem(CFGKEY, JSON.stringify(CFG)); } catch {}
  }
  for (const k in d.vol) if (CFG.vol[k] == null) CFG.vol[k] = d.vol[k];
  if (!['auto', 'kb', 'touch', 'gp'].includes(CFG.inputDevice)) CFG.inputDevice = 'auto';
  if (!GAMEPAD_PROFILES[CFG.gpProfile]) CFG.gpProfile = 'auto';
  if (typeof CFG.gpIndex !== 'number') CFG.gpIndex = -1;
  CFG.gpUpJump = !!CFG.gpUpJump;
})();

export const saveCFG = () => {
  if (OPTLIVE) return;
  try {
    localStorage.setItem(CFGKEY, JSON.stringify(CFG));
  } catch {}
};

export const I18N = {
  pt: {
    title: 'PROJETO AIX', press: 'PRESSIONE INICIAR', start: 'Iniciar Jogo', options: 'Opções',
    diffT: 'DIFICULDADE', easy: 'Fácil', normal: 'Normal', hard: 'Difícil', hunter: 'Caçador',
    regT: 'CADASTRO DE JOGADOR', regHint: 'DIGITE SEU NOME (3-10) OU USE O ID',
    regRand: 'NOVO ID', regClear: 'LIMPAR', regGo: 'AVANCAR',
    easyD: ['RedScar mais lento e menos dano', 'Pontos: x0.75  |  Liga Facil'],
    normD: ['A experiência original do jogo', 'Pontos: x1.00  |  Liga Normal'],
    hardD: ['Chefe agressivo e dano elevado', 'Pontos: x1.50  |  Liga Difícil'],
    huntD: ['Desafio extremo para speedrun', 'Pontos: x2.25  |  Liga Cacador'],
    back: 'Voltar',
    charT: 'SELECIONAR PERSONAGEM', copy: "Cópia registrada Potiwara's 2026", selTag: 'SELECIONADO',
    sHP: 'VIDA', sATK: 'ATQ', sDEF: 'DEF', sSPD: 'VEL',
    shotN: ['TIRO', 'NORMAL'], shotC: ['TIRO', 'CARGA'],
    confirm: 'CONFIRMAR', cancel: 'CANCELAR',
    optT: 'OPÇÕES', tctl: 'Controle', taud: 'Áudio', tlang: 'Idioma',
    devT: 'Tipo de controle', devAuto: 'Automático', devKb: 'Teclado', devTouch: 'Touchscreen', devGp: 'Joystick',
    skb: 'Teclado', sgp: 'Joystick / Controle', stc: 'Touchscreen', fmtT: 'Formato da tela',
    gpProfT: 'Modelo do joystick', gpApplyPreset: 'Aplicar preset deste modelo',
    gpSlotT: 'Dispositivo conectado', gpSlotAuto: 'Automático (detectar qualquer slot)',
    gpCalib: 'Calibrar centro', gpLiveT: 'Teste ao vivo:',
    gpUpJump: 'Pular ao empurrar para Cima (Modo Atari / Retrô 1 botão)',
    testT: 'SALA DE TESTE', testD: 'Teste aqui o layout de controles que você configurou.',
    testB: 'Entrar na sala de teste', restore: 'Restaurar padrão',
    add: '+ adicionar', pressKey: 'pressione uma tecla (Backspace cancela)', pressBtn: 'aperte botão / mova stick (Backspace cancela)',
    gpYes: 'Controle detectado: ', gpNo: 'Nenhum controle detectado ainda. Conecte o receptor 2.4GHz/USB e aperte QUALQUER botão para acordar o joystick.',
    gdz: 'Zona morta do analógico', vib: 'Testar vibração',
    aL: 'Esquerda', aR: 'Direita', aU: 'Cima (Trocar Rua / Menu)', aDN: 'Baixo (Trocar Rua / Menu)',
    aJ: 'Pular (2x = pulo duplo)', aS: 'Atirar (segure = carga)',
    aD: 'Dash', aLANE: 'Trocar de Rua (3D)', aP: 'Start / pausa', aO: 'Menu (Select)', aT: 'Reiniciar a luta', aM: 'Silenciar o áudio',
    tcT: 'Botão de cima (Y)', tcL: 'Botão da esquerda (X)', tcB: 'Botão de baixo (B)',
    actJ: 'Pulo', actS: 'Tiro', actD: 'Dash',
    lh: 'Layout para canhotos (analógico à direita, botões à esquerda)',
    nm: 'Mostrar o nome da ação nos botões', sc: 'Tamanho dos controles',
    op: 'Opacidade dos controles', dz: 'Zona morta do analógico virtual',
    vg: 'Volume geral', ve: 'Efeitos sonoros', vm: 'Música',
    lang: 'Idioma do menu e das opções', pt: 'Português', en: 'English', docT: 'Projeto AIX',
  },
  en: {
    title: 'PROJECT AIX', press: 'PRESS START', start: 'Start Game', options: 'Options',
    diffT: 'DIFFICULTY', easy: 'Easy', normal: 'Normal', hard: 'Hard', hunter: 'Hunter',
    regT: 'PLAYER REGISTRATION', regHint: 'TYPE YOUR NAME (3-10) OR USE ID',
    regRand: 'NEW ID', regClear: 'CLEAR', regGo: 'CONTINUE',
    easyD: ['Slower RedScar, less damage', 'Score: x0.75  |  Easy League'],
    normD: ['The original game experience', 'Score: x1.00  |  Normal League'],
    hardD: ['Faster boss and heavy damage', 'Score: x1.50  |  Hard League'],
    huntD: ['Extreme speedrun challenge', 'Score: x2.25  |  Hunter League'],
    back: 'Back',
    charT: 'SELECT CHARACTER', copy: "Registered copy Potiwara's 2026", selTag: 'SELECTED',
    sHP: 'HP', sATK: 'ATK', sDEF: 'DEF', sSPD: 'SPD',
    shotN: ['STANDARD', 'SHOT'], shotC: ['CHARGED', 'SHOT'],
    confirm: 'CONFIRM', cancel: 'CANCEL',
    optT: 'OPTIONS', tctl: 'Controls', taud: 'Audio', tlang: 'Language',
    devT: 'Controller type', devAuto: 'Auto', devKb: 'Keyboard', devTouch: 'Touchscreen', devGp: 'Joystick',
    skb: 'Keyboard', sgp: 'Joystick / Gamepad', stc: 'Touchscreen', fmtT: 'Screen format',
    gpProfT: 'Joystick model', gpApplyPreset: 'Apply model preset',
    gpSlotT: 'Connected device', gpSlotAuto: 'Auto (detect any slot)',
    gpCalib: 'Calibrate center', gpLiveT: 'Live test:',
    gpUpJump: 'Push Up to Jump (Atari / Retro 1-button mode)',
    testT: 'TEST ROOM', testD: 'Try the controls layout you configured here.',
    testB: 'Enter the test room', restore: 'Restore defaults',
    add: '+ add', pressKey: 'press a key (Esc cancels)', pressBtn: 'press button / move stick (Esc cancels)',
    gpYes: 'Controller detected: ', gpNo: 'No controller detected yet. Plug in your 2.4GHz/USB receiver and press ANY button to wake the joystick.',
    gdz: 'Analog stick dead zone', vib: 'Test vibration',
    aL: 'Left', aR: 'Right', aU: 'Up (Switch Lane / Menu)', aDN: 'Down (Switch Lane / Menu)',
    aJ: 'Jump (2x = double jump)', aS: 'Shoot (hold = charge)',
    aD: 'Dash', aLANE: 'Switch Lane (3D)', aP: 'Start / pause', aO: 'Menu (Select)', aT: 'Restart the fight', aM: 'Mute audio',
    tcT: 'Top button (Y)', tcL: 'Left button (X)', tcB: 'Bottom button (B)',
    actJ: 'Jump', actS: 'Shoot', actD: 'Dash',
    lh: 'Left-handed layout (stick on the right, buttons on the left)',
    nm: 'Show the action name on the buttons', sc: 'Controls size',
    op: 'Controls opacity', dz: 'Virtual stick dead zone',
    vg: 'Master volume', ve: 'Sound effects', vm: 'Music',
    lang: 'Menu and options language', pt: 'Português', en: 'English', docT: 'Project AIX',
  },
};

export const tr = (k) => (I18N[CFG.lang] || I18N.pt)[k] ?? I18N.pt[k] ?? k;

export const KM = {};
export const KS = {};

export const captureState = {
  capK: null,
  capG: null,
};

let cfgTab = 'ctl';
let cfgSub = 'kb';
let _lastPadCountSig = '';
let _cfgNavRow = 0;
let _cfgNavCol = 0;
const _cfgPadPrev = { u: false, d: false, l: false, r: false, ok: false, bk: false };

function collectCfgRows() {
  const cfg = $$('cfg');
  if (!cfg || cfg.style.display !== 'flex') return [];
  const rows = [];
  const isVis = (el) => {
    if (!el || el.disabled) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  };
  const topTabs = Array.from(cfg.querySelectorAll('.cw > .tb button')).filter(isVis);
  if (topTabs.length) rows.push(topTabs);

  const cb = $$('cb');
  const root = cb && cb.firstElementChild;
  if (root) {
    for (const child of Array.from(root.children)) {
      if (!isVis(child)) continue;
      if (child.matches('button, input, select')) {
        rows.push([child]);
      } else {
        const items = Array.from(child.querySelectorAll('button, input, select')).filter(isVis);
        if (items.length) rows.push(items);
      }
    }
  }

  const footBtns = Array.from(cfg.querySelectorAll('.ob button')).filter(isVis);
  if (footBtns.length) rows.push(footBtns);
  return rows;
}

function clearCfgFocusClasses() {
  const cfg = $$('cfg');
  if (!cfg) return;
  cfg.querySelectorAll('.cfg-focus').forEach((n) => n.classList.remove('cfg-focus'));
}

function syncCfgFocus(scroll = true) {
  const rows = collectCfgRows();
  clearCfgFocusClasses();
  if (!rows.length) return null;
  _cfgNavRow = Math.max(0, Math.min(rows.length - 1, _cfgNavRow));
  const row = rows[_cfgNavRow];
  _cfgNavCol = Math.max(0, Math.min(row.length - 1, _cfgNavCol));
  const el = row[_cfgNavCol];
  if (el) {
    el.classList.add('cfg-focus');
    if (scroll && typeof el.scrollIntoView === 'function') {
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
    }
  }
  return { rows, row, el };
}

function activateCfgElement(el) {
  if (!el) return;
  if (el.tagName === 'SELECT') {
    if (el.options.length > 0) {
      el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      sfx('mnav');
    }
    return;
  }
  if (el.tagName === 'INPUT' && el.type === 'range') {
    const step = Number(el.step) || 0.05;
    const mn = Number(el.min) || 0;
    const mx = Number(el.max) || 1;
    let nv = Number(el.value) + step;
    if (nv > mx + 1e-6) nv = mn;
    el.value = String(Math.round(nv * 1000) / 1000);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    sfx('mnav', 1.05);
    return;
  }
  el.click();
}

function stepCfgHorizontal(dir) {
  const cur = syncCfgFocus(false);
  if (!cur || !cur.el) return;
  const { row, el } = cur;
  if (el.tagName === 'INPUT' && el.type === 'range') {
    const step = Number(el.step) || 0.05;
    const mn = Number(el.min) || 0;
    const mx = Number(el.max) || 1;
    const nv = Math.max(mn, Math.min(mx, Number(el.value) + dir * step));
    el.value = String(Math.round(nv * 1000) / 1000);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    sfx('mnav', dir > 0 ? 1.08 : 0.92);
    return;
  }
  if (el.tagName === 'SELECT' && row.length === 1) {
    if (el.options.length > 0) {
      el.selectedIndex = (el.selectedIndex + dir + el.options.length) % el.options.length;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      sfx('mnav');
    }
    return;
  }
  if (row.length > 1) {
    _cfgNavCol = (_cfgNavCol + dir + row.length) % row.length;
    syncCfgFocus(true);
    sfx('mnav');
  }
}

export function cfgKey(e) {
  if (!cfgOpen()) return false;
  const c = e.code;
  if (c === 'Backspace') {
    e.preventDefault();
    if (captureState.capG) {
      captureState.capG = null;
      renderCfg('ctl', false);
    } else {
      optConfirm();
    }
    return true;
  }
  if (captureState.capK || captureState.capG) return true;

  if (c === 'ArrowUp' || c === 'KeyW') {
    e.preventDefault();
    const rows = collectCfgRows();
    if (rows.length) {
      _cfgNavRow = (_cfgNavRow - 1 + rows.length) % rows.length;
      syncCfgFocus(true);
      sfx('mnav');
    }
    return true;
  }
  if (c === 'ArrowDown' || c === 'KeyS') {
    e.preventDefault();
    const rows = collectCfgRows();
    if (rows.length) {
      _cfgNavRow = (_cfgNavRow + 1) % rows.length;
      syncCfgFocus(true);
      sfx('mnav');
    }
    return true;
  }
  if (c === 'ArrowLeft' || c === 'KeyA') {
    e.preventDefault();
    stepCfgHorizontal(-1);
    return true;
  }
  if (c === 'ArrowRight' || c === 'KeyD') {
    e.preventDefault();
    stepCfgHorizontal(1);
    return true;
  }
  if ((c === 'Enter' || c === 'NumpadEnter' || c === 'Space' || c === 'KeyZ') && !e.repeat) {
    e.preventDefault();
    const cur = syncCfgFocus(false);
    if (cur && cur.el) activateCfgElement(cur.el);
    return true;
  }
  return true;
}

export function cfgPad(gp, B, dirs) {
  if (!cfgOpen() || !gp) return false;
  if (captureState.capG) return true;
  const u = !!(dirs && dirs.U);
  const d = !!(dirs && dirs.DN);
  const l = !!(dirs && dirs.L);
  const r = !!(dirs && dirs.R);
  const ok = !!(B(0) || B(9));
  const bk = !!(B(1) || B(8));

  if (u && !_cfgPadPrev.u) {
    const rows = collectCfgRows();
    if (rows.length) { _cfgNavRow = (_cfgNavRow - 1 + rows.length) % rows.length; syncCfgFocus(true); sfx('mnav'); }
  } else if (d && !_cfgPadPrev.d) {
    const rows = collectCfgRows();
    if (rows.length) { _cfgNavRow = (_cfgNavRow + 1) % rows.length; syncCfgFocus(true); sfx('mnav'); }
  } else if (l && !_cfgPadPrev.l) {
    stepCfgHorizontal(-1);
  } else if (r && !_cfgPadPrev.r) {
    stepCfgHorizontal(1);
  } else if (ok && !_cfgPadPrev.ok) {
    const cur = syncCfgFocus(false);
    if (cur && cur.el) activateCfgElement(cur.el);
  } else if (bk && !_cfgPadPrev.bk) {
    optConfirm();
  }

  _cfgPadPrev.u = u; _cfgPadPrev.d = d; _cfgPadPrev.l = l; _cfgPadPrev.r = r;
  _cfgPadPrev.ok = ok; _cfgPadPrev.bk = bk;
  return true;
}

let _hooks = {
  onEnterTest: null,
  getGamepad: () => getActiveGamepad(CFG.gdz),
  rumble: () => {},
};

export function setConfigHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function rebuildKM() {
  for (const k in KM) delete KM[k];
  for (const k in KS) delete KS[k];
  for (const a of ['L', 'R', 'J', 'S', 'D', 'LANE']) {
    for (const c of (CFG.kb[a] || [])) KM[c] = a;
  }
  for (const a of ['P', 'O', 'T', 'M']) {
    for (const c of (CFG.kb[a] || [])) KS[c] = a;
  }
}
rebuildKM();

export const kname = (c) =>
  ({
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    Space: 'Espaço', ShiftLeft: 'Shift esq.', ShiftRight: 'Shift dir.',
    ControlLeft: 'Ctrl esq.', ControlRight: 'Ctrl dir.',
    AltLeft: 'Alt esq.', AltRight: 'Alt dir.',
    Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Tab: 'Tab',
  }[c] || String(c).replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num '));

const LBL = { t: 'Y', l: 'X', b: 'B' };
const actn = (a) => tr('act' + a);
const KROWS = () => [
  ['L', 'aL'], ['R', 'aR'], ['J', 'aJ'], ['S', 'aS'], ['D', 'aD'], ['LANE', 'aLANE'],
  ['P', 'aP'], ['O', 'aO'], ['T', 'aT'], ['M', 'aM'],
].map(([a, k]) => [a, tr(k)]);
const GROWS = () => [
  ['L', 'aL'], ['R', 'aR'], ['U', 'aU'], ['DN', 'aDN'],
  ['J', 'aJ'], ['S', 'aS'], ['D', 'aD'], ['LANE', 'aLANE'],
  ['P', 'aP'], ['O', 'aO'],
].map(([a, k]) => [a, tr(k)]);

export const cfgOpen = () => {
  const el = $$('cfg');
  return !!el && el.style.display == 'flex';
};

export function applyVol() {
  AU.C.master = CFG.vol.g * CFG.vol.e;
  AU.C.music = CFG.vol.g * CFG.vol.m;
  if (AU.musVol) AU.musVol();
}

export function applyInputDevice() {
  setPreferredGamepadIndex(CFG.gpIndex);
  const dev = CFG.inputDevice || 'auto';
  const hasNativeTouch = (typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches) ||
    (typeof window !== 'undefined' && 'ontouchstart' in window);
  if (dev === 'touch') {
    G.inputMode = 'touch';
    G.gpHide = 0;
    document.body.classList.add('touch');
    document.body.classList.remove('gp');
  } else if (dev === 'gp') {
    const gp = getActiveGamepad(CFG.gdz);
    G.inputMode = 'gp';
    G.gpFamily = resolveGamepadProfile(gp, CFG.gpProfile);
    G.gpHide = 1;
    document.body.classList.add('gp');
    document.body.classList.remove('touch');
  } else if (dev === 'kb') {
    G.inputMode = 'kb';
    G.gpHide = 0;
    document.body.classList.remove('touch');
    document.body.classList.remove('gp');
  } else {
    document.body.classList.toggle('touch', hasNativeTouch);
    const gp = getActiveGamepad(CFG.gdz);
    if (gp) {
      G.gpFamily = resolveGamepadProfile(gp, CFG.gpProfile);
    } else if (CFG.gpProfile && CFG.gpProfile !== 'auto') {
      G.gpFamily = CFG.gpProfile;
    }
  }
}

export function applyTouch() {
  const t = CFG.tc;
  const m = { t: 'fT', l: 'fL', b: 'fB' };
  for (const k in m) {
    const b = $$(m[k]);
    if (!b) continue;
    b.dataset.k = t[k];
    b.textContent = t.nm ? actn(t[k]) : LBL[k];
  }
  document.body.classList.toggle('lh', !!t.lh);
  const c = $$('ctl');
  if (c) {
    c.style.zoom = t.sc;
    c.style.opacity = t.op;
  }
}

export function applyLang() {
  document.documentElement.lang = CFG.lang == 'en' ? 'en' : 'pt-BR';
  document.title = tr('docT') + ' — Aix vs RedScar';
  if ($$('cfgT')) $$('cfgT').textContent = tr('optT');
  document.querySelectorAll('#cfg .tb button').forEach((b) => {
    b.textContent = tr('t' + b.dataset.tab);
  });
  if ($$('ocf')) $$('ocf').textContent = tr('confirm');
  if ($$('oca')) $$('oca').textContent = tr('cancel');
  if ($$('obk')) $$('obk').textContent = tr('back');
}

export function applyAll() {
  rebuildKM();
  applyInputDevice();
  applyTouch();
  applyLang();
  applyVol();
  fit();
}

export function applyGamepadProfilePreset(profileId) {
  const def = GAMEPAD_PROFILES[profileId];
  if (!def || !def.preset) return;
  for (const k in def.preset) {
    CFG.gp[k] = def.preset[k].slice();
  }
  CFG.gpUpJump = !!def.upJump;
  G.gpFamily = profileId;
  saveCFG();
}

function addBind(ST, a, v) {
  for (const x in ST) {
    if (Array.isArray(ST[x])) ST[x] = ST[x].filter((c) => c !== v);
  }
  if (!Array.isArray(ST[a])) ST[a] = [];
  ST[a].push(v);
  saveCFG();
  rebuildKM();
}

function enterTest() {
  G.fromOpt = 1;
  captureState.capK = null;
  captureState.capG = null;
  $$('cfg').style.display = 'none';
  if (_hooks.onEnterTest) _hooks.onEnterTest();
}

/**
 * Atualiza ao vivo o status de detecção e o testador de botões/eixos enquanto Opções > Joystick está aberto.
 */
export function updateLiveGamepadUI() {
  if (!cfgOpen() || cfgTab !== 'ctl' || cfgSub !== 'gp') return;
  const pads = getConnectedGamepads();
  const sig = pads.map((p) => `${p.index}:${p.id}`).join('|');
  // Se conectou ou desconectou um controle novo enquanto o painel está aberto, re-renderiza automaticamente!
  if (sig !== _lastPadCountSig && !captureState.capG) {
    _lastPadCountSig = sig;
    renderCfg('ctl', false);
    return;
  }
  const gp = getActiveGamepad(CFG.gdz);
  const stEl = $$('gpLiveStatus');
  const readEl = $$('gpLiveReadout');
  const en = CFG.lang === 'en';
  if (stEl) {
    if (gp) {
      const mapTag = gp.mapping === 'standard' ? 'XInput/Standard' : 'DirectInput/2.4GHz';
      stEl.textContent = `${tr('gpYes')}[#${gp.index + 1}] ${gp.id} (${mapTag} • ${gp.buttons.length}B/${gp.axes.length}E)`;
      stEl.classList.add('ok');
    } else {
      stEl.textContent = tr('gpNo');
      stEl.classList.remove('ok');
    }
  }
  if (readEl) {
    const prof = resolveGamepadProfile(gp, CFG.gpProfile);
    readEl.textContent = gp ? describeLiveGamepadState(gp, prof, CFG.gdz, en) : '—';
  }
}

export function renderCfg(tab, anim) {
  cfgTab = tab || cfgTab;
  const b = $$('cb');
  if (!b) return;
  b.innerHTML = '';
  document.querySelectorAll('#cfg .tb button').forEach((x) => {
    x.classList.toggle('on', x.dataset.tab == cfgTab);
  });
  const el = (t, c, x) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (x != null) e.textContent = x;
    return e;
  };
  const root = el('div', anim ? 'ex' : '');
  b.appendChild(root);
  const rng = (lab, get, set, mn, mx, st) => {
    const l = el('label');
    l.appendChild(el('span', '', lab));
    const i = el('input');
    i.type = 'range'; i.min = mn; i.max = mx; i.step = st; i.value = get();
    const v = el('span', '', get());
    i.oninput = () => { set(+i.value); v.textContent = i.value; saveCFG(); };
    l.appendChild(i); l.appendChild(v); root.appendChild(l);
    return i;
  };
  const restore = (fn) => {
    const r = el('button', 'lb', tr('restore'));
    r.onclick = () => { fn(DEFCFG()); saveCFG(); applyAll(); renderCfg(); };
    root.appendChild(r);
  };

  if (cfgTab == 'aud') {
    rng(tr('vg'), () => CFG.vol.g, (v) => { CFG.vol.g = v; applyVol(); }, 0, 1, 0.05);
    const e = rng(tr('ve'), () => CFG.vol.e, (v) => { CFG.vol.e = v; applyVol(); }, 0, 1, 0.05);
    e.onchange = () => sfx('mok');
    rng(tr('vm'), () => CFG.vol.m, (v) => { CFG.vol.m = v; applyVol(); }, 0, 1, 0.05);
    restore((d) => { CFG.vol = d.vol; });
    syncCfgFocus(false);
    return;
  }

  if (cfgTab == 'lang') {
    root.appendChild(el('p', 'nt', tr('lang')));
    const r = el('div', 'tb');
    for (const l of ['pt', 'en']) {
      const x = el('button', 'lb' + (CFG.lang == l ? ' on' : ''), tr(l));
      x.onclick = () => { CFG.lang = l; saveCFG(); applyLang(); renderCfg(); sfx('mok'); };
      r.appendChild(x);
    }
    root.appendChild(r);
    syncCfgFocus(false);
    return;
  }

  // Aba Controle: Sala de Testes (somente no Modo Desenvolvedor) + Formato + Tipo de Controle Ativo + Sub-abas de Configuração
  if (_hooks.onEnterTest && G.devMode) {
    const hl = el('div', 'hl');
    hl.appendChild(el('b', '', tr('testT')));
    hl.appendChild(el('span', '', tr('testD')));
    const bt = el('button', 'lb big', tr('testB'));
    bt.onclick = () => enterTest();
    hl.appendChild(bt);
    root.appendChild(hl);
  }

  const fr = el('div', 'rw');
  fr.appendChild(el('b', '', tr('fmtT')));
  for (const m of ['land', 'port']) {
    const x = el('button', 'lb' + ((G.PORT ? 'port' : 'land') == m ? ' on' : ''), m == 'land' ? '16:9' : '9:16');
    x.onclick = () => { setLayout(m); renderCfg('ctl'); };
    fr.appendChild(x);
  }
  root.appendChild(fr);

  // Seletor explícito do TIPO DE CONTROLE (Automático / Teclado / Touchscreen / Joystick)
  const dr = el('div', 'rw');
  dr.appendChild(el('b', '', tr('devT')));
  for (const [id, lblKey, subTarget] of [
    ['auto', 'devAuto', null],
    ['kb', 'devKb', 'kb'],
    ['touch', 'devTouch', 'tc'],
    ['gp', 'devGp', 'gp'],
  ]) {
    const x = el('button', 'lb' + ((CFG.inputDevice || 'auto') === id ? ' on' : ''), tr(lblKey));
    x.onclick = () => {
      CFG.inputDevice = id;
      if (subTarget) cfgSub = subTarget;
      saveCFG();
      applyInputDevice();
      sfx('mnav');
      renderCfg('ctl', true);
    };
    dr.appendChild(x);
  }
  root.appendChild(dr);

  // Sub-abas de configuração detalhada do controle escolhido
  const sb = el('div', 'st');
  for (const k of ['kb', 'gp', 'tc']) {
    const x = el('button', 'lb' + (cfgSub == k ? ' on' : ''), tr('s' + k));
    x.onclick = () => {
      captureState.capK = null;
      captureState.capG = null;
      cfgSub = k;
      renderCfg('ctl', true);
    };
    sb.appendChild(x);
  }
  root.appendChild(sb);

  if (cfgSub == 'tc') {
    const sel = (lab, key) => {
      const r = el('div', 'rw');
      r.appendChild(el('b', '', lab));
      const s = el('select');
      for (const [v, n] of [['J', tr('actJ')], ['S', tr('actS')], ['D', tr('actD')]]) {
        const o = el('option', '', n);
        o.value = v;
        if (CFG.tc[key] == v) o.selected = true;
        s.appendChild(o);
      }
      s.onchange = () => { CFG.tc[key] = s.value; saveCFG(); applyTouch(); };
      r.appendChild(s); root.appendChild(r);
    };
    sel(tr('tcT'), 't'); sel(tr('tcL'), 'l'); sel(tr('tcB'), 'b');
    const chk = (lab, key) => {
      const l = el('label');
      const i = el('input');
      i.type = 'checkbox'; i.checked = !!CFG.tc[key];
      i.onchange = () => { CFG.tc[key] = i.checked ? 1 : 0; saveCFG(); applyTouch(); };
      l.appendChild(i); l.appendChild(el('span', '', lab)); root.appendChild(l);
    };
    chk(tr('lh'), 'lh'); chk(tr('nm'), 'nm');
    rng(tr('sc'), () => CFG.tc.sc, (v) => { CFG.tc.sc = v; applyTouch(); fit(); }, 0.7, 1.4, 0.05);
    rng(tr('op'), () => CFG.tc.op, (v) => { CFG.tc.op = v; applyTouch(); }, 0.3, 1, 0.05);
    rng(tr('dz'), () => CFG.tc.dz, (v) => { CFG.tc.dz = v; }, 0.05, 0.4, 0.01);
    restore((d) => { CFG.tc = d.tc; });
    syncCfgFocus(false);
    return;
  }

  const isK = cfgSub == 'kb';
  const en = CFG.lang === 'en';
  const ST = isK ? CFG.kb : CFG.gp;
  const activeGp = !isK ? getActiveGamepad(CFG.gdz) : null;
  const resolvedProf = !isK ? resolveGamepadProfile(activeGp, CFG.gpProfile) : 'xbox';
  const nm = isK ? kname : (bind) => formatGamepadBind(bind, resolvedProf, en);
  const core = ['L', 'R', 'J', 'S', 'D', 'P'];

  if (!isK) {
    const pads = getConnectedGamepads();
    _lastPadCountSig = pads.map((p) => `${p.index}:${p.id}`).join('|');

    // Painel ao vivo de detecção e teste de controle (2.4GHz, USB, Bluetooth, Retrô)
    const liveBox = el('div', 'gp-live');
    const stP = el('div', 'gp-status' + (activeGp ? ' ok' : ''), '');
    stP.id = 'gpLiveStatus';
    if (activeGp) {
      const mapTag = activeGp.mapping === 'standard' ? 'XInput/Standard' : 'DirectInput/2.4GHz';
      stP.textContent = `${tr('gpYes')}[#${activeGp.index + 1}] ${activeGp.id} (${mapTag} • ${activeGp.buttons.length}B/${activeGp.axes.length}E)`;
    } else {
      stP.textContent = tr('gpNo');
    }
    liveBox.appendChild(stP);

    const testRow = el('div', 'gp-test-row');
    testRow.appendChild(el('span', 'gp-test-lbl', tr('gpLiveT')));
    const readSpan = el('strong', 'gp-test-val', activeGp ? describeLiveGamepadState(activeGp, resolvedProf, CFG.gdz, en) : '—');
    readSpan.id = 'gpLiveReadout';
    testRow.appendChild(readSpan);
    liveBox.appendChild(testRow);
    root.appendChild(liveBox);

    // Seletor de slot (útil quando receptores wireless 2.4GHz expõem mais de um controle)
    const slotRow = el('div', 'rw');
    slotRow.appendChild(el('b', '', tr('gpSlotT')));
    const slotSel = el('select');
    const optAuto = el('option', '', tr('gpSlotAuto'));
    optAuto.value = '-1';
    if (CFG.gpIndex < 0) optAuto.selected = true;
    slotSel.appendChild(optAuto);
    for (const p of pads) {
      const o = el('option', '', `[#${p.index + 1}] ${p.id.slice(0, 42)}`);
      o.value = String(p.index);
      if (CFG.gpIndex === p.index) o.selected = true;
      slotSel.appendChild(o);
    }
    slotSel.onchange = () => {
      CFG.gpIndex = parseInt(slotSel.value, 10);
      setPreferredGamepadIndex(CFG.gpIndex);
      saveCFG();
      renderCfg('ctl', false);
    };
    slotRow.appendChild(slotSel);
    if (activeGp) {
      const calBtn = el('button', 'lb', tr('gpCalib'));
      calBtn.onclick = () => {
        recalibrateGamepadNeutral(activeGp);
        sfx('mok');
      };
      slotRow.appendChild(calBtn);
    }
    root.appendChild(slotRow);

    // Seletor de Modelo / Perfil do Joystick (PS, Xbox, Nintendo, Wireless 2.4GHz, Retrô/Atari)
    const profRow = el('div', 'rw');
    profRow.appendChild(el('b', '', tr('gpProfT')));
    const profSel = el('select');
    for (const pid of Object.keys(GAMEPAD_PROFILES)) {
      const pdef = GAMEPAD_PROFILES[pid];
      const o = el('option', '', en ? pdef.en : pdef.pt);
      o.value = pid;
      if (CFG.gpProfile === pid) o.selected = true;
      profSel.appendChild(o);
    }
    profSel.onchange = () => {
      CFG.gpProfile = profSel.value;
      if (CFG.gpProfile !== 'auto') {
        applyGamepadProfilePreset(CFG.gpProfile);
      }
      applyInputDevice();
      saveCFG();
      sfx('mok');
      renderCfg('ctl', false);
    };
    profRow.appendChild(profSel);
    if (CFG.gpProfile !== 'auto') {
      const apBtn = el('button', 'lb', tr('gpApplyPreset'));
      apBtn.onclick = () => {
        applyGamepadProfilePreset(CFG.gpProfile);
        sfx('mok');
        renderCfg('ctl', false);
      };
      profRow.appendChild(apBtn);
    }
    root.appendChild(profRow);

    const curDef = GAMEPAD_PROFILES[CFG.gpProfile] || GAMEPAD_PROFILES.auto;
    root.appendChild(el('p', 'nt', en ? curDef.descEn : curDef.descPt));

    // Toggle "Pular com Cima" (Modo Atari / Retrô 1 botão)
    const upLbl = el('label');
    const upChk = el('input');
    upChk.type = 'checkbox';
    upChk.checked = !!CFG.gpUpJump;
    upChk.onchange = () => { CFG.gpUpJump = upChk.checked; saveCFG(); sfx('mnav'); };
    upLbl.appendChild(upChk);
    upLbl.appendChild(el('span', '', tr('gpUpJump')));
    root.appendChild(upLbl);
  }

  for (const [a, lab] of (isK ? KROWS() : GROWS())) {
    const r = el('div', 'rw');
    r.appendChild(el('b', '', lab));
    const list = ST[a] || [];
    for (const c of list) {
      const ch = el('span', 'ch', nm(c) + ' ');
      const x = el('i', '', '×');
      x.onclick = () => {
        if (list.length <= 1 && core.includes(a)) return;
        ST[a] = list.filter((v) => v !== c);
        saveCFG(); rebuildKM(); renderCfg();
      };
      ch.appendChild(x); r.appendChild(ch);
    }
    const ad = el('button', 'lb', tr('add'));
    ad.onclick = () => {
      ad.textContent = isK ? tr('pressKey') : tr('pressBtn');
      const done = () => { captureState.capK = null; captureState.capG = null; renderCfg(); };
      if (isK) {
        captureState.capK = (code) => { if (code != 'Escape') addBind(ST, a, code); done(); };
      } else {
        captureState.capG = (bindVal) => { addBind(ST, a, bindVal); sfx('mok'); done(); };
      }
    };
    r.appendChild(ad); root.appendChild(r);
  }

  if (!isK) {
    rng(tr('gdz'), () => CFG.gdz, (v) => { CFG.gdz = v; }, 0.1, 0.8, 0.05);
    const t = el('button', 'lb', tr('vib'));
    t.onclick = () => _hooks.rumble(400, 1, 1);
    root.appendChild(t);
  }
  restore((d) => {
    if (isK) CFG.kb = d.kb;
    else {
      CFG.gp = d.gp;
      CFG.gdz = d.gdz;
      CFG.gpProfile = 'auto';
      CFG.gpIndex = -1;
      CFG.gpUpJump = false;
    }
  });
  syncCfgFocus(false);
}

export function closeCfg() {
  captureState.capK = null;
  captureState.capG = null;
  clearCfgFocusClasses();
  $$('cfg').style.display = 'none';
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    try { document.activeElement.blur(); } catch {}
  }
}

export function optConfirm() {
  OPTLIVE = 0;
  applyAll();
  saveCFG();
  closeCfg();
}

export function optCancel() {
  try {
    const parsed = JSON.parse(CFGSNAP);
    for (const k in parsed) CFG[k] = parsed[k];
  } catch {}
  OPTLIVE = 0;
  applyAll();
  closeCfg();
}

export function openCfg(tab, keep) {
  sfx('menu');
  if (!keep) {
    CFGSNAP = JSON.stringify(CFG);
    OPTLIVE = 1;
  }
  if (CFG.inputDevice === 'gp') cfgSub = 'gp';
  else if (CFG.inputDevice === 'touch') cfgSub = 'tc';
  else if (CFG.inputDevice === 'kb') cfgSub = 'kb';
  $$('cfg').style.display = 'flex';
  _cfgNavRow = 0;
  _cfgNavCol = 0;
  renderCfg(tab || 'ctl', true);
  syncCfgFocus(false);
}

export function initConfigUI() {
  const cfg = $$('cfg');
  if (cfg) {
    cfg.addEventListener('pointerover', (e) => {
      const target = e.target && e.target.closest ? e.target.closest('button, input, select') : null;
      if (!target) return;
      const rows = collectCfgRows();
      for (let r = 0; r < rows.length; r++) {
        const c = rows[r].indexOf(target);
        if (c >= 0) {
          _cfgNavRow = r;
          _cfgNavCol = c;
          syncCfgFocus(false);
          break;
        }
      }
    });
  }
  document.querySelectorAll('#cfg .tb button').forEach((b) => {
    b.onclick = () => {
      captureState.capK = null;
      captureState.capG = null;
      renderCfg(b.dataset.tab, true);
    };
  });
  $$('ocf').onclick = optConfirm;
  $$('oca').onclick = optCancel;
  $$('obk').onclick = optConfirm;
}
