/**
 * LeaderboardSystem — Leaderboard dedicado do modo SOLO (sincronizado com `public.leaderboard_solo`
 * no Supabase com fallback offline), Perfil do Jogador, HUD de Rank Ao Vivo na arena,
 * orquestração dos 3 hologramas separados na Leaderboard Room (Pódio + SOLO + DUO) e
 * Modal HD exclusivo do Leaderboard SOLO.
 *
 * O Leaderboard DUO (Raid 2P) vive separado em `DuoLeaderboardSystem.js`.
 */

import { G, DIFS, LB_FLOOR, R } from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { EventBus, EVENTS } from '../core/EventBus.js';
import { ptx } from '../core/PixelFont.js';
import { clientEventToBackWallLogical, backWallXToPlayerX } from '../core/RushStage3D.js';
import {
  settleBossVictory,
  syncFightTimerFrames,
  classifyTimeRank,
  getLiveTimeRankInfo,
  getRankColor,
  getEquippedWeaponElement,
  ELEMENTS,
  runRewards,
} from './ProgressionSystem.js';
import { REDSCAR_META } from '../bosses/RedScar.js';
import {
  fetchOnlineSoloLeaderboard,
  submitOnlineSoloScore,
} from '../net/SupabaseOnline.js';
import { MP, isMultiplayerActive } from '../net/MultiplayerManager.js';
import {
  DUO_LB_STORAGE_KEY,
  initDuoLeaderboardSystem,
  refreshOnlineDuoLeaderboard,
  recordDuoVictoryScore,
  getDuoLeaderboardEntries,
  shortDuoLabel,
  drawDuoLeaderboardHologram,
  duoLeaderboardPointer,
  openDuoRankModal,
  closeDuoRankModal,
  isDuoRankModalOpen,
  duoRankKey,
} from './DuoLeaderboardSystem.js';

export const LB_STORAGE_KEY = 'aixLeaderboard1';
export const PROFILE_STORAGE_KEY = 'aixPlayerProfile1';
export { DUO_LB_STORAGE_KEY, getDuoLeaderboardEntries, openDuoRankModal, closeDuoRankModal, isDuoRankModalOpen };

const MAX_STORED_ENTRIES = 50;
const VISIBLE_ROWS = 4;
const HOLO_FW = 128;
const HOLO_FH = 190;
const HOLO_FRAMES = 12;
const HOLO_BASE_Y = 181;
const WORLD_TOTAL_PLAYERS = 500;

export const LEAGUE_TABS = Object.freeze([
  { id: 'all', pt: 'GER', en: 'ALL', fullPt: 'GERAL',   fullEn: 'ALL' },
  { id: 'x',   pt: 'CAC', en: 'HNT', fullPt: 'CAÇADOR', fullEn: 'HUNTER' },
  { id: 'h',   pt: 'DIF', en: 'HRD', fullPt: 'DIFÍCIL', fullEn: 'HARD' },
  { id: 'n',   pt: 'NOR', en: 'NOR', fullPt: 'NORMAL',  fullEn: 'NORMAL' },
  { id: 'e',   pt: 'FAC', en: 'EAS', fullPt: 'FÁCIL',   fullEn: 'EASY' },
]);

const DIFF_LABELS = Object.freeze({
  x: 'CAÇADOR',
  h: 'DIFÍCIL',
  n: 'NORMAL',
  e: 'FÁCIL',
});

const DEFAULT_ENTRIES = [
  { name: 'AIX',       char: 'aix', diff: 'x', score: 2680, xp: 390, rank: 'SSS', timeSec: 68,  noDamage: true,  player: false },
  { name: 'AIZ',       char: 'aiz', diff: 'h', score: 1790, xp: 280, rank: 'SSS', timeSec: 79,  noDamage: false, player: false },
  { name: 'ZEROX',     char: 'aiz', diff: 'h', score: 1410, xp: 245, rank: 'SS',  timeSec: 104, noDamage: false, player: false },
  { name: 'ORBBY',     char: 'aix', diff: 'n', score: 1210, xp: 210, rank: 'SSS', timeSec: 86,  noDamage: false, player: false },
  { name: 'PLAYER104', char: 'aix', diff: 'n', score: 940,  xp: 185, rank: 'SS',  timeSec: 112, noDamage: false, player: false },
];

const WORLD_BENCHMARK_TOP = 3100;
const WORLD_BENCHMARK_FLOOR = 240;

let entries = [];
let playerProfile = { name: '', id: '' };
let activeLeague = 'all';
let soloSyncState = 'idle'; // 'idle' | 'syncing' | 'online' | 'offline'
let soloSyncCount = 0;
let soloTabRects = [];
let soloModalBtnRect = null;

// Modal HD exclusivo do Leaderboard SOLO
let _soloModalEl = null;
let _soloModalOpen = false;
let _soloModalLeague = 'all';

export const runStats = {
  score: 0,
  xp: 0,
  rank: 'C',
  diff: 'n',
  fightFrames: 0,
  hitsTaken: 0,
  noDamage: true,
  lastRank: 0,
  worldRank: WORLD_TOTAL_PLAYERS,
  isNewBest: false,
  isDuo: false,
  duoNames: '',
  finalized: false,
};

