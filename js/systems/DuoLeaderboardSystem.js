/**
 * DuoLeaderboardSystem — Leaderboard dedicado e independente para Raids em Dupla (2P).
 * Sincronizado com a tabela `public.leaderboard_duo` no Supabase (com fallback offline),
 * painel holográfico 3D exclusivo na Leaderboard Room (tema magenta) e Modal HD próprio.
 */

import { G, DIFS, LB_FLOOR, R } from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { ptx, gtxt } from '../core/PixelFont.js';
import { clientEventToBackWallLogical } from '../core/RushStage3D.js';
import { classifyTimeRank, getRankColor } from './ProgressionSystem.js';
import {
  fetchOnlineDuoLeaderboard,
  submitOnlineDuoScore,
} from '../net/SupabaseOnline.js';
import { MP } from '../net/MultiplayerManager.js';

export const DUO_LB_STORAGE_KEY = 'aixDuoLeaderboard1';

const MAX_STORED_DUO = 50;
const VISIBLE_DUO_ROWS = 4;
const HOLO_FW = 128;
const HOLO_FH = 190;
const HOLO_FRAMES = 12;
const HOLO_BASE_Y = 181;

const DUO_LEAGUE_TABS = Object.freeze([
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

const DEFAULT_DUO_ENTRIES = [
  { p1Name: 'AIX',   p2Name: 'AIZ',   p1Char: 'aix', p2Char: 'aiz', diff: 'x', score: 4850, rank: 'SSS', timeSec: 54,  noDamage: true,  fieldNum: 2, player: false },
  { p1Name: 'ZEROX', p2Name: 'ORBBY', p1Char: 'aiz', p2Char: 'aix', diff: 'h', score: 3420, rank: 'SSS', timeSec: 72,  noDamage: false, fieldNum: 1, player: false },
  { p1Name: 'NOVA',  p2Name: 'LYRA',  p1Char: 'aix', p2Char: 'aiz', diff: 'n', score: 2190, rank: 'SS',  timeSec: 91,  noDamage: false, fieldNum: 1, player: false },
];

let duoEntries = [];
let activeDuoLeague = 'all';
let duoSyncState = 'idle'; // 'idle' | 'syncing' | 'online' | 'offline'
let duoSyncCount = 0;
let duoTabRects = [];
let duoModalBtnRect = null;
let _getProfileName = () => 'PLAYER';

// Modal HD exclusivo do Leaderboard DUO
let _duoModalEl = null;
let _duoModalOpen = false;
let _duoModalLeague = 'all';

function sanitizeName(raw, fallback = 'PLAYER') {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
  return clean || fallback;
}

function sortDuoEntries(list) {
  return list
    .slice()
    .sort((a, b) => (b.score - a.score) || (a.timeSec - b.timeSec))
    .slice(0, MAX_STORED_DUO);
}

function normalizeDuoEntry(e) {
  const diff = DIFS[e.diff] ? e.diff : 'n';
  const timeSec = Math.max(1, Number(e.timeSec ?? e.time_sec) || 120);
  const rank = e.rank || classifyTimeRank(timeSec);
  const score = Math.max(0, Math.round(Number(e.score) || 0));
  const p1Name = sanitizeName(e.p1Name ?? e.p1_name, 'PLAYER1');
  const p2Name = sanitizeName(e.p2Name ?? e.p2_name, 'PLAYER2');
  const myName = _getProfileName();
  return {
    id: e.id || null,
    p1Name,
    p2Name,
    p1Char: (e.p1Char ?? e.p1_char) === 'aiz' ? 'aiz' : 'aix',
    p2Char: (e.p2Char ?? e.p2_char) === 'aix' ? 'aix' : 'aiz',
    diff,
    score,
    rank,
    timeSec,
    noDamage: !!(e.noDamage ?? e.no_damage),
    fieldNum: Math.max(1, Number(e.fieldNum ?? e.field_num) || 1),
    player: !!e.player || p1Name === myName || p2Name === myName,
    online: !!e.online || !!e.id,
    ts: e.ts || (e.created_at ? Date.parse(e.created_at) : 0) || 0,
  };
}

function loadDuoEntries() {
  try {
    const raw = localStorage.getItem(DUO_LB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        const normalized = parsed
          .filter((e) => e && (e.p1Name || e.p1_name))
          .map(normalizeDuoEntry);
        if (normalized.length) {
          duoEntries = sortDuoEntries(normalized);
          return;
        }
      }
    }
  } catch {}
  duoEntries = sortDuoEntries(DEFAULT_DUO_ENTRIES.map(normalizeDuoEntry));
}

function saveDuoEntries() {
  try {
    localStorage.setItem(DUO_LB_STORAGE_KEY, JSON.stringify(duoEntries));
  } catch {}
}

export function initDuoLeaderboardSystem({ getProfileName } = {}) {
  if (typeof getProfileName === 'function') _getProfileName = getProfileName;
  loadDuoEntries();
  refreshOnlineDuoLeaderboard({ silent: true });
}

export async function refreshOnlineDuoLeaderboard({ silent = false } = {}) {
  if (!silent) duoSyncState = 'syncing';
  if (_duoModalOpen) renderDuoRankModal();

  try {
    const rows = await fetchOnlineDuoLeaderboard(MAX_STORED_DUO);
    if (Array.isArray(rows)) {
      const onlineDuo = rows.map((r) => normalizeDuoEntry({ ...r, online: true }));
      duoSyncCount = onlineDuo.length;
      if (onlineDuo.length) {
        duoEntries = sortDuoEntries(onlineDuo);
        saveDuoEntries();
      }
      duoSyncState = 'online';
    } else {
      duoSyncState = 'offline';
    }
  } catch {
    duoSyncState = 'offline';
  }

  if (_duoModalOpen) renderDuoRankModal();
  return duoSyncState === 'online';
}

export function getDuoOnlineStatus() {
  return {
    state: duoSyncState,
    count: duoSyncCount || duoEntries.length,
  };
}

export function getActiveDuoLeague() {
  return activeDuoLeague;
}

export function setActiveDuoLeague(leagueId) {
  if (!DUO_LEAGUE_TABS.some((t) => t.id === leagueId)) return;
  if (activeDuoLeague !== leagueId) {
    activeDuoLeague = leagueId;
    sfx('mnav', 1.2);
  }
}

export function getDuoLeaderboardEntries(league = activeDuoLeague) {
  const filtered = league === 'all' ? duoEntries : duoEntries.filter((e) => e.diff === league);
  return sortDuoEntries(filtered);
}

/**
 * Registra localmente e envia ao Supabase o resultado de uma Raid 2P concluída.
 * Apenas o Host (ou sessão Local 2P) grava na nuvem para evitar duplicidade.
 */
export function recordDuoVictoryScore({
  p1Name,
  p2Name,
  p1Char,
  p2Char,
  diff,
  score,
  rank,
  timeSec,
  noDamage,
  fieldNum = 1,
}) {
  const prevTop = duoEntries.length ? duoEntries[0].score : 0;
  const duoRec = normalizeDuoEntry({
    p1Name,
    p2Name,
    p1Char,
    p2Char,
    diff,
    score,
    rank,
    timeSec,
    noDamage,
    fieldNum,
    player: true,
    ts: Date.now(),
  });

  const merged = sortDuoEntries([...duoEntries, duoRec]);
  const idx = merged.indexOf(duoRec);
  duoEntries = merged;
  saveDuoEntries();

  if (MP.role !== 'guest') {
    submitOnlineDuoScore(duoRec).then((ok) => {
      if (ok) refreshOnlineDuoLeaderboard({ silent: true });
    });
  }

  return {
    record: duoRec,
    rankPos: idx >= 0 ? idx + 1 : 0,
    isNewBest: idx === 0 && duoRec.score >= prevTop,
    total: duoEntries.length,
  };
}

export function shortDuoLabel(e) {
  const a = String(e.p1Name || 'P1').slice(0, 4);
  const b = String(e.p2Name || 'P2').slice(0, 4);
  return `${a}+${b}`;
}

/**
 * Renderiza texto pixel art em escala reduzida específica do painel 3D DUO
 * para comportar nomes da dupla + rank + pontuação sem sobreposição.
 */
function ptxDuo(s, x, y, col, scale = 0.75, al = 'center') {
  const txt = String(s).toUpperCase();
  const c = gtxt(txt, 1, col || '#fff');
  const k = G.RES || 1;
  const w = (c.width / k) * scale;
  const h = (c.height / k) * scale;
  const dx = al === 'left' ? x : al === 'right' ? x - w : x - w / 2;
  const dy = y - (2 * scale) / k;
  G.g.drawImage(c, dx, dy, w, h);
}

export function duoLeaderboardPointer(e) {
  if (G.scene !== 'play' || G.ph !== 'corr' || G.shopOpen || G.paused) return false;
  const { x, y } = clientEventToBackWallLogical(e);
  if (
    duoModalBtnRect &&
    x >= duoModalBtnRect.x &&
    x <= duoModalBtnRect.x + duoModalBtnRect.w &&
    y >= duoModalBtnRect.y &&
    y <= duoModalBtnRect.y + duoModalBtnRect.h
  ) {
    sfx('mok');
    openDuoRankModal();
    return true;
  }
  for (const r of duoTabRects) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      setActiveDuoLeague(r.id);
      return true;
    }
  }
  return false;
}

