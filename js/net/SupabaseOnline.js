/**
 * SupabaseOnline — Cliente leve (zero dependências externas) para:
 *  1) Ranking Online Global (SOLO e DUPLAS) via Supabase PostgREST API
 *  2) Matchmaking (Buscar Companheiro) via Supabase Realtime Presence + Broadcast
 *  3) Salas Privadas Online (Criar Sala / Convidar por Link & Código) + Sinalização automática WebRTC P2P
 *     com fallback transparente via Realtime Broadcast caso NAT/4G bloqueie P2P direto.
 */

import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_ANON_JWT,
  SUPABASE_REALTIME_WS,
  isSupabaseConfigured,
} from './SupabaseConfig.js';

const CLIENT_ID = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function getOnlineClientId() {
  return CLIENT_ID;
}

function sanitizeDbName(raw, fallback = 'PLAYER') {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 12);
  return clean || fallback;
}

function restHeaders(extra = {}) {
  return Object.assign({
    apikey: SUPABASE_PUBLISHABLE_KEY || SUPABASE_ANON_JWT,
    Authorization: 'Bearer ' + (SUPABASE_ANON_JWT || SUPABASE_PUBLISHABLE_KEY),
    'Content-Type': 'application/json',
  }, extra);
}

// ===================== 1. RANK ONLINE GLOBAL (SOLO & DUPLAS) =====================

export async function fetchOnlineSoloLeaderboard(limit = 40) {
  if (!isSupabaseConfigured()) return null;
  try {
    const url = `${SUPABASE_URL}/rest/v1/leaderboard_solo?select=id,player_name,char_id,diff,score,xp,rank,time_sec,no_damage,field_num,created_at&order=score.desc,time_sec.asc&limit=${Math.max(5, limit | 0)}`;
    const res = await fetch(url, { headers: restHeaders(), cache: 'no-store' });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    return rows.map((r) => ({
      id: r.id,
      name: sanitizeDbName(r.player_name, 'PLAYER'),
      char: r.char_id === 'aiz' ? 'aiz' : 'aix',
      diff: ['e', 'n', 'h', 'x'].includes(r.diff) ? r.diff : 'n',
      score: Math.max(1, Number(r.score) | 0),
      xp: Math.max(0, Number(r.xp) | 0),
      rank: r.rank || 'C',
      timeSec: Math.max(3, Number(r.time_sec) | 0),
      noDamage: !!r.no_damage,
      fieldNum: Math.max(1, Number(r.field_num) | 0),
      ts: r.created_at ? Date.parse(r.created_at) : Date.now(),
      online: true,
    }));
  } catch {
    return null;
  }
}

export async function fetchOnlineDuoLeaderboard(limit = 40) {
  if (!isSupabaseConfigured()) return null;
  try {
    const url = `${SUPABASE_URL}/rest/v1/leaderboard_duo?select=id,p1_name,p2_name,p1_char,p2_char,diff,score,rank,time_sec,no_damage,field_num,created_at&order=score.desc,time_sec.asc&limit=${Math.max(5, limit | 0)}`;
    const res = await fetch(url, { headers: restHeaders(), cache: 'no-store' });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    return rows.map((r) => ({
      id: r.id,
      p1Name: sanitizeDbName(r.p1_name, 'PLAYER1'),
      p2Name: sanitizeDbName(r.p2_name, 'PLAYER2'),
      p1Char: r.p1_char === 'aiz' ? 'aiz' : 'aix',
      p2Char: r.p2_char === 'aiz' ? 'aiz' : 'aix',
      diff: ['e', 'n', 'h', 'x'].includes(r.diff) ? r.diff : 'n',
      score: Math.max(1, Number(r.score) | 0),
      rank: r.rank || 'C',
      timeSec: Math.max(3, Number(r.time_sec) | 0),
      noDamage: !!r.no_damage,
      fieldNum: Math.max(1, Number(r.field_num) | 0),
      ts: r.created_at ? Date.parse(r.created_at) : Date.now(),
      online: true,
    }));
  } catch {
    return null;
  }
}

