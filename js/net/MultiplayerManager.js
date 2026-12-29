/**
 * MultiplayerManager — Motor Híbrido 2 Jogadores (Local, Tela Dividida, LAN Offline e Online P2P).
 *
 * Recursos suportados:
 *  - Modos: 'single' | 'local' (Mesmo PC) | 'lan' (Rede Cabo/Wi-Fi/Hotspot) | 'online' (WebRTC P2P)
 *  - Câmera: 'shared' (Mesma Tela) | 'split_h' (Dividida Horizontal) | 'split_v' (Dividida Vertical)
 *  - Entradas do P2:
 *      * 'kb_split' : Zonas isoladas (P1: WASD+F/G/H/R | P2: Setas+NumPad/IJKL — 2 teclados USB/PS2 plugados sem conflito!)
 *      * 'webhid'   : Detecção nativa de 2 teclados USB físicos via WebHID API (Chrome/Edge)
 *      * 'gamepad'  : 2 Gamepads USB/Bluetooth (ou 1 Teclado + 1 Gamepad)
 *      * 'phone_qr' : Celular como controle sem fio via QR Code -> controller.html (WebSocket LAN ou WebRTC P2P)
 *  - Rede:
 *      * Detecta automaticamente o Servidor LAN local (/api/info) para gerar QR Code com o IP Wi-Fi/Cabo real
 *      * WebRTC DataChannel P2P com suporte a sala online ou pareamento manual SDP offline (sem servidor)
 *      * Sincronização de controles (60Hz bitmask) e telemetria/vibração para controller.html e cliente 2ª tela
 */

import { G } from '../core/GameState.js';
import { readPadDirections, isActionPressed, isRawButtonPressed } from '../core/GamepadAdapter.js';
import { CFG } from '../core/ConfigManager.js';
import {
  getOnlineClientId,
  startOnlineMatchmaking,
  cancelOnlineMatchmaking,
  joinOnlineRaidRoom,
  updateOnlineRoomPresence,
  broadcastOnlineRoom,
  leaveOnlineRaidRoom,
  joinPhoneControllerChannel,
  sendPhoneControllerMessage,
  leavePhoneControllerChannel,
  isPhoneControllerChannelOpen,
} from './SupabaseOnline.js';

// Bitmask compacto para transporte de controles (1 byte/uint16 a 60Hz)
export const INPUT_BITS = Object.freeze({
  L: 1 << 0,
  R: 1 << 1,
  U: 1 << 2,
  DN: 1 << 3,
  J: 1 << 4,
  S: 1 << 5,
  D: 1 << 6,
  LANE: 1 << 7,
  PAUSE: 1 << 8,
});

export function packInputs(K) {
  let mask = 0;
  if (K.L) mask |= INPUT_BITS.L;
  if (K.R) mask |= INPUT_BITS.R;
  if (K.U) mask |= INPUT_BITS.U;
  if (K.DN) mask |= INPUT_BITS.DN;
  if (K.J) mask |= INPUT_BITS.J;
  if (K.S) mask |= INPUT_BITS.S;
  if (K.D) mask |= INPUT_BITS.D;
  if (K.LANE) mask |= INPUT_BITS.LANE;
  return mask;
}

export function unpackInputs(mask, out = {}) {
  out.L = (mask & INPUT_BITS.L) ? 1 : 0;
  out.R = (mask & INPUT_BITS.R) ? 1 : 0;
  out.U = (mask & INPUT_BITS.U) ? 1 : 0;
  out.DN = (mask & INPUT_BITS.DN) ? 1 : 0;
  out.J = (mask & INPUT_BITS.J) ? 1 : 0;
  out.S = (mask & INPUT_BITS.S) ? 1 : 0;
  out.D = (mask & INPUT_BITS.D) ? 1 : 0;
  out.LANE = (mask & INPUT_BITS.LANE) ? 1 : 0;
  return out;
}

// Zonas isoladas para 2 teclados USB/PS2 plugados no mesmo PC (ou teclado compartilhado)
const P1_SPLIT_MAP = {
  KeyA: 'L', KeyD: 'R', KeyW: 'U', KeyS: 'DN',
  KeyF: 'J', Space: 'J',
  KeyG: 'S', KeyX: 'S',
  KeyH: 'D', ShiftLeft: 'D',
  KeyR: 'LANE', KeyQ: 'LANE',
};

const P2_SPLIT_MAP = {
  ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'DN',
  Numpad0: 'J', Numpad1: 'J', KeyK: 'J', Slash: 'J',
  Numpad2: 'S', Numpad5: 'S', KeyL: 'S', Period: 'S',
  Numpad3: 'D', ShiftRight: 'D', Semicolon: 'D', Comma: 'D',
  NumpadEnter: 'LANE', ControlRight: 'LANE', KeyI: 'LANE', NumpadAdd: 'LANE',
};

// Mapeamento HID Usage ID (Boot Keyboard Page 0x07) para reconhecimento físico de 2 teclados USB via WebHID
const HID_USAGE_ACTION = {
  0x04: 'L',    // A
  0x07: 'R',    // D
  0x1a: 'U',    // W
  0x16: 'DN',   // S
  0x50: 'L',    // ArrowLeft
  0x4f: 'R',    // ArrowRight
  0x52: 'U',    // ArrowUp
  0x51: 'DN',   // ArrowDown
  0x1d: 'J',    // Z
  0x2c: 'J',    // Space
  0x09: 'J',    // F
  0x1b: 'S',    // X
  0x0a: 'S',    // G
  0x06: 'D',    // C
  0x0b: 'D',    // H
  0x15: 'LANE', // R
  0x19: 'LANE', // V
  0x62: 'J',    // Numpad 0
  0x59: 'J',    // Numpad 1
  0x5a: 'S',    // Numpad 2
  0x5b: 'D',    // Numpad 3
};

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[(Math.random() * chars.length) | 0];
  return 'RX-' + out;
}