export function generateRandomPlayerName() {
  const num = String((Date.now() % 9000) + Math.floor(Math.random() * 900) + 100).slice(-4);
  return `PLAYER${num}`;
}

export function sanitizePlayerName(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
}

function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p.name === 'string' && p.name.length >= 1) {
        playerProfile = { name: sanitizePlayerName(p.name), id: p.id || p.name };
        return;
      }
    }
  } catch {}
  const gen = generateRandomPlayerName();
  playerProfile = { name: gen, id: gen };
  saveProfile();
}

function saveProfile() {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(playerProfile));
  } catch {}
}

export function getPlayerProfile() {
  if (!playerProfile.name) loadProfile();
  return playerProfile;
}

export function setPlayerName(name) {
  const clean = sanitizePlayerName(name);
  const finalName = clean.length >= 1 ? clean : generateRandomPlayerName();
  playerProfile = { name: finalName, id: playerProfile.id || finalName };
  saveProfile();
  return playerProfile;
}

function sortEntries(list) {
  return list
    .slice()
    .sort((a, b) => (b.score - a.score) || (a.timeSec - b.timeSec))
    .slice(0, MAX_STORED_ENTRIES);
}

function normalizeEntry(e) {
  const diff = DIFS[e.diff] ? e.diff : 'n';
  const timeSec = Math.max(1, Number(e.timeSec ?? e.time_sec) || 120);
  const rank = e.rank || classifyTimeRank(timeSec);
  const legacyScore = Math.round((Number(e.xp) || 100) * 5.2 * (DIFS[diff].scoreMult || 1));
  const score = typeof e.score === 'number' && e.score > 0 ? Math.round(e.score) : legacyScore;
  const prof = getPlayerProfile();
  const cleanName = sanitizePlayerName(e.name) || 'PLAYER';
  return {
    id: e.id || null,
    name: cleanName,
    char: e.char === 'aiz' ? 'aiz' : 'aix',
    diff,
    score,
    xp: Math.max(0, Number(e.xp) || 0),
    rank,
    timeSec,
    noDamage: !!(e.noDamage ?? e.no_damage),
    player: !!e.player || cleanName === prof.name,
    online: !!e.online || !!e.id,
    ts: e.ts || (e.created_at ? Date.parse(e.created_at) : 0) || 0,
  };
}

function loadEntries() {
  try {
    const raw = localStorage.getItem(LB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        const normalized = parsed
          .filter((e) => e && typeof e.name === 'string')
          .map(normalizeEntry);
        if (normalized.length) {
          entries = sortEntries(normalized);
          return;
        }
      }
    }
  } catch {}
  entries = sortEntries(DEFAULT_ENTRIES.map(normalizeEntry));
}

function saveEntries() {
  try {
    localStorage.setItem(LB_STORAGE_KEY, JSON.stringify(entries));
  } catch {}
}

export async function refreshOnlineSoloLeaderboard({ silent = false } = {}) {
  if (!silent) soloSyncState = 'syncing';
  if (_soloModalOpen) renderSoloRankModal();

  try {
    const soloRows = await fetchOnlineSoloLeaderboard(MAX_STORED_ENTRIES);
    if (Array.isArray(soloRows)) {
      const onlineSolo = soloRows.map((r) => normalizeEntry({ ...r, online: true }));
      soloSyncCount = onlineSolo.length;
      if (onlineSolo.length) {
        entries = sortEntries(onlineSolo);
        saveEntries();
      }
      soloSyncState = 'online';
    } else {
      soloSyncState = 'offline';
    }
  } catch {
    soloSyncState = 'offline';
  }

  if (_soloModalOpen) renderSoloRankModal();
  return soloSyncState === 'online';
}

export async function refreshOnlineLeaderboards({ silent = false } = {}) {
  const [soloOk, duoOk] = await Promise.all([
    refreshOnlineSoloLeaderboard({ silent }),
    refreshOnlineDuoLeaderboard({ silent }),
  ]);
  return soloOk || duoOk;
}

export function getActiveLeague() {
  return activeLeague;
}

export function setActiveLeague(leagueId) {
  if (!LEAGUE_TABS.some((t) => t.id === leagueId)) return;
  if (activeLeague !== leagueId) {
    activeLeague = leagueId;
    sfx('mnav', 1.15);
  }
}

export function cycleLeaderboardLeague(dir = 1) {
  const idx = LEAGUE_TABS.findIndex((t) => t.id === activeLeague);
  const next = (idx + dir + LEAGUE_TABS.length) % LEAGUE_TABS.length;
  activeLeague = LEAGUE_TABS[next].id;
  sfx('mnav', 1.15);
}

export function getLeaderboardEntries(league = activeLeague) {
  const filtered = league === 'all' ? entries : entries.filter((e) => e.diff === league);
  return sortEntries(filtered);
}

