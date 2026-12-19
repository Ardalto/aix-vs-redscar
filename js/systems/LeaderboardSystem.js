/**
 * LeaderboardSystem — Perfil do Jogador (cadastro PLAYER+ID / tag personalizada),
 * pontuação competitiva por Dificuldade + Rank Temporal (1:30 SSS / degraus de 30s),
 * Ligas/Abas por Dificuldade (Geral, Caçador, Difícil, Normal, Fácil),
 * colocação no Rank Mundial no rodapé do holograma e HUD de Rank Ao Vivo na arena.
 */

import { G, DIFS, LB_FLOOR, R } from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { EventBus, EVENTS } from '../core/EventBus.js';
import { ptx } from '../core/PixelFont.js';
import { lpt } from '../core/ViewportManager.js';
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

export const LB_STORAGE_KEY = 'aixLeaderboard1';
export const PROFILE_STORAGE_KEY = 'aixPlayerProfile1';

const MAX_STORED_ENTRIES = 40;
const VISIBLE_ROWS = 5;
const HOLO_FW = 128;
const HOLO_FH = 190;
const HOLO_FRAMES = 12;
const HOLO_BASE_Y = 181;
const WORLD_TOTAL_PLAYERS = 500;

export const LEAGUE_TABS = Object.freeze([
  { id: 'all', pt: 'GER', en: 'ALL' },
  { id: 'x',   pt: 'CAC', en: 'HNT' },
  { id: 'h',   pt: 'DIF', en: 'HRD' },
  { id: 'n',   pt: 'NOR', en: 'NOR' },
  { id: 'e',   pt: 'FAC', en: 'EAS' },
]);

const DEFAULT_ENTRIES = [
  { name: 'AIX',       char: 'aix', diff: 'x', score: 2680, xp: 390, rank: 'SSS', timeSec: 68,  noDamage: true,  player: false },
  { name: 'AIZ',       char: 'aiz', diff: 'h', score: 1790, xp: 280, rank: 'SSS', timeSec: 79,  noDamage: false, player: false },
  { name: 'ORBBY',     char: 'aix', diff: 'n', score: 1210, xp: 210, rank: 'SSS', timeSec: 86,  noDamage: false, player: false },
  { name: 'ZEROX',     char: 'aiz', diff: 'h', score: 1410, xp: 245, rank: 'SS',  timeSec: 104, noDamage: false, player: false },
  { name: 'PLAYER104', char: 'aix', diff: 'n', score: 940,  xp: 185, rank: 'SS',  timeSec: 112, noDamage: false, player: false },
  { name: 'PLAYER209', char: 'aiz', diff: 'e', score: 720,  xp: 150, rank: 'S',   timeSec: 134, noDamage: false, player: false },
];

// Curva de referência global calibrada (500 jogadores) para cálculo do Rank Mundial offline
// Pronta para ser substituída/sincronizada por endpoint online sem alterar a UI.
const WORLD_BENCHMARK_TOP = 3100;
const WORLD_BENCHMARK_FLOOR = 240;