export async function submitOnlineSoloScore(rec) {
  if (!isSupabaseConfigured() || !rec) return false;
  try {
    const payload = {
      player_name: sanitizeDbName(rec.name, 'PLAYER'),
      char_id: rec.char === 'aiz' ? 'aiz' : 'aix',
      diff: ['e', 'n', 'h', 'x'].includes(rec.diff) ? rec.diff : 'n',
      score: Math.max(1, Math.min(500000, Math.round(Number(rec.score) || 1))),
      xp: Math.max(0, Math.min(500000, Math.round(Number(rec.xp) || 0))),
      rank: ['SSS', 'SS', 'S', 'A', 'B', 'C'].includes(rec.rank) ? rec.rank : 'C',
      time_sec: Math.max(3, Math.min(7200, Math.round(Number(rec.timeSec) || 60))),
      no_damage: !!rec.noDamage,
      field_num: Math.max(1, Math.min(999, Math.round(Number(rec.fieldNum) || 1))),
    };
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leaderboard_solo`, {
      method: 'POST',
      headers: restHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function submitOnlineDuoScore(rec) {
  if (!isSupabaseConfigured() || !rec) return false;
  try {
    const payload = {
      p1_name: sanitizeDbName(rec.p1Name, 'PLAYER1'),
      p2_name: sanitizeDbName(rec.p2Name, 'PLAYER2'),
      p1_char: rec.p1Char === 'aiz' ? 'aiz' : 'aix',
      p2_char: rec.p2Char === 'aiz' ? 'aiz' : 'aix',
      diff: ['e', 'n', 'h', 'x'].includes(rec.diff) ? rec.diff : 'n',
      score: Math.max(1, Math.min(1000000, Math.round(Number(rec.score) || 1))),
      rank: ['SSS', 'SS', 'S', 'A', 'B', 'C'].includes(rec.rank) ? rec.rank : 'C',
      time_sec: Math.max(3, Math.min(7200, Math.round(Number(rec.timeSec) || 60))),
      no_damage: !!rec.noDamage,
      field_num: Math.max(1, Math.min(999, Math.round(Number(rec.fieldNum) || 1))),
    };
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leaderboard_duo`, {
      method: 'POST',
      headers: restHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ===================== 2. SUPABASE REALTIME (PHOENIX WS NATIVO) =====================

class SupabaseRealtimeSocket {
  constructor() {
    this.ws = null;
    this.ref = 1;
    this.heartbeatTimer = null;
    this.channels = new Map(); // topic -> { joined, presence: Map, handlers }
    this.connectingPromise = null;
  }

  _nextRef() {
    return String(this.ref++);
  }

  async ensureConnected() {
    if (!isSupabaseConfigured()) return false;
    if (this.ws && this.ws.readyState === 1) return true;
    if (this.connectingPromise) return this.connectingPromise;

    this.connectingPromise = new Promise((resolve) => {
      const apiKey = SUPABASE_ANON_JWT || SUPABASE_PUBLISHABLE_KEY;
      const wsUrl = `${SUPABASE_REALTIME_WS}?apikey=${encodeURIComponent(apiKey)}&vsn=1.0.0`;
      let settled = false;
      const finish = (ok) => {
        if (!settled) {
          settled = true;
          this.connectingPromise = null;
          resolve(ok);
        }
      };

      try {
        this.ws = new WebSocket(wsUrl);
      } catch {
        finish(false);
        return;
      }

      const timeout = setTimeout(() => finish(false), 7000);

      this.ws.onopen = () => {
        clearTimeout(timeout);
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          this._sendRaw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: this._nextRef() });
        }, 25000);
        finish(true);
      };

      this.ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        this._handleMessage(msg);
      };

      this.ws.onerror = () => {
        clearTimeout(timeout);
        finish(false);
      };

      this.ws.onclose = () => {
        clearTimeout(timeout);
        if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
        for (const ch of this.channels.values()) {
          ch.joined = false;
          if (ch.handlers && ch.handlers.onClose) ch.handlers.onClose();
        }
        this.channels.clear();
        this.ws = null;
        finish(false);
      };
    });

    return this.connectingPromise;
  }

  _sendRaw(frame) {
    if (this.ws && this.ws.readyState === 1) {
      try { this.ws.send(JSON.stringify(frame)); return true; } catch {}
    }
    return false;
  }

  async joinChannel(topic, presenceMeta = null, handlers = {}) {
    const ok = await this.ensureConnected();
    if (!ok) return false;
    if (this.channels.has(topic)) {
      this.leaveChannel(topic);
    }
    const ch = {
      topic,
      joined: false,
      presence: new Map(),
      presenceMeta,
      handlers,
      joinRef: this._nextRef(),
    };
    this.channels.set(topic, ch);

    this._sendRaw({
      topic,
      event: 'phx_join',
      payload: {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: CLIENT_ID },
        },
        access_token: SUPABASE_ANON_JWT || SUPABASE_PUBLISHABLE_KEY,
      },
      ref: ch.joinRef,
    });
    return true;
  }

  trackPresence(topic, meta) {
    const ch = this.channels.get(topic);
    if (!ch || !meta) return;
    ch.presenceMeta = meta;
    this._sendRaw({
      topic,
      event: 'presence',
      payload: { type: 'presence', event: 'track', payload: meta },
      ref: this._nextRef(),
    });
  }

  broadcast(topic, eventName, payload) {
    if (!this.channels.has(topic)) return false;
    return this._sendRaw({
      topic,
      event: 'broadcast',
      payload: {
        type: 'broadcast',
        event: eventName,
        payload,
      },
      ref: this._nextRef(),
    });
  }

  leaveChannel(topic) {
    const ch = this.channels.get(topic);
    if (!ch) return;
    this._sendRaw({ topic, event: 'phx_leave', payload: {}, ref: this._nextRef() });
    this.channels.delete(topic);
  }

  disconnectAll() {
    for (const topic of Array.from(this.channels.keys())) {
      this.leaveChannel(topic);
    }
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
  }

  _extractPresenceMap(rawState) {
    const map = new Map();
    if (!rawState || typeof rawState !== 'object') return map;
    for (const key of Object.keys(rawState)) {
      const entry = rawState[key];
      const metas = entry && Array.isArray(entry.metas) ? entry.metas : [];
      if (metas.length > 0) map.set(key, metas[metas.length - 1]);
    }
    return map;
  }

  _handleMessage(msg) {
    const { topic, event, payload } = msg;
    const ch = this.channels.get(topic);
    if (!ch) return;

    if (event === 'phx_reply' && msg.ref === ch.joinRef) {
      if (payload && payload.status === 'ok') {
        ch.joined = true;
        if (ch.presenceMeta) this.trackPresence(topic, ch.presenceMeta);
        if (ch.handlers && ch.handlers.onJoined) ch.handlers.onJoined();
      } else if (ch.handlers && ch.handlers.onError) {
        ch.handlers.onError(payload);
      }
      return;
    }

    if (event === 'presence_state') {
      ch.presence = this._extractPresenceMap(payload);
      if (ch.handlers && ch.handlers.onPresenceSync) ch.handlers.onPresenceSync(ch.presence);
      return;
    }

    if (event === 'presence_diff' && payload) {
      const joins = this._extractPresenceMap(payload.joins);
      const leaves = this._extractPresenceMap(payload.leaves);
      for (const [k, v] of joins.entries()) ch.presence.set(k, v);
      for (const k of leaves.keys()) {
        if (!joins.has(k)) ch.presence.delete(k);
      }
      if (ch.handlers && ch.handlers.onPresenceSync) ch.handlers.onPresenceSync(ch.presence);
      return;
    }

    if (event === 'broadcast' && payload && ch.handlers && ch.handlers.onBroadcast) {
      ch.handlers.onBroadcast(payload.event, payload.payload);
    }
  }
}