export const MP = {
  active: false,
  mode: 'single',      // 'single' | 'local' | 'lan' | 'online'
  viewMode: 'split_h', // 'shared' | 'split_h' | 'split_v'
  p1Input: 'default',  // 'default' | 'webhid' | 'phone_qr'
  p2Input: 'kb_split', // 'kb_split' | 'webhid' | 'gamepad' | 'phone_qr'
  role: 'host',        // 'host' | 'guest'
  roomCode: generateRoomCode(),
  p1Char: 'aix',
  p2Char: 'aiz',
  p1Name: 'PLAYER1',
  p2Name: 'PLAYER2',
  onlineDiff: 'any',          // 'any' | 'e' | 'n' | 'h' | 'x'
  onlineTransport: 'idle',    // 'idle' | 'webrtc' | 'realtime'
  onlineRoomOpen: false,
  matchmakingState: 'idle',   // 'idle' | 'searching' | 'matched'
  pendingAutoJoinCode: '',

  // Estado de rede / servidor LAN
  lanDetected: false,
  lanIp: '',
  lanPort: 8080,
  wsUrl: '',
  wsState: 'idle',     // 'idle' | 'connecting' | 'connected' | 'error'
  peerConnected: false,
  peerType: '',        // 'phone' | 'browser'
  phoneP1Connected: false,
  phoneP2Connected: false,
  phoneChannelOpen: false,
  phoneTransport: 'idle', // 'idle' | 'supabase' | 'lan'
  pingMs: 0,
  statusText: '',

  // WebHID (2 teclados físicos USB separados)
  hidSupported: typeof navigator !== 'undefined' && !!navigator.hid,
  hidP1Device: null,
  hidP2Device: null,
  hidP1Name: '',
  hidP2Name: '',
  hidK1: {},
  hidK2: {},

  // Entradas separadas vindas da rede / celular / teclado 2 / gamepad 2
  kbP1: {},
  kbP2: {},
  gpP2: {},
  remoteP1: {},
  remoteP1Latch: {},
  remoteP2: {},
  remoteState: null,

  // WebRTC P2P manual/online
  rtcState: 'idle',
  rtcOfferCode: '',
  rtcAnswerCode: '',
};

let _ws = null;
let _pc = null;
let _dc = null;
let _lastPingSent = 0;
let _pingTimer = null;
let _telemetryTick = 0;
let _stateSyncTick = 0;
let _onRemotePause = null;
let _onRemoteRaidStart = null;
let _onOnlineUpdate = null;
let _rtcHandshakeStarted = false;
let _onlinePingTimer = null;

export function setMultiplayerCallbacks({ onRemotePause, onRemoteRaidStart, onOnlineUpdate } = {}) {
  if (typeof onRemotePause === 'function') _onRemotePause = onRemotePause;
  if (typeof onRemoteRaidStart === 'function') _onRemoteRaidStart = onRemoteRaidStart;
  if (typeof onOnlineUpdate === 'function') _onOnlineUpdate = onOnlineUpdate;
}

function notifyOnlineUpdate() {
  if (_onOnlineUpdate) {
    try { _onOnlineUpdate(); } catch {}
  }
}

export function isMultiplayerActive() {
  return !!(MP.active && MP.mode !== 'single');
}

export function isSplitScreenActive() {
  return isMultiplayerActive() && MP.mode === 'local' && (MP.viewMode === 'split_h' || MP.viewMode === 'split_v');
}

export function syncGameStateMP() {
  G.mp = MP;
}

/**
 * Tenta detectar o Servidor LAN local (/api/info) para preencher IP Wi-Fi/Cabo real no QR Code.
 */
export async function probeLanServer() {
  syncGameStateMP();
  try {
    if (typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:')) {
      const res = await fetch('/api/info', { cache: 'no-store' });
      if (res.ok) {
        const info = await res.json();
        MP.lanDetected = true;
        MP.lanIp = info.lanIp || location.hostname;
        MP.lanPort = info.port || Number(location.port) || 8080;
        const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        MP.wsUrl = info.wsUrl || `${wsProto}//${MP.lanIp}:${MP.lanPort}/ws`;
        MP.statusText = `LAN ATIVA (${MP.lanIp}:${MP.lanPort})`;
        return info;
      }
    }
  } catch {}
  MP.lanDetected = false;
  return null;
}

const PUBLIC_PAGES_BASE = 'https://ardalto.github.io/aix-vs-redscar/';

/**
 * Monta a URL completa do Controle Mobile (controller.html) para o QR Code.
 * - Se o servidor LAN offline estiver ativo, gera link LAN direto (sem internet).
 * - Se aberto em localhost/file:// sem servidor LAN, aponta para o controller.html público
 *   conectado à MESMA sala no Supabase Realtime (assim o celular consegue abrir ao escanear o QR!).
 * - Se aberto no GitHub Pages ou IP da rede local, usa a própria origem com transporte online Supabase.
 */
export function getControllerQRUrl(slot = 2) {
  if (MP.lanDetected && MP.lanIp) {
    const cleanBase = `http://${MP.lanIp}:${MP.lanPort}/`;
    const params = new URLSearchParams({
      room: MP.roomCode,
      slot: String(slot),
      transport: 'lan',
    });
    if (MP.wsUrl) params.set('ws', MP.wsUrl);
    return `${cleanBase}controller.html?${params.toString()}`;
  }

  let cleanBase = PUBLIC_PAGES_BASE;
  try {
    if (typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:')) {
      const host = location.hostname || '';
      const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      if (!isLoopback) {
        const pathBase = location.pathname ? location.pathname.replace(/[^/]*$/, '') : '/';
        cleanBase = location.origin + (pathBase.endsWith('/') ? pathBase : pathBase + '/');
      }
    }
  } catch {}

  const params = new URLSearchParams({
    room: MP.roomCode,
    slot: String(slot),
    transport: 'online',
  });
  return `${cleanBase}controller.html?${params.toString()}`;
}

/**
 * URL local na mesma origem para testes rápidos do controle em uma 2ª aba do mesmo navegador.
 */
export function getLocalControllerTestUrl(slot = 1) {
  try {
    if (typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:')) {
      const pathBase = location.pathname ? location.pathname.replace(/[^/]*$/, '') : '/';
      const cleanBase = location.origin + (pathBase.endsWith('/') ? pathBase : pathBase + '/');
      const params = new URLSearchParams({
        room: MP.roomCode,
        slot: String(slot),
        transport: MP.lanDetected ? 'lan' : 'online',
      });
      if (MP.lanDetected && MP.wsUrl) params.set('ws', MP.wsUrl);
      return `${cleanBase}controller.html?${params.toString()}`;
    }
  } catch {}
  return getControllerQRUrl(slot);
}

/**
 * Abre o canal de Controle Mobile Sem Fio via Supabase Realtime (funciona no GitHub Pages,
 * localhost, Wi-Fi e 4G/5G sem precisar de .bat) e, se houver servidor LAN local, também conecta nele.
 */