/**
 * Desenha o Holograma 3D EXCLUSIVO do Leaderboard DUO (Raid 2P) na parede traseira da Leaderboard Room.
 */
export function drawDuoLeaderboardHologram(dxDuo) {
  const { g, T } = G;
  const BRD = AssetLoader.getImage('lbHologramBoard');
  const dy = LB_FLOOR - HOLO_BASE_Y;
  const fiBrd = (((T + 22) / 7) | 0) % HOLO_FRAMES;
  const en = CFG.lang === 'en';

  duoTabRects = [];
  duoModalBtnRect = null;
  if (!BRD || !BRD.complete || !BRD.naturalWidth) return;

  g.drawImage(BRD, fiBrd * HOLO_FW, 0, HOLO_FW, HOLO_FH, dxDuo, dy, HOLO_FW, HOLO_FH);

  const sx = dxDuo + 16;
  const sy = dy + 37;
  const sw = 98;
  const sh = 92;

  // Fundo escuro com destaque magenta para diferenciar visualmente do Leaderboard SOLO (ciano)
  g.fillStyle = 'rgba(24, 8, 34, 0.90)';
  g.fillRect(sx + 1, sy + 1, sw - 2, sh - 2);
  R('#f472b6', sx + 1, sy + 1, sw - 2, 1);
  R('#f472b6', sx + 1, sy + sh - 2, sw - 2, 1);

  // Cabeçalho exclusivo: [DUO RAID 2P] + botão [TOP]
  const mY = sy + 3;
  const mH = 10;
  const topW = 22;
  const titleW = sw - 6 - topW - 2;

  R('#5b144f', sx + 3, mY, titleW, mH);
  R('#f472b6', sx + 3, mY + mH - 1, titleW, 1);
  ptxDuo('DUO RAID 2P', sx + 3 + (titleW >> 1), mY + 3, '#fbcfe8', 0.78, 'center');

  const topX = sx + 3 + titleW + 2;
  R('#3b1240', topX, mY, topW, mH);
  R(duoSyncState === 'online' ? '#58f09c' : '#fbbf24', topX, mY + mH - 1, topW, 1);
  ptxDuo('TOP', topX + (topW >> 1), mY + 3, duoSyncState === 'online' ? '#86efac' : '#fde047', 0.78, 'center');
  duoModalBtnRect = { x: topX - 1, y: mY - 2, w: topW + 3, h: mH + 4 };

  // Abas independentes de Liga DUO (GER | CAC | DIF | NOR | FAC) com fonte compacta
  const tabW = Math.floor((sw - 6) / DUO_LEAGUE_TABS.length);
  const tabY = sy + 15;
  const tabH = 10;
  for (let i = 0; i < DUO_LEAGUE_TABS.length; i++) {
    const tb = DUO_LEAGUE_TABS[i];
    const tx = sx + 3 + i * tabW;
    const isAct = activeDuoLeague === tb.id;
    R(isAct ? '#7c1d6f' : '#1b0b28', tx, tabY, tabW - 1, tabH);
    R(isAct ? '#f9a8d4' : '#5e2c66', tx, tabY + tabH - 1, tabW - 1, 1);
    ptxDuo(en ? tb.en : tb.pt, tx + ((tabW - 1) >> 1), tabY + 3, isAct ? '#ffffff' : '#d8a6d9', 0.74, 'center');
    duoTabRects.push({ id: tb.id, x: tx, y: tabY - 1, w: tabW, h: tabH + 2 });
  }

  R('rgba(244, 114, 182, 0.42)', sx + 3, sy + 27, sw - 6, 1);

  const list = getDuoLeaderboardEntries(activeDuoLeague);
  const visible = list.slice(0, VISIBLE_DUO_ROWS);
  if (!visible.length) {
    ptxDuo(en ? 'NO DUO YET' : 'SEM DUPLAS', sx + sw / 2, sy + 46, '#c084fc', 0.80, 'center');
  } else {
    for (let i = 0; i < visible.length; i++) {
      const e = visible[i];
      const ry = sy + 31 + i * 11;
      if (e.player && i === 0) {
        g.fillStyle = 'rgba(244, 114, 182, 0.24)';
        g.fillRect(sx + 3, ry - 2, sw - 6, 10);
      }
      const rankCol = i === 0 ? '#ffe878' : e.player ? '#8affbe' : '#fce7f3';
      ptxDuo(`${i + 1}.${shortDuoLabel(e)}`, sx + 4, ry, rankCol, 0.70, 'left');
      ptxDuo(`${e.rank} ${e.score}`, sx + sw - 4, ry, getRankColor(e.rank), 0.70, 'right');
    }
  }

  // Rodapé do Leaderboard DUO
  R('rgba(244, 114, 182, 0.55)', sx + 3, sy + sh - 15, sw - 6, 1);
  R('rgba(42, 12, 48, 0.90)', sx + 3, sy + sh - 14, sw - 6, 12);
  const footerTxt = duoSyncState === 'online'
    ? `ONLINE DUO: ${list.length}`
    : `DUO RAIDS: ${list.length}`;
  ptxDuo(footerTxt, sx + sw / 2, sy + sh - 10, '#f9a8d4', 0.76, 'center');
}

