/**
 * MenuScene (Project X Battle Rush Edition) —
 * Fundo Limbo Virtual 3D + Montagem de Partículas da Logo_principal.png +
 * Menu Principal com Orbby + Seleção de Personagem (Carrossel & Painel Sci-Fi Expansível
 * com Card Rosa/Aix e Card Azul/Aiz) + 4 Dificuldades Competitivas + Cadastro com Teclado Inteligente.
 */

import { G, DIFS } from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG, KM, tr, saveCFG, cfgOpen, openCfg } from '../core/ConfigManager.js';
import { readPadDirections, isActionPressed } from '../core/GamepadAdapter.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { canvasPoint, useSize } from '../core/ViewportManager.js';
import { EventBus, EVENTS } from '../core/EventBus.js';
import { PokiAdapter } from '../platform/PokiAdapter.js';
import { LogoIntroVFX } from '../vfx/LogoIntroVFX.js';
import { LimboBackground } from '../vfx/LimboBackground.js';
import {
  getPlayerProfile,
  setPlayerName,
  generateRandomPlayerName,
  sanitizePlayerName,
  isGlobalRankModalOpen,
} from '../systems/LeaderboardSystem.js';
import { syncActiveCharProg } from '../systems/ProgressionSystem.js';
import { openSinglePlayerLobby, openMultiplayerLobby, isMultiplayerLobbyOpen } from '../ui/MultiplayerLobbyUI.js';
import { resetMultiplayerSession } from '../net/MultiplayerManager.js';

const ROSTER = [
  { id: 'aix', label: 'AIX', subPt: 'Operadora Rosa', subEn: 'Pink Operator', cardMaior: 'rushCardRosaMaior', cardMenor: 'rushCardRosaMenor', glowColor: '255, 110, 210' },
  { id: 'aiz', label: 'AIZ', subPt: 'Operadora Azul', subEn: 'Blue Operator', cardMaior: 'rushCardAzulMaior', cardMenor: 'rushCardAzulMenor', glowColor: '78, 188, 255' },
  { id: 'aix', label: 'AIX', subPt: 'Operadora Rosa', subEn: 'Pink Operator', cardMaior: 'rushCardRosaMaior', cardMenor: 'rushCardRosaMenor', glowColor: '255, 110, 210' },
  { id: 'aiz', label: 'AIZ', subPt: 'Operadora Azul', subEn: 'Blue Operator', cardMaior: 'rushCardAzulMaior', cardMenor: 'rushCardAzulMenor', glowColor: '78, 188, 255' },
];

const DIFF_LIST = [
  { key: 'easy',   code: 'e', descKey: 'easyD' },
  { key: 'normal', code: 'n', descKey: 'normD' },
  { key: 'hard',   code: 'h', descKey: 'hardD' },
  { key: 'hunter', code: 'x', descKey: 'huntD' },
];

const REG_KEYS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '<',
];

const CARD_ASPECT = 688 / 384;
const CONFIRM_BURST_DURATION = 0.62;

let _hooks = {
  resetGameplay: () => {},
  startTutorial: null,
  showScene: () => {},
};

let limboBg = null;
let logoVfx = null;
let orbbyClean = null;
let interactiveBoxes = [];

function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / Math.max(0.0001, e1 - e0));
  return t * t * (3 - 2 * t);
}

function evalCubicBezierPanel(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const p1x = 0.22, p1y = 0.96, p2x = 0.32, p2y = 1.0;
  const sx = (t) => ((3 * (1 - t) * (1 - t) * p1x + 3 * (1 - t) * t * p2x) * t) + t * t * t;
  const sy = (t) => ((3 * (1 - t) * (1 - t) * p1y + 3 * (1 - t) * t * p2y) * t) + t * t * t;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 10; i++) {
    t = (lo + hi) * 0.5;
    if (sx(t) < x) lo = t; else hi = t;
  }
  return sy(t);
}

function getOrbbyClean() {
  if (orbbyClean) return orbbyClean;
  const im = AssetLoader.getImage('rushOrbby');
  if (!im || !im.complete || !im.naturalWidth) return null;
  const off = document.createElement('canvas');
  off.width = im.naturalWidth;
  off.height = im.naturalHeight;
  const octx = off.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(im, 0, 0);
  try {
    const imgData = octx.getImageData(0, 0, off.width, off.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const minC = Math.min(d[i], d[i + 1], d[i + 2]);
      const sat = Math.max(d[i], d[i + 1], d[i + 2]) - minC;
      if (minC > 215 && sat < 30) {
        const fade = clamp01((minC - 215) / 35);
        d[i + 3] = Math.round(d[i + 3] * (1 - fade));
      }
    }
    octx.putImageData(imgData, 0, 0);
  } catch {}
  orbbyClean = off;
  return orbbyClean;
}

export function setMenuHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function initMenuState() {
  G.DF = DIFS[CFG.df] || DIFS.n;
  const cs = G.CH[CFG.ch] ? CFG.ch : 'aix';
  limboBg = new LimboBackground();
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  logoVfx = new LogoIntroVFX(G.g, hdW, hdH);
  const logoImg = AssetLoader.getImage('rushLogo');
  if (logoImg && logoImg.complete && logoImg.naturalWidth) {
    logoVfx.setImage(logoImg);
  }

  const startQueue = cs === 'aiz' ? [1, 2, 3, 0] : [0, 1, 2, 3];
  const diffIdx = Math.max(0, DIFF_LIST.findIndex((d) => d.code === (CFG.df || 'n')));

  G.MS = {
    scr: 'press', // 'press' | 'main' | 'char' | 'diff' | 'reg'
    sel: 0,
    t: 0,
    elapsed: 0,
    diff: CFG.df || 'n',
    diffIdx,
    diffBlink: 0,
    diffPending: false,
    diffDelay: 0,
    cs,
    logoStarted: false,
    pressVisible: false,
    pressConfirmed: false,
    pressBlink: 0,
    pressDelay: 0,
    menuBlink: 0,
    menuPending: false,
    menuDelay: 0,
    orb: { visible: false, mat: 0, jump: 0, shake: 0 },
    charQueue: startQueue,
    charSub: 'carousel_intro', // 'carousel_intro' | 'carousel' | 'expanded' | 'confirm_modal' | 'confirm_burst'
    charIntro: 0,
    charShift: 0,
    charExpand: 0,
    charGridMaskW: 280,
    modalChoice: 0,
    confirmBurst: 0,
    reg: { name: getPlayerProfile().name, defaultName: getPlayerProfile().name, isDefault: true, btnIdx: 2, keyIdx: -1, kbOverride: null },
    pts: [],
  };
  G.CUR = G.CH[cs] || G.CH.aix;
}

export function orbReset() {
  if (!G.MS) return;
  G.MS.orb.visible = G.MS.scr === 'press' || G.MS.scr === 'main' || G.MS.scr === 'diff';
  G.MS.orb.mat = G.MS.scr === 'press' ? 0 : 1;
  G.MS.orb.jump = 0;
  G.MS.orb.shake = 0;
}