export function getPlayerWorldRankInfo(league = activeLeague) {
  const prof = getPlayerProfile();
  const list = getLeaderboardEntries(league);
  const idx = list.findIndex((e) => e.player || e.name === prof.name);

  if (soloSyncState === 'online' && list.length > 0) {
    if (idx >= 0) {
      const rank = idx + 1;
      const total = list.length;
      const bestScore = list[idx].score;
      const ptsToNext = idx > 0 ? Math.max(1, list[idx - 1].score - bestScore + 1) : 0;
      const topPct = Math.max(1, Math.min(100, Math.round((rank / total) * 100)));
      return { hasScore: true, rank, total, topPct, bestScore, ptsToNext, isOnline: true };
    }
    return {
      hasScore: false,
      rank: list.length + 1,
      total: list.length,
      topPct: 100,
      bestScore: 0,
      ptsToNext: list[list.length - 1]?.score || 100,
      isOnline: true,
    };
  }

  const playerEntries = list.filter((e) => e.player || e.name === prof.name);
  const bestScore = playerEntries.length ? playerEntries[0].score : 0;
  const leagueScale = league === 'all' ? 1 : (DIFS[league] ? DIFS[league].scoreMult : 1);
  const topBench = Math.round(WORLD_BENCHMARK_TOP * (league === 'all' ? 1 : Math.min(1, leagueScale / 2.25 + 0.15)));
  const floorBench = Math.round(WORLD_BENCHMARK_FLOOR * (league === 'all' ? 1 : leagueScale));

  if (bestScore <= 0) {
    return {
      hasScore: false,
      rank: WORLD_TOTAL_PLAYERS,
      total: WORLD_TOTAL_PLAYERS,
      topPct: 100,
      bestScore: 0,
      ptsToNext: Math.max(100, floorBench),
      isOnline: false,
    };
  }
  if (bestScore >= topBench) {
    return {
      hasScore: true,
      rank: 1,
      total: WORLD_TOTAL_PLAYERS,
      topPct: 1,
      bestScore,
      ptsToNext: 0,
      isOnline: false,
    };
  }
  const norm = Math.max(0, Math.min(1, (bestScore - floorBench) / Math.max(1, topBench - floorBench)));
  const rank = Math.max(2, Math.min(WORLD_TOTAL_PLAYERS, Math.round(1 + Math.pow(1 - norm, 1.65) * (WORLD_TOTAL_PLAYERS - 1))));
  const topPct = Math.max(1, Math.min(99, Math.round((rank / WORLD_TOTAL_PLAYERS) * 100)));
  const nextNorm = 1 - Math.pow((rank - 2) / (WORLD_TOTAL_PLAYERS - 1), 1 / 1.65);
  const nextScore = Math.round(floorBench + nextNorm * (topBench - floorBench));
  const ptsToNext = Math.max(10, nextScore - bestScore);
  return { hasScore: true, rank, total: WORLD_TOTAL_PLAYERS, topPct, bestScore, ptsToNext, isOnline: false };
}