// ==================== MODAL HD EXCLUSIVO — LEADERBOARD DUO (RAID 2P) ====================

function formatTimeDuo(sec) {
  const s = Math.max(0, sec | 0);
  return `${String((s / 60) | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function injectDuoRankModalStyles() {
  if (document.getElementById('duo-rank-style')) return;
  const st = document.createElement('style');
  st.id = 'duo-rank-style';
  st.textContent = `
    #duo-rank-modal{position:fixed;inset:0;z-index:142;background:rgba(10,3,18,.91);backdrop-filter:blur(7px);display:none;align-items:center;justify-content:center;padding:16px;font-family:"Segoe UI",system-ui,sans-serif;color:#fdf2f8}
    #duo-rank-modal.open{display:flex}
    .drm-card{width:min(840px,96vw);max-height:90vh;background:linear-gradient(160deg,rgba(44,10,48,.99),rgba(14,6,26,.99));border:2px solid #f472b6;border-radius:16px;box-shadow:0 0 38px rgba(244,114,182,.35);padding:15px 18px;display:flex;flex-direction:column;gap:10px}
    .drm-head{display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid rgba(244,114,182,.28);padding-bottom:9px;flex-wrap:wrap}
    .drm-head h2{margin:0;font-size:15.5px;letter-spacing:.5px;color:#fbcfe8;text-transform:uppercase;display:flex;align-items:center;gap:8px}
    .drm-pill{padding:2px 9px;border-radius:99px;font-size:10px;font-weight:800;letter-spacing:.4px}
    .drm-pill.on{background:#14532d;color:#86efac;border:1px solid #4ade80}
    .drm-pill.off{background:#422006;color:#fde047;border:1px solid #f59e0b}
    .drm-pill.sync{background:#4a1942;color:#f9a8d4;border:1px solid #f472b6}
    .drm-actions{display:flex;gap:7px;align-items:center}
    .drm-btn{padding:6px 11px;border-radius:8px;border:1.5px solid #f472b6;background:rgba(88,20,76,.88);color:#fff;font-weight:700;font-size:11px;cursor:pointer}
    .drm-btn:hover,.drm-btn:focus{background:#ec4899;color:#1a0518;outline:2px solid #fde047}
    .drm-close{padding:6px 12px;border-radius:8px;border:1.5px solid #fb7185;background:rgba(68,14,28,.88);color:#ffe4e6;font-weight:700;font-size:11px;cursor:pointer}
    .drm-close:hover,.drm-close:focus{background:#881337;outline:2px solid #fde047}
    .drm-filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:space-between}
    .drm-diff-group{display:flex;gap:5px;flex-wrap:wrap}
    .drm-chip{padding:5px 9px;border-radius:7px;border:1px solid #6b215f;background:#1e0a29;color:#e9b7e2;font-weight:700;font-size:10.5px;cursor:pointer}
    .drm-chip.act{background:#9d174d;border-color:#fbcfe8;color:#fff;box-shadow:0 0 10px rgba(244,114,182,.35)}
    .drm-badge-sub{font-size:10.5px;color:#f9a8d4;font-weight:700}
    .drm-table-wrap{overflow-y:auto;max-height:56vh;border:1px solid rgba(244,114,182,.28);border-radius:11px;background:rgba(14,5,24,.90)}
    .drm-table{width:100%;border-collapse:collapse;font-size:11.5px}
    .drm-table th{position:sticky;top:0;background:#320d3b;color:#fbcfe8;text-transform:uppercase;font-size:10px;letter-spacing:.5px;padding:7px 8px;text-align:left;border-bottom:1px solid rgba(244,114,182,.32);white-space:nowrap}
    .drm-table td{padding:7px 8px;border-bottom:1px solid rgba(244,114,182,.12);vertical-align:middle;white-space:nowrap}
    .drm-table tr:hover td{background:rgba(244,114,182,.10)}
    .drm-table tr.me td{background:rgba(88,240,156,.14);color:#d1fae5;font-weight:700}
    .drm-pos{font-weight:900;width:38px}
    .drm-pos.p1{color:#ffe878;font-size:13px}
    .drm-pos.p2{color:#e2e8f0;font-size:12px}
    .drm-pos.p3{color:#fdba74;font-size:12px}
    .drm-duo-names{display:flex;align-items:center;gap:5px;flex-wrap:nowrap;font-weight:800;font-size:11.5px}
    .drm-plus{color:#f472b6;font-weight:900}
    .drm-char{display:inline-block;padding:1px 5px;border-radius:4px;font-size:9.5px;font-weight:900;letter-spacing:.3px}
    .drm-char.aix{background:rgba(244,114,182,.25);color:#f9a8d4;border:1px solid rgba(244,114,182,.55)}
    .drm-char.aiz{background:rgba(56,189,248,.22);color:#7fe4ff;border:1px solid rgba(56,189,248,.5)}
    .drm-rank{font-weight:900;font-size:12px}
    .drm-score{font-family:Consolas,monospace;font-weight:900;font-size:12.5px;color:#ffe878;text-align:right}
    .drm-perf{display:inline-block;margin-left:4px;padding:1px 4px;border-radius:4px;background:rgba(250,204,21,.18);color:#fde047;border:1px solid rgba(250,204,21,.5);font-size:8.5px;font-weight:900}
    .drm-empty{padding:24px;text-align:center;color:#d8a6d9;font-size:12px}
    .drm-foot{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:10.5px;color:#f5b7dc}
  `;
  document.head.appendChild(st);
}

function buildDuoRankModal() {
  if (_duoModalEl) return _duoModalEl;
  injectDuoRankModalStyles();
  const root = document.createElement('div');
  root.id = 'duo-rank-modal';
  root.innerHTML = `
    <div class="drm-card" role="dialog" aria-modal="true" aria-label="Leaderboard Duo Raid 2P">
      <div class="drm-head">
        <h2>
          <span>🤝 LEADERBOARD DUO — RAID 2P</span>
          <span class="drm-pill sync" id="drm-status-pill">SINCRONIZANDO...</span>
        </h2>
        <div class="drm-actions">
          <button class="drm-btn" id="drm-refresh">↻ Atualizar</button>
          <button class="drm-close" id="drm-close">FECHAR</button>
        </div>
      </div>

      <div class="drm-filters">
        <span class="drm-badge-sub">RANKING ONLINE EXCLUSIVO DE RAIDS EM DUPLA (2 JOGADORES)</span>
        <div class="drm-diff-group" id="drm-diff-group"></div>
      </div>

      <div class="drm-table-wrap">
        <table class="drm-table">
          <thead>
            <tr>
              <th style="width:48px">#</th>
              <th>Dupla (P1 + P2)</th>
              <th>Operadoras</th>
              <th>Liga</th>
              <th>Tempo</th>
              <th>Rank</th>
              <th style="text-align:right">Pontos</th>
            </tr>
          </thead>
          <tbody id="drm-tbody"></tbody>
        </table>
      </div>

      <div class="drm-foot">
        <span id="drm-foot-left">Ranking Online Global de Duplas (Supabase)</span>
        <span>Derrote o chefe em Raid 2P para registrar o nome da dupla e os pontos!</span>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  _duoModalEl = root;

  root.addEventListener('click', (ev) => {
    if (ev.target === root) closeDuoRankModal();
  });
  root.querySelector('#drm-close').onclick = () => {
    sfx('mnav', 0.85);
    closeDuoRankModal();
  };
  root.querySelector('#drm-refresh').onclick = () => {
    sfx('mnav', 1.2);
    refreshOnlineDuoLeaderboard({ silent: false });
  };

  const diffGroup = root.querySelector('#drm-diff-group');
  for (const tb of DUO_LEAGUE_TABS) {
    const btn = document.createElement('button');
    btn.className = 'drm-chip';
    btn.dataset.league = tb.id;
    btn.textContent = tb.fullPt;
    btn.onclick = () => {
      sfx('mnav', 1.15);
      _duoModalLeague = tb.id;
      renderDuoRankModal();
    };
    diffGroup.appendChild(btn);
  }

  return root;
}

function renderDuoRankModal() {
  if (!_duoModalEl) return;
  const pill = _duoModalEl.querySelector('#drm-status-pill');
  if (duoSyncState === 'online') {
    pill.textContent = '● ONLINE • SUPABASE';
    pill.className = 'drm-pill on';
  } else if (duoSyncState === 'syncing') {
    pill.textContent = '↻ SINCRONIZANDO...';
    pill.className = 'drm-pill sync';
  } else {
    pill.textContent = '○ CACHE OFFLINE';
    pill.className = 'drm-pill off';
  }

  _duoModalEl.querySelectorAll('.drm-chip').forEach((btn) => {
    btn.classList.toggle('act', btn.dataset.league === _duoModalLeague);
  });

  const tbody = _duoModalEl.querySelector('#drm-tbody');
  const rows = getDuoLeaderboardEntries(_duoModalLeague).slice(0, 30);
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="drm-empty">Nenhuma Raid de Dupla registrada nesta liga ainda. Crie uma sala online e conquiste o #1!</td></tr>`;
  } else {
    tbody.innerHTML = rows.map((e, i) => {
      const posCls = i === 0 ? 'p1' : i === 1 ? 'p2' : i === 2 ? 'p3' : '';
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
      const perf = e.noDamage ? '<span class="drm-perf">NO DMG</span>' : '';
      return `
        <tr class="${e.player ? 'me' : ''}">
          <td class="drm-pos ${posCls}">${medal}</td>
          <td>
            <div class="drm-duo-names">
              <span>${escapeHtml(e.p1Name)}</span>
              <span class="drm-plus">+</span>
              <span>${escapeHtml(e.p2Name)}</span>
              ${perf}
            </div>
          </td>
          <td>
            <span class="drm-char ${e.p1Char}">${e.p1Char.toUpperCase()}</span>
            <span class="drm-char ${e.p2Char}">${e.p2Char.toUpperCase()}</span>
          </td>
          <td>${DIFF_LABELS[e.diff] || 'NORMAL'}</td>
          <td>${formatTimeDuo(e.timeSec)}</td>
          <td class="drm-rank" style="color:${getRankColor(e.rank)}">${escapeHtml(e.rank)}</td>
          <td class="drm-score">${e.score.toLocaleString('pt-BR')}</td>
        </tr>
      `;
    }).join('');
  }
  _duoModalEl.querySelector('#drm-foot-left').textContent =
    `Exibindo ${rows.length} dupla(s) • Ranking Online Exclusivo Raid 2P`;
}

export function openDuoRankModal() {
  const el = buildDuoRankModal();
  _duoModalLeague = activeDuoLeague || 'all';
  _duoModalOpen = true;
  el.classList.add('open');
  renderDuoRankModal();
  refreshOnlineDuoLeaderboard({ silent: false });
}

export function closeDuoRankModal() {
  _duoModalOpen = false;
  if (_duoModalEl) _duoModalEl.classList.remove('open');
}

export function isDuoRankModalOpen() {
  return _duoModalOpen;
}

export function duoRankKey(e) {
  if (!_duoModalOpen) return false;
  if (e.code === 'Backspace') {
    e.preventDefault();
    sfx('mnav', 0.85);
    closeDuoRankModal();
    return true;
  }
  return true;
}