export const supabaseRT = new SupabaseRealtimeSocket();

// ===================== 3. MATCHMAKING ONLINE (BUSCAR COMPANHEIRO) =====================

const QUEUE_TOPIC = 'realtime:aix-raid-queue';
let _mmActive = false;
let _mmMatched = false;

function randomRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[(Math.random() * chars.length) | 0];
  return 'RX-' + out;
}

export async function startOnlineMatchmaking({ name, char, diff = 'any', onStatus, onMatched }) {
  cancelOnlineMatchmaking();
  _mmActive = true;
  _mmMatched = false;
  const myJoinedAt = Date.now();
  const cleanName = sanitizeDbName(name, 'PLAYER');
  const myChar = char === 'aiz' ? 'aiz' : 'aix';
  const myDiff = ['e', 'n', 'h', 'x'].includes(diff) ? diff : 'any';

  if (onStatus) onStatus('Conectando à fila online do Supabase...');

  const ok = await supabaseRT.joinChannel(
    QUEUE_TOPIC,
    { id: CLIENT_ID, name: cleanName, char: myChar, diff: myDiff, joinedAt: myJoinedAt },
    {
      onJoined: () => {
        if (onStatus) onStatus('Procurando companheiro para a Raid 2P...');
      },
      onError: () => {
        _mmActive = false;
        if (onStatus) onStatus('Não foi possível acessar a fila online.');
      },
      onPresenceSync: (presenceMap) => {
        if (!_mmActive || _mmMatched) return;
        const others = [];
        for (const [key, meta] of presenceMap.entries()) {
          if (key === CLIENT_ID || !meta) continue;
          const compatible = myDiff === 'any' || meta.diff === 'any' || meta.diff === myDiff;
          if (compatible) others.push({ key, ...meta });
        }
        if (onStatus) {
          const waitingTotal = presenceMap.size;
          onStatus(`Procurando companheiro... (${waitingTotal} na fila online)`);
        }
        if (!others.length) return;

        // Ordena por quem chegou primeiro para eleger Host de forma determinística (sem duplicar sala)
        others.sort((a, b) => (a.joinedAt - b.joinedAt) || a.key.localeCompare(b.key));
        const partner = others[0];
        const iAmHost = myJoinedAt < partner.joinedAt || (myJoinedAt === partner.joinedAt && CLIENT_ID < partner.key);
        if (!iAmHost) return;

        _mmMatched = true;
        const roomCode = randomRoomCode();
        const resolvedDiff = myDiff !== 'any' ? myDiff : (partner.diff !== 'any' ? partner.diff : 'n');
        supabaseRT.broadcast(QUEUE_TOPIC, 'match_found', {
          hostId: CLIENT_ID,
          guestId: partner.key,
          roomCode,
          hostName: cleanName,
          hostChar: myChar,
          guestName: sanitizeDbName(partner.name, 'PLAYER2'),
          guestChar: partner.char === 'aiz' ? 'aiz' : 'aix',
          diff: resolvedDiff,
        });
        cancelOnlineMatchmaking();
        if (onMatched) {
          onMatched({
            role: 'host',
            roomCode,
            partnerName: sanitizeDbName(partner.name, 'PLAYER2'),
            partnerChar: partner.char === 'aiz' ? 'aiz' : 'aix',
            diff: resolvedDiff,
          });
        }
      },
      onBroadcast: (evName, data) => {
        if (!_mmActive || _mmMatched || evName !== 'match_found' || !data) return;
        if (data.guestId !== CLIENT_ID) return;
        _mmMatched = true;
        cancelOnlineMatchmaking();
        if (onMatched) {
          onMatched({
            role: 'guest',
            roomCode: data.roomCode,
            partnerName: sanitizeDbName(data.hostName, 'PLAYER1'),
            partnerChar: data.hostChar === 'aiz' ? 'aiz' : 'aix',
            diff: data.diff || 'n',
          });
        }
      },
    }
  );

  if (!ok) {
    _mmActive = false;
    if (onStatus) onStatus('Sem conexão com o servidor online. Verifique sua internet.');
  }
  return ok;
}