export function formatTime(sec) {
  const s = Math.max(0, sec | 0);
  const mm = String((s / 60) | 0).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function resetRunStats() {
  runStats.score = 0;
  runStats.xp = 0;
  runStats.rank = 'SSS';
  runStats.diff = CFG.df || 'n';
  runStats.fightFrames = 0;
  runStats.hitsTaken = 0;
  runStats.noDamage = true;
  runStats.lastRank = 0;
  runStats.isNewBest = false;
  runStats.isDuo = isMultiplayerActive();
  runStats.duoNames = '';
  runStats.finalized = false;
  EventBus.emit(EVENTS.SCORE_CHANGED, { score: 0, xp: 0, rank: 'SSS', delta: 0 });
}

export function tickBossFightTimer() {
  if (G.lab || G.ph !== 'boss' || !G.v || !G.p) return;
  const active =
    !G.win &&
    !G.p.dead &&
    !G.dth &&
    G.v.s !== 'drop' &&
    G.v.s !== 'intro' &&
    G.v.s !== 'dummy' &&
    (G.AL < 0 || G.AL >= 200);
  if (active) {
    runStats.fightFrames++;
    syncFightTimerFrames(runStats.fightFrames);
  }
}

function finalizeVictoryScore(payload) {
  if (runStats.finalized || G.lab) return;
  runStats.finalized = true;

  const bossMeta = (payload && payload.boss) || REDSCAR_META;
  const rewards = settleBossVictory(bossMeta, runStats.fightFrames);

  runStats.score = rewards.score;
  runStats.xp = rewards.xpGained;
  runStats.rank = rewards.stageRank;
  runStats.diff = rewards.diffCode || CFG.df || 'n';

  const prof = getPlayerProfile();
  const charId = G.CUR ? G.CUR.id : 'aix';
  const duoActive = isMultiplayerActive();
  runStats.isDuo = duoActive;

  if (duoActive) {
    const p1Name = sanitizePlayerName(MP.p1Name || prof.name) || prof.name;
    const p2Name = sanitizePlayerName(MP.p2Name || 'PARCEIRO') || 'PARCEIRO';
    const p1Char = G.CUR ? G.CUR.id : (MP.p1Char || 'aix');
    const p2Char = G.CUR2 ? G.CUR2.id : (MP.p2Char || 'aiz');

    const res = recordDuoVictoryScore({
      p1Name,
      p2Name,
      p1Char,
      p2Char,
      diff: runStats.diff,
      score: rewards.score,
      rank: rewards.stageRank,
      timeSec: rewards.timeSec,
      noDamage: runStats.noDamage,
      fieldNum: Number(G.fieldNum || 1),
    });

    runStats.duoNames = `${p1Name} + ${p2Name}`;
    runStats.lastRank = res.rankPos;
    runStats.isNewBest = res.isNewBest;
    runStats.worldRank = res.rankPos || res.total;
  } else {
    const prevTop = entries.length ? entries[0].score : 0;
    const rec = normalizeEntry({
      name: prof.name,
      char: charId,
      diff: runStats.diff,
      score: rewards.score,
      xp: rewards.xpGained,
      rank: rewards.stageRank,
      timeSec: rewards.timeSec,
      noDamage: runStats.noDamage,
      player: true,
      ts: Date.now(),
    });

    const merged = sortEntries([...entries, rec]);
    const idx = merged.indexOf(rec);
    entries = merged;
    runStats.lastRank = idx >= 0 ? idx + 1 : 0;
    runStats.isNewBest = idx === 0 && rec.score >= prevTop;
    runStats.worldRank = getPlayerWorldRankInfo('all').rank;
    saveEntries();

    submitOnlineSoloScore(rec).then((ok) => {
      if (ok) refreshOnlineSoloLeaderboard({ silent: true });
    });
  }

  EventBus.emit(EVENTS.SCORE_CHANGED, {
    score: runStats.score,
    xp: runStats.xp,
    rank: runStats.rank,
    delta: rewards.score,
    reason: duoActive ? 'boss_clear_duo' : 'boss_clear',
  });
}

export function initLeaderboardSystem() {
  loadProfile();
  loadEntries();
  initDuoLeaderboardSystem({ getProfileName: () => getPlayerProfile().name });
  refreshOnlineSoloLeaderboard({ silent: true });

  EventBus.on(EVENTS.RUN_STARTED, () => {
    resetRunStats();
    refreshOnlineLeaderboards({ silent: true });
  });
  EventBus.on(EVENTS.PLAYER_HIT, () => {
    if (G.ph === 'boss' && !G.lab) {
      runStats.hitsTaken++;
      runStats.noDamage = false;
    }
  });
  EventBus.on(EVENTS.BOSS_DEFEATED, (payload) => finalizeVictoryScore(payload));
}

function shortName(name, maxLen = 6) {
  return String(name || 'PLY').slice(0, maxLen);
}

export function leaderboardPointer(e) {
  if (G.scene !== 'play' || G.ph !== 'corr' || G.shopOpen || G.paused) return false;
  // 1) Verifica cliques no Leaderboard DUO separado
  if (duoLeaderboardPointer(e)) return true;

  // 2) Verifica cliques no Leaderboard SOLO separado
  const { x, y } = clientEventToBackWallLogical(e);
  if (
    soloModalBtnRect &&
    x >= soloModalBtnRect.x &&
    x <= soloModalBtnRect.x + soloModalBtnRect.w &&
    y >= soloModalBtnRect.y &&
    y <= soloModalBtnRect.y + soloModalBtnRect.h
  ) {
    sfx('mok');
    openSoloRankModal();
    return true;
  }
  for (const r of soloTabRects) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      setActiveLeague(r.id);
      return true;
    }
  }
  return false;
}

/**
 * Desenha os hologramas SEPARADOS na parede traseira 3D da Leaderboard Room:
 * - Em widescreen (PC/Paisagem):
 *     1) Esquerda: Pódio TOP 3 (reflete o modo atual: SOLO ou DUO)
 *     2) Centro:   Leaderboard SOLO (tema Ciano — ligas próprias + botão TOP Solo)
 *     3) Direita:  Leaderboard DUO  (tema Magenta — ligas próprias + botão TOP Duo)
 * - Em retrato estreito (Mobile Vertical):
 *     1) Esquerda: Leaderboard SOLO
 *     2) Direita:  Leaderboard DUO
 */