export async function connectPhoneController() {
  syncGameStateMP();
  if (!MP.roomCode) MP.roomCode = generateRoomCode();
  MP.statusText = `Abrindo sala ${MP.roomCode} para Controle Mobile...`;
  notifyOnlineUpdate();

  if (MP.lanDetected && MP.wsUrl) {
    connectSignaling(MP.wsUrl, { keepPhone: true });
  }

  const ok = await joinPhoneControllerChannel({
    roomCode: MP.roomCode,
    role: 'host',
    slot: 0,
    onJoined: () => {
      MP.phoneChannelOpen = true;
      MP.phoneTransport = MP.lanDetected ? 'lan' : 'supabase';
      MP.statusText = `QR Code pronto (${MP.roomCode})! Escaneie com o celular para parear.`;
      notifyOnlineUpdate();
    },
    onError: () => {
      MP.phoneChannelOpen = false;
      MP.statusText = 'Não foi possível conectar ao canal online do controle. Verifique a internet.';
      notifyOnlineUpdate();
    },
    onPresence: (presenceMap) => {
      let hasP1 = false;
      let hasP2 = false;
      for (const meta of presenceMap.values()) {
        if (meta && meta.role === 'phone') {
          if (Number(meta.slot) === 1) hasP1 = true;
          else hasP2 = true;
        }
      }
      const prev1 = MP.phoneP1Connected;
      const prev2 = MP.phoneP2Connected;
      MP.phoneP1Connected = hasP1;
      MP.phoneP2Connected = hasP2;
      if (!hasP1) MP.remoteP1 = {};
      if (!hasP2) MP.remoteP2 = {};

      if (hasP1 || hasP2) {
        MP.peerType = 'phone';
        if (MP.mode !== 'online') MP.peerConnected = true;
        const slots = [hasP1 ? 'P1' : '', hasP2 ? 'P2' : ''].filter(Boolean).join(' + ');
        MP.statusText = `Celular ${slots} conectado via Supabase! (${MP.roomCode})`;
        if ((hasP1 && !prev1) || (hasP2 && !prev2)) {
          sendControllerTelemetry(true);
        }
      } else {
        if (MP.peerType === 'phone' && MP.mode !== 'online') {
          MP.peerConnected = false;
          MP.peerType = '';
        }
        if (prev1 || prev2) {
          MP.statusText = `Celular desconectado — escaneie novamente (${MP.roomCode})`;
        }
      }
      notifyOnlineUpdate();
    },
    onMessage: (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ping') {
        sendPhoneControllerMessage({ type: 'pong', t: msg.t || 0, slot: msg.slot || 1 });
        return;
      }
      if (msg.type === 'input') {
        const slot = msg.slot === 1 ? 1 : 2;
        if (slot === 1 && !MP.phoneP1Connected) {
          MP.phoneP1Connected = true;
          MP.peerType = 'phone';
          if (MP.mode !== 'online') MP.peerConnected = true;
          notifyOnlineUpdate();
        } else if (slot === 2 && !MP.phoneP2Connected) {
          MP.phoneP2Connected = true;
          MP.peerType = 'phone';
          if (MP.mode !== 'online') MP.peerConnected = true;
          notifyOnlineUpdate();
        }
        handleNetworkMessage(msg);
      }
    },
  });

  if (!ok) {
    MP.phoneChannelOpen = false;
    MP.statusText = MP.lanDetected
      ? `LAN pronta (${MP.roomCode}) — escaneie o QR Code no mesmo Wi-Fi.`
      : 'Sem conexão com o Supabase para o Controle Mobile.';
    notifyOnlineUpdate();
  }
  return ok;
}

export function disconnectPhoneController() {
  leavePhoneControllerChannel();
  MP.phoneChannelOpen = false;
  MP.phoneTransport = 'idle';
  MP.phoneP1Connected = false;
  MP.phoneP2Connected = false;
  MP.remoteP1 = {};
  MP.remoteP2 = {};
  if (MP.peerType === 'phone' && MP.mode !== 'online') {
    MP.peerConnected = false;
    MP.peerType = '';
  }
}

/**
 * Monta o link direto de convite para Raid Online (?raid=RX-XXXX).
 */
export function getOnlineInviteUrl(code = MP.roomCode) {
  const cleanCode = String(code || MP.roomCode || '').toUpperCase();
  const baseOrigin = typeof location !== 'undefined' && location.origin && location.origin !== 'null'
    ? location.origin
    : 'https://ardalto.github.io';
  const path = typeof location !== 'undefined' && location.pathname
    ? location.pathname
    : '/aix-vs-redscar/';
  return `${baseOrigin}${path}?raid=${encodeURIComponent(cleanCode)}`;
}

/**
 * Monta a URL de convite para 2º dispositivo (outro PC ou celular jogando na própria tela).
 */
export function getGuestJoinUrl() {
  if (MP.mode === 'online') return getOnlineInviteUrl(MP.roomCode);
  const baseOrigin = MP.lanDetected && MP.lanIp
    ? `http://${MP.lanIp}:${MP.lanPort}`
    : (typeof location !== 'undefined' && location.origin && location.origin !== 'null'
      ? location.origin
      : 'http://192.168.0.100:8080');
  const path = typeof location !== 'undefined' && location.pathname && location.pathname !== '/'
    ? location.pathname
    : '/index.html';
  const params = new URLSearchParams({
    join: MP.roomCode,
    mode: MP.mode === 'online' ? 'online' : 'lan',
  });
  if (MP.wsUrl) params.set('ws', MP.wsUrl);
  return `${baseOrigin}${path}?${params.toString()}`;
}

/**
 * Conecta ao servidor WebSocket (LAN local ou relay Online configurado) para parear celular ou 2º PC.
 */
export function connectSignaling(customWsUrl, { keepPhone = false } = {}) {
  disconnectSignaling({ keepPhone });
  const targetWs = customWsUrl || MP.wsUrl || (
    typeof location !== 'undefined' && location.protocol.startsWith('http')
      ? `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`
      : ''
  );
  if (!targetWs) {
    MP.wsState = 'error';
    MP.statusText = 'Execute INICIAR_SERVIDOR_LAN.bat ou informe um servidor WS/WebRTC';
    return false;
  }
  MP.wsUrl = targetWs;
  MP.wsState = 'connecting';
  MP.statusText = 'Conectando sala ' + MP.roomCode + '...';

  try {
    _ws = new WebSocket(targetWs);
  } catch (err) {
    MP.wsState = 'error';
    MP.statusText = 'Falha ao abrir WebSocket';
    return false;
  }

  _ws.onopen = () => {
    MP.wsState = 'connected';
    MP.statusText = MP.role === 'host'
      ? `Sala ${MP.roomCode} aberta — aguardando P2/Celular`
      : `Conectado à sala ${MP.roomCode}`;
    sendWs({
      type: 'join',
      room: MP.roomCode,
      role: MP.role,
      clientType: 'game',
      slot: MP.role === 'host' ? 1 : 2,
    });
    if (_pingTimer) clearInterval(_pingTimer);
    _pingTimer = setInterval(() => {
      if (_ws && _ws.readyState === 1) {
        _lastPingSent = performance.now();
        sendWs({ type: 'ping', t: _lastPingSent });
      }
    }, 2000);
  };

  _ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handleNetworkMessage(msg);
  };

  _ws.onerror = () => {
    MP.wsState = 'error';
    MP.statusText = 'Servidor LAN offline — inicie INICIAR_SERVIDOR_LAN.bat';
  };

  _ws.onclose = () => {
    if (MP.wsState === 'connected') {
      MP.wsState = 'idle';
      MP.peerConnected = false;
      MP.statusText = 'Desconectado da sala';
    }
    if (_pingTimer) { clearInterval(_pingTimer); _pingTimer = null; }
  };
  return true;
}