let entries = [];
let playerProfile = { name: '', id: '' };
let activeLeague = 'all';
let boardTabRects = [];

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
  const timeSec = Math.max(1, Number(e.timeSec) || 120);
  const rank = e.rank || classifyTimeRank(timeSec);
  // Migra entradas antigas que tinham apenas XP sem score
  const legacyScore = Math.round((Number(e.xp) || 100) * 5.2 * (DIFS[diff].scoreMult || 1));
  const score = typeof e.score === 'number' && e.score > 0 ? Math.round(e.score) : legacyScore;
  return {
    name: sanitizePlayerName(e.name) || 'PLAYER',
    char: e.char === 'aiz' ? 'aiz' : 'aix',
    diff,
    score,
    xp: Math.max(0, Number(e.xp) || 0),
    rank,
    timeSec,
    noDamage: !!e.noDamage,
    player: !!e.player,
    ts: e.ts || 0,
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

/**
 * Calcula colocação estimada no Rank Mundial (1..500+) com base na melhor pontuação do jogador
 * na liga ativa (ou geral), retornando posição, percentil e pontos necessários para subir 1 posição.
 */
export function getPlayerWorldRankInfo(league = activeLeague) {
  const prof = getPlayerProfile();
  const list = getLeaderboardEntries(league);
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
    };
  }
  const norm = Math.max(0, Math.min(1, (bestScore - floorBench) / Math.max(1, topBench - floorBench)));
  // Curva convexa realista (mais competitivo perto do topo)
  const rank = Math.max(2, Math.min(WORLD_TOTAL_PLAYERS, Math.round(1 + Math.pow(1 - norm, 1.65) * (WORLD_TOTAL_PLAYERS - 1))));
  const topPct = Math.max(1, Math.min(99, Math.round((rank / WORLD_TOTAL_PLAYERS) * 100)));
  // Pontuação necessária para a posição rank - 1
  const nextNorm = 1 - Math.pow((rank - 2) / (WORLD_TOTAL_PLAYERS - 1), 1 / 1.65);
  const nextScore = Math.round(floorBench + nextNorm * (topBench - floorBench));
  const ptsToNext = Math.max(10, nextScore - bestScore);
  return { hasScore: true, rank, total: WORLD_TOTAL_PLAYERS, topPct, bestScore, ptsToNext };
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

  EventBus.emit(EVENTS.SCORE_CHANGED, {
    score: runStats.score,
    xp: runStats.xp,
    rank: runStats.rank,
    delta: rewards.score,
    reason: 'boss_clear',
  });
}

export function initLeaderboardSystem() {
  loadProfile();
  loadEntries();
  EventBus.on(EVENTS.RUN_STARTED, () => resetRunStats());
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
  if (G.scene !== 'play' || G.ph !== 'corr' || G.shopOpen || G.paused || !boardTabRects.length) return false;
  const { x, y } = clientEventToBackWallLogical(e);
  for (const r of boardTabRects) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      setActiveLeague(r.id);
      return true;
    }
  }
  return false;
}

/**
 * Desenha os dois hologramas oficiais na Leaderboard Room (atrás do jogador):
 * - Esquerda: Leadboard_Projetor-Sheet.png (Pódio TOP 3 girando em 360° + placa TOP 3 ao aproximar)
 * - Direita:  Leadboard_Geral-Sheet.png (Placar por Ligas/Dificuldade + Colocação no Rank Mundial no rodapé)
 */