export function drawLeaderboardHolograms() {
  const { g, T, W, p } = G;
  const POD = AssetLoader.getImage('lbHologramPodium');
  const BRD = AssetLoader.getImage('lbHologramBoard');
  const dy = LB_FLOOR - HOLO_BASE_Y;
  const narrow = W < 360;
  const en = CFG.lang === 'en';
  const duoSession = isMultiplayerActive();

  const dxPod = 92;
  const dxSolo = narrow ? 10 : 208;
  const dxDuo = narrow ? 132 : 322;

  // 1. Holograma do Pódio TOP 3 (widescreen)
  if (!narrow && POD && POD.complete && POD.naturalWidth) {
    const fiPod = ((T / 8) | 0) % HOLO_FRAMES;
    g.drawImage(POD, fiPod * HOLO_FW, 0, HOLO_FW, HOLO_FH, dxPod, dy, HOLO_FW, HOLO_FH);
    const cx = dxPod + 65;
    const podPlayerX = backWallXToPlayerX(cx, 'corr');
    const nearPod = p && Math.abs(p.x - podPlayerX) < 62;
    const podList = duoSession ? getDuoLeaderboardEntries('all') : getLeaderboardEntries(activeLeague);
    const top3 = podList.slice(0, 3);
    if (nearPod && top3.length) {
      R('rgba(4, 18, 34, 0.88)', dxPod + 8, dy + 88, 114, 44);
      R(duoSession ? '#f472b6' : '#52dcff', dxPod + 8, dy + 88, 114, 1);
      R(duoSession ? '#f472b6' : '#52dcff', dxPod + 8, dy + 131, 114, 1);
      const podTitle = duoSession
        ? (en ? 'TOP 3 DUO RAIDS' : 'TOP 3 DUPLAS')
        : (en ? 'TOP 3 SOLO' : 'TOP 3 SOLO');
      ptx(podTitle, cx, dy + 91, duoSession ? '#fbcfe8' : '#7ff6ff', 1);
      for (let i = 0; i < top3.length; i++) {
        const e = top3[i];
        const ry = dy + 102 + i * 9;
        const col = i === 0 ? '#ffe878' : i === 1 ? '#d8fbff' : '#ffb88c';
        const lbl = duoSession ? shortDuoLabel(e) : shortName(e.name, 6);
        ptx(`${i + 1}.${lbl}`, dxPod + 12, ry, col, 1, 'left');
        ptx(`${e.rank} ${e.score}`, dxPod + 118, ry, getRankColor(e.rank), 1, 'right');
      }
    } else if (top3[0]) {
      R('rgba(4, 18, 34, 0.78)', dxPod + 10, dy + 116, 110, 12);
      const topLbl = duoSession ? shortDuoLabel(top3[0]) : shortName(top3[0].name, 6);
      ptx(`#1 ${topLbl} ${top3[0].score}`, cx, dy + 119, '#ffe878', 1);
    }
  }

  // 2. Holograma EXCLUSIVO do Leaderboard SOLO (ciano)
  soloTabRects = [];
  soloModalBtnRect = null;
  if (BRD && BRD.complete && BRD.naturalWidth) {
    const fiBrd = ((T / 7) | 0) % HOLO_FRAMES;
    g.drawImage(BRD, fiBrd * HOLO_FW, 0, HOLO_FW, HOLO_FH, dxSolo, dy, HOLO_FW, HOLO_FH);

    const sx = dxSolo + 16;
    const sy = dy + 37;
    const sw = 98;
    const sh = 92;

    g.fillStyle = 'rgba(4, 22, 38, 0.90)';
    g.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);
    R('#52dcff', sx + 1, sy + 1, sw - 2, 1);
    R('#52dcff', sx + 1, sy + sh - 2, sw - 2, 1);

    // Cabeçalho exclusivo SOLO + botão TOP Solo
    const mY = sy + 3;
    const mH = 10;
    const topW = 22;
    const titleW = sw - 6 - topW - 2;

    R('#0d4361', sx + 3, mY, titleW, mH);
    R('#52dcff', sx + 3, mY + mH - 1, titleW, 1);
    ptx('SOLO ONLINE', sx + 3 + (titleW >> 1), mY + 2, '#d8fbff', 1);

    const topX = sx + 3 + titleW + 2;
    R('#0f3a30', topX, mY, topW, mH);
    R(soloSyncState === 'online' ? '#58f09c' : '#fbbf24', topX, mY + mH - 1, topW, 1);
    ptx('TOP', topX + (topW >> 1), mY + 2, soloSyncState === 'online' ? '#86efac' : '#fde047', 1);
    soloModalBtnRect = { x: topX - 1, y: mY - 2, w: topW + 3, h: mH + 4 };

    // Abas clicáveis de Liga SOLO (GER | CAC | DIF | NOR | FAC)
    const tabW = Math.floor((sw - 6) / LEAGUE_TABS.length);
    const tabY = sy + 15;
    const tabH = 10;
    for (let i = 0; i < LEAGUE_TABS.length; i++) {
      const tb = LEAGUE_TABS[i];
      const tx = sx + 3 + i * tabW;
      const isAct = activeLeague === tb.id;
      R(isAct ? '#175a78' : '#081b2e', tx, tabY, tabW - 1, tabH);
      R(isAct ? '#58f09c' : '#285675', tx, tabY + tabH - 1, tabW - 1, 1);
      ptx(en ? tb.en : tb.pt, tx + ((tabW - 1) >> 1), tabY + 2, isAct ? '#ffffff' : '#85b9d4', 1);
      soloTabRects.push({ id: tb.id, x: tx, y: tabY - 1, w: tabW, h: tabH + 2 });
    }

    R('rgba(127, 246, 255, 0.35)', sx + 3, sy + 27, sw - 6, 1);

    const list = getLeaderboardEntries(activeLeague);
    const visible = list.slice(0, VISIBLE_ROWS);
    if (!visible.length) {
      ptx(en ? 'NO RECORDS YET' : 'SEM RECORDES', sx + sw / 2, sy + 46, '#7ba4bf', 1);
    } else {
      for (let i = 0; i < visible.length; i++) {
        const e = visible[i];
        const ry = sy + 30 + i * 11;
        if (e.player && i === 0) {
          g.fillStyle = 'rgba(88, 240, 156, 0.20)';
          g.fillRect(sx + 3, ry - 1, sw - 6, 10);
        }
        const rankCol = i === 0 ? '#ffe878' : e.player ? '#8affbe' : '#d8fbff';
        const perfMark = e.noDamage ? '*' : '';
        ptx(`${i + 1}.${shortName(e.name, e.noDamage ? 4 : 5)}${perfMark}`, sx + 4, ry, rankCol, 1, 'left');
        ptx(`${e.rank} ${e.score}`, sx + sw - 4, ry, getRankColor(e.rank), 1, 'right');
      }
    }

    // Rodapé do Leaderboard SOLO
    const world = getPlayerWorldRankInfo(activeLeague);
    R('rgba(88, 240, 156, 0.45)', sx + 3, sy + sh - 15, sw - 6, 1);
    R('rgba(8, 36, 42, 0.88)', sx + 3, sy + sh - 14, sw - 6, 12);
    const showNext = world.hasScore && world.rank > 1 && ((T / 180) | 0) % 2 === 1;
    let footerTxt;
    let footerCol = '#58f09c';
    if (world.isOnline) {
      if (!world.hasScore) {
        footerTxt = `ONLINE TOP ${world.total}`;
        footerCol = '#58f09c';
      } else if (world.rank === 1) {
        footerTxt = en ? 'ONLINE #1 KING' : 'ONLINE #1 LIDER';
        footerCol = '#ffe878';
      } else if (showNext) {
        footerTxt = en ? `+${world.ptsToNext} TO #${world.rank - 1}` : `+${world.ptsToNext} P/ #${world.rank - 1}`;
        footerCol = '#ffe066';
      } else {
        footerTxt = `ONLINE #${world.rank}/${world.total}`;
        footerCol = '#58f09c';
      }
    } else if (!world.hasScore) {
      footerTxt = en ? `WORLD #${world.total}+` : `MUNDIAL #${world.total}+`;
      footerCol = '#9eeeff';
    } else if (world.rank === 1) {
      footerTxt = en ? 'WORLD #1 TOP 1%' : 'MUNDIAL #1 TOP1%';
      footerCol = '#ffe878';
    } else if (showNext) {
      footerTxt = en ? `+${world.ptsToNext} TO #${world.rank - 1}` : `+${world.ptsToNext} P/ #${world.rank - 1}`;
      footerCol = '#ffe066';
    } else {
      footerTxt = en ? `WORLD #${world.rank} T${world.topPct}%` : `MUNDIAL #${world.rank} ${world.topPct}%`;
      footerCol = '#58f09c';
    }
    ptx(footerTxt, sx + sw / 2, sy + sh - 11, footerCol, 1);
  }

  // 3. Holograma EXCLUSIVO do Leaderboard DUO (magenta — módulo separado)
  drawDuoLeaderboardHologram(dxDuo);
}