export function cancelOnlineMatchmaking() {
  _mmActive = false;
  _mmMatched = false;
  supabaseRT.leaveChannel(QUEUE_TOPIC);
}

// ===================== 4. SALA ONLINE (SINALIZAÇÃO AUTO WEBRTC + RELAY) =====================

let _activeRoomTopic = '';

export async function joinOnlineRaidRoom({
  roomCode,
  role,
  name,
  char,
  diff = 'n',
  onJoined,
  onPeerPresence,
  onBroadcast,
  onError,
}) {
  leaveOnlineRaidRoom();
  const code = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!code) return false;
  _activeRoomTopic = `realtime:aix-raid-room-${code}`;
  const meta = {
    id: CLIENT_ID,
    role: role === 'guest' ? 'guest' : 'host',
    name: sanitizeDbName(name, role === 'guest' ? 'PLAYER2' : 'PLAYER1'),
    char: char === 'aiz' ? 'aiz' : 'aix',
    diff,
    joinedAt: Date.now(),
  };

  return supabaseRT.joinChannel(_activeRoomTopic, meta, {
    onJoined,
    onError,
    onPresenceSync: (presenceMap) => {
      if (onPeerPresence) onPeerPresence(presenceMap);
    },
    onBroadcast: (evName, payload) => {
      if (onBroadcast) onBroadcast(evName, payload);
    },
  });
}