export function disconnectSignaling({ keepPhone = false } = {}) {
  if (_pingTimer) { clearInterval(_pingTimer); _pingTimer = null; }
  if (_onlinePingTimer) { clearInterval(_onlinePingTimer); _onlinePingTimer = null; }
  cancelOnlineMatchmaking();
  leaveOnlineRaidRoom();
  if (!keepPhone) {
    leavePhoneControllerChannel();
    MP.phoneChannelOpen = false;
    MP.phoneTransport = 'idle';
    MP.phoneP1Connected = false;
    MP.phoneP2Connected = false;
    MP.remoteP1 = {};
  }
  _rtcHandshakeStarted = false;
  if (_ws) {
    try { _ws.close(); } catch {}
    _ws = null;
  }
  if (_dc) {
    try { _dc.close(); } catch {}
    _dc = null;
  }
  if (_pc) {
    try { _pc.close(); } catch {}
    _pc = null;
  }
  MP.wsState = 'idle';
  MP.rtcState = 'idle';
  MP.onlineTransport = 'idle';
  MP.onlineRoomOpen = false;
  MP.matchmakingState = 'idle';
  MP.peerConnected = keepPhone ? (MP.phoneP1Connected || MP.phoneP2Connected) : false;
  MP.peerType = keepPhone && (MP.phoneP1Connected || MP.phoneP2Connected) ? 'phone' : '';
  if (!keepPhone) MP.remoteP2 = {};
  MP.remoteState = null;
}

function sendWs(payload) {
  if (_ws && _ws.readyState === 1) {
    try { _ws.send(JSON.stringify(payload)); } catch {}
  }
}

function sendPeerData(payload) {
  const txt = JSON.stringify(payload);
  if (_dc && _dc.readyState === 'open') {
    try { _dc.send(txt); return true; } catch {}
  }
  if (MP.mode === 'online' && MP.onlineRoomOpen) {
    return broadcastOnlineRoom('relay', { data: payload });
  }
  if (_ws && _ws.readyState === 1) {
    try { _ws.send(txt); return true; } catch {}
  }
  return false;
}

function handleNetworkMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'pong') {
    if (_lastPingSent > 0) MP.pingMs = Math.max(1, Math.round(performance.now() - _lastPingSent));
    return;
  }
  if (msg.type === 'peer_joined') {
    const slot = msg.slot === 1 ? 1 : 2;
    MP.peerConnected = true;
    MP.peerType = msg.clientType || 'phone';
    if (MP.peerType === 'phone') {
      if (slot === 1) MP.phoneP1Connected = true;
      else MP.phoneP2Connected = true;
    }
    MP.statusText = MP.peerType === 'phone'
      ? `Celular P${slot} conectado! (${MP.roomCode})`
      : `Jogador 2 conectado em rede! (${MP.roomCode})`;
    sendControllerTelemetry(true);
    return;
  }
  if (msg.type === 'peer_left') {
    const slot = msg.slot === 1 ? 1 : 2;
    if (slot === 1) {
      MP.phoneP1Connected = false;
      MP.remoteP1 = {};
    } else {
      MP.phoneP2Connected = false;
      MP.remoteP2 = {};
    }
    MP.peerConnected = MP.phoneP1Connected || MP.phoneP2Connected;
    if (!MP.peerConnected) MP.peerType = '';
    MP.statusText = `P${slot} desconectou — aguardando reconexão (${MP.roomCode})`;
    return;
  }
  if (msg.type === 'input') {
    const slot = msg.slot === 1 ? 1 : 2;
    const mask = msg.mask | 0;
    const target = slot === 1 ? MP.remoteP1 : MP.remoteP2;
    const prev = slot === 1 ? { ...MP.remoteP1 } : null;
    unpackInputs(mask, target);
    if (slot === 1 && prev) {
      for (const k of ['L', 'R', 'U', 'DN', 'J', 'S', 'D', 'LANE']) {
        if (target[k] && !prev[k]) MP.remoteP1Latch[k] = 1;
      }
    }
    if ((mask & INPUT_BITS.PAUSE) && _onRemotePause) {
      _onRemotePause();
    }
    return;
  }
  if (msg.type === 'state' && MP.role === 'guest') {
    MP.remoteState = msg.s;
    return;
  }
  if (msg.type === 'rtc_signal') {
    handleRtcSignal(msg);
  }
}

/**
 * WebRTC P2P (Online / Sem Servidor): cria oferta SDP compacta (Base64) para pareamento P2P direto.
 */
export async function createWebRTCOffer() {
  try {
    if (_pc) _pc.close();
    _pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    _dc = _pc.createDataChannel('aix-rush-2p', { ordered: false, maxRetransmits: 0 });
    bindDataChannel(_dc);
    MP.rtcState = 'gathering';
    MP.statusText = 'Gerando código WebRTC P2P...';

    const offer = await _pc.createOffer();
    await _pc.setLocalDescription(offer);
    await waitIceGathering(_pc, 1800);

    const compact = btoa(unescape(encodeURIComponent(JSON.stringify(_pc.localDescription))));
    MP.rtcOfferCode = compact;
    MP.rtcState = 'offer_ready';
    MP.statusText = 'Código P2P pronto! Envie para o Jogador 2';
    return compact;
  } catch (e) {
    MP.rtcState = 'error';
    MP.statusText = 'WebRTC indisponível neste navegador';
    return '';
  }
}

export async function acceptWebRTCAnswer(base64Answer) {
  if (!_pc || !base64Answer) return false;
  try {
    const desc = JSON.parse(decodeURIComponent(escape(atob(base64Answer.trim()))));
    await _pc.setRemoteDescription(desc);
    MP.rtcState = 'connecting';
    MP.statusText = 'Conectando P2P...';
    return true;
  } catch {
    MP.statusText = 'Código de resposta P2P inválido';
    return false;
  }
}

export async function joinWebRTCOffer(base64Offer) {
  try {
    if (_pc) _pc.close();
    _pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    _pc.ondatachannel = (ev) => {
      _dc = ev.channel;
      bindDataChannel(_dc);
    };
    const offer = JSON.parse(decodeURIComponent(escape(atob(base64Offer.trim()))));
    await _pc.setRemoteDescription(offer);
    const answer = await _pc.createAnswer();
    await _pc.setLocalDescription(answer);
    await waitIceGathering(_pc, 1800);
    const compact = btoa(unescape(encodeURIComponent(JSON.stringify(_pc.localDescription))));
    MP.rtcAnswerCode = compact;
    MP.rtcState = 'answer_ready';
    MP.statusText = 'Resposta P2P gerada! Envie de volta ao Host';
    return compact;
  } catch {
    MP.rtcState = 'error';
    MP.statusText = 'Código de sala P2P inválido';
    return '';
  }
}