function triggerOrbJump() {
  if (!G.MS) return;
  G.MS.orb.jump = 0.85;
  sfx('mok');
}

function isRegKeyboardVisible() {
  const r = G.MS && G.MS.reg;
  if (r && r.kbOverride !== null && r.kbOverride !== undefined) return !!r.kbOverride;
  let hasPad = false;
  try {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) if (gp && gp.connected) { hasPad = true; break; }
  } catch {}
  const isTouch = G.inputMode === 'touch' || (typeof document !== 'undefined' && document.body.classList.contains('touch'));
  return G.inputMode === 'gp' || hasPad || isTouch;
}

function regLayout(W, H) {
  const showKb = isRegKeyboardVisible();
  const port = H > W;
  const cols = port ? 9 : 13;
  const kw = Math.max(28, Math.min(48, Math.floor((W - 80) / cols) - 4));
  const kh = port ? 38 : 32;
  const gap = 5;
  const gridW = cols * (kw + gap) - gap;
  const gx = Math.floor((W - gridW) * 0.5);
  const titleY = showKb ? Math.floor(H * (port ? 0.14 : 0.13)) : Math.floor(H * 0.28);
  const hintY = titleY + 34;
  const kbBtnW = 54;
  const kbBtnGap = 10;
  const boxW = Math.min(360, W - 110 - kbBtnW);
  const boxH = 48;
  const totalTopW = boxW + kbBtnGap + kbBtnW;
  const boxX = Math.floor((W - totalTopW) * 0.5);
  const boxY = hintY + 26;
  const kbToggle = { x: boxX + boxW + kbBtnGap, y: boxY, w: kbBtnW, h: boxH };
  const gy = boxY + boxH + 22;
  const rows = Math.ceil(REG_KEYS.length / cols);
  const btnY = showKb ? gy + rows * (kh + gap) + 18 : boxY + boxH + 46;
  const btnW = Math.min(148, Math.floor((W - 100) / 3));
  const btnH = 40;
  const btnGap = 14;
  const totalBtnW = btnW * 3 + btnGap * 2;
  const bx0 = Math.floor((W - totalBtnW) * 0.5);
  const btns = [
    { id: 'rand',  x: bx0,                        y: btnY, w: btnW, h: btnH, label: tr('regRand') },
    { id: 'clear', x: bx0 + btnW + btnGap,        y: btnY, w: btnW, h: btnH, label: tr('regClear') },
    { id: 'ok',    x: bx0 + (btnW + btnGap) * 2,  y: btnY, w: btnW, h: btnH, label: tr('regGo') },
  ];
  const keys = showKb
    ? REG_KEYS.map((ch, i) => ({
        ch,
        x: gx + (i % cols) * (kw + gap),
        y: gy + ((i / cols) | 0) * (kh + gap),
        w: kw,
        h: kh,
      }))
    : [];
  return { titleY, hintY, box: { x: boxX, y: boxY, w: boxW, h: boxH }, kbToggle, showKb, keys, btns, cols };
}

function applyRegChar(ch) {
  const r = G.MS.reg;
  if (ch === '<') {
    if (r.isDefault) {
      r.name = '';
      r.isDefault = false;
    } else {
      r.name = r.name.slice(0, -1);
    }
    sfx('mnav', 0.8);
  } else {
    // Substitui automaticamente o nome predefinido assim que o jogador digita/clica/usa o joystick
    if (r.isDefault) {
      r.name = '';
      r.isDefault = false;
    }
    if (r.name.length < 10) {
      r.name = sanitizePlayerName(r.name + ch);
      sfx('mnav', 1.15);
    }
  }
}

function confirmReg() {
  const m = G.MS;
  const rawName = (m.reg.name || '').trim() || m.reg.defaultName;
  const saved = setPlayerName(rawName);
  m.reg.name = saved.name;
  m.reg.defaultName = saved.name;
  m.reg.isDefault = false;
  sfx('mok');
  startGameFromMenu();
}

function goToMain() {
  const m = G.MS;
  m.scr = 'main';
  m.sel = 0;
  m.menuBlink = 0;
  m.menuPending = false;
  m.orb.visible = true;
  m.orb.mat = 1;
}

function goToChar() {
  const m = G.MS;
  m.scr = 'char';
  m.charSub = 'carousel_intro';
  m.charIntro = 0;
  m.charShift = 0;
  m.charExpand = 0;
  m.charGridMaskW = 240;
  m.modalChoice = 0;
  m.confirmBurst = 0;
  m.orb.visible = false;
}

function goToDiff() {
  const m = G.MS;
  const chosen = ROSTER[m.charQueue[0]] || ROSTER[0];
  m.cs = chosen.id;
  G.CUR = G.CH[m.cs] || G.CH.aix;
  syncActiveCharProg();
  m.scr = 'diff';
  m.diffBlink = 0;
  m.diffPending = false;
  m.diffDelay = 0;
  m.orb.visible = true;
  m.orb.mat = 1;
}

function goToReg() {
  const m = G.MS;
  const profName = getPlayerProfile().name;
  m.scr = 'reg';
  m.reg.name = profName;
  m.reg.defaultName = profName;
  m.reg.isDefault = true;
  m.reg.btnIdx = 2;
  m.reg.keyIdx = -1;
  m.reg.kbOverride = null;
  m.orb.visible = false;
}

function cycleCardUp() {
  const m = G.MS;
  if (m.charQueue.length > 1) {
    m.charQueue.push(m.charQueue.shift());
    m.charShift = 1;
    sfx('cardsw');
  }
}

function cycleCardDown() {
  const m = G.MS;
  if (m.charQueue.length > 1) {
    m.charQueue.unshift(m.charQueue.pop());
    m.charShift = -1;
    sfx('cardsw');
  }
}