export function drawLeaderboardHolograms() {
  const { g, T, W, p } = G;
  const POD = AssetLoader.getImage('lbHologramPodium');
  const BRD = AssetLoader.getImage('lbHologramBoard');
  const dy = LB_FLOOR - HOLO_BASE_Y;
  const narrow = W < 360;
  const dxPod = narrow ? 18 : 96;
  const dxBrd = narrow ? 144 : 252;

  const fiPod = ((T / 8) | 0) % HOLO_FRAMES;
  const fiBrd = ((T / 7) | 0) % HOLO_FRAMES;
  const list = getLeaderboardEntries(activeLeague);
  const en = CFG.lang === 'en';

  // 1. Holograma do Pódio TOP 3 (esquerda — fixado na parede traseira 3D da sala)
  if (POD && POD.complete && POD.naturalWidth) {
    g.drawImage(POD, fiPod * HOLO_FW, 0, HOLO_FW, HOLO_FH, dxPod, dy, HOLO_FW, HOLO_FH);
    const cx = dxPod + 65;
    const podPlayerX = backWallXToPlayerX(cx, 'corr');
    const nearPod = p && Math.abs(p.x - podPlayerX) < 62;
    const top3 = list.slice(0, 3);
    if (nearPod && top3.length) {
      R('rgba(4, 18, 34, 0.88)', dxPod + 8, dy + 88, 114, 44);
      R('#52dcff', dxPod + 8, dy + 88, 114, 1);
      R('#52dcff', dxPod + 8, dy + 131, 114, 1);
      ptx(en ? 'TOP 3 PODIUM' : 'TOP 3 PODIO', cx, dy + 91, '#7ff6ff', 1);
      for (let i = 0; i < top3.length; i++) {
        const e = top3[i];
        const ry = dy + 102 + i * 9;
        const col = i === 0 ? '#ffe878' : i === 1 ? '#d8fbff' : '#ffb88c';
        ptx(`${i + 1}.${shortName(e.name, 6)}`, dxPod + 12, ry, col, 1, 'left');
        ptx(`${e.rank} ${e.score}`, dxPod + 118, ry, getRankColor(e.rank), 1, 'right');
      }
    } else if (top3[0]) {
      R('rgba(4, 18, 34, 0.74)', dxPod + 14, dy + 116, 102, 12);
      ptx(`#1 ${shortName(top3[0].name, 6)} ${top3[0].score}`, cx, dy + 119, '#ffe878', 1);
    }
  }

  // 2. Holograma do Placar Geral / Ligas por Dificuldade (direita)
  boardTabRects = [];
  if (BRD && BRD.complete && BRD.naturalWidth) {
    g.drawImage(BRD, fiBrd * HOLO_FW, 0, HOLO_FW, HOLO_FH, dxBrd, dy, HOLO_FW, HOLO_FH);

    const sx = dxBrd + 16;
    const sy = dy + 37;
    const sw = 98;
    const sh = 92;

    g.fillStyle = 'rgba(4, 22, 38, 0.84)';
    g.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);

    // Abas clicáveis de Liga por Dificuldade (GER | CAC | DIF | NOR | FAC)
    const tabW = Math.floor((sw - 6) / LEAGUE_TABS.length);
    const tabY = sy + 2;
    const tabH = 11;
    for (let i = 0; i < LEAGUE_TABS.length; i++) {
      const tb = LEAGUE_TABS[i];
      const tx = sx + 3 + i * tabW;
      const isAct = activeLeague === tb.id;
      R(isAct ? '#175a78' : '#081b2e', tx, tabY, tabW - 1, tabH);
      R(isAct ? '#58f09c' : '#285675', tx, tabY + tabH - 1, tabW - 1, 1);
      ptx(en ? tb.en : tb.pt, tx + ((tabW - 1) >> 1), tabY + 2, isAct ? '#ffffff' : '#85b9d4', 1);
      boardTabRects.push({ id: tb.id, x: tx, y: tabY - 2, w: tabW, h: tabH + 4 });
    }

    R('rgba(127, 246, 255, 0.42)', sx + 3, sy + 15, sw - 6, 1);

    const visible = list.slice(0, VISIBLE_ROWS);
    if (!visible.length) {
      ptx(en ? 'NO RECORDS YET' : 'SEM RECORDES', sx + sw / 2, sy + 42, '#7ba4bf', 1);
    } else {
      for (let i = 0; i < visible.length; i++) {
        const e = visible[i];
        const ry = sy + 18 + i * 11;
        const isHighlight = e.player && i === 0;
        if (isHighlight) {
          g.fillStyle = 'rgba(88, 240, 156, 0.20)';
          g.fillRect(sx + 3, ry - 1, sw - 6, 10);
        }
        const rankCol = i === 0 ? '#ffe878' : e.player ? '#8affbe' : '#d8fbff';
        const perfMark = e.noDamage ? '*' : '';
        ptx(`${i + 1}.${shortName(e.name, e.noDamage ? 4 : 5)}${perfMark}`, sx + 4, ry, rankCol, 1, 'left');
        ptx(`${e.rank} ${e.score}`, sx + sw - 4, ry, getRankColor(e.rank), 1, 'right');
      }
    }

    // Rodapé do Leaderboard verde/ciano: Colocação do Jogador no Rank Mundial
    const world = getPlayerWorldRankInfo(activeLeague);
    R('rgba(88, 240, 156, 0.45)', sx + 3, sy + sh - 15, sw - 6, 1);
    R('rgba(8, 36, 42, 0.85)', sx + 3, sy + sh - 14, sw - 6, 12);
    const showNext = world.hasScore && world.rank > 1 && ((T / 180) | 0) % 2 === 1;
    let footerTxt;
    let footerCol = '#58f09c';
    if (!world.hasScore) {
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

  // Linha superior: Elemento | Tempo | Rank Ao Vivo
  ptx(elem.badge, bx + 5, by + 3, elem.color, 1, 'left');
  ptx(timeStr, bx + bw / 2, by + 3, '#e2f7ff', 1);
  ptx(live.rank, bx + bw - 5, by + 3, live.color, 1, 'right');

  // Linha inferior: Barra regressiva de tempo restante antes de cair de Rank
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

export { runRewards };