function handleRtcSignal(msg) {
  if (!_pc) return;
  if (msg.sdp) {
    _pc.setRemoteDescription(msg.sdp).catch(() => {});
  } else if (msg.candidate) {
    _pc.addIceCandidate(msg.candidate).catch(() => {});
  }
}

function bindDataChannel(dc) {
  dc.onopen = () => {
    MP.rtcState = 'connected';
    MP.onlineTransport = 'webrtc';
    MP.peerConnected = true;
    MP.peerType = 'browser';
    MP.statusText = `WebRTC P2P Conectado! (${MP.roomCode})`;
    notifyOnlineUpdate();
  };
  dc.onmessage = (ev) => {
    try { handleNetworkMessage(JSON.parse(ev.data)); } catch {}
  };
  dc.onclose = () => {
    MP.rtcState = 'idle';
    if (MP.mode === 'online' && MP.onlineRoomOpen) {
      MP.onlineTransport = 'realtime';
      MP.statusText = `P2P fechado — usando Supabase Realtime (${MP.roomCode})`;
    } else {
      MP.peerConnected = false;
      MP.statusText = 'Conexão P2P encerrada';
    }
    notifyOnlineUpdate();
  };
}

// ===================== SUPABASE ONLINE + WEBRTC P2P AUTOMÁTICO =====================

function _setupAutoPeerConnection(isHost) {
  try {
    if (_pc) { try { _pc.close(); } catch {} _pc = null; }
    if (_dc) { try { _dc.close(); } catch {} _dc = null; }
    _pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });
    _pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        broadcastOnlineRoom('rtc_ice', { candidate: ev.candidate.toJSON() });
      }
    };
    if (isHost) {
      _dc = _pc.createDataChannel('aix-rush-2p', { ordered: false, maxRetransmits: 0 });
      bindDataChannel(_dc);
    } else {
      _pc.ondatachannel = (ev) => {
        _dc = ev.channel;
        bindDataChannel(_dc);
      };
    }
    MP.rtcState = 'connecting';
    return _pc;
  } catch {
    MP.rtcState = 'error';
    return null;
  }
}

async function _initiateAutoWebRTCOffer() {
  if (_rtcHandshakeStarted || MP.role !== 'host') return;
  _rtcHandshakeStarted = true;
  const pc = _setupAutoPeerConnection(true);
  if (!pc) return;
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    broadcastOnlineRoom('rtc_offer', { sdp: pc.localDescription });
  } catch {
    MP.rtcState = 'error';
  }
}

async function _handleOnlineRoomBroadcast(eventName, payload) {
  if (!payload || payload.from === getOnlineClientId()) return;

  if (eventName === 'rtc_offer' && MP.role === 'guest' && payload.sdp) {
    const pc = _setupAutoPeerConnection(false);
    if (!pc) return;
    try {
      await pc.setRemoteDescription(payload.sdp);
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      broadcastOnlineRoom('rtc_answer', { sdp: pc.localDescription });
    } catch {
      MP.rtcState = 'error';
    }
    return;
  }

  if (eventName === 'rtc_answer' && MP.role === 'host' && _pc && payload.sdp) {
    try { await _pc.setRemoteDescription(payload.sdp); } catch {}
    return;
  }

  if (eventName === 'rtc_ice' && _pc && payload.candidate) {
    try { await _pc.addIceCandidate(payload.candidate); } catch {}
    return;
  }

  if (eventName === 'relay' && payload.data) {
    if (MP.onlineTransport !== 'webrtc') MP.onlineTransport = 'realtime';
    handleNetworkMessage(payload.data);
    return;
  }

  if (eventName === 'ping_rt') {
    broadcastOnlineRoom('pong_rt', { t: payload.t });
    return;
  }

  if (eventName === 'pong_rt' && payload.t) {
    MP.pingMs = Math.max(1, Math.round(performance.now() - payload.t));
    notifyOnlineUpdate();
    return;
  }

  if (eventName === 'raid_start') {
    if (payload.diff && ['e', 'n', 'h', 'x'].includes(payload.diff)) {
      CFG.df = payload.diff;
    }
    if (payload.p1Name) MP.p1Name = payload.p1Name;
    if (payload.p2Name) MP.p2Name = payload.p2Name;
    if (payload.p1Char) MP.p1Char = payload.p1Char;
    if (payload.p2Char) MP.p2Char = payload.p2Char;
    MP.statusText = 'Raid 2P iniciada pelo Host!';
    notifyOnlineUpdate();
    if (_onRemoteRaidStart) _onRemoteRaidStart(payload);
  }
}