/**
 * HUD compacto no topo central da arena:
 * Elemento da Arma + Cronômetro + Rank Ao Vivo (1:30 SSS / -30s) + Barra Regressiva da Faixa.
 */
export function drawCombatScoreHUD() {
  if (G.lab || G.ph !== 'boss') return;
  const { g, W, T } = G;
  const elemId = getEquippedWeaponElement();
  const elem = ELEMENTS[elemId] || ELEMENTS.neutral;
  const timeSec = Math.floor(runStats.fightFrames / 60);
  const timeStr = formatTime(timeSec);
  const live = getLiveTimeRankInfo(timeSec);

  const narrow = W < 360;
  const bw = narrow ? 92 : 114;
  const bh = 18;
  const bx = ((W - bw) / 2) | 0;
  const by = narrow ? 82 : 3;

  g.fillStyle = 'rgba(6, 16, 30, 0.88)';
  g.fillRect(bx, by, bw, bh);
  const urgent = live.rank !== 'C' && live.secLeft <= 10;
  const borderCol = urgent && (T % 16 < 8) ? '#ff4545' : '#4a88b8';
  g.fillStyle = borderCol;
  g.fillRect(bx, by, bw, 1);
  g.fillRect(bx, by + bh - 1, bw, 1);
  g.fillRect(bx, by, 1, bh);
  g.fillRect(bx + bw - 1, by, 1, bh);

  ptx(elem.badge, bx + 5, by + 3, elem.color, 1, 'left');
  ptx(timeStr, bx + bw / 2, by + 3, '#e2f7ff', 1);
  ptx(live.rank, bx + bw - 5, by + 3, live.color, 1, 'right');

  const barX = bx + 4;
  const barY = by + 13;
  const barW = bw - 8;
  g.fillStyle = '#0c1c30';
  g.fillRect(barX, barY, barW, 3);
  const fillW = Math.round(barW * live.progress);
  if (fillW > 0) {
    g.fillStyle = urgent ? (T % 12 < 6 ? '#ff4545' : '#ffe066') : live.color;
    g.fillRect(barX, barY, fillW, 3);
  }
}

