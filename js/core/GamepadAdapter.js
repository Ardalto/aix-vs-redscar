/**
 * GamepadAdapter — Camada universal de detecção, decodificação e perfis de joystick/controle.
 * Suporta:
 *  - Controles padrão XInput (Xbox, PC)
 *  - PlayStation (DualSense, DualShock 3/4, PS2 USB)
 *  - Nintendo (Switch Pro, Joy-Con, SNES USB)
 *  - Controles Wireless 2.4GHz / Genéricos DirectInput (mapping: "", POV Hat em axes[9], múltiplos slots)
 *  - Controles Retrô / Atari / Arcade (1 a 4 botões, com suporte a "Pular com Cima")
 */

export const GAMEPAD_PROFILES = Object.freeze({
  auto: {
    id: 'auto',
    pt: 'Automático (Detectar)',
    en: 'Auto (Detect)',
    descPt: 'Identifica automaticamente PS, Xbox, Nintendo, 2.4GHz ou Retrô.',
    descEn: 'Automatically identifies PS, Xbox, Nintendo, 2.4GHz or Retro.',
  },
  xbox: {
    id: 'xbox',
    pt: 'Xbox / PC (XInput)',
    en: 'Xbox / PC (XInput)',
    descPt: 'Padrão XInput (A, B, X, Y, LB, RB, LT, RT, View, Menu).',
    descEn: 'Standard XInput (A, B, X, Y, LB, RB, LT, RT, View, Menu).',
    labels: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →'],
    preset: {
      L: [14], R: [15], U: [12], DN: [13],
      J: [0], S: [2, 3, 6], D: [1, 5, 7], LANE: [4], P: [9], O: [8],
    },
    upJump: false,
  },
  ps: {
    id: 'ps',
    pt: 'PlayStation (PS2/PS3/PS4/PS5)',
    en: 'PlayStation (PS2/PS3/PS4/PS5)',
    descPt: 'Layout PlayStation (×, ○, □, △, L1, R1, L2, R2, Share, Options).',
    descEn: 'PlayStation layout (×, ○, □, △, L1, R1, L2, R2, Share, Options).',
    labels: ['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →'],
    preset: {
      L: [14], R: [15], U: [12], DN: [13],
      J: [0], S: [2, 3, 6], D: [1, 5, 7], LANE: [4], P: [9], O: [8],
    },
    upJump: false,
  },
  nintendo: {
    id: 'nintendo',
    pt: 'Nintendo (Switch / SNES / Joy-Con)',
    en: 'Nintendo (Switch / SNES / Joy-Con)',
    descPt: 'Layout Nintendo (B, A, Y, X, L, R, ZL, ZR, -, +).',
    descEn: 'Nintendo layout (B, A, Y, X, L, R, ZL, ZR, -, +).',
    labels: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →'],
    preset: {
      L: [14], R: [15], U: [12], DN: [13],
      J: [0, 1], S: [2, 3, 6], D: [5, 7], LANE: [4], P: [9], O: [8],
    },
    upJump: false,
  },
  generic24: {
    id: 'generic24',
    pt: 'Wireless 2.4GHz / Genérico (DirectInput)',
    en: 'Wireless 2.4GHz / Generic (DirectInput)',
    descPt: 'Otimizado para dongles 2.4GHz, Twin USB, ShanWan, DragonRise e controles sem fio genéricos (suporta D-Pad POV Hat e analógico).',
    descEn: 'Optimized for 2.4GHz dongles, Twin USB, ShanWan, DragonRise & generic wireless pads (supports POV Hat D-Pad & analog).',
    labels: ['B1', 'B2', 'B3', 'B4', 'L1/B5', 'R1/B6', 'L2/B7', 'R2/B8', 'Select', 'Start', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →'],
    preset: {
      L: [14, 'hat:L', 'axis:0:-'],
      R: [15, 'hat:R', 'axis:0:+'],
      U: [12, 'hat:U', 'axis:1:-'],
      DN: [13, 'hat:D', 'axis:1:+'],
      J: [0, 2],
      S: [3, 1, 4],
      D: [5, 7, 1],
      LANE: [4, 6],
      P: [9, 7],
      O: [8, 6],
    },
    upJump: false,
  },
  retro: {
    id: 'retro',
    pt: 'Retrô / Atari / Arcade (1–4 Botões)',
    en: 'Retro / Atari / Arcade (1–4 Buttons)',
    descPt: 'Para joysticks clássicos estilo Atari (1 botão + alavanca), NES, Mega Drive e fliperama USB. Ativa "Cima = Pular".',
    descEn: 'For classic Atari-style (1 button + stick), NES, Genesis & USB arcade sticks. Enables "Up = Jump".',
    labels: ['Fogo 1', 'Botão 2', 'Botão 3', 'Botão 4', 'Botão 5', 'Botão 6', 'Botão 7', 'Botão 8', 'Select', 'Start', 'B11', 'B12', '↑', '↓', '←', '→'],
    preset: {
      L: [14, 'hat:L', 'axis:0:-'],
      R: [15, 'hat:R', 'axis:0:+'],
      U: [12, 'hat:U', 'axis:1:-'],
      DN: [13, 'hat:D', 'axis:1:+'],
      J: [1, 'hat:U', 'axis:1:-'],
      S: [0],
      D: [2, 4, 5],
      LANE: [3, 4],
      P: [9, 7, 3],
      O: [8, 6],
    },
    upJump: true,
  },
});

const _neutralAxes = new Map(); // gp.index -> Float32Array / number[]
let _activePadIndex = -1;
let _preferredPadIndex = -1; // -1 = automático
let _listenersBound = false;
const _changeListeners = new Set();

function notifyChange(reason, gp) {
  for (const fn of _changeListeners) {
    try { fn(reason, gp); } catch {}
  }
}

export function onGamepadListChanged(fn) {
  if (typeof fn === 'function') _changeListeners.add(fn);
  return () => _changeListeners.delete(fn);
}

export function setPreferredGamepadIndex(idx) {
  _preferredPadIndex = typeof idx === 'number' && Number.isFinite(idx) ? (idx | 0) : -1;
  if (_preferredPadIndex >= 0) _activePadIndex = _preferredPadIndex;
}

export function getPreferredGamepadIndex() {
  return _preferredPadIndex;
}

export function getConnectedGamepads() {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
  const raw = navigator.getGamepads();
  if (!raw) return [];
  const list = [];
  for (let i = 0; i < raw.length; i++) {
    const gp = raw[i];
    if (gp && gp.connected) {
      ensureNeutralAxes(gp);
      list.push(gp);
    }
  }
  return list;
}

function ensureNeutralAxes(gp) {
  if (!gp || !gp.axes) return;
  if (!_neutralAxes.has(gp.index)) {
    const snap = [];
    for (let i = 0; i < gp.axes.length; i++) {
      const v = Number(gp.axes[i]) || 0;
      // Eixos normais descansam próximos de 0; gatilhos/DirectInput podem descansar em -1/+1/3.2857
      snap.push(Math.abs(v) < 0.25 ? 0 : v);
    }
    _neutralAxes.set(gp.index, snap);
  }
}

export function recalibrateGamepadNeutral(gp) {
  if (!gp || !gp.axes) return;
  const snap = [];
  for (let i = 0; i < gp.axes.length; i++) {
    snap.push(Number(gp.axes[i]) || 0);
  }
  _neutralAxes.set(gp.index, snap);
}

export function initGamepadListeners() {
  if (_listenersBound || typeof window === 'undefined') return;
  _listenersBound = true;
  window.addEventListener('gamepadconnected', (e) => {
    const gp = e && e.gamepad;
    if (gp) {
      _neutralAxes.delete(gp.index);
      ensureNeutralAxes(gp);
      if (_preferredPadIndex < 0 || _activePadIndex < 0) _activePadIndex = gp.index;
      notifyChange('connected', gp);
    }
  });
  window.addEventListener('gamepaddisconnected', (e) => {
    const gp = e && e.gamepad;
    if (gp) {
      _neutralAxes.delete(gp.index);
      if (_activePadIndex === gp.index) _activePadIndex = -1;
      notifyChange('disconnected', gp);
    }
  });
}

/**
 * Decodifica o POV Hat Switch do Windows DirectInput (geralmente axes[9]).
 * Valores padrão do Chromium DirectInput:
 *  N=-1.0, NE=-0.714, E=-0.429, SE=-0.143, S=+0.143, SW=+0.429, W=+0.714, NW=+1.0, Neutro=~3.2857 (>1.15)
 */
export function decodeHatAxis(val) {
  const res = { U: false, D: false, L: false, R: false };
  if (typeof val !== 'number' || !Number.isFinite(val)) return res;
  if (val > 1.15 || val < -1.15) return res; // neutro (ex.: 3.2857)
  // Converte [-1 .. +1] em 8 direções (0..7)
  const step = Math.round(((val + 1) * 7) / 2);
  if (step === 0) { res.U = true; }
  else if (step === 1) { res.U = true; res.R = true; }
  else if (step === 2) { res.R = true; }
  else if (step === 3) { res.D = true; res.R = true; }
  else if (step === 4) { res.D = true; }
  else if (step === 5) { res.D = true; res.L = true; }
  else if (step === 6) { res.L = true; }
  else if (step === 7) { res.U = true; res.L = true; }
  return res;
}

export function readHatSwitch(gp) {
  if (!gp || !gp.axes) return { U: false, D: false, L: false, R: false };
  // Chromium mapeia o POV Hat do DirectInput em axes[9]
  if (gp.axes.length >= 10) {
    const rest = (_neutralAxes.get(gp.index) || [])[9];
    const v = gp.axes[9];
    // Só decodifica se o valor estiver na faixa ativa [-1.15..1.15] e diferente de um descanso estranho em 0
    if (typeof v === 'number' && v >= -1.15 && v <= 1.15 && !(rest === 0 && Math.abs(v) < 0.05)) {
      return decodeHatAxis(v);
    }
  }
  return { U: false, D: false, L: false, R: false };
}

export function isRawButtonPressed(gp, idx) {
  if (!gp || !gp.buttons) return false;
  const b = gp.buttons[idx];
  return !!(b && (b.pressed || b.value > 0.5));
}

export function isBindPressed(gp, bind, dz = 0.4) {
  if (!gp || bind == null) return false;
  if (typeof bind === 'number') {
    return isRawButtonPressed(gp, bind);
  }
  if (typeof bind === 'string') {
    if (bind.startsWith('hat:')) {
      const dir = bind.slice(4);
      const hat = readHatSwitch(gp);
      return !!hat[dir];
    }
    if (bind.startsWith('axis:')) {
      const parts = bind.split(':');
      const idx = parseInt(parts[1], 10);
      const sign = parts[2] === '-' ? -1 : 1;
      if (!Number.isFinite(idx) || !gp.axes || idx >= gp.axes.length) return false;
      const rest = (_neutralAxes.get(gp.index) || [])[idx] || 0;
      const cur = Number(gp.axes[idx]) || 0;
      if (Math.abs(cur) > 1.2) return false; // ignora POV Hat neutro (3.2857)
      const delta = cur - rest;
      const thr = Math.max(0.32, Math.min(0.75, dz));
      return sign > 0 ? delta > thr : delta < -thr;
    }
  }
  return false;
}

export function isActionPressed(gp, binds, dz = 0.4) {
  if (!gp || !Array.isArray(binds)) return false;
  for (let i = 0; i < binds.length; i++) {
    if (isBindPressed(gp, binds[i], dz)) return true;
  }
  return false;
}

/**
 * Lê as 4 direções (L, R, U, DN) de forma universal:
 * - D-Pad padrão (botões 12..15)
 * - Analógico esquerdo (axes[0], axes[1])
 * - DirectInput POV Hat Switch (axes[9]) — crucial para joysticks 2.4GHz sem fio e USB genéricos!
 * - Eixos secundários D-Pad (axes[6]/axes[7]) quando DirectInput
 * - Binds customizados do jogador (L, R, U, DN)
 */
export function readPadDirections(gp, dz = 0.4, customGp = null) {
  const out = { L: false, R: false, U: false, DN: false, ax: 0, ay: 0 };
  if (!gp) return out;
  ensureNeutralAxes(gp);
  const rest = _neutralAxes.get(gp.index) || [];
  const thr = Math.max(0.18, Math.min(0.85, dz || 0.4));

  const ax0 = gp.axes && gp.axes.length > 0 ? (Number(gp.axes[0]) || 0) - (Math.abs(rest[0] || 0) < 0.35 ? (rest[0] || 0) : 0) : 0;
  const ay0 = gp.axes && gp.axes.length > 1 ? (Number(gp.axes[1]) || 0) - (Math.abs(rest[1] || 0) < 0.35 ? (rest[1] || 0) : 0) : 0;
  out.ax = ax0;
  out.ay = ay0;

  if (ax0 < -thr) out.L = true;
  if (ax0 > thr) out.R = true;
  if (ay0 < -thr) out.U = true;
  if (ay0 > thr) out.DN = true;

  // D-Pad padrão (botões 12, 13, 14, 15)
  if (isRawButtonPressed(gp, 12)) out.U = true;
  if (isRawButtonPressed(gp, 13)) out.DN = true;
  if (isRawButtonPressed(gp, 14)) out.L = true;
  if (isRawButtonPressed(gp, 15)) out.R = true;

  // DirectInput POV Hat Switch (axes[9]) — controles 2.4GHz / genéricos / retrô
  const hat = readHatSwitch(gp);
  if (hat.U) out.U = true;
  if (hat.D) out.DN = true;
  if (hat.L) out.L = true;
  if (hat.R) out.R = true;

  // Alguns controles USB DirectInput expõem o D-Pad em axes[6] / axes[7]
  if (gp.mapping !== 'standard' && gp.axes && gp.axes.length >= 8) {
    const r6 = rest[6] || 0;
    const r7 = rest[7] || 0;
    if (Math.abs(r6) < 0.35) {
      const v6 = (Number(gp.axes[6]) || 0) - r6;
      if (v6 < -thr) out.L = true;
      if (v6 > thr) out.R = true;
    }
    if (Math.abs(r7) < 0.35) {
      const v7 = (Number(gp.axes[7]) || 0) - r7;
      if (v7 < -thr) out.U = true;
      if (v7 > thr) out.DN = true;
    }
  }

  // Binds manuais configurados pelo usuário
  if (customGp) {
    if (isActionPressed(gp, customGp.L, thr)) out.L = true;
    if (isActionPressed(gp, customGp.R, thr)) out.R = true;
    if (isActionPressed(gp, customGp.U, thr)) out.U = true;
    if (isActionPressed(gp, customGp.DN, thr)) out.DN = true;
  }
  return out;
}

/**
 * Verifica se há qualquer atividade (botão, analógico ou HAT) em um gamepad específico.
 */
export function hasGamepadActivity(gp, dz = 0.45) {
  if (!gp || !gp.connected) return false;
  ensureNeutralAxes(gp);
  if (gp.buttons) {
    for (let i = 0; i < gp.buttons.length; i++) {
      if (isRawButtonPressed(gp, i)) return true;
    }
  }
  const hat = readHatSwitch(gp);
  if (hat.U || hat.D || hat.L || hat.R) return true;
  const rest = _neutralAxes.get(gp.index) || [];
  if (gp.axes) {
    const maxAxes = Math.min(gp.axes.length, 8);
    for (let i = 0; i < maxAxes; i++) {
      const cur = Number(gp.axes[i]) || 0;
      if (Math.abs(cur) > 1.2) continue;
      const r = rest[i] || 0;
      if (Math.abs(cur - r) > Math.max(0.45, dz)) return true;
    }
  }
  return false;
}

/**
 * Retorna o gamepad ativo:
 * - Respeita o slot escolhido manualmente pelo usuário (se conectado)
 * - No modo automático, troca instantaneamente para qualquer slot que receber entrada
 *   (corrige dongles wireless 2.4GHz que criam múltiplos slots virtuais!)
 */
export function getActiveGamepad(dz = 0.4) {
  const list = getConnectedGamepads();
  if (!list.length) {
    _activePadIndex = -1;
    return null;
  }
  // Se o usuário escolheu manualmente um slot específico e ele está conectado
  if (_preferredPadIndex >= 0) {
    const chosen = list.find((g) => g.index === _preferredPadIndex);
    if (chosen) {
      _activePadIndex = chosen.index;
      return chosen;
    }
  }
  // No modo automático, prioriza o controle que acabou de receber sinal!
  for (const gp of list) {
    if (hasGamepadActivity(gp, dz)) {
      if (_activePadIndex !== gp.index) {
        _activePadIndex = gp.index;
        notifyChange('switched', gp);
      }
      return gp;
    }
  }
  // Mantém o último ativo se ainda estiver conectado
  const current = list.find((g) => g.index === _activePadIndex);
  if (current) return current;
  // Senão, escolhe preferencialmente o primeiro com botões/eixos reais
  const best = list.find((g) => (g.buttons && g.buttons.length > 0)) || list[0];
  _activePadIndex = best.index;
  return best;
}

/**
 * Identifica a família do controle automaticamente (ou respeita o perfil manual escolhido em Opções).
 */
export function resolveGamepadProfile(gp, configuredProfile = 'auto') {
  if (configuredProfile && configuredProfile !== 'auto' && GAMEPAD_PROFILES[configuredProfile]) {
    return configuredProfile;
  }
  if (!gp) return 'xbox';
  const id = String(gp.id || '').toLowerCase();
  if (/dualsense|dualshock|playstation|sony|054c|ps3|ps4|ps5|wireless controller/.test(id)) return 'ps';
  if (/nintendo|switch|joy-con|pro controller|057e|snes|famicom|nes/.test(id)) return 'nintendo';
  if (/atari|arcade|fightstick|retro|genesis|megadrive|sega|mayflash/.test(id)) return 'retro';
  if (gp.buttons && gp.buttons.length <= 4) return 'retro';
  if (gp.mapping !== 'standard' || /2\.4g|wireless|shanwan|dragonrise|twin usb|usb gamepad|generic|pc gamepad|joystick/.test(id)) {
    return 'generic24';
  }
  return 'xbox';
}

export function formatGamepadBind(bind, profileId = 'xbox', en = false) {
  if (typeof bind === 'number') {
    const prof = GAMEPAD_PROFILES[profileId] || GAMEPAD_PROFILES.xbox;
    const labels = prof.labels || GAMEPAD_PROFILES.xbox.labels;
    if (bind >= 0 && bind < labels.length) return labels[bind];
    return `B${bind + 1}`;
  }
  if (typeof bind === 'string') {
    if (bind === 'hat:U') return 'D-Pad ↑';
    if (bind === 'hat:D') return 'D-Pad ↓';
    if (bind === 'hat:L') return 'D-Pad ←';
    if (bind === 'hat:R') return 'D-Pad →';
    if (bind.startsWith('axis:')) {
      const [, idxStr, sign] = bind.split(':');
      const idx = parseInt(idxStr, 10);
      if (idx === 0) return sign === '-' ? (en ? 'Stick ←' : 'Analóg. ←') : (en ? 'Stick →' : 'Analóg. →');
      if (idx === 1) return sign === '-' ? (en ? 'Stick ↑' : 'Analóg. ↑') : (en ? 'Stick ↓' : 'Analóg. ↓');
      return `${en ? 'Axis' : 'Eixo'} ${idx + 1} ${sign}`;
    }
  }
  return String(bind);
}

/**
 * Captura qualquer nova entrada (botão 0..31, POV Hat ou eixo analógico) em qualquer controle conectado
 * para a tela de remapeamento em Opções.
 */
export function scanAnyNewGamepadBind(prevMap) {
  const list = getConnectedGamepads();
  let captured = null;
  for (const gp of list) {
    ensureNeutralAxes(gp);
    const rest = _neutralAxes.get(gp.index) || [];

    // 1. Botões (0..31)
    if (gp.buttons) {
      for (let i = 0; i < gp.buttons.length; i++) {
        const key = `g${gp.index}_b${i}`;
        const down = isRawButtonPressed(gp, i);
        if (down && !prevMap[key] && captured === null) {
          captured = { bind: i, gp };
        }
        prevMap[key] = down;
      }
    }

    // 2. DirectInput POV Hat
    const hat = readHatSwitch(gp);
    for (const d of ['U', 'D', 'L', 'R']) {
      const key = `g${gp.index}_h${d}`;
      const down = !!hat[d];
      if (down && !prevMap[key] && captured === null) {
        captured = { bind: `hat:${d}`, gp };
      }
      prevMap[key] = down;
    }

    // 3. Eixos analógicos (0..7)
    if (gp.axes) {
      const maxA = Math.min(gp.axes.length, 8);
      for (let i = 0; i < maxA; i++) {
        const cur = Number(gp.axes[i]) || 0;
        if (Math.abs(cur) > 1.2) continue;
        const delta = cur - (rest[i] || 0);
        const posKey = `g${gp.index}_a${i}_p`;
        const negKey = `g${gp.index}_a${i}_n`;
        const posDown = delta > 0.65;
        const negDown = delta < -0.65;
        if (posDown && !prevMap[posKey] && captured === null) captured = { bind: `axis:${i}:+`, gp };
        if (negDown && !prevMap[negKey] && captured === null) captured = { bind: `axis:${i}:-`, gp };
        prevMap[posKey] = posDown;
        prevMap[negKey] = negDown;
      }
    }
  }
  return captured;
}

/**
 * Gera resumo ao vivo dos inputs pressionados no controle ativo para o testador da tela de Opções.
 */
export function describeLiveGamepadState(gp, profileId = 'xbox', dz = 0.4, en = false) {
  if (!gp) return '';
  const active = [];
  const dirs = readPadDirections(gp, dz);
  if (dirs.U) active.push('↑');
  if (dirs.DN) active.push('↓');
  if (dirs.L) active.push('←');
  if (dirs.R) active.push('→');
  if (gp.buttons) {
    for (let i = 0; i < gp.buttons.length; i++) {
      if (isRawButtonPressed(gp, i)) {
        active.push(formatGamepadBind(i, profileId, en));
      }
    }
  }
  return active.length ? active.join(' + ') : (en ? 'Idle (press any button or stick)' : 'Em repouso (aperte um botão ou mova o direcional)');
}