async function _enterSupabaseRoom(roomCode, role, { name, char, diff = 'n' } = {}) {
  disconnectSignaling();
  MP.active = true;
  MP.mode = 'online';
  MP.viewMode = 'shared';
  MP.role = role === 'guest' ? 'guest' : 'host';
  MP.roomCode = String(roomCode || generateRoomCode()).toUpperCase();
  const cleanName = String(name || (MP.role === 'host' ? MP.p1Name : MP.p2Name) || 'PLAYER').toUpperCase().slice(0, 12);
  const cleanChar = char === 'aiz' ? 'aiz' : 'aix';
  if (MP.role === 'host') {
    MP.p1Name = cleanName;
    MP.p1Char = cleanChar;
  } else {
    MP.p2Name = cleanName;
    MP.p2Char = cleanChar;
  }
  MP.wsState = 'connecting';
  MP.statusText = MP.role === 'host'
    ? `Criando sala ${MP.roomCode} no Supabase...`
    : `Entrando na sala ${MP.roomCode}...`;
  syncGameStateMP();
  notifyOnlineUpdate();

  const ok = await joinOnlineRaidRoom({
    roomCode: MP.roomCode,
    role: MP.role,
    name: cleanName,
    char: cleanChar,
    diff: diff === 'any' ? 'n' : diff,
    onJoined: () => {
      MP.wsState = 'connected';
      MP.onlineRoomOpen = true;
      MP.onlineTransport = 'realtime';
      MP.statusText = MP.role === 'host'
        ? `Sala ${MP.roomCode} aberta! Compartilhe o link/código com seu colega.`
        : `Na sala ${MP.roomCode} — sincronizando com o Host...`;
      if (_onlinePingTimer) clearInterval(_onlinePingTimer);
      _onlinePingTimer = setInterval(() => {
        if (MP.onlineRoomOpen && MP.peerConnected) {
          if (_dc && _dc.readyState === 'open') {
            _lastPingSent = performance.now();
            sendPeerData({ type: 'ping', t: _lastPingSent });
          } else {
            broadcastOnlineRoom('ping_rt', { t: performance.now() });
          }
        }
      }, 2500);
      notifyOnlineUpdate();
    },
    onError: () => {
      MP.wsState = 'error';
      MP.statusText = 'Falha ao conectar na sala online do Supabase.';
      notifyOnlineUpdate();
    },
    onPeerPresence: (presenceMap) => {
      const myId = getOnlineClientId();
      let partner = null;
      for (const [key, meta] of presenceMap.entries()) {
        if (key !== myId && meta) { partner = meta; break; }
      }
      if (partner) {
        MP.peerConnected = true;
        MP.peerType = 'browser';
        if (MP.role === 'host') {
          MP.p2Name = partner.name || 'PLAYER2';
          MP.p2Char = partner.char === 'aiz' ? 'aiz' : 'aix';
        } else {
          MP.p1Name = partner.name || 'PLAYER1';
          MP.p1Char = partner.char === 'aiz' ? 'aiz' : 'aix';
        }
        if (MP.onlineTransport !== 'webrtc') {
          MP.onlineTransport = 'realtime';
          MP.statusText = `Parceiro ${partner.name} conectado! Negociando WebRTC P2P...`;
        }
        if (MP.role === 'host' && !_rtcHandshakeStarted) {
          _initiateAutoWebRTCOffer();
        }
      } else {
        MP.peerConnected = false;
        MP.peerType = '';
        _rtcHandshakeStarted = false;
        if (_dc) { try { _dc.close(); } catch {} _dc = null; }
        if (_pc) { try { _pc.close(); } catch {} _pc = null; }
        MP.statusText = MP.role === 'host'
          ? `Sala ${MP.roomCode} pronta — aguardando parceiro entrar...`
          : `Aguardando Host na sala ${MP.roomCode}...`;
      }
      notifyOnlineUpdate();
    },
    onBroadcast: (evName, payload) => {
      _handleOnlineRoomBroadcast(evName, payload);
    },
  });

  if (!ok) {
    MP.wsState = 'error';
    MP.statusText = 'Sem conexão com o Supabase. Verifique sua internet.';
    notifyOnlineUpdate();
  }
  return ok;
}

export async function createOnlineRaidRoom({ name, char, diff = 'n' } = {}) {
  const code = generateRoomCode();
  MP.matchmakingState = 'idle';
  return _enterSupabaseRoom(code, 'host', { name, char, diff });
}

export async function joinOnlineRaidByCode(rawCode, { name, char } = {}) {
  const cleaned = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
  if (!cleaned) {
    MP.statusText = 'Digite um código de sala válido (ex.: RX-4829 ou 4829).';
    notifyOnlineUpdate();
    return false;
  }
  const code = cleaned.startsWith('RX-') ? cleaned : `RX-${cleaned.slice(0, 4)}`;
  MP.matchmakingState = 'idle';
  return _enterSupabaseRoom(code, 'guest', { name, char });
}

export async function startRaidMatchmaking({ name, char, diff = 'any' } = {}) {
  disconnectSignaling();
  MP.active = true;
  MP.mode = 'online';
  MP.viewMode = 'shared';
  MP.onlineDiff = diff || 'any';
  MP.matchmakingState = 'searching';
  MP.statusText = 'Procurando companheiro para a Raid 2P...';
  syncGameStateMP();
  notifyOnlineUpdate();

  return startOnlineMatchmaking({
    name,
    char,
    diff: MP.onlineDiff,
    onStatus: (txt) => {
      MP.statusText = txt;
      notifyOnlineUpdate();
    },
    onMatched: async ({ role, roomCode, partnerName, partnerChar, diff: resolvedDiff }) => {
      MP.matchmakingState = 'matched';
      if (resolvedDiff && ['e', 'n', 'h', 'x'].includes(resolvedDiff)) CFG.df = resolvedDiff;
      if (role === 'host') {
        MP.p2Name = partnerName;
        MP.p2Char = partnerChar;
      } else {
        MP.p1Name = partnerName;
        MP.p1Char = partnerChar;
      }
      MP.statusText = `Companheiro encontrado: ${partnerName}! Entrando na sala ${roomCode}...`;
      notifyOnlineUpdate();
      await _enterSupabaseRoom(roomCode, role, { name, char, diff: resolvedDiff || 'n' });
    },
  });
}

export function cancelRaidMatchmaking() {
  cancelOnlineMatchmaking();
  if (MP.matchmakingState === 'searching') {
    MP.matchmakingState = 'idle';
    MP.statusText = 'Busca cancelada.';
    notifyOnlineUpdate();
  }
}

export function syncMyOnlineProfile({ name, char }) {
  if (!MP.onlineRoomOpen) return;
  const cleanName = String(name || 'PLAYER').toUpperCase().slice(0, 12);
  const cleanChar = char === 'aiz' ? 'aiz' : 'aix';
  if (MP.role === 'host') {
    MP.p1Name = cleanName;
    MP.p1Char = cleanChar;
  } else {
    MP.p2Name = cleanName;
    MP.p2Char = cleanChar;
  }
  updateOnlineRoomPresence({
    id: getOnlineClientId(),
    role: MP.role,
    name: cleanName,
    char: cleanChar,
    diff: CFG.df || 'n',
    joinedAt: Date.now(),
  });
}

export function sendOnlineRaidStart() {
  if (MP.mode !== 'online' || !MP.onlineRoomOpen) return false;
  return broadcastOnlineRoom('raid_start', {
    roomCode: MP.roomCode,
    diff: CFG.df || 'n',
    p1Name: MP.p1Name,
    p2Name: MP.p2Name,
    p1Char: MP.p1Char,
    p2Char: MP.p2Char,
  });
}

function waitIceGathering(pc, timeoutMs = 1500) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    };
  });
}

/**
 * Pareamento de 2 Teclados USB físicos via WebHID (Chrome/Edge).
 * Permite distinguir teclado físico #1 (P1) e teclado físico #2 (P2) mesmo usando teclas idênticas!
 */