export function menuInput(a) {
  const m = G.MS;
  if (!m || cfgOpen() || isMultiplayerLobbyOpen() || isGlobalRankModalOpen()) return;

  if (m.scr === 'press') {
    if (a === 'ok') {
      if (!m.pressVisible) {
        if (logoVfx) logoVfx.skipToRevealed();
        m.logoStarted = true;
        m.pressVisible = true;
        m.orb.visible = true;
        m.orb.mat = 1;
        return;
      }
      if (!m.pressConfirmed) {
        m.pressConfirmed = true;
        m.pressBlink = 0.45;
        m.pressDelay = 0.50;
        triggerOrbJump();
      }
    }
    return;
  }

  if (m.scr === 'main') {
    if (m.menuPending) return;
    if (a === 'up') {
      m.sel = (m.sel + 2) % 3;
      sfx('mnav');
    } else if (a === 'down') {
      m.sel = (m.sel + 1) % 3;
      sfx('mnav');
    } else if (a === 'back') {
      m.scr = 'press';
      m.pressConfirmed = false;
      m.orb.visible = true;
      sfx('mnav', 0.85);
    } else if (a === 'ok') {
      if (m.sel === 0) {
        sfx('mok');
        openSinglePlayerLobby();
      } else if (m.sel === 1) {
        sfx('mok');
        openMultiplayerLobby();
      } else {
        sfx('mnav', 1.1);
        openCfg('ctl');
      }
    }
    return;
  }

  if (m.scr === 'char') {
    if (m.charSub === 'confirm_burst') return;
    if (m.charSub === 'confirm_modal') {
      if (a === 'left' || a === 'right') { m.modalChoice = 1 - m.modalChoice; sfx('mnav'); }
      else if (a === 'ok') {
        if (m.modalChoice === 0) { m.charSub = 'confirm_burst'; m.confirmBurst = 0; sfx('csel'); }
        else { m.charSub = 'expanded'; sfx('mnav', 0.85); }
      } else if (a === 'back') { m.charSub = 'expanded'; sfx('mnav', 0.85); }
      return;
    }
    if (a === 'up' || a === 'left') { cycleCardUp(); return; }
    if (a === 'down' || a === 'right') { cycleCardDown(); return; }
    if (a === 'ok') {
      if (m.charSub === 'carousel_intro' || m.charSub === 'carousel') {
        m.charSub = 'expanded';
        m.charExpand = 0;
        m.charGridMaskW = 180;
        sfx('mok');
      } else if (m.charSub === 'expanded') {
        m.modalChoice = 0;
        m.charSub = 'confirm_modal';
        sfx('mnav', 1.15);
      }
      return;
    }
    if (a === 'back') {
      if (m.charSub === 'expanded') { m.charSub = 'carousel'; sfx('mnav', 0.85); }
      else { goToMain(); sfx('mnav', 0.85); }
    }
    return;
  }

  if (m.scr === 'diff') {
    if (m.diffPending) return;
    if (a === 'up') { m.diffIdx = (m.diffIdx + DIFF_LIST.length - 1) % DIFF_LIST.length; sfx('mnav'); }
    else if (a === 'down') { m.diffIdx = (m.diffIdx + 1) % DIFF_LIST.length; sfx('mnav'); }
    else if (a === 'back') { m.scr = 'char'; m.charSub = 'expanded'; m.orb.visible = false; sfx('mnav', 0.85); }
    else if (a === 'ok') {
      m.diff = DIFF_LIST[m.diffIdx].code;
      m.diffBlink = 0.42;
      m.diffPending = true;
      m.diffDelay = 0.48;
      triggerOrbJump();
    }
    return;
  }

  if (m.scr === 'reg') {
    const r = m.reg;
    const L = regLayout(G.HD_W || 1280, G.HD_H || 720);
    if (a === 'back') { goToDiff(); sfx('mnav', 0.85); return; }
    if (!L.showKb && r.keyIdx >= 0) r.keyIdx = -1;
    if (r.keyIdx >= 0 && L.showKb) {
      if (a === 'left') { r.keyIdx = (r.keyIdx + REG_KEYS.length - 1) % REG_KEYS.length; sfx('mnav'); }
      else if (a === 'right') { r.keyIdx = (r.keyIdx + 1) % REG_KEYS.length; sfx('mnav'); }
      else if (a === 'up') { if (r.keyIdx - L.cols >= 0) { r.keyIdx -= L.cols; sfx('mnav'); } }
      else if (a === 'down') {
        if (r.keyIdx + L.cols < REG_KEYS.length) { r.keyIdx += L.cols; sfx('mnav'); }
        else { r.keyIdx = -1; sfx('mnav'); }
      } else if (a === 'ok') applyRegChar(REG_KEYS[r.keyIdx]);
      return;
    }
    if (a === 'left') { r.btnIdx = (r.btnIdx + 2) % 3; sfx('mnav'); return; }
    if (a === 'right') { r.btnIdx = (r.btnIdx + 1) % 3; sfx('mnav'); return; }
    if (a === 'up' && L.showKb) { r.keyIdx = REG_KEYS.length - 1; sfx('mnav'); return; }
    if (a === 'ok') {
      if (r.btnIdx === 0) {
        const gen = generateRandomPlayerName();
        r.name = gen;
        r.defaultName = gen;
        r.isDefault = true;
        sfx('mnav', 1.3);
      } else if (r.btnIdx === 1) {
        r.name = '';
        r.isDefault = false;
        sfx('mnav', 0.75);
      } else confirmReg();
    }
  }
}

export function menuKey(e) {
  const m = G.MS;
  if (!m) return;
  const c = e.code;
  if (m.scr === 'reg') {
    e.preventDefault();
    if (e.repeat && c !== 'Backspace') return;
    if (c === 'Enter' || c === 'NumpadEnter') { confirmReg(); return; }
    if (c === 'Backspace') { applyRegChar('<'); return; }
    if (c === 'ArrowLeft') { menuInput('left'); return; }
    if (c === 'ArrowRight') { menuInput('right'); return; }
    if (c === 'ArrowUp') { menuInput('up'); return; }
    if (c === 'ArrowDown') { menuInput('down'); return; }
    if (e.key && e.key.length === 1 && /^[a-zA-Z0-9]$/.test(e.key)) {
      applyRegChar(e.key.toUpperCase());
    }
    return;
  }
  let a = null;
  if (c === 'ArrowUp' || c === 'KeyW') a = 'up';
  else if (c === 'ArrowDown' || c === 'KeyS') a = 'down';
  else if (c === 'ArrowLeft' || c === 'KeyA') a = 'left';
  else if (c === 'ArrowRight' || c === 'KeyD') a = 'right';
  else if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space' || c === 'KeyZ' || KM[c] === 'J') a = 'ok';
  else if (c === 'Backspace' || c === 'KeyX' || KM[c] === 'S') a = 'back';
  else if (KM[c] === 'L') a = 'left';
  else if (KM[c] === 'R') a = 'right';
  if (a) { e.preventDefault(); if (!e.repeat) menuInput(a); }
}

export function menuPad(gp, B) {
  const dirs = readPadDirections(gp, CFG.gdz, CFG.gp);
  const st = {
    up: dirs.U,
    down: dirs.DN,
    left: dirs.L,
    right: dirs.R,
    ok: isActionPressed(gp, CFG.gp.J, CFG.gdz) || isActionPressed(gp, CFG.gp.P, CFG.gdz) || B(0) || B(2) || B(9) || B(7) || (CFG.gpProfile === 'retro' && isActionPressed(gp, CFG.gp.S, CFG.gdz)),
    back: isActionPressed(gp, CFG.gp.O, CFG.gdz) || B(1) || B(8) || B(6),
  };
  for (const k in st) {
    if (st[k] && !G.PG['m' + k]) menuInput(k);
    G.PG['m' + k] = st[k];
  }
}