// ==================== MODAL HD EXCLUSIVO — LEADERBOARD SOLO (ONLINE) ====================

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function injectSoloRankModalStyles() {
  if (document.getElementById('solo-rank-style')) return;
  const st = document.createElement('style');
  st.id = 'solo-rank-style';
  st.textContent = `
    #solo-rank-modal{position:fixed;inset:0;z-index:140;background:rgba(2,8,20,.90);backdrop-filter:blur(7px);display:none;align-items:center;justify-content:center;padding:16px;font-family:"Segoe UI",system-ui,sans-serif;color:#e8f6ff}
    #solo-rank-modal.open{display:flex}
    .srm-card{width:min(860px,96vw);max-height:90vh;background:linear-gradient(160deg,rgba(7,24,48,.99),rgba(4,12,28,.99));border:2px solid #38bdf8;border-radius:16px;box-shadow:0 0 36px rgba(56,189,248,.34);padding:18px 20px;display:flex;flex-direction:column;gap:12px}
    .srm-head{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid rgba(125,211,252,.25);padding-bottom:10px;flex-wrap:wrap}
    .srm-head h2{margin:0;font-size:19px;letter-spacing:.7px;color:#9fe6ff;text-transform:uppercase;display:flex;align-items:center;gap:8px}
    .srm-pill{padding:3px 10px;border-radius:99px;font-size:11px;font-weight:800;letter-spacing:.4px}
    .srm-pill.on{background:#14532d;color:#86efac;border:1px solid #4ade80}
    .srm-pill.off{background:#422006;color:#fde047;border:1px solid #f59e0b}
    .srm-pill.sync{background:#1e3a5f;color:#7fe4ff;border:1px solid #38bdf8}
    .srm-actions{display:flex;gap:8px;align-items:center}
    .srm-btn{padding:7px 13px;border-radius:9px;border:1.5px solid #38bdf8;background:rgba(14,48,88,.88);color:#fff;font-weight:700;font-size:12px;cursor:pointer}
    .srm-btn:hover,.srm-btn:focus{background:#0ea5e9;color:#041020;outline:2px solid #fde047}
    .srm-close{padding:7px 14px;border-radius:9px;border:1.5px solid #fb7185;background:rgba(68,14,28,.88);color:#ffe4e6;font-weight:700;font-size:12px;cursor:pointer}
    .srm-close:hover,.srm-close:focus{background:#881337;outline:2px solid #fde047}
    .srm-filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:space-between}
    .srm-badge-sub{font-size:11.5px;color:#7fe4ff;font-weight:700}
    .srm-diff-group{display:flex;gap:6px;flex-wrap:wrap}
    .srm-chip{padding:6px 11px;border-radius:8px;border:1px solid #285675;background:#06162c;color:#85b9d4;font-weight:700;font-size:11.5px;cursor:pointer}
    .srm-chip.act{background:#175a78;border-color:#58f09c;color:#fff;box-shadow:0 0 10px rgba(88,240,156,.25)}
    .srm-table-wrap{overflow-y:auto;max-height:54vh;border:1px solid rgba(125,211,252,.25);border-radius:11px;background:rgba(3,11,24,.88)}
    .srm-table{width:100%;border-collapse:collapse;font-size:13px}
    .srm-table th{position:sticky;top:0;background:#07203d;color:#7fe4ff;text-transform:uppercase;font-size:11px;letter-spacing:.6px;padding:9px 10px;text-align:left;border-bottom:1px solid rgba(125,211,252,.3)}
    .srm-table td{padding:8px 10px;border-bottom:1px solid rgba(125,211,252,.11);vertical-align:middle}
    .srm-table tr:hover td{background:rgba(56,189,248,.09)}
    .srm-table tr.me td{background:rgba(88,240,156,.14);color:#d1fae5;font-weight:700}
    .srm-pos{font-weight:900;width:44px}
    .srm-pos.p1{color:#ffe878;font-size:15px}
    .srm-pos.p2{color:#e2e8f0;font-size:14px}
    .srm-pos.p3{color:#fdba74;font-size:14px}
    .srm-char{display:inline-block;padding:2px 6px;border-radius:5px;font-size:10px;font-weight:900;letter-spacing:.4px}
    .srm-char.aix{background:rgba(244,114,182,.22);color:#f9a8d4;border:1px solid rgba(244,114,182,.5)}
    .srm-char.aiz{background:rgba(56,189,248,.22);color:#7fe4ff;border:1px solid rgba(56,189,248,.5)}
    .srm-rank{font-weight:900;font-size:14px}
    .srm-score{font-family:Consolas,monospace;font-weight:900;font-size:14px;color:#ffe878;text-align:right}
    .srm-perf{display:inline-block;margin-left:5px;padding:1px 5px;border-radius:4px;background:rgba(250,204,21,.18);color:#fde047;border:1px solid rgba(250,204,21,.5);font-size:9px;font-weight:900}
    .srm-empty{padding:28px;text-align:center;color:#7ba4bf;font-size:13px}
    .srm-foot{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:11.5px;color:#93c5fd}
  `;
  document.head.appendChild(st);
}