export async function pairWebHIDKeyboard(slot = 2) {
  if (!MP.hidSupported) {
    MP.statusText = 'WebHID disponível no Chrome/Edge — usando Zonas Isoladas (funciona com 2 teclados USB/PS2!)';
    return false;
  }
  try {
    const devices = await navigator.hid.requestDevice({
      filters: [{ usagePage: 0x01, usage: 0x06 }], // Generic Desktop -> Keyboard
    });
    if (!devices || !devices.length) return false;
    const dev = devices[0];
    if (!dev.opened) await dev.open();
    const targetMap = slot === 1 ? MP.hidK1 : MP.hidK2;
    dev.oninputreport = (ev) => {
      const data = new Uint8Array(ev.data.buffer);
      // Boot keyboard HID report padrão: bytes [2..7] contêm até 6 usage IDs pressionados simultaneamente
      const next = { L: 0, R: 0, U: 0, DN: 0, J: 0, S: 0, D: 0, LANE: 0 };
      const start = data.length >= 8 ? 2 : 0;
      for (let i = start; i < data.length; i++) {
        const act = HID_USAGE_ACTION[data[i]];
        if (act) next[act] = 1;
      }
      // Modificador Left/Right Shift no byte 0 para Dash
      if (data.length >= 8 && (data[0] & 0x22)) next.D = 1;
      Object.assign(targetMap, next);
    };
    if (slot === 1) {
      MP.hidP1Device = dev;
      MP.hidP1Name = dev.productName || 'Teclado USB #1';
    } else {
      MP.hidP2Device = dev;
      MP.hidP2Name = dev.productName || 'Teclado USB #2';
      MP.p2Input = 'webhid';
    }
    MP.statusText = `Teclado USB P${slot} pareado: ${dev.productName || 'USB HID'}`;
    return true;
  } catch {
    MP.statusText = 'Permissão WebHID cancelada — Zonas Isoladas continuam ativas';
    return false;
  }
}

/**
 * Intercepta eventos de teclado para zonas isoladas P1/P2 quando Multiplayer Local está ativo.
 */
export function handleMultiplayerKey(e, isDown) {
  if (!isMultiplayerActive()) return false;
  const v = isDown ? 1 : 0;
  // No modo 2P com teclado dividido (ou 2 teclados USB/PS2), P1 usa zona esquerda e P2 usa zona direita
  if (MP.p2Input === 'kb_split' || MP.p2Input === 'webhid') {
    const p2Act = P2_SPLIT_MAP[e.code];
    if (p2Act) {
      MP.kbP2[p2Act] = v;
      if (isDown) e.preventDefault();
      return true;
    }
    if (MP.p2Input === 'kb_split') {
      const p1Act = P1_SPLIT_MAP[e.code];
      if (p1Act) {
        MP.kbP1[p1Act] = v;
        G.K[p1Act] = v;
        if (isDown) e.preventDefault();
        return true;
      }
    }
  }
  return false;
}

/**
 * Lê o 2º gamepad conectado (ou 1º gamepad quando P1 está no teclado) para P2.
 */
function pollP2Gamepad() {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
  const pads = Array.from(navigator.getGamepads()).filter((g) => g && g.connected);
  // Se há 2+ gamepads, pad[1] controla P2; se há 1 gamepad e P2 está no modo 'gamepad', pad[0] controla P2
  const gp2 = pads.length >= 2 ? pads[1] : (MP.p2Input === 'gamepad' ? pads[0] : null);
  if (!gp2) {
    MP.gpP2.L = MP.gpP2.R = MP.gpP2.U = MP.gpP2.DN = MP.gpP2.J = MP.gpP2.S = MP.gpP2.D = MP.gpP2.LANE = 0;
    return;
  }
  const dirs = readPadDirections(gp2, CFG.gdz, CFG.gp);
  MP.gpP2.L = dirs.L ? 1 : 0;
  MP.gpP2.R = dirs.R ? 1 : 0;
  MP.gpP2.U = dirs.U ? 1 : 0;
  MP.gpP2.DN = dirs.DN ? 1 : 0;
  MP.gpP2.J = (isActionPressed(gp2, CFG.gp.J, CFG.gdz) || isRawButtonPressed(gp2, 0)) ? 1 : 0;
  MP.gpP2.S = (isActionPressed(gp2, CFG.gp.S, CFG.gdz) || isRawButtonPressed(gp2, 2)) ? 1 : 0;
  MP.gpP2.D = (isActionPressed(gp2, CFG.gp.D, CFG.gdz) || isRawButtonPressed(gp2, 1) || isRawButtonPressed(gp2, 5)) ? 1 : 0;
  MP.gpP2.LANE = (isActionPressed(gp2, CFG.gp.LANE, CFG.gdz) || isRawButtonPressed(gp2, 3) || isRawButtonPressed(gp2, 4)) ? 1 : 0;
}

/**
 * Chamado a cada tick (60Hz) no InputManager/GameLoop para consolidar G.K2 (e G.K em WebHID/Phone P1).
 */
let _prevRemoteP1Active = false;

export function pollMultiplayerInputs() {
  syncGameStateMP();
  const phoneP1On = MP.p1Input === 'phone_qr' || MP.phoneP1Connected;

  // Permite usar o telefone como controle P1 também no modo Single Player (1 Jogador)!
  if (!isMultiplayerActive()) {
    if (phoneP1On) {
      const anyOn = !!(MP.remoteP1 && Object.values(MP.remoteP1).some(Boolean));
      if (anyOn || _prevRemoteP1Active) {
        for (const k of ['L', 'R', 'U', 'DN', 'J', 'S', 'D', 'LANE']) {
          G.K[k] = MP.remoteP1[k] ? 1 : 0;
        }
      }
      _prevRemoteP1Active = anyOn;
      if (MP.phoneP1Connected && G.scene === 'play') {
        _telemetryTick++;
        if (_telemetryTick % 12 === 0) sendControllerTelemetry(false);
      }
    }
    return;
  }

  pollP2Gamepad();

  // Mescla entradas de P1 (WebHID P1 ou Celular slot 1 se conectado)
  if (MP.hidP1Device) {
    for (const k of ['L', 'R', 'U', 'DN', 'J', 'S', 'D', 'LANE']) {
      G.K[k] = MP.hidK1[k] ? 1 : 0;
    }
  } else if (phoneP1On) {
    const anyOn = !!(MP.remoteP1 && Object.values(MP.remoteP1).some(Boolean));
    if (anyOn || _prevRemoteP1Active) {
      for (const k of ['L', 'R', 'U', 'DN', 'J', 'S', 'D', 'LANE']) {
        G.K[k] = MP.remoteP1[k] ? 1 : 0;
      }
    }
    _prevRemoteP1Active = anyOn;
  }

  // Consolida entradas de P2 em G.K2
  if (!G.K2) G.K2 = {};
  for (const k of ['L', 'R', 'U', 'DN', 'J', 'S', 'D', 'LANE']) {
    G.K2[k] = (
      (MP.kbP2[k] ? 1 : 0) ||
      (MP.hidK2[k] ? 1 : 0) ||
      (MP.gpP2[k] ? 1 : 0) ||
      (MP.remoteP2[k] ? 1 : 0)
    ) ? 1 : 0;
  }

  // Se este dispositivo é Guest (2º PC/Celular em rede), envia inputs locais ao Host
  if (MP.role === 'guest' && MP.peerConnected) {
    sendPeerData({ type: 'input', room: MP.roomCode, slot: 2, mask: packInputs(G.K) });
  }

  // Se é Host com controle mobile ou guest conectado, envia telemetria/estado periodicamente
  if (MP.role === 'host' && (MP.peerConnected || MP.phoneP1Connected || MP.phoneP2Connected) && G.scene === 'play') {
    _telemetryTick++;
    if (_telemetryTick % 12 === 0) {
      sendControllerTelemetry(false);
    }
    if (MP.peerType === 'browser') {
      _stateSyncTick++;
      if (_stateSyncTick % 2 === 0) broadcastHostSnapshot();
    }
  }
}