export function menuPointer(e) {
  if (cfgOpen() || isMultiplayerLobbyOpen() || isGlobalRankModalOpen() || !G.MS) return;
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const pt = canvasPoint(e, hdW, hdH);
  const x = pt.x;
  const y = pt.y;
  const m = G.MS;

  const isConfirmModal = m.scr === 'char' && m.charSub === 'confirm_modal';
  for (let i = interactiveBoxes.length - 1; i >= 0; i--) {
    const b = interactiveBoxes[i];
    if (isConfirmModal && b.action !== 'modal_confirm' && b.action !== 'modal_cancel' && b.action !== 'confirm' && b.action !== 'back') {
      continue;
    }
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.action === 'press_start') menuInput('ok');
      else if (b.action === 'menu_start') { m.sel = 0; menuInput('ok'); }
      else if (b.action === 'menu_multi') { m.sel = 1; menuInput('ok'); }
      else if (b.action === 'menu_options') { m.sel = 2; menuInput('ok'); }
      else if (b.action === 'cycle_up') cycleCardUp();
      else if (b.action === 'cycle_down') cycleCardDown();
      else if (b.action === 'select_front_card') { m.charSub = 'expanded'; m.charExpand = 0; m.charGridMaskW = 180; sfx('mok'); }
      else if (b.action === 'click_expanded_card') { if (m.charSub === 'expanded') { m.modalChoice = 0; m.charSub = 'confirm_modal'; sfx('mnav', 1.15); } }
      else if (b.action === 'modal_confirm') { m.modalChoice = 0; m.charSub = 'confirm_burst'; m.confirmBurst = 0; sfx('csel'); }
      else if (b.action === 'modal_cancel') { m.modalChoice = 1; m.charSub = 'expanded'; sfx('mnav', 0.85); }
      else if (b.action === 'diff_pick') { m.diffIdx = b.idx; menuInput('ok'); }
      else if (b.action === 'confirm') menuInput('ok');
      else if (b.action === 'back') menuInput('back');
      else if (b.action === 'reg_kbtoggle') {
        m.reg.kbOverride = !b.curShow;
        if (!m.reg.kbOverride) m.reg.keyIdx = -1;
        sfx('mnav', m.reg.kbOverride ? 1.2 : 0.85);
      } else if (b.action === 'reg_key') {
        m.reg.keyIdx = b.idx;
        applyRegChar(b.ch);
      } else if (b.action === 'reg_btn') {
        m.reg.keyIdx = -1;
        m.reg.btnIdx = b.idx;
        menuInput('ok');
      }
      return;
    }
  }
  if (m.scr === 'press') menuInput('ok');
}

export function goToCharFromLobby() {
  if (!G.MS) return;
  goToChar();
}

export function startOnlineRaidFromLobby({ p1Char, diff } = {}) {
  if (G.MS) {
    G.MS.cs = p1Char === 'aiz' ? 'aiz' : 'aix';
    G.MS.diff = (diff && DIFS[diff]) ? diff : (CFG.df || 'n');
  }
  G.CUR = G.CH[p1Char === 'aiz' ? 'aiz' : 'aix'] || G.CH.aix;
  syncActiveCharProg();
  startGameFromMenu();
}

export function startGameFromMenu() {
  AU.stop('charge');
  const chosen = G.MS ? G.MS.cs : 'aix';
  G.CUR = G.CH[chosen] || G.CH.aix;
  CFG.ch = chosen;
  const diffCode = (G.MS && G.MS.diff) || CFG.df || 'n';
  G.DF = DIFS[diffCode] || DIFS.n;
  CFG.df = diffCode;
  saveCFG();
  G.lab = 0;
  G.paused = false;
  G.plats = [];
  _hooks.resetGameplay();
  // Fluxo inicial direto na Leaderboard Room (Sala de Treino / Lab 2.0 acessíveis apenas pelo Terminal)
  G.p.tpt = 152;
  G.p.x = -14;
  G.p.f = 1;
  G.rin = 1;
  G.lbEntry = { active: 1, frame: 16, tick: 0, mode: 'hold' };
  G.scene = 'play';
  _hooks.showScene('play');
  PokiAdapter.gameplayStart();
  EventBus.emit(EVENTS.RUN_STARTED, { char: G.CUR.id, diff: CFG.df, mode: 'rush_3d' });
}

export function menuStep() {
  const m = G.MS;
  if (!m) return;
  const dt = 1 / 60;
  m.t++;
  m.elapsed += dt;

  // Atualiza Orbby
  if (m.orb.visible && m.orb.mat < 1) m.orb.mat = Math.min(1, m.orb.mat + dt * 2.4);
  if (m.orb.jump > 0) m.orb.jump = Math.max(0, m.orb.jump - dt);
  if (m.orb.shake > 0) m.orb.shake = Math.max(0, m.orb.shake - dt);

  if (m.scr === 'press') {
    const logoImg = AssetLoader.getImage('rushLogo');
    if (logoVfx && !logoVfx.rawImage && logoImg && logoImg.complete && logoImg.naturalWidth) {
      logoVfx.setImage(logoImg);
    }
    if (!m.logoStarted && logoVfx && logoVfx.rawImage) {
      m.logoStarted = true;
      logoVfx.start();
    }
    if (logoVfx && m.logoStarted) logoVfx.update(dt);
    if (m.pressBlink > 0) m.pressBlink = Math.max(0, m.pressBlink - dt);
    if (m.pressConfirmed) {
      m.pressDelay -= dt;
      if (m.pressDelay <= 0) {
        m.pressConfirmed = false;
        goToMain();
      }
    }
  } else if (m.scr === 'main') {
    if (m.menuBlink > 0) m.menuBlink = Math.max(0, m.menuBlink - dt);
    if (m.menuPending) {
      m.menuDelay -= dt;
      if (m.menuDelay <= 0) {
        m.menuPending = false;
        goToChar();
      }
    }
  } else if (m.scr === 'char') {
    if (m.charSub === 'carousel_intro') {
      m.charIntro = Math.min(1, m.charIntro + dt * 1.45);
      if (m.charIntro >= 1) m.charSub = 'carousel';
    }
    if (m.charShift !== 0) {
      const st = Math.sign(m.charShift) * Math.min(Math.abs(m.charShift), dt * 6.5);
      m.charShift -= st;
    }
    const isExp = m.charSub === 'expanded' || m.charSub === 'confirm_modal' || m.charSub === 'confirm_burst';
    if (isExp) m.charExpand = Math.min(1, m.charExpand + dt / 1.45);
    else m.charExpand = Math.max(0, m.charExpand - dt / 0.6);
    if (m.charSub === 'confirm_burst') {
      m.confirmBurst += dt;
      if (m.confirmBurst >= CONFIRM_BURST_DURATION) goToDiff();
    }
  } else if (m.scr === 'diff') {
    if (m.diffBlink > 0) m.diffBlink = Math.max(0, m.diffBlink - dt);
    if (m.diffPending) {
      m.diffDelay -= dt;
      if (m.diffDelay <= 0) {
        m.diffPending = false;
        goToReg();
      }
    }
  }
}