function buildSoloRankModal() {
  if (_soloModalEl) return _soloModalEl;
  injectSoloRankModalStyles();
  const root = document.createElement('div');
  root.id = 'solo-rank-modal';
  root.innerHTML = `
    <div class="srm-card" role="dialog" aria-modal="true" aria-label="Leaderboard Solo Online">
      <div class="srm-head">
        <h2>
          <span>🏆 LEADERBOARD SOLO (ONLINE)</span>
          <span class="srm-pill sync" id="srm-status-pill">SINCRONIZANDO...</span>
        </h2>
        <div class="srm-actions">
          <button class="srm-btn" id="srm-refresh">↻ Atualizar</button>
          <button class="srm-close" id="srm-close">FECHAR</button>
        </div>
      </div>

      <div class="srm-filters">
        <span class="srm-badge-sub">RANKING ONLINE EXCLUSIVO SINGLE PLAYER (1 JOGADOR)</span>
        <div class="srm-diff-group" id="srm-diff-group"></div>
      </div>

      <div class="srm-table-wrap">
        <table class="srm-table">
          <thead>
            <tr>
              <th style="width:48px">#</th>
              <th>Jogador</th>
              <th>Operadora</th>
              <th>Liga</th>
              <th>Tempo</th>
              <th>Rank</th>
              <th style="text-align:right">Pontos</th>
            </tr>
          </thead>
          <tbody id="srm-tbody"></tbody>
        </table>
      </div>

      <div class="srm-foot">
        <span id="srm-foot-left">Ranking Online Global Solo (Supabase)</span>
        <span>Derrote o chefe no modo Solo para registrar sua pontuação!</span>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  _soloModalEl = root;

  root.addEventListener('click', (ev) => {
    if (ev.target === root) closeSoloRankModal();
  });
  root.querySelector('#srm-close').onclick = () => {
    sfx('mnav', 0.85);
    closeSoloRankModal();
  };
  root.querySelector('#srm-refresh').onclick = () => {
    sfx('mnav', 1.15);
    refreshOnlineSoloLeaderboard({ silent: false });
  };

  const diffGroup = root.querySelector('#srm-diff-group');
  for (const tb of LEAGUE_TABS) {
    const btn = document.createElement('button');
    btn.className = 'srm-chip';
    btn.dataset.league = tb.id;
    btn.textContent = tb.fullPt;
    btn.onclick = () => {
      sfx('mnav', 1.1);
      _soloModalLeague = tb.id;
      renderSoloRankModal();
    };
    diffGroup.appendChild(btn);
  }

  return root;
}

function renderSoloRankModal() {
  if (!_soloModalEl) return;
  const pill = _soloModalEl.querySelector('#srm-status-pill');
  if (soloSyncState === 'online') {
    pill.textContent = '● ONLINE • SUPABASE';
    pill.className = 'srm-pill on';
  } else if (soloSyncState === 'syncing') {
    pill.textContent = '↻ SINCRONIZANDO...';
    pill.className = 'srm-pill sync';
  } else {
    pill.textContent = '○ CACHE OFFLINE';
    pill.className = 'srm-pill off';
  }

  _soloModalEl.querySelectorAll('.srm-chip').forEach((btn) => {
    btn.classList.toggle('act', btn.dataset.league === _soloModalLeague);
  });

  const tbody = _soloModalEl.querySelector('#srm-tbody');
  const rows = getLeaderboardEntries(_soloModalLeague).slice(0, 30);
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="srm-empty">Nenhum recorde solo registrado nesta liga ainda.</td></tr>`;
  } else {
    tbody.innerHTML = rows.map((e, i) => {
      const posCls = i === 0 ? 'p1' : i === 1 ? 'p2' : i === 2 ? 'p3' : '';
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
      const perf = e.noDamage ? '<span class="srm-perf">NO DMG</span>' : '';
      return `
        <tr class="${e.player ? 'me' : ''}">
          <td class="srm-pos ${posCls}">${medal}</td>
          <td><strong>${escapeHtml(e.name)}</strong>${perf}</td>
          <td><span class="srm-char ${e.char}">${e.char.toUpperCase()}</span></td>
          <td>${DIFF_LABELS[e.diff] || 'NORMAL'}</td>
          <td>${formatTime(e.timeSec)}</td>
          <td class="srm-rank" style="color:${getRankColor(e.rank)}">${escapeHtml(e.rank)}</td>
          <td class="srm-score">${e.score.toLocaleString('pt-BR')}</td>
        </tr>
      `;
    }).join('');
  }
  const prof = getPlayerProfile();
  _soloModalEl.querySelector('#srm-foot-left').textContent =
    `Seu perfil: ${prof.name} • ${rows.length} jogador(es) no Ranking Online Solo`;
}

export function openSoloRankModal() {
  closeDuoRankModal();
  const el = buildSoloRankModal();
  _soloModalLeague = activeLeague || 'all';
  _soloModalOpen = true;
  el.classList.add('open');
  renderSoloRankModal();
  refreshOnlineSoloLeaderboard({ silent: false });
}

export function closeSoloRankModal() {
  _soloModalOpen = false;
  if (_soloModalEl) _soloModalEl.classList.remove('open');
}

export function isSoloRankModalOpen() {
  return _soloModalOpen;
}

export function openGlobalRankModal(mode = 'solo') {
  if (mode === 'duo') {
    closeSoloRankModal();
    openDuoRankModal();
  } else {
    openSoloRankModal();
  }
}

export function closeGlobalRankModal() {
  closeSoloRankModal();
  closeDuoRankModal();
}

export function isGlobalRankModalOpen() {
  return _soloModalOpen || isDuoRankModalOpen();
}

export function globalRankKey(e) {
  if (isDuoRankModalOpen()) return duoRankKey(e);
  if (!_soloModalOpen) return false;
  if (e.code === 'Backspace') {
    e.preventDefault();
    sfx('mnav', 0.85);
    closeSoloRankModal();
    return true;
  }
  return true;
}

export { runRewards };