function sendPhoneData(payload) {
  let sent = false;
  if (isPhoneControllerChannelOpen()) {
    sent = sendPhoneControllerMessage(payload) || sent;
  }
  if (_ws && _ws.readyState === 1) {
    try { _ws.send(JSON.stringify(payload)); sent = true; } catch {}
  }
  return sent;
}

export function sendControllerTelemetry(force = false) {
  if (!MP.peerConnected && !MP.phoneP1Connected && !MP.phoneP2Connected && !force) return;
  if (MP.phoneP1Connected || MP.p1Input === 'phone_qr') {
    const p1 = G.p;
    const char1 = G.CUR ? G.CUR.id : 'aix';
    sendPhoneData({
      type: 'telemetry',
      room: MP.roomCode,
      slot: 1,
      char: char1,
      hp: p1 ? Math.max(0, Math.round(p1.hp)) : 0,
      maxHp: p1 ? Math.max(1, Math.round(p1.maxHp || 30)) : 30,
      charge: p1 ? Math.round(p1.charge || 0) : 0,
      lane: p1 ? (p1.targetLane | 0) : 0,
      ph: G.ph,
      paused: !!G.paused,
    });
  }
  if (MP.phoneP2Connected || (isMultiplayerActive() && MP.p2Input === 'phone_qr')) {
    const p2 = G.p2;
    const char2 = G.CUR2 ? G.CUR2.id : MP.p2Char;
    sendPhoneData({
      type: 'telemetry',
      room: MP.roomCode,
      slot: 2,
      char: char2,
      hp: p2 ? Math.max(0, Math.round(p2.hp)) : 0,
      maxHp: p2 ? Math.max(1, Math.round(p2.maxHp || 30)) : 30,
      charge: p2 ? Math.round(p2.charge || 0) : 0,
      lane: p2 ? (p2.targetLane | 0) : 0,
      ph: G.ph,
      paused: !!G.paused,
    });
  }
}

export function sendControllerRumble(ms = 120, slot = 2) {
  if (!MP.peerConnected && !MP.phoneP1Connected && !MP.phoneP2Connected) return;
  sendPhoneData({ type: 'rumble', room: MP.roomCode, slot, ms });
}

function broadcastHostSnapshot() {
  if (!G.p || !G.v) return;
  const snap = {
    ph: G.ph,
    T: G.T,
    win: G.win,
    over: G.over,
    p1: { x: Math.round(G.p.x), y: Math.round(G.p.y), f: G.p.f, hp: Math.round(G.p.hp), l: G.p.targetLane | 0, d: G.p.dead | 0 },
    p2: G.p2 ? { x: Math.round(G.p2.x), y: Math.round(G.p2.y), f: G.p2.f, hp: Math.round(G.p2.hp), l: G.p2.targetLane | 0, d: G.p2.dead | 0 } : null,
    v: { x: Math.round(G.v.x), y: Math.round(G.v.y), f: G.v.f, hp: Math.round(G.v.hp), s: G.v.s, l: G.v.targetLane | 0 },
  };
  sendPeerData({ type: 'state', room: MP.roomCode, s: snap });
}

export function applyGuestSnapshotIfAvailable() {
  if (MP.role !== 'guest' || !MP.remoteState) return false;
  const s = MP.remoteState;
  if (G.p && s.p1) {
    G.p.x += (s.p1.x - G.p.x) * 0.45;
    G.p.y += (s.p1.y - G.p.y) * 0.45;
    G.p.f = s.p1.f;
    G.p.hp = s.p1.hp;
    G.p.targetLane = s.p1.l;
    G.p.dead = s.p1.d;
  }
  if (G.p2 && s.p2) {
    G.p2.x += (s.p2.x - G.p2.x) * 0.45;
    G.p2.y += (s.p2.y - G.p2.y) * 0.45;
    G.p2.f = s.p2.f;
    G.p2.hp = s.p2.hp;
    G.p2.targetLane = s.p2.l;
    G.p2.dead = s.p2.d;
  }
  if (G.v && s.v) {
    G.v.x += (s.v.x - G.v.x) * 0.45;
    G.v.y += (s.v.y - G.v.y) * 0.45;
    G.v.f = s.v.f;
    G.v.hp = s.v.hp;
    G.v.s = s.v.s;
    G.v.targetLane = s.v.l;
  }
  return true;
}

export function resetMultiplayerSession(keepPhoneP1 = false) {
  MP.active = false;
  MP.mode = 'single';
  MP.role = 'host';
  MP.kbP1 = {};
  MP.kbP2 = {};
  MP.gpP2 = {};
  if (!keepPhoneP1) {
    MP.p1Input = 'default';
    MP.remoteP1 = {};
  }
  MP.remoteP2 = {};
  MP.remoteState = null;
  G.K2 = {};
  G.PK2 = {};
  G.p2 = null;
  G.sc2 = null;
  syncGameStateMP();
}

export function checkAutoJoinFromURL() {
  try {
    const qs = new URLSearchParams(location.search);
    const raidCode = qs.get('raid');
    if (raidCode) {
      const clean = raidCode.toUpperCase().replace(/[^A-Z0-9-]/g, '');
      MP.pendingAutoJoinCode = clean.startsWith('RX-') ? clean : `RX-${clean.slice(0, 4)}`;
      MP.active = true;
      MP.mode = 'online';
      MP.role = 'guest';
      MP.roomCode = MP.pendingAutoJoinCode;
      MP.viewMode = 'shared';
      syncGameStateMP();
      return true;
    }
    const joinCode = qs.get('join');
    if (joinCode) {
      MP.active = true;
      MP.mode = qs.get('mode') === 'online' ? 'online' : 'lan';
      MP.role = 'guest';
      MP.roomCode = joinCode.toUpperCase();
      MP.viewMode = 'shared';
      const wsParam = qs.get('ws');
      if (wsParam) MP.wsUrl = wsParam;
      if (MP.mode === 'online') {
        MP.pendingAutoJoinCode = MP.roomCode;
      } else {
        connectSignaling(MP.wsUrl);
      }
      syncGameStateMP();
      return true;
    }
  } catch {}
  return false;
}