function drawOrbbySprite(ctx, cx, cy, sizePx, alphaOverride = 1) {
  const m = G.MS;
  if (!m.orb.visible) return;
  const mat = smoothstep(0, 1, m.orb.mat);
  if (mat <= 0.01) return;

  let jumpY = 0, sx = 1, sy = 1;
  if (m.orb.jump > 0) {
    const p = 1 - m.orb.jump / 0.85;
    const arc = Math.sin(((p * 3) % 1) * Math.PI);
    jumpY = -arc * sizePx * 0.5;
    sx = 1 + (1 - arc) * 0.08 - arc * 0.06;
    sy = 1 - (1 - arc) * 0.08 + arc * 0.08;
  }
  const floatY = Math.sin(m.elapsed * 3.1) * 2.5;
  ctx.save();
  ctx.translate(cx, cy + jumpY + floatY);
  ctx.scale(sx * (0.65 + 0.35 * mat), sy * (0.65 + 0.35 * mat));
  ctx.globalAlpha = clamp01(mat * alphaOverride);
  const src = getOrbbyClean();
  if (src) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, -sizePx * 0.5, -sizePx * 0.5, sizePx, sizePx);
  } else {
    ctx.fillStyle = '#52d6ff';
    ctx.beginPath(); ctx.arc(0, 0, sizePx * 0.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawFooterHints(ctx, W, H, showConfirm = true, showBack = true) {
  const rightEdge = W - 40;
  const y = H - 42;
  ctx.save();
  ctx.textBaseline = 'middle';
  let cursorX = rightEdge;
  const en = CFG.lang === 'en';

  if (showBack) {
    const label = en ? 'Back' : 'Voltar';
    ctx.font = '500 21px "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    const r = 15, totalW = r * 2 + 10 + tw, sx = cursorX - totalW;
    ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(sx + r, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ff6b85'; ctx.font = '700 16px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('X', sx + r, y + 0.5);
    ctx.fillStyle = '#e6f4ff'; ctx.font = '500 21px "Segoe UI", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, sx + r * 2 + 10, y + 0.5);
    interactiveBoxes.push({ action: 'back', x: sx - 10, y: y - 26, w: totalW + 20, h: 52 });
    cursorX = sx - 34;
  }
  if (showConfirm) {
    const label = en ? 'Confirm' : 'Confirmar';
    ctx.font = '500 21px "Segoe UI", system-ui, sans-serif';
    const tw = ctx.measureText(label).width;
    const r = 15, totalW = r * 2 + 10 + tw, sx = cursorX - totalW;
    ctx.strokeStyle = '#4cd964'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(sx + r, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#6be882'; ctx.font = '700 16px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('V', sx + r, y + 0.5);
    ctx.fillStyle = '#e6f4ff'; ctx.font = '500 21px "Segoe UI", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, sx + r * 2 + 10, y + 0.5);
    interactiveBoxes.push({ action: 'confirm', x: sx - 10, y: y - 26, w: totalW + 20, h: 52 });
  }
  ctx.restore();
}

function drawCardImage(ctx, key, x, y, w, h, alpha = 1, glowRGB = null, glowInt = 1) {
  const im = AssetLoader.getImage(key);
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  if (glowRGB) {
    ctx.shadowColor = `rgba(${glowRGB}, ${(0.24 + clamp01(glowInt) * 0.45).toFixed(3)})`;
    ctx.shadowBlur = 12 + clamp01(glowInt) * 32;
  }
  if (im && im.complete && im.naturalWidth) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(im, x, y, w, h);
  } else {
    ctx.fillStyle = 'rgba(24, 58, 120, 0.7)';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

function drawExpandedSciFiPanel(ctx, x, y, w, h, fullW, fullH, maskW, charDef, expandEase, alpha = 1) {
  if (w < 24 || h < 24 || alpha <= 0.005) return;
  const m = Math.max(6, Math.min(12, h * 0.022));
  const ch = Math.max(12, Math.min(26, h * 0.048));
  const x0 = x + m, y0 = y + m, x1 = x + w - m, y1 = y + h - m;
  const iw = Math.max(20, x1 - x0), ih = Math.max(20, y1 - y0);
  const nd = Math.max(4, Math.min(7, ih * 0.014));
  const tN0 = x0 + iw * 0.085, tN1 = x0 + iw * 0.145;
  const bN0 = x0 + iw * 0.085, bN1 = x0 + iw * 0.155;
  const bR0 = x0 + iw * 0.855, bR1 = x0 + iw * 0.915;
  const lM0 = y0 + ih * 0.43, lM1 = y0 + ih * 0.57;
  const rM0 = y0 + ih * 0.44, rM1 = y0 + ih * 0.56;

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(x0 + ch, y0); ctx.lineTo(tN0, y0); ctx.lineTo(tN0 + nd, y0 + nd); ctx.lineTo(tN1 - nd, y0 + nd); ctx.lineTo(tN1, y0);
    ctx.lineTo(x1 - ch, y0); ctx.lineTo(x1, y0 + ch); ctx.lineTo(x1, rM0); ctx.lineTo(x1 - nd, rM0 + 6); ctx.lineTo(x1 - nd, rM1 - 6); ctx.lineTo(x1, rM1);
    ctx.lineTo(x1, y1 - ch); ctx.lineTo(x1 - ch, y1); ctx.lineTo(bR1, y1); ctx.lineTo(bR1 - nd, y1 - nd); ctx.lineTo(bR0 + nd, y1 - nd); ctx.lineTo(bR0, y1);
    ctx.lineTo(bN1, y1); ctx.lineTo(bN1 - nd, y1 - nd); ctx.lineTo(bN0 + nd, y1 - nd); ctx.lineTo(bN0, y1);
    ctx.lineTo(x0 + ch, y1); ctx.lineTo(x0, y1 - ch); ctx.lineTo(x0, lM1); ctx.lineTo(x0 + nd, lM1 - 6); ctx.lineTo(x0 + nd, lM0 + 6); ctx.lineTo(x0, lM0);
    ctx.lineTo(x0, y0 + ch); ctx.closePath();
  };

  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.save();
  ctx.shadowColor = `rgba(${charDef.glowColor}, ${(0.28 + expandEase * 0.42).toFixed(3)})`;
  ctx.shadowBlur = 16 + expandEase * 26;
  trace(); ctx.fillStyle = '#050b1d'; ctx.fill();
  ctx.restore();

  ctx.save();
  trace(); ctx.clip();
  const mg = ctx.createRadialGradient(x + w * 0.43, y + h * 0.48, 0, x + w * 0.43, y + h * 0.48, Math.max(w, h) * 0.58);
  mg.addColorStop(0.0, '#2253c7'); mg.addColorStop(0.46, '#112869'); mg.addColorStop(0.82, '#091538'); mg.addColorStop(1.0, '#050b1d');
  ctx.fillStyle = mg; ctx.fillRect(x, y, w, h);

  const im = AssetLoader.getImage(charDef.cardMaior);
  if (im && im.complete && im.naturalWidth) {
    const pad = m * 0.45;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(im, x + pad, y + pad, fullW - pad * 2, fullH - pad * 2);
  }

  const cmw = Math.max(0, Math.min(w, maskW));
  if (cmw > 4) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, cmw, h); ctx.clip();
    const step = Math.max(24, Math.round(44 * (fullH / 540)));
    ctx.lineWidth = 1;
    for (let gx = x0; gx <= x + cmw; gx += step) {
      ctx.strokeStyle = 'rgba(123, 180, 255, 0.14)';
      ctx.beginPath(); ctx.moveTo(gx, y0); ctx.lineTo(gx, y1); ctx.stroke();
    }
    for (let gy = y0; gy <= y1; gy += step) {
      ctx.strokeStyle = 'rgba(123, 180, 255, 0.12)';
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x + cmw, gy); ctx.stroke();
    }
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(3, 8, 23, 0.24)';
  for (let sy = y0; sy < y1; sy += 3) ctx.fillRect(x0, sy, iw, 1);

  if (expandEase > 0.02 && expandEase < 0.98) {
    const bw = Math.min(64, iw * 0.16);
    const bg = ctx.createLinearGradient(x1 - bw, 0, x1, 0);
    bg.addColorStop(0, 'rgba(240, 157, 101, 0)');
    bg.addColorStop(0.75, 'rgba(125, 211, 252, 0.16)');
    bg.addColorStop(1, 'rgba(242, 159, 102, 0.42)');
    ctx.fillStyle = bg; ctx.fillRect(x1 - bw, y0, bw, ih);
  }
  ctx.restore();

  const coolGrad = ctx.createLinearGradient(x0, y0, x1, y1);
  coolGrad.addColorStop(0.0, '#4e92ff'); coolGrad.addColorStop(0.55, '#5368f5'); coolGrad.addColorStop(1.0, '#f29f66');
  trace();
  ctx.strokeStyle = coolGrad;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.restore();
}

function drawCharSelect(ctx, W, H) {
  const m = G.MS;
  const introEase = 1 - Math.pow(1 - m.charIntro, 3);
  const isExp = m.charSub === 'expanded' || m.charSub === 'confirm_modal' || m.charSub === 'confirm_burst';

  const collapsedW = Math.min(W * (H > W ? 0.62 : 0.33), 390);
  const collapsedH = collapsedW / CARD_ASPECT;
  const collapsedX = H > W ? (W - collapsedW) * 0.5 : W * 0.29 - collapsedW * 0.5;
  const availH = Math.max(200, H - 116);
  const expandedW = Math.min(W - 64, 920, availH * CARD_ASPECT);
  const expandedH = expandedW / CARD_ASPECT;
  const retractedW = Math.max(190, expandedW * (280 / 960));

  const gatherEase = 1 - Math.pow(1 - clamp01(m.charExpand / 0.14), 3);
  const expandEase = evalCubicBezierPanel(clamp01((m.charExpand - 0.14) / 0.86));
  const panelW = retractedW + (expandedW - retractedW) * expandEase;
  const panelH = collapsedH + (expandedH - collapsedH) * Math.min(1, gatherEase * 0.55 + expandEase * 0.45);
  const targetExpX = Math.max(24, (W - expandedW) * 0.5);
  const frontX = collapsedX + (targetExpX - collapsedX) * expandEase;
  const frontY = H * 0.5 - panelH * 0.5;
  const frontW = isExp ? panelW : collapsedW;
  const frontH = isExp ? panelH : collapsedH;

  m.charGridMaskW += ((isExp ? panelW : panelW * (0.25 + 0.75 * expandEase)) - m.charGridMaskW) * 0.16;

  const visCount = m.charQueue.length;
  for (let idx = visCount - 1; idx >= 0; idx--) {
    const def = ROSTER[m.charQueue[idx]];
    if (idx === 0 && (isExp || m.charExpand > 0.02)) {
      let bScale = 1, bAlpha = 1, flash = 0;
      if (m.charSub === 'confirm_burst') {
        const bp = clamp01(m.confirmBurst / CONFIRM_BURST_DURATION);
        bScale = 1 + Math.pow(bp, 1.8) * 1.9;
        bAlpha = 1 - Math.pow(bp, 1.5);
        flash = Math.sin(bp * Math.PI) * 0.85;
      }
      ctx.save();
      ctx.translate(frontX + panelW * 0.5, frontY + panelH * 0.5);
      ctx.scale(bScale, bScale);
      drawExpandedSciFiPanel(ctx, -panelW * 0.5, -panelH * 0.5, panelW, panelH, expandedW, panelH, m.charGridMaskW, def, expandEase, bAlpha);
      if (flash > 0.01) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = bAlpha;
        ctx.fillStyle = `rgba(255, 255, 255, ${flash.toFixed(3)})`;
        ctx.fillRect(-panelW * 0.5, -panelH * 0.5, panelW, panelH);
      }
      ctx.restore();
      if (isExp) interactiveBoxes.push({ action: 'click_expanded_card', x: frontX, y: frontY, w: panelW, h: panelH });
    } else {
      const slotOffset = idx + m.charShift;
      const sf = Math.max(0.46, Math.pow(0.84, Math.max(0, slotOffset)));
      const depth = (visCount - 1 - idx) / Math.max(1, visCount - 1);
      const sScale = m.charSub === 'carousel_intro' ? 0.25 + 0.75 * introEase : 1;
      const sAlpha = m.charSub === 'carousel_intro' ? introEase * (0.25 + 0.75 * depth) : 1;
      const cw = collapsedW * sf * sScale, ch = cw / CARD_ASPECT;
      const cx = Math.max(12, collapsedX - slotOffset * 42), cy = H * 0.5 - ch * 0.5;
      const alpha = sAlpha * (1 - expandEase) * (idx <= 1 ? 1 : Math.max(0.42, 0.9 - (idx - 1) * 0.08));
      if (alpha > 0.01) drawCardImage(ctx, def.cardMenor, cx, cy, cw, ch, alpha, idx === 0 ? def.glowColor : null, 0.5);
      if (idx === 0 && !isExp) interactiveBoxes.push({ action: 'select_front_card', x: cx, y: cy, w: cw, h: ch });
    }
  }

  // Setas ↑ / ↓
  const arrowX = frontX + frontW * (isExp ? 0.24 : 0.5);
  const topY = Math.max(32, frontY - 34);
  const botY = Math.min(H - 64, frontY + frontH + 34);
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 250, 255, 0.9)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(arrowX, topY + 12); ctx.lineTo(arrowX, topY - 10); ctx.moveTo(arrowX - 8, topY - 2); ctx.lineTo(arrowX, topY - 10); ctx.lineTo(arrowX + 8, topY - 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(arrowX, botY - 12); ctx.lineTo(arrowX, botY + 10); ctx.moveTo(arrowX - 8, botY + 2); ctx.lineTo(arrowX, botY + 10); ctx.lineTo(arrowX + 8, botY + 2); ctx.stroke();
  ctx.restore();
  interactiveBoxes.push({ action: 'cycle_up', x: arrowX - 28, y: topY - 22, w: 56, h: 44 });
  interactiveBoxes.push({ action: 'cycle_down', x: arrowX - 28, y: botY - 22, w: 56, h: 44 });

  if (!isExp && W > H) {
    const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(m.elapsed * 4.4));
    const lx = W * 0.66, ly = H * 0.5;
    ctx.save();
    ctx.globalAlpha = pulse * introEase;
    ctx.fillStyle = '#f2f8ff';
    ctx.font = '500 26px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(CFG.lang === 'en' ? '[Select Character]' : '[Selecionar Personagem]', lx, ly);
    ctx.restore();
    interactiveBoxes.push({ action: 'select_front_card', x: lx - 170, y: ly - 26, w: 340, h: 52 });
  }

  if (m.charSub === 'confirm_modal') {
    const mw = Math.min(W - 40, 420), mh = 198, mx = W * 0.5 - mw * 0.5, my = H * 0.5 - mh * 0.5;
    ctx.save();
    ctx.fillStyle = 'rgba(6, 15, 34, 0.94)';
    ctx.strokeStyle = 'rgba(118, 224, 255, 0.85)'; ctx.lineWidth = 2.2;
    ctx.fillRect(mx, my, mw, mh); ctx.strokeRect(mx, my, mw, mh);
    ctx.fillStyle = '#e8f6ff'; ctx.font = '600 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const def = ROSTER[m.charQueue[0]];
    ctx.fillText(CFG.lang === 'en' ? `Confirm ${def.label}?` : `Confirmar ${def.label}?`, W * 0.5, my + 48);
    const bw = Math.min(162, Math.floor((mw - 52) * 0.5)), bh = 54, by = my + 102, halfGap = 12;
    const x1 = W * 0.5 - bw - halfGap, x2 = W * 0.5 + halfGap;
    const drawBtn = (bx, lbl, sel) => {
      ctx.fillStyle = sel ? 'rgba(44, 148, 232, 0.58)' : 'rgba(14, 34, 72, 0.68)';
      ctx.strokeStyle = sel ? '#8ce8ff' : 'rgba(118, 224, 255, 0.35)';
      ctx.fillRect(bx, by, bw, bh); ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#ffffff'; ctx.font = '600 19px "Segoe UI", sans-serif';
      ctx.fillText(lbl, bx + bw * 0.5, by + bh * 0.5);
    };
    drawBtn(x1, tr('confirm'), m.modalChoice === 0);
    drawBtn(x2, tr('cancel'), m.modalChoice === 1);
    ctx.restore();
    interactiveBoxes.push({ action: 'modal_confirm', x: x1 - 4, y: by - 4, w: bw + 8, h: bh + 8 });
    interactiveBoxes.push({ action: 'modal_cancel', x: x2 - 4, y: by - 4, w: bw + 8, h: bh + 8 });
  }
  drawFooterHints(ctx, W, H, true, true);
}