export function updateOnlineRoomPresence(meta) {
  if (!_activeRoomTopic) return;
  supabaseRT.trackPresence(_activeRoomTopic, meta);
}

export function broadcastOnlineRoom(eventName, payload) {
  if (!_activeRoomTopic) return false;
  return supabaseRT.broadcast(_activeRoomTopic, eventName, {
    from: CLIENT_ID,
    ...payload,
  });
}

export function leaveOnlineRaidRoom() {
  if (_activeRoomTopic) {
    supabaseRT.leaveChannel(_activeRoomTopic);
    _activeRoomTopic = '';
  }
}

// ===================== 5. CONTROLE MOBILE SEM FIO (SUPABASE REALTIME) =====================

let _activePhoneTopic = '';

export async function joinPhoneControllerChannel({
  roomCode,
  role = 'host',
  slot = 0,
  onJoined,
  onPresence,
  onMessage,
  onError,
}) {
  leavePhoneControllerChannel();
  const code = String(roomCode || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!code) return false;
  _activePhoneTopic = `realtime:aix-phone-ctrl-${code}`;

  const meta = {
    id: CLIENT_ID,
    role: role === 'phone' ? 'phone' : 'host',
    slot: Number(slot) || 0,
    joinedAt: Date.now(),
  };

  return supabaseRT.joinChannel(_activePhoneTopic, meta, {
    onJoined,
    onError,
    onPresenceSync: (presenceMap) => {
      if (onPresence) onPresence(presenceMap);
    },
    onBroadcast: (evName, payload) => {
      if (evName !== 'ctrl' || !payload || payload.from === CLIENT_ID) return;
      if (onMessage && payload.data) onMessage(payload.data);
    },
  });
}

export function sendPhoneControllerMessage(data) {
  if (!_activePhoneTopic) return false;
  return supabaseRT.broadcast(_activePhoneTopic, 'ctrl', {
    from: CLIENT_ID,
    data,
  });
}

export function leavePhoneControllerChannel() {
  if (_activePhoneTopic) {
    supabaseRT.leaveChannel(_activePhoneTopic);
    _activePhoneTopic = '';
  }
}

export function isPhoneControllerChannelOpen() {
  return !!_activePhoneTopic;
}