function drawRegScreen(ctx, W, H) {
  const m = G.MS;
  const r = m.reg;
  const L = regLayout(W, H);
  const en = CFG.lang === 'en';

  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#9fe6ff';
  ctx.font = `700 ${W < H ? 20 : 26}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(tr('regT'), W * 0.5, L.titleY);

  ctx.fillStyle = '#8cbce0';
  ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(tr('regHint'), W * 0.5, L.hintY);

  // Caixa de nome (nome predefinido exibido em 50% de opacidade, substituído automaticamente ao digitar)
  const bx = L.box;
  ctx.fillStyle = 'rgba(7, 24, 43, 0.90)';
  ctx.strokeStyle = '#7fe4ff'; ctx.lineWidth = 2;
  ctx.fillRect(bx.x, bx.y, bx.w, bx.h);
  ctx.strokeRect(bx.x, bx.y, bx.w, bx.h);
  const blink = (m.t % 36) < 20 ? '_' : ' ';
  ctx.save();
  ctx.globalAlpha = r.isDefault ? 0.5 : 1.0;
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px "Consolas", monospace';
  const showName = r.name || (r.isDefault ? r.defaultName : '');
  ctx.fillText(showName + (!r.isDefault && showName.length < 10 ? blink : ''), bx.x + bx.w * 0.5, bx.y + bx.h * 0.5 + 1);
  ctx.restore();

  // Ícone clicável para ativar/ocultar teclado virtual
  const kt = L.kbToggle;
  ctx.fillStyle = L.showKb ? 'rgba(17, 74, 56, 0.92)' : 'rgba(9, 27, 48, 0.9)';
  ctx.strokeStyle = L.showKb ? '#58f09c' : '#5ca8d6'; ctx.lineWidth = 1.6;
  ctx.fillRect(kt.x, kt.y, kt.w, kt.h);
  ctx.strokeRect(kt.x, kt.y, kt.w, kt.h);
  // Desenho do mini-teclado dentro do botão
  const ix = kt.x + 11, iy = kt.y + 13;
  ctx.strokeStyle = L.showKb ? '#8affbe' : '#9fe6ff'; ctx.lineWidth = 1.5;
  ctx.strokeRect(ix, iy, 32, 22);
  ctx.fillStyle = L.showKb ? '#8affbe' : '#9fe6ff';
  for (let kx = 0; kx < 5; kx++) ctx.fillRect(ix + 4 + kx * 5, iy + 5, 3, 3);
  for (let kx = 0; kx < 4; kx++) ctx.fillRect(ix + 6 + kx * 5, iy + 10, 3, 3);
  ctx.fillRect(ix + 7, iy + 16, 18, 2);
  interactiveBoxes.push({ action: 'reg_kbtoggle', curShow: L.showKb, x: kt.x - 4, y: kt.y - 4, w: kt.w + 8, h: kt.h + 8 });

  if (L.showKb) {
    ctx.font = '700 14px "Consolas", monospace';
    for (let i = 0; i < L.keys.length; i++) {
      const k = L.keys[i];
      const sel = r.keyIdx === i;
      ctx.fillStyle = sel ? 'rgba(28, 92, 148, 0.95)' : 'rgba(11, 29, 51, 0.88)';
      ctx.strokeStyle = sel ? '#7fe8ff' : '#2c537a'; ctx.lineWidth = sel ? 1.8 : 1.1;
      ctx.fillRect(k.x, k.y, k.w, k.h);
      ctx.strokeRect(k.x, k.y, k.w, k.h);
      ctx.fillStyle = sel ? '#ffffff' : k.ch === '<' ? '#ff8b8b' : '#cfefff';
      ctx.fillText(k.ch, k.x + k.w * 0.5, k.y + k.h * 0.5 + 1);
      interactiveBoxes.push({ action: 'reg_key', idx: i, ch: k.ch, x: k.x, y: k.y, w: k.w, h: k.h });
    }
  } else {
    ctx.fillStyle = '#7bb0d6';
    ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(en ? 'Type on your keyboard or click the keyboard icon' : 'Digite no teclado físico ou clique no ícone ao lado', W * 0.5, bx.y + bx.h + 22);
  }

  ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
  for (let i = 0; i < L.btns.length; i++) {
    const b = L.btns[i];
    const sel = r.keyIdx < 0 && r.btnIdx === i;
    const isOk = b.id === 'ok';
    ctx.fillStyle = sel ? (isOk ? 'rgba(19, 96, 68, 0.95)' : 'rgba(24, 68, 114, 0.95)') : 'rgba(9, 24, 41, 0.88)';
    ctx.strokeStyle = sel ? (isOk ? '#58f09c' : '#7fe8ff') : (isOk ? '#2d7a5e' : '#29496b');
    ctx.lineWidth = sel ? 2 : 1.2;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = sel ? '#ffffff' : isOk ? '#8affbe' : '#9ed4f0';
    ctx.fillText(b.label, b.x + b.w * 0.5, b.y + b.h * 0.5 + 1);
    interactiveBoxes.push({ action: 'reg_btn', idx: i, x: b.x, y: b.y, w: b.w, h: b.h });
  }
  ctx.restore();
  drawFooterHints(ctx, W, H, false, true);
}

export function menuDraw() {
  const ctx = G.g;
  const W = G.HD_W || 1280;
  const H = G.HD_H || 720;
  const m = G.MS;
  if (!m) return;

  interactiveBoxes = [];
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  if (!limboBg) limboBg = new LimboBackground();
  const boot = limboBg.updateAndDraw(ctx, W, H, 1 / 60);

  if (m.scr === 'press') {
    if (logoVfx) {
      logoVfx.resize(W, H);
      logoVfx.render(ctx);
    }
    if (boot.bgComplete && m.logoStarted && logoVfx && logoVfx.elapsedTime >= 2.2) {
      if (!m.pressVisible) {
        m.pressVisible = true;
        m.orb.visible = true;
        m.orb.mat = 0;
      }
      const alpha = clamp01((logoVfx.elapsedTime - 2.2) / 0.45);
      const py = H * 0.72;
      const txt = CFG.lang === 'en' ? 'Press Start' : 'Pressione Iniciar';
      ctx.save();
      ctx.font = '500 30px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(txt).width;
      const blink = m.pressBlink > 0 && Math.sin(((0.45 - m.pressBlink) / 0.45) * Math.PI * 6) > 0;
      ctx.globalAlpha = alpha * (0.65 + 0.35 * Math.sin(m.elapsed * 3.5));
      ctx.fillStyle = blink ? '#ffffff' : 'rgba(235, 246, 255, 0.94)';
      if (blink) { ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 16; }
      ctx.fillText(txt, W * 0.5, py);
      ctx.restore();

      const orbX = W * 0.5 - tw * 0.5 - 39;
      drawOrbbySprite(ctx, orbX, py, 42, alpha);
      interactiveBoxes.push({ action: 'press_start', x: orbX - 30, y: py - 36, w: tw + 100, h: 72 });
    }
  } else if (m.scr === 'main') {
    const cx = W * 0.5, cy = H * 0.5;
    const en = CFG.lang === 'en';
    const opts = [
      { label: en ? '1 Player (Single)' : '1 Jogador (Solo)', y: cy - 52, action: 'menu_start' },
      { label: en ? '2 Players (Multiplayer)' : '2 Jogadores (Multi)', y: cy + 4, action: 'menu_multi' },
      { label: tr('options'), y: cy + 60, action: 'menu_options' },
    ];
    const tx = cx - 122, orbX = tx - 42;
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = '500 30px "Segoe UI", system-ui, sans-serif';
    opts.forEach((o, i) => {
      const sel = i === m.sel;
      const flash = m.menuBlink > 0 && i === 0 && Math.sin(((0.45 - m.menuBlink) / 0.45) * Math.PI * 6) > 0;
      ctx.fillStyle = flash ? '#ffffff' : sel ? 'rgba(245, 250, 255, 0.98)' : 'rgba(195, 218, 245, 0.68)';
      ctx.fillText(o.label, tx, o.y);
      const tw = ctx.measureText(o.label).width;
      interactiveBoxes.push({ action: o.action, x: orbX - 28, y: o.y - 26, w: tw + 96, h: 52 });
    });
    ctx.restore();
    drawOrbbySprite(ctx, orbX, (opts[m.sel] || opts[0]).y, 39, 1);
    drawFooterHints(ctx, W, H, true, true);
  } else if (m.scr === 'char') {
    drawCharSelect(ctx, W, H);
  } else if (m.scr === 'diff') {
    const cx = W * 0.5, cy = H * 0.46;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9fe6ff';
    ctx.font = '700 33px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(tr('diffT'), cx, cy - 124);

    const tx = cx - 72, orbX = tx - 42;
    ctx.textAlign = 'left';
    ctx.font = '500 28px "Segoe UI", system-ui, sans-serif';
    DIFF_LIST.forEach((d, i) => {
      const ry = cy - 56 + i * 52;
      const sel = i === m.diffIdx;
      const flash = m.diffBlink > 0 && sel && Math.sin(((0.42 - m.diffBlink) / 0.42) * Math.PI * 10) > 0;
      ctx.fillStyle = flash ? '#ffffff' : sel ? '#ffffff' : 'rgba(195, 218, 245, 0.68)';
      const lbl = tr(d.key);
      ctx.fillText(lbl, tx, ry);
      const tw = ctx.measureText(lbl).width;
      interactiveBoxes.push({ action: 'diff_pick', idx: i, x: orbX - 28, y: ry - 24, w: tw + 115, h: 48 });
    });

    const cur = DIFF_LIST[m.diffIdx] || DIFF_LIST[1];
    const desc = tr(cur.descKey);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8fc4de'; ctx.font = '500 20px "Segoe UI", sans-serif';
    ctx.fillText(desc[0], cx, cy + 162);
    ctx.fillStyle = '#ffe066'; ctx.font = '600 20px "Segoe UI", sans-serif';
    ctx.fillText(desc[1], cx, cy + 190);
    ctx.restore();

    drawOrbbySprite(ctx, orbX, cy - 56 + m.diffIdx * 52, 39, 1);
    drawFooterHints(ctx, W, H, true, true);
  } else if (m.scr === 'reg') {
    drawRegScreen(ctx, W, H);
  }

  // Marca d'água sutil de versão beta no topo
  ctx.save();
  ctx.fillStyle = 'rgba(180, 224, 255, 0.42)';
  ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PROJECT X BATTLE RUSH — BETA 3D', W * 0.5, 16);
  ctx.restore();
  ctx.restore();
}
