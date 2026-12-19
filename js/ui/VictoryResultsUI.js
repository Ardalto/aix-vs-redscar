/**
 * VictoryResultsUI — Pop-up de Vitória Sci-Fi estilo Boss Rush (sobre a Arena 3D ao vivo).
 * - Mantém a Arena 3D ao vivo com câmera inclinada 15° mais para baixo e personagem 100% visível à esquerda
 * - UI inteira em escala compacta (-20% / 0.80×) para enquadramento limpo sem cortar o personagem
 * - Contabiliza todos os marcos em tempo real no SCORE + Carimbo gigante de Rank com asas
 * - Após o Rank, exibe automaticamente cada item recebido/dropado e pontos de atributo em destaque
 *   no CENTRO da tela por 2 segundos cada (120 frames @ 60Hz), avançando automaticamente até liberar a saída
 * - Fileira inferior dos 8 Chefes: silhuetas para não enfrentados, retrato para enfrentados e
 *   X vermelho + DERROTADO / DEFEATED para chefes vencidos
 */

import { G, DIFS } from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { CFG } from '../core/ConfigManager.js';
import { readPadDirections, isActionPressed } from '../core/GamepadAdapter.js';
import { sfx } from '../core/AudioEngine.js';
import { lpt } from '../core/ViewportManager.js';
import {
  PROG, runRewards, combatTelemetry, TIME_RANK_TIERS, classifyTimeRank, getRankColor,
  ELEMENTS, getBossRosterProgress,
} from '../systems/ProgressionSystem.js';
import { MATERIAL_CATALOG } from '../systems/RoomDecorSystem.js';
import {
  runStats, getPlayerProfile, getPlayerWorldRankInfo,
} from '../systems/LeaderboardSystem.js';
import { getPlayerHeadImage } from './ContinueModalUI.js';

const ITEM_SPOTLIGHT_FRAMES = 120; // 2.0 segundos exatos @ 60Hz por item

let _hooks = {
  onRematchBoss: () => {},
  onGoLab: () => {},
  onGoLeaderboard: () => {},
  onGoMenu: () => {},
};

let _menuRects = [];

export const victoryUI = {
  active: false,
  tick: 0,
  phase: 'idle', // 'idle' | 'intro' | 'tally' | 'pre_stamp' | 'stamp' | 'items_showcase' | 'done'
  phaseTick: 0,
  rows: [],
  rowIdx: 0,
  rowTick: 0,
  committedScore: 0,
  displayedScore: 0,
  targetScore: 0,
  stampScale: 3.0,
  stampFlash: 0,
  stampShake: 0,
  showcaseItems: [],
  showcaseIdx: 0,
  showcaseTick: 0,
  menuChoice: 0,
};

export function setVictoryUIHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function isVictoryUIOpen() {
  return !!victoryUI.active;
}

export function closeVictoryResults() {
  victoryUI.active = false;
  victoryUI.phase = 'idle';
  G.victoryCamera = false;
  _menuRects = [];
}

function formatNum(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-US');
}

function formatArcadeTime(sec, frames) {
  const totalCs = Math.max(0, Math.round(((frames || sec * 60) / 60) * 100));
  const mins = Math.floor(totalCs / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${String(mins).padStart(2, '0')}'${String(secs).padStart(2, '0')}"${String(cs).padStart(2, '0')}`;
}

function drawRoundedRectPath(g, x, y, w, h, r = 10) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

function buildScoreBreakdown() {
  const en = CFG.lang === 'en';
  const diff = DIFS[runRewards.diffCode] || DIFS[CFG.df] || DIFS.n;
  const diffMult = Number(runRewards.diffMult || diff.scoreMult || 1);
  const timeSec = Math.max(1, Number(runRewards.timeSec) || Math.max(1, Math.round((runStats.fightFrames || 60) / 60)));
  const timeRank = classifyTimeRank(timeSec);
  const tier = TIME_RANK_TIERS.find((t) => t.rank === timeRank) || TIME_RANK_TIERS[TIME_RANK_TIERS.length - 1];
  const speedPrecision = Math.max(0, Math.round((90 - Math.min(90, timeSec)) * 2.2));
  const rawBase = tier.baseScore + speedPrecision;
  const weakPct = Math.max(0, Number(runRewards.weaknessBonusPct) || 0);
  const ndPct = Math.max(0, Number(runRewards.noDamageBonusPct) || 0);
  const rawWeak = Math.round(rawBase * (weakPct / 100));
  const rawNoDmg = Math.round(rawBase * (ndPct / 100));
  const rawCombo = Math.max(0, Math.round(Number(runRewards.comboBonusScore) || 0));
  const maxCombo = Math.max(0, Number(runRewards.maxCombo) || 0);
  const comboMult = Number(runRewards.comboMult || 1);
  const comboRank = runRewards.comboRank || 'C';
  const totalScore = Math.max(100, Math.round(Number(runRewards.score) || rawBase));

  let timePts, comboPts, stylePts, noDmgPts, diffPts;
  if (diffMult >= 1) {
    timePts = rawBase;
    comboPts = rawCombo;
    stylePts = rawWeak;
    noDmgPts = rawNoDmg;
    diffPts = Math.max(0, totalScore - (timePts + comboPts + stylePts + noDmgPts));
  } else {
    timePts = Math.round(rawBase * diffMult);
    comboPts = Math.round(rawCombo * diffMult);
    stylePts = Math.round(rawWeak * diffMult);
    noDmgPts = Math.round(rawNoDmg * diffMult);
    diffPts = Math.max(0, totalScore - (timePts + comboPts + stylePts + noDmgPts));
  }

  const diffFix = totalScore - (timePts + comboPts + stylePts + noDmgPts + diffPts);
  timePts = Math.max(0, timePts + diffFix);

  const styleRank = weakPct >= 7 ? 'S' : weakPct >= 4 ? 'A' : (combatTelemetry.chargedShots >= 3 ? 'B' : 'C');
  const hits = runStats.hitsTaken | 0;
  const ndRank = hits === 0 ? 'S' : hits <= 2 ? 'A' : hits <= 5 ? 'B' : 'C';
  const diffRank = diff.code === 'x' ? 'SSS' : diff.code === 'h' ? 'S' : diff.code === 'n' ? 'A' : 'B';
  const diffName = en
    ? ({ e: 'EASY', n: 'NORMAL', h: 'HARD', x: 'HUNTER' }[diff.code] || 'NORMAL')
    : ({ e: 'FÁCIL', n: 'NORMAL', h: 'DIFÍCIL', x: 'CAÇADOR' }[diff.code] || 'NORMAL');
  const deaths = G.bossDeaths | 0;
  const roster = getBossRosterProgress();

  return {
    totalScore,
    rows: [
      {
        id: 'time',
        label: en ? 'CLEAR TIME:' : 'TEMPO DE LUTA:',
        valueText: formatArcadeTime(timeSec, runStats.fightFrames),
        labelCol: '#fde047',
        valCol: '#fde047',
        pts: timePts,
        rank: timeRank,
        duration: 24,
        shown: false,
        done: false,
        curPts: 0,
        rankPop: 0,
      },
      {
        id: 'bosses',
        label: en ? 'BOSSES DEFEATED:' : 'CHEFES DERROTADOS:',
        valueText: `${String(roster.defeatedCount).padStart(2, '0')} / ${String(roster.totalCount).padStart(2, '0')}`,
        labelCol: '#38bdf8',
        valCol: '#38bdf8',
        pts: 0,
        rank: null,
        infoOnly: true,
        duration: 14,
        shown: false,
        done: false,
        curPts: 0,
        rankPop: 0,
      },
      {
        id: 'combo',
        label: en ? 'COMBO & MULT:' : 'COMBO & MULT:',
        valueText: `${maxCombo} HITS ×${comboMult.toFixed(2)}`,
        labelCol: '#fb923c',
        valCol: '#fdba74',
        pts: comboPts,
        rank: comboRank,
        duration: comboPts > 0 ? 24 : 14,
        shown: false,
        done: false,
        curPts: 0,
        rankPop: 0,
      },
      {
        id: 'style',
        label: en ? 'STYLE / WEAKNESS:' : 'ESTILO / FRAQUEZA:',
        valueText: weakPct > 0 ? `+${weakPct}% ELEM` : `${combatTelemetry.chargedShots | 0} CHG`,
        labelCol: '#67e8f9',
        valCol: '#e0f2fe',
        pts: stylePts,
        rank: styleRank,
        duration: stylePts > 0 ? 22 : 14,
        shown: false,
        done: false,
        curPts: 0,
        rankPop: 0,
      },
      {
        id: 'nodmg',
        label: en ? 'DAMAGE / DEFENSE:' : 'DANO / DEFESA:',
        valueText: hits === 0 ? (en ? 'PERFECT (+20%)' : 'PERFECT (+20%)') : `${String(hits).padStart(2, '0')} HITS`,
        labelCol: hits === 0 ? '#fde047' : '#ff4d5a',
        valCol: hits === 0 ? '#fef08a' : '#ff5a67',
        pts: noDmgPts,
        rank: ndRank,
        duration: noDmgPts > 0 ? 22 : 14,
        shown: false,
        done: false,
        curPts: 0,
        rankPop: 0,
      },
      {
        id: 'diff',
        label: runRewards.encounter
          ? `FIELD ${runRewards.encounter.fieldNum} • ${en ? runRewards.encounter.badgeEn : runRewards.encounter.badgePt}:`
          : (en ? `DIFFICULTY (${diffName}):` : `DIFICULDADE (${diffName}):`),
        valueText: runRewards.encounter
          ? `DIFF ${runRewards.encounter.effectiveDiff.toFixed(2)}  •  ${en ? 'RETRIES' : 'MORTES'}: ${String(deaths).padStart(2, '0')}`
          : `×${diffMult.toFixed(2)}  •  ${en ? 'RETRIES' : 'MORTES'}: ${String(deaths).padStart(2, '0')}`,
        labelCol: (runRewards.encounter && runRewards.encounter.color) || '#fbbf24',
        valCol: '#fed7aa',
        pts: diffPts,
        rank: diffRank,
        duration: diffPts > 0 ? 24 : 14,
        shown: false,
        done: false,
        curPts: 0,
        rankPop: 0,
      },
    ],
  };
}

/**
 * Monta a fila sequencial de itens que aparecerão automaticamente em destaque no centro da tela
 * por 2 segundos cada após a contabilidade dos marcos e do Rank.
 */
function buildShowcaseQueue(en) {
  const queue = [];

  // 1. Peça / Arma dropada do chefe
  const dp = runRewards.droppedPart;
  if (dp) {
    const el = ELEMENTS[dp.element] || ELEMENTS.fire;
    queue.push({
      kind: 'part',
      slot: dp.slot || 'weapon',
      color: el.color,
      category: en ? 'BOSS DROP' : 'DROP DO CHEFE',
      label: en ? dp.nameEn : dp.namePt,
      badge: dp.isNew ? (en ? 'NEW ITEM!' : 'NOVO ITEM!') : `+${dp.bonusXp} XP`,
      desc: dp.isNew
        ? (en ? `ELEMENT: ${el.en}  •  STORED IN BAG` : `ELEMENTO: ${el.pt}  •  GUARDADO NA BOLSA`)
        : (en ? `UPGRADE XP +${dp.bonusXp}  •  +${dp.scrapBonus} PARTS` : `XP DE PEÇA +${dp.bonusXp}  •  +${dp.scrapBonus} PEÇAS`),
      highlight: true,
    });
  }

  // 2. Itens dropados com Raridade (Comum / Incomum / Raro / Legendário)
  const rDrops = Array.isArray(runRewards.rarityDrops) ? runRewards.rarityDrops : [];
  if (rDrops.length) {
    for (const d of rDrops) {
      queue.push({
        kind: d.type === 'material' ? 'material' : (d.type === 'part' ? 'part' : 'scrap'),
        matId: d.type === 'material' ? d.id : undefined,
        slot: d.type === 'part' ? 'weapon' : undefined,
        color: d.rarityColor || '#cbd5e1',
        category: `${en ? d.rarityEn : d.rarityPt}  •  ${en ? 'DROP' : 'ITEM DROPADO'}`,
        label: en ? d.en : d.pt,
        badge: d.isNew ? (en ? 'NEW!' : 'NOVO!') : (d.qty > 1 ? `x${d.qty}` : (en ? d.rarityEn : d.rarityPt)),
        desc: `${en ? 'RARITY' : 'RARIDADE'}: ${en ? d.rarityEn : d.rarityPt}${runRewards.encounter ? `  •  FIELD ${runRewards.encounter.fieldNum}` : ''}`,
        highlight: d.rarity === 'rare' || d.rarity === 'legendary',
      });
    }
  } else {
    const mats = Array.isArray(runRewards.droppedMaterials) ? runRewards.droppedMaterials : [];
    for (const m of mats) {
      const def = MATERIAL_CATALOG[m.id];
      if (!def) continue;
      queue.push({
        kind: 'material',
        matId: m.id,
        color: def.color,
        category: en ? 'MATERIAL ACQUIRED' : 'MATERIAL RECEBIDO',
        label: en ? def.en : def.pt,
        badge: `x${m.qty}`,
        desc: en ? def.descEn : def.descPt,
        highlight: false,
      });
    }
  }

  // 3. Peças de Oficina (Scrap)
  if ((runRewards.scrapGained || 0) > 0) {
    queue.push({
      kind: 'scrap',
      color: '#fde047',
      category: en ? 'WORKSHOP CURRENCY' : 'PEÇAS DE OFICINA',
      label: en ? 'WORKSHOP PARTS' : 'PEÇAS DE OFICINA',
      badge: `+${formatNum(runRewards.scrapGained)}`,
      desc: en ? `TOTAL HELD: ${formatNum(PROG.scrap || 0)} PARTS` : `TOTAL ACUMULADO: ${formatNum(PROG.scrap || 0)} PEÇAS`,
      highlight: false,
    });
  }

  // 4. Pontos de Atributo ganhos + total acumulado para distribuir
  if ((runRewards.attrPtsGained || 0) > 0 || (PROG.attrPoints || 0) > 0) {
    const gained = runRewards.attrPtsGained || 0;
    const total = PROG.attrPoints || 0;
    queue.push({
      kind: 'attr',
      color: '#58f09c',
      category: en ? 'ATTRIBUTE POINTS' : 'PONTOS DE ATRIBUTO',
      label: en ? 'POINTS TO DISTRIBUTE' : 'PONTOS P/ DISTRIBUIR',
      badge: gained > 0 ? `+${formatNum(gained)} PTS` : `${formatNum(total)} PTS`,
      desc: en
        ? `ACCUMULATED TOTAL: ${formatNum(total)} PTS (LAB / ATTRIBUTES)`
        : `TOTAL ACUMULADO: ${formatNum(total)} PTS (LABORATÓRIO)`,
      highlight: true,
    });
  }

  return queue;
}

function startItemsShowcaseOrFinish() {
  const en = CFG.lang === 'en';
  victoryUI.showcaseItems = buildShowcaseQueue(en);
  victoryUI.showcaseIdx = 0;
  victoryUI.showcaseTick = 0;

  if (victoryUI.showcaseItems.length > 0) {
    victoryUI.phase = 'items_showcase';
    victoryUI.phaseTick = 0;
    const first = victoryUI.showcaseItems[0];
    sfx(first && first.highlight ? 'oconn' : 'mok', 1.05, 0.78);
  } else {
    victoryUI.phase = 'done';
    victoryUI.phaseTick = 0;
  }
}

function advanceShowcaseItem() {
  victoryUI.showcaseIdx++;
  victoryUI.showcaseTick = 0;
  if (victoryUI.showcaseIdx >= victoryUI.showcaseItems.length) {
    victoryUI.phase = 'done';
    victoryUI.phaseTick = 0;
    sfx('mok', 1.15, 0.65);
  } else {
    const cur = victoryUI.showcaseItems[victoryUI.showcaseIdx];
    sfx(cur && cur.highlight ? 'oconn' : 'mok', 1.0 + victoryUI.showcaseIdx * 0.06, 0.75);
  }
}

export function openVictoryResults() {
  const bd = buildScoreBreakdown();
  victoryUI.active = true;
  victoryUI.tick = 0;
  victoryUI.phase = 'intro';
  victoryUI.phaseTick = 0;
  victoryUI.rows = bd.rows;
  victoryUI.rowIdx = 0;
  victoryUI.rowTick = 0;
  victoryUI.committedScore = 0;
  victoryUI.displayedScore = 0;
  victoryUI.targetScore = bd.totalScore;
  victoryUI.stampScale = 3.0;
  victoryUI.stampFlash = 0;
  victoryUI.stampShake = 0;
  victoryUI.showcaseItems = [];
  victoryUI.showcaseIdx = 0;
  victoryUI.showcaseTick = 0;
  victoryUI.menuChoice = 0;
  G.victoryCamera = true;
  _menuRects = [];
}

function fastForwardToStamp() {
  if (victoryUI.phase === 'done' || victoryUI.phase === 'stamp' || victoryUI.phase === 'items_showcase') return;
  for (const r of victoryUI.rows) {
    r.shown = true;
    r.done = true;
    r.curPts = r.pts;
    r.rankPop = 1;
  }
  victoryUI.rowIdx = victoryUI.rows.length;
  victoryUI.committedScore = victoryUI.targetScore;
  victoryUI.displayedScore = victoryUI.targetScore;
  triggerRankStamp();
}

function triggerRankStamp() {
  victoryUI.phase = 'stamp';
  victoryUI.phaseTick = 0;
  victoryUI.stampScale = 2.9;
  victoryUI.stampFlash = 1.0;
  victoryUI.stampShake = 11;
  sfx('bomb', 0.85, 0.82);
  sfx('win', 1.0, 0.92);
}

export function stepVictoryResults() {
  if (!victoryUI.active) return;
  victoryUI.tick++;
  victoryUI.phaseTick++;

  if (victoryUI.stampFlash > 0) victoryUI.stampFlash = Math.max(0, victoryUI.stampFlash - 0.048);
  if (victoryUI.stampShake > 0) victoryUI.stampShake = Math.max(0, victoryUI.stampShake - 0.85);

  for (const r of victoryUI.rows) {
    if (r.done && r.rank && r.rankPop < 1) {
      r.rankPop = Math.min(1, r.rankPop + 0.16);
    }
  }

  if (victoryUI.phase === 'intro') {
    if (victoryUI.phaseTick >= 16) {
      victoryUI.phase = 'tally';
      victoryUI.phaseTick = 0;
      victoryUI.rowIdx = 0;
      victoryUI.rowTick = 0;
    }
    return;
  }

  if (victoryUI.phase === 'tally') {
    const row = victoryUI.rows[victoryUI.rowIdx];
    if (!row) {
      victoryUI.phase = 'pre_stamp';
      victoryUI.phaseTick = 0;
      return;
    }
    if (!row.shown) {
      row.shown = true;
      sfx('mnav', 0.96 + victoryUI.rowIdx * 0.07, 0.65);
    }
    victoryUI.rowTick++;
    const dur = Math.max(10, row.duration || 22);
    const u = Math.min(1, victoryUI.rowTick / dur);
    const ease = 1 - Math.pow(1 - u, 2.3);

    if (!row.done) {
      const nextVal = Math.round(row.pts * ease);
      if (nextVal !== row.curPts && (victoryUI.rowTick % 3 === 0)) {
        sfx('bar', 0.95 + victoryUI.rowIdx * 0.12 + u * 0.3, 0.5);
      }
      row.curPts = nextVal;
      victoryUI.displayedScore = victoryUI.committedScore + row.curPts;

      if (u >= 1) {
        row.done = true;
        row.curPts = row.pts;
        victoryUI.committedScore += row.pts;
        victoryUI.displayedScore = victoryUI.committedScore;
        row.rankPop = 0.08;
        sfx('mok', 1.04 + victoryUI.rowIdx * 0.07, 0.62);
      }
    } else if (victoryUI.rowTick >= dur + 10) {
      victoryUI.rowIdx++;
      victoryUI.rowTick = 0;
      if (victoryUI.rowIdx >= victoryUI.rows.length) {
        victoryUI.phase = 'pre_stamp';
        victoryUI.phaseTick = 0;
      }
    }
    return;
  }

  if (victoryUI.phase === 'pre_stamp') {
    if (victoryUI.phaseTick >= 14) {
      triggerRankStamp();
    }
    return;
  }

  if (victoryUI.phase === 'stamp') {
    const u = Math.min(1, victoryUI.phaseTick / 12);
    if (u < 0.75) {
      const p = u / 0.75;
      victoryUI.stampScale = 2.9 - (2.9 - 0.94) * (p * p * p);
    } else {
      const p = (u - 0.75) / 0.25;
      victoryUI.stampScale = 0.94 + 0.06 * p;
    }
    // Pequena pausa após estampar o Rank para apreciar antes de iniciar os itens no centro
    if (victoryUI.phaseTick >= 36) {
      victoryUI.stampScale = 1.0;
      startItemsShowcaseOrFinish();
    }
    return;
  }

  if (victoryUI.phase === 'items_showcase') {
    victoryUI.showcaseTick++;
    if (victoryUI.showcaseTick >= ITEM_SPOTLIGHT_FRAMES) {
      advanceShowcaseItem();
    }
  }
}

function getMenuItems() {
  const en = CFG.lang === 'en';
  const nxt = runRewards.nextEncounterPreview;
  const nextLabel = nxt
    ? (nxt.stageInField === 'greatboss'
      ? (en ? `FIELD ${nxt.fieldNum}: GREATBOSS` : `FIELD ${nxt.fieldNum}: GREATBOSS`)
      : (en ? `NEXT: FIELD ${nxt.fieldNum}` : `PRÓXIMO: FIELD ${nxt.fieldNum}`))
    : (en ? 'NEXT BOSS / REMATCH' : 'PRÓXIMO BOSS');
  return [
    { id: 'rematch', label: nextLabel },
    { id: 'lab',     label: en ? 'LABORATORY'          : 'LABORATÓRIO' },
    { id: 'lb',      label: en ? 'LEADERBOARDS'        : 'LEADERBOARD' },
    { id: 'menu',    label: en ? 'MAIN MENU'           : 'MENU PRINCIPAL' },
  ];
}

function executeMenuChoice() {
  const items = getMenuItems();
  const chosen = items[victoryUI.menuChoice] || items[0];
  sfx('mok');
  closeVictoryResults();
  if (chosen.id === 'rematch') _hooks.onRematchBoss();
  else if (chosen.id === 'lab') _hooks.onGoLab();
  else if (chosen.id === 'lb') _hooks.onGoLeaderboard();
  else _hooks.onGoMenu();
}

export function victoryKey(e) {
  if (!victoryUI.active) return false;
  const c = e.code;
  if (victoryUI.phase === 'items_showcase') {
    if ((c === 'Enter' || c === 'Space' || c === 'KeyZ' || c === 'KeyJ') && !e.repeat && victoryUI.showcaseTick > 10) {
      e.preventDefault();
      advanceShowcaseItem();
    }
    return true;
  }
  if (victoryUI.phase !== 'done') {
    if ((c === 'Enter' || c === 'Space' || c === 'KeyZ' || c === 'KeyJ') && !e.repeat && victoryUI.tick > 10) {
      e.preventDefault();
      fastForwardToStamp();
    }
    return true;
  }
  const count = getMenuItems().length;
  if ((c === 'ArrowLeft' || c === 'KeyA' || c === 'ArrowUp' || c === 'KeyW') && !e.repeat) {
    e.preventDefault();
    victoryUI.menuChoice = (victoryUI.menuChoice - 1 + count) % count;
    sfx('mnav');
    return true;
  }
  if ((c === 'ArrowRight' || c === 'KeyD' || c === 'ArrowDown' || c === 'KeyS') && !e.repeat) {
    e.preventDefault();
    victoryUI.menuChoice = (victoryUI.menuChoice + 1) % count;
    sfx('mnav');
    return true;
  }
  if ((c === 'Enter' || c === 'Space' || c === 'KeyZ' || c === 'KeyJ') && !e.repeat) {
    e.preventDefault();
    executeMenuChoice();
    return true;
  }
  if (c === 'Escape' && !e.repeat) {
    e.preventDefault();
    victoryUI.menuChoice = count - 1;
    executeMenuChoice();
    return true;
  }
  return true;
}

export function victoryPad(gp, B) {
  if (!victoryUI.active) return false;
  const PG = G.PG;
  const dirs = readPadDirections(gp, CFG.gdz, CFG.gp);
  const prev = dirs.L || dirs.U;
  const next = dirs.R || dirs.DN;
  const ok = isActionPressed(gp, CFG.gp.J, CFG.gdz) || isActionPressed(gp, CFG.gp.P, CFG.gdz) || B(0) || B(9) || B(7) || (CFG.gpProfile === 'retro' && isActionPressed(gp, CFG.gp.S, CFG.gdz));

  if (victoryUI.phase === 'items_showcase') {
    if (ok && !PG.vOk && victoryUI.showcaseTick > 10) advanceShowcaseItem();
    PG.vOk = ok;
    return true;
  }
  if (victoryUI.phase !== 'done') {
    if (ok && !PG.vOk && victoryUI.tick > 10) fastForwardToStamp();
    PG.vOk = ok;
    return true;
  }

  const count = getMenuItems().length;
  if (prev && !PG.vUp) {
    victoryUI.menuChoice = (victoryUI.menuChoice - 1 + count) % count;
    sfx('mnav');
  } else if (next && !PG.vDn) {
    victoryUI.menuChoice = (victoryUI.menuChoice + 1) % count;
    sfx('mnav');
  } else if (ok && !PG.vOk) {
    executeMenuChoice();
  }
  PG.vUp = prev;
  PG.vDn = next;
  PG.vOk = ok;
  return true;
}

export function victoryPointer(e) {
  if (!victoryUI.active) return false;
  if (victoryUI.phase === 'items_showcase') {
    if (victoryUI.showcaseTick > 10) advanceShowcaseItem();
    return true;
  }
  if (victoryUI.phase !== 'done') {
    if (victoryUI.tick > 10) fastForwardToStamp();
    return true;
  }
  const lp = lpt(e);
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const hx = ((lp.x - G.CVR.x) * hdW) / Math.max(1, G.CVR.w);
  const hy = ((lp.y - G.CVR.y) * hdH) / Math.max(1, G.CVR.h);

  for (const r of _menuRects) {
    if (hx >= r.x && hx <= r.x + r.w && hy >= r.y && hy <= r.y + r.h) {
      victoryUI.menuChoice = r.index;
      executeMenuChoice();
      return true;
    }
  }
  return true;
}

/**
 * Desenha um ícone pixel-art/vetorial nítido para o item em destaque no centro da tela.
 */
function drawItemCardIcon(g, card, cx, cy, size) {
  const s = size * 0.5;
  g.save();
  g.translate(cx, cy);

  if (card.kind === 'part') {
    g.fillStyle = card.color;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    if (card.slot === 'helmet') {
      g.beginPath();
      g.arc(0, -1, s * 0.68, Math.PI, 0);
      g.lineTo(s * 0.68, s * 0.45);
      g.lineTo(s * 0.25, s * 0.45);
      g.lineTo(s * 0.15, s * 0.15);
      g.lineTo(-s * 0.15, s * 0.15);
      g.lineTo(-s * 0.25, s * 0.45);
      g.lineTo(-s * 0.68, s * 0.45);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = '#071426';
      g.fillRect(-s * 0.42, -s * 0.08, s * 0.84, s * 0.28);
      g.fillStyle = '#fef08a';
      g.fillRect(-s * 0.12, -s * 0.54, s * 0.24, s * 0.28);
    } else if (card.slot === 'chest') {
      g.beginPath();
      g.moveTo(-s * 0.68, -s * 0.52);
      g.lineTo(s * 0.68, -s * 0.52);
      g.lineTo(s * 0.5, s * 0.58);
      g.lineTo(0, s * 0.72);
      g.lineTo(-s * 0.5, s * 0.58);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, -s * 0.05, s * 0.22, 0, Math.PI * 2);
      g.fill();
    } else if (card.slot === 'arms') {
      g.fillRect(-s * 0.56, -s * 0.36, s * 1.12, s * 0.76);
      g.strokeRect(-s * 0.56, -s * 0.36, s * 1.12, s * 0.76);
      g.fillStyle = '#fef08a';
      g.fillRect(s * 0.24, -s * 0.22, s * 0.26, s * 0.44);
    } else if (card.slot === 'legs') {
      g.beginPath();
      g.moveTo(-s * 0.35, -s * 0.6);
      g.lineTo(s * 0.25, -s * 0.6);
      g.lineTo(s * 0.25, s * 0.18);
      g.lineTo(s * 0.68, s * 0.34);
      g.lineTo(s * 0.68, s * 0.62);
      g.lineTo(-s * 0.45, s * 0.62);
      g.closePath();
      g.fill();
      g.stroke();
    } else {
      g.fillRect(-s * 0.65, -s * 0.28, s * 1.05, s * 0.56);
      g.strokeRect(-s * 0.65, -s * 0.28, s * 1.05, s * 0.56);
      g.fillStyle = '#fef08a';
      g.fillRect(s * 0.36, -s * 0.20, s * 0.34, s * 0.40);
      g.fillStyle = '#ffffff';
      g.fillRect(-s * 0.40, -s * 0.10, s * 0.45, s * 0.20);
    }
  } else if (card.kind === 'material') {
    g.fillStyle = card.color;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.8;
    if (card.matId === 'titanium_alloy') {
      g.beginPath();
      g.moveTo(-s * 0.55, -s * 0.38);
      g.lineTo(s * 0.55, -s * 0.38);
      g.lineTo(s * 0.72, s * 0.38);
      g.lineTo(-s * 0.72, s * 0.38);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.fillRect(-s * 0.42, -s * 0.24, s * 0.84, s * 0.14);
    } else if (card.matId === 'volt_coil') {
      g.beginPath();
      g.moveTo(s * 0.12, -s * 0.72);
      g.lineTo(-s * 0.48, s * 0.08);
      g.lineTo(-s * 0.02, s * 0.08);
      g.lineTo(-s * 0.16, s * 0.72);
      g.lineTo(s * 0.48, -s * 0.12);
      g.lineTo(s * 0.02, -s * 0.12);
      g.closePath();
      g.fill();
      g.stroke();
    } else {
      g.beginPath();
      g.moveTo(0, -s * 0.74);
      g.lineTo(s * 0.58, 0);
      g.lineTo(0, s * 0.74);
      g.lineTo(-s * 0.58, 0);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.65)';
      g.beginPath();
      g.moveTo(0, -s * 0.42);
      g.lineTo(s * 0.26, -s * 0.04);
      g.lineTo(0, s * 0.16);
      g.lineTo(-s * 0.26, -s * 0.04);
      g.closePath();
      g.fill();
    }
  } else if (card.kind === 'scrap') {
    g.fillStyle = '#fde047';
    g.strokeStyle = '#78350f';
    g.lineWidth = 1.8;
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.fillRect(-s * 0.18, -s * 0.72, s * 0.36, s * 1.44);
      g.restore();
    }
    g.beginPath();
    g.arc(0, 0, s * 0.52, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#071b33';
    g.beginPath();
    g.arc(0, 0, s * 0.22, 0, Math.PI * 2);
    g.fill();
  } else if (card.kind === 'attr') {
    // Estrela brilhante de Pontos de Atributo
    const grd = g.createRadialGradient(0, 0, 2, 0, 0, s * 0.78);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.45, '#fde047');
    grd.addColorStop(1, '#22c55e');
    g.fillStyle = grd;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.8;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? s * 0.76 : s * 0.34;
      const ang = (i * Math.PI) / 4 - Math.PI * 0.5;
      if (i === 0) g.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      else g.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();
}

/**
 * Desenha o modal automático em destaque no CENTRO da tela para cada item recebido (2s cada).
 */
function drawItemSpotlightCenter(g, hdW, hdH, en) {
  if (victoryUI.phase !== 'items_showcase') return;
  const item = victoryUI.showcaseItems[victoryUI.showcaseIdx];
  if (!item) return;

  const t = victoryUI.showcaseTick;
  const total = ITEM_SPOTLIGHT_FRAMES;
  const enter = Math.min(1, t / 12);
  const exit = t > total - 12 ? Math.max(0, (total - t) / 12) : 1;
  const alpha = Math.min(1, enter) * exit;
  const popScale = enter < 1
    ? (0.72 + 0.32 * (1 - Math.pow(1 - enter, 3)))
    : exit < 1
      ? (0.88 + 0.12 * exit)
      : 1.0;

  const cx = hdW * 0.5;
  const cy = hdH * 0.5;
  const cw = Math.min(hdW - 56, 396);
  const ch = 204;

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = alpha;

  // Foco sutil atrás do card central
  g.fillStyle = `rgba(3, 10, 22, ${(0.42 * alpha).toFixed(3)})`;
  g.fillRect(0, 0, hdW, hdH);

  g.translate(cx, cy);
  g.scale(popScale, popScale);

  // Raios rotativos de destaque atrás do card
  g.save();
  g.rotate(victoryUI.tick * 0.015);
  for (let i = 0; i < 10; i++) {
    g.rotate((Math.PI * 2) / 10);
    const rg = g.createLinearGradient(0, 0, 165, 0);
    rg.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    rg.addColorStop(0.5, 'rgba(56, 189, 248, 0.08)');
    rg.addColorStop(1, 'rgba(56, 189, 248, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.moveTo(0, -5);
    g.lineTo(165, -22);
    g.lineTo(165, 22);
    g.lineTo(0, 5);
    g.closePath();
    g.fill();
  }
  g.restore();

  // Painel central chanfrado
  const x = -cw * 0.5;
  const y = -ch * 0.5;
  drawRoundedRectPath(g, x, y, cw, ch, 14);
  const bg = g.createLinearGradient(x, y, x, y + ch);
  bg.addColorStop(0, 'rgba(7, 28, 56, 0.96)');
  bg.addColorStop(1, 'rgba(4, 16, 34, 0.98)');
  g.fillStyle = bg;
  g.fill();
  g.shadowColor = item.color;
  g.shadowBlur = 18;
  g.lineWidth = 2.6;
  g.strokeStyle = item.color;
  g.stroke();
  g.shadowBlur = 0;

  // Cabeçalho da categoria + contador (1/N)
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = '700 11px AixPixel, "Segoe UI", monospace';
  g.fillStyle = item.color;
  g.fillText(item.category, x + 18, y + 22);

  g.textAlign = 'right';
  g.fillStyle = '#94a3b8';
  g.fillText(`${victoryUI.showcaseIdx + 1} / ${victoryUI.showcaseItems.length}`, x + cw - 18, y + 22);

  g.fillStyle = 'rgba(56, 189, 248, 0.25)';
  g.fillRect(x + 16, y + 36, cw - 32, 1);

  // Moldura quadrada do ícone do item
  const iconBox = 82;
  const ibX = x + 22;
  const ibY = y + 54;
  drawRoundedRectPath(g, ibX, ibY, iconBox, iconBox, 10);
  const ibGrad = g.createRadialGradient(ibX + iconBox * 0.5, ibY + iconBox * 0.5, 6, ibX + iconBox * 0.5, ibY + iconBox * 0.5, iconBox * 0.72);
  ibGrad.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
  ibGrad.addColorStop(1, 'rgba(3, 12, 26, 0.96)');
  g.fillStyle = ibGrad;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = item.color;
  g.stroke();

  drawItemCardIcon(g, item, ibX + iconBox * 0.5, ibY + iconBox * 0.5, 64);

  // Nome do item + Badge grande + Descrição
  const tx = ibX + iconBox + 18;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = '900 22px Impact, "Arial Black", sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText(item.label, tx, ibY + 20);

  // Badge de destaque (NOVO! / x1 / +64 / +29 PTS)
  g.font = '700 16px AixPixel, "Segoe UI", monospace';
  g.fillStyle = item.highlight ? '#fde047' : item.color;
  g.fillText(item.badge, tx, ibY + 48);

  g.font = '600 12px "Segoe UI", system-ui, sans-serif';
  g.fillStyle = '#cbd5e1';
  g.fillText(item.desc, tx, ibY + 72);

  // Barra de tempo regressiva de 2 segundos na base do card
  const barX = x + 18;
  const barY = y + ch - 20;
  const barW = cw - 36;
  const barH = 6;
  const rem = Math.max(0, Math.min(1, 1 - t / total));
  g.fillStyle = 'rgba(2, 8, 18, 0.85)';
  g.fillRect(barX, barY, barW, barH);
  g.fillStyle = item.color;
  g.fillRect(barX + 1, barY + 1, Math.round((barW - 2) * rem), barH - 2);

  g.restore();
}

/**
 * Desenha silhuetas mecânicas distintas para chefes ainda não enfrentados.
 */
function drawBossSilhouette(g, boss, x, y, size) {
  const cx = x + size * 0.5;
  const cy = y + size * 0.52;
  const r = size * 0.36;

  g.save();
  const bg = g.createRadialGradient(cx, cy - 4, 4, cx, cy, size * 0.65);
  bg.addColorStop(0, '#102846');
  bg.addColorStop(1, '#040b16');
  g.fillStyle = bg;
  g.fillRect(x, y, size, size);

  g.fillStyle = '#02060d';
  g.strokeStyle = 'rgba(56, 189, 248, 0.42)';
  g.lineWidth = 1.4;

  g.beginPath();
  if (boss.silhouette === 'bull') {
    g.moveTo(cx - r * 1.1, cy - r * 0.9);
    g.lineTo(cx - r * 0.52, cy - r * 0.45);
    g.lineTo(cx + r * 0.52, cy - r * 0.45);
    g.lineTo(cx + r * 1.1, cy - r * 0.9);
    g.lineTo(cx + r * 0.92, cy - r * 0.1);
    g.lineTo(cx + r * 0.85, cy + r * 1.05);
    g.lineTo(cx - r * 0.85, cy + r * 1.05);
    g.lineTo(cx - r * 0.92, cy - r * 0.1);
  } else if (boss.silhouette === 'vessel') {
    g.moveTo(cx, cy - r * 1.05);
    g.lineTo(cx + r * 0.56, cy - r * 0.38);
    g.lineTo(cx + r * 1.02, cy + r * 0.18);
    g.lineTo(cx + r * 0.88, cy + r * 1.05);
    g.lineTo(cx - r * 0.88, cy + r * 1.05);
    g.lineTo(cx - r * 1.02, cy + r * 0.18);
    g.lineTo(cx - r * 0.56, cy - r * 0.38);
  } else if (boss.silhouette === 'phantom') {
    g.moveTo(cx, cy - r * 1.02);
    g.lineTo(cx + r * 0.88, cy - r * 0.62);
    g.lineTo(cx + r * 0.62, cy + r * 0.15);
    g.lineTo(cx + r * 0.96, cy + r * 1.05);
    g.lineTo(cx - r * 0.96, cy + r * 1.05);
    g.lineTo(cx - r * 0.62, cy + r * 0.15);
    g.lineTo(cx - r * 0.88, cy - r * 0.62);
  } else if (boss.silhouette === 'titan') {
    g.moveTo(cx - r * 0.45, cy - r * 0.92);
    g.lineTo(cx + r * 0.45, cy - r * 0.92);
    g.lineTo(cx + r * 0.58, cy - r * 0.34);
    g.lineTo(cx + r * 1.1, cy - r * 0.22);
    g.lineTo(cx + r * 1.04, cy + r * 1.05);
    g.lineTo(cx - r * 1.04, cy + r * 1.05);
    g.lineTo(cx - r * 1.1, cy - r * 0.22);
    g.lineTo(cx - r * 0.58, cy - r * 0.34);
  } else if (boss.silhouette === 'valkyrie') {
    g.moveTo(cx - r * 1.05, cy - r * 0.72);
    g.lineTo(cx - r * 0.35, cy - r * 0.62);
    g.lineTo(cx, cy - r * 1.02);
    g.lineTo(cx + r * 0.35, cy - r * 0.62);
    g.lineTo(cx + r * 1.05, cy - r * 0.72);
    g.lineTo(cx + r * 0.74, cy + r * 0.1);
    g.lineTo(cx + r * 0.84, cy + r * 1.05);
    g.lineTo(cx - r * 0.84, cy + r * 1.05);
    g.lineTo(cx - r * 0.74, cy + r * 0.1);
  } else if (boss.silhouette === 'overlord') {
    g.moveTo(cx - r * 0.9, cy - r * 0.95);
    g.lineTo(cx - r * 0.38, cy - r * 0.55);
    g.lineTo(cx, cy - r * 1.08);
    g.lineTo(cx + r * 0.38, cy - r * 0.55);
    g.lineTo(cx + r * 0.9, cy - r * 0.95);
    g.lineTo(cx + r * 0.96, cy + r * 1.05);
    g.lineTo(cx - r * 0.96, cy + r * 1.05);
  } else {
    g.moveTo(cx - r * 0.56, cy - r * 0.92);
    g.lineTo(cx + r * 0.56, cy - r * 0.92);
    g.lineTo(cx + r * 0.72, cy - r * 0.16);
    g.lineTo(cx + r * 0.96, cy + r * 0.25);
    g.lineTo(cx + r * 0.92, cy + r * 1.05);
    g.lineTo(cx - r * 0.92, cy + r * 1.05);
    g.lineTo(cx - r * 0.96, cy + r * 0.25);
    g.lineTo(cx - r * 0.72, cy - r * 0.16);
  }
  g.closePath();
  g.fill();
  g.stroke();

  g.fillStyle = 'rgba(56, 189, 248, 0.28)';
  g.fillRect(cx - r * 0.34, cy - r * 0.36, r * 0.24, r * 0.12);
  g.fillRect(cx + r * 0.10, cy - r * 0.36, r * 0.24, r * 0.12);

  g.font = '700 10px AixPixel, "Segoe UI", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  g.fillStyle = 'rgba(125, 211, 252, 0.55)';
  g.fillText('???', cx, y + size - 3);
  g.restore();
}

/**
 * Desenha um quadro individual de Chefe (Silhueta / Retrato / X Vermelho + DERROTADO/DEFEATED).
 */
function drawBossRosterSlot(g, boss, x, y, size, en) {
  g.save();
  drawRoundedRectPath(g, x, y, size, size, 7);
  g.save();
  g.clip();

  if (!boss.encountered) {
    drawBossSilhouette(g, boss, x, y, size);
  } else {
    const pbg = g.createLinearGradient(x, y, x, y + size);
    pbg.addColorStop(0, '#0a2240');
    pbg.addColorStop(1, '#040d1c');
    g.fillStyle = pbg;
    g.fillRect(x, y, size, size);

    const img = boss.portraitAsset ? AssetLoader.getImage(boss.portraitAsset) : null;
    if (img && img.complete && img.naturalWidth > 0) {
      g.imageSmoothingEnabled = false;
      const pad = 3;
      const scale = Math.min((size - pad * 2) / img.naturalWidth, (size - pad * 2) / img.naturalHeight);
      const dw = Math.round(img.naturalWidth * scale);
      const dh = Math.round(img.naturalHeight * scale);
      g.drawImage(img, Math.round(x + (size - dw) * 0.5), Math.round(y + (size - dh) * 0.5), dw, dh);
    } else {
      drawBossSilhouette(g, boss, x, y, size);
    }

    if (boss.defeated) {
      g.fillStyle = 'rgba(8, 6, 16, 0.42)';
      g.fillRect(x, y, size, size);

      const m = 9;
      g.lineCap = 'butt';
      g.strokeStyle = '#120306';
      g.lineWidth = Math.max(8, size * 0.145);
      g.beginPath();
      g.moveTo(x + m, y + m);
      g.lineTo(x + size - m, y + size - m);
      g.moveTo(x + size - m, y + m);
      g.lineTo(x + m, y + size - m);
      g.stroke();

      g.strokeStyle = '#ef1f2d';
      g.lineWidth = Math.max(4.5, size * 0.09);
      g.beginPath();
      g.moveTo(x + m, y + m);
      g.lineTo(x + size - m, y + size - m);
      g.moveTo(x + size - m, y + m);
      g.lineTo(x + m, y + size - m);
      g.stroke();

      const stampTxt = en ? 'DEFEATED' : 'DERROTADO';
      const fSize = en ? Math.max(9, Math.round(size * 0.16)) : Math.max(8, Math.round(size * 0.14));
      g.font = `900 ${fSize}px Impact, "Arial Black", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 3.5;
      g.strokeStyle = '#090205';
      g.strokeText(stampTxt, x + size * 0.5, y + size * 0.52);
      g.fillStyle = '#ff3848';
      g.fillText(stampTxt, x + size * 0.5, y + size * 0.52);
    }
  }

  g.restore();

  drawRoundedRectPath(g, x, y, size, size, 7);
  g.lineWidth = boss.defeated ? 2.4 : 2.0;
  g.strokeStyle = boss.defeated ? '#38bdf8' : boss.encountered ? '#7dd3fc' : 'rgba(56, 189, 248, 0.55)';
  g.stroke();

  drawRoundedRectPath(g, x + 2, y + 2, size - 4, size - 4, 5);
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(224, 242, 254, 0.28)';
  g.stroke();
  g.restore();
}

/**
 * Desenha as asas cyber-metálicas e o RANK gigante dourado estilo Boss Rush.
 */
function drawWingedRankStamp(g, cx, cy, rankStr, tick, stampScale, stampPhaseTick, isStamping, en) {
  const rankCol = getRankColor(rankStr);

  const beamGrad = g.createLinearGradient(cx, cy - 115, cx, cy + 115);
  beamGrad.addColorStop(0, 'rgba(244, 114, 182, 0)');
  beamGrad.addColorStop(0.5, 'rgba(244, 114, 182, 0.34)');
  beamGrad.addColorStop(1, 'rgba(244, 114, 182, 0)');
  g.fillStyle = beamGrad;
  g.fillRect(cx - 26, cy - 115, 52, 230);

  const coreBeam = g.createLinearGradient(cx, cy - 125, cx, cy + 125);
  coreBeam.addColorStop(0, 'rgba(255, 255, 255, 0)');
  coreBeam.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
  coreBeam.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = coreBeam;
  g.fillRect(cx - 5, cy - 125, 10, 250);

  if (isStamping && stampPhaseTick < 20) {
    const u = stampPhaseTick / 20;
    g.save();
    g.strokeStyle = `rgba(255, 224, 102, ${(1 - u).toFixed(3)})`;
    g.lineWidth = Math.max(2, 8 * (1 - u));
    g.beginPath();
    g.arc(cx, cy, 24 + u * 115, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  g.save();
  g.translate(cx, cy);
  g.scale(stampScale, stampScale);

  for (const dir of [-1, 1]) {
    g.save();
    g.scale(dir, 1);
    g.shadowColor = 'rgba(244, 114, 182, 0.85)';
    g.shadowBlur = 12;
    const blades = [
      [[42, -8], [116, -54], [96, -24], [48, 2]],
      [[44, 6],  [104, -18], [88, 6],   [46, 16]],
      [[42, 20], [88, 12],   [72, 30],  [40, 32]],
    ];
    for (const pts of blades) {
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.closePath();
      const wg = g.createLinearGradient(40, -40, 112, 20);
      wg.addColorStop(0, '#e0f2fe');
      wg.addColorStop(0.55, '#7dd3fc');
      wg.addColorStop(1, '#f472b6');
      g.fillStyle = wg;
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = '#ffffff';
      g.stroke();
    }
    g.restore();
  }

  const aura = g.createRadialGradient(0, 4, 8, 0, 4, 62);
  aura.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  aura.addColorStop(0.45, 'rgba(244, 114, 182, 0.42)');
  aura.addColorStop(1, 'rgba(244, 114, 182, 0)');
  g.fillStyle = aura;
  g.beginPath();
  g.arc(0, 4, 62, 0, Math.PI * 2);
  g.fill();

  const fSize = rankStr.length >= 3 ? 66 : rankStr.length === 2 ? 84 : 108;
  g.font = `900 ${fSize}px Impact, "Arial Black", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';

  g.shadowColor = 'rgba(244, 114, 182, 0.9)';
  g.shadowBlur = 18;
  g.lineWidth = 10;
  g.strokeStyle = '#3b0724';
  g.strokeText(rankStr, 0, 6);
  g.shadowBlur = 0;
  g.lineWidth = 5;
  g.strokeStyle = '#ffffff';
  g.strokeText(rankStr, 0, 6);

  const letterGrad = g.createLinearGradient(0, -44, 0, 48);
  if (rankStr === 'SSS' || rankStr === 'SS' || rankStr === 'S') {
    letterGrad.addColorStop(0, '#fff7b0');
    letterGrad.addColorStop(0.45, '#facc15');
    letterGrad.addColorStop(1, '#ea580c');
  } else {
    letterGrad.addColorStop(0, '#ffffff');
    letterGrad.addColorStop(0.5, rankCol);
    letterGrad.addColorStop(1, '#1e3a8a');
  }
  g.fillStyle = letterGrad;
  g.fillText(rankStr, 0, 6);
  g.restore();

  const praise = rankStr === 'SSS' || rankStr === 'SS' || rankStr === 'S'
    ? (en ? 'EXCELLENT!' : 'EXCELENTE!')
    : rankStr === 'A'
      ? (en ? 'GREAT!' : 'ÓTIMO!')
      : (en ? 'MISSION CLEAR!' : 'VITÓRIA!');
  const subPraise = runRewards.noDamage
    ? 'PERFECT!'
    : runRewards.leveledUp
      ? 'LEVEL UP!'
      : `${en ? 'WORLD' : 'MUNDIAL'} #${getPlayerWorldRankInfo('all').rank}`;

  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 22px Impact, "Arial Black", sans-serif';
  g.lineWidth = 5;
  g.strokeStyle = '#09111f';
  g.strokeText(praise, cx, cy + 78);
  const pGrad = g.createLinearGradient(0, cy + 66, 0, cy + 90);
  pGrad.addColorStop(0, '#fef9c3');
  pGrad.addColorStop(1, '#f59e0b');
  g.fillStyle = pGrad;
  g.fillText(praise, cx, cy + 78);

  g.font = '700 13px AixPixel, "Segoe UI", monospace';
  g.lineWidth = 3;
  g.strokeStyle = '#09111f';
  g.strokeText(subPraise, cx, cy + 101);
  g.fillStyle = runRewards.noDamage && (tick % 24 < 12) ? '#fde047' : '#ffffff';
  g.fillText(subPraise, cx, cy + 101);
  g.restore();
}

/**
 * Desenha o cabeçalho BOSS DEFEATED / CHEFE DERROTADO com faixas diagonais e chevrons.
 */
function drawPopUpHeader(g, cx, topY, boxW, en) {
  const title = en ? 'BOSS DEFEATED' : 'CHEFE DERROTADO';

  g.save();
  const stripeStartX = cx - boxW * 0.5 + 8;
  const stripeY = topY + 26;
  g.fillStyle = '#f59e0b';
  for (let i = 0; i < 5; i++) {
    const sx = stripeStartX + i * 16;
    g.beginPath();
    g.moveTo(sx + 6, stripeY);
    g.lineTo(sx + 13, stripeY);
    g.lineTo(sx + 5, stripeY + 12);
    g.lineTo(sx - 2, stripeY + 12);
    g.closePath();
    g.fill();
  }

  const chevX = cx + boxW * 0.28;
  const chevColors = ['#dc2626', '#ea580c', '#f59e0b'];
  for (let i = 0; i < 3; i++) {
    const x0 = chevX + i * 13;
    g.fillStyle = chevColors[i];
    g.beginPath();
    g.moveTo(x0, topY - 14);
    g.lineTo(x0 + 7, topY - 14);
    g.lineTo(x0 + 13, topY - 8);
    g.lineTo(x0 + 7, topY - 2);
    g.lineTo(x0, topY - 2);
    g.lineTo(x0 + 6, topY - 8);
    g.closePath();
    g.fill();
  }

  const glowW = Math.min(boxW * 0.88, 620);
  const halo = g.createRadialGradient(cx, topY + 18, 12, cx, topY + 18, glowW * 0.55);
  halo.addColorStop(0, 'rgba(239, 68, 68, 0.55)');
  halo.addColorStop(0.6, 'rgba(234, 88, 12, 0.22)');
  halo.addColorStop(1, 'rgba(234, 88, 12, 0)');
  g.fillStyle = halo;
  g.fillRect(cx - glowW * 0.6, topY - 18, glowW * 1.2, 76);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fontSize = en ? 48 : 44;
  g.font = `900 ${fontSize}px Impact, "Arial Black", sans-serif`;
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(220, 38, 38, 0.9)';
  g.shadowBlur = 18;
  g.lineWidth = 9;
  g.strokeStyle = '#3b0806';
  g.strokeText(title, cx, topY + 18);
  g.shadowBlur = 0;

  const tGrad = g.createLinearGradient(0, topY - 6, 0, topY + 42);
  tGrad.addColorStop(0, '#fffbeb');
  tGrad.addColorStop(0.35, '#fde047');
  tGrad.addColorStop(0.75, '#f97316');
  tGrad.addColorStop(1, '#dc2626');
  g.fillStyle = tGrad;
  g.fillText(title, cx, topY + 18);
  g.restore();
}

/**
 * Desenha o fundo azul sci-fi chanfrado com scanlines e código binário na lateral do Rank.
 */
function drawBlueSciFiPanel(g, x, y, w, h, divX) {
  g.save();
  drawRoundedRectPath(g, x, y, w, h, 14);
  const grad = g.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, 'rgba(5, 26, 52, 0.93)');
  grad.addColorStop(0.55, 'rgba(9, 44, 78, 0.93)');
  grad.addColorStop(1, 'rgba(4, 24, 48, 0.95)');
  g.fillStyle = grad;
  g.fill();

  g.save();
  g.clip();
  g.fillStyle = 'rgba(56, 189, 248, 0.045)';
  for (let sy = y; sy < y + h; sy += 4) {
    g.fillRect(x, sy, w, 1.5);
  }

  if (divX > x) {
    const bitsL = ['11111011', '000101', '001100', '00001', '0101-', '0000', '1100', '00101', '01100', '00111', '0001'];
    const bitsR = ['1000001', '000010', '01100', '110-01', '00-01', '0310', '1910', '0015', '00315', '1A-DE', '8011', '000C1'];
    g.font = '600 9px monospace';
    g.fillStyle = 'rgba(125, 211, 252, 0.24)';
    g.textAlign = 'left';
    for (let i = 0; i < bitsL.length; i++) {
      g.fillText(bitsL[i], divX + 10, y + 26 + i * 26);
    }
    g.textAlign = 'right';
    for (let i = 0; i < bitsR.length; i++) {
      g.fillText(bitsR[i], x + w - 10, y + 24 + i * 24);
    }
  }

  g.fillStyle = '#38bdf8';
  g.fillRect(x + 14, y, 126, 4);
  g.restore();

  drawRoundedRectPath(g, x, y, w, h, 14);
  g.shadowColor = 'rgba(56, 189, 248, 0.55)';
  g.shadowBlur = 14;
  g.lineWidth = 2.6;
  g.strokeStyle = '#38bdf8';
  g.stroke();
  g.shadowBlur = 0;

  drawRoundedRectPath(g, x + 3, y + 3, w - 6, h - 6, 11);
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(186, 230, 253, 0.35)';
  g.stroke();

  if (divX > x) {
    const dg = g.createLinearGradient(divX, y + 14, divX, y + h - 14);
    dg.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
    dg.addColorStop(0.5, 'rgba(125, 211, 252, 0.55)');
    dg.addColorStop(1, 'rgba(56, 189, 248, 0.08)');
    g.fillStyle = dg;
    g.fillRect(divX, y + 14, 2, h - 28);
  }
  g.restore();
}

/**
 * Renderiza o Pop-up completo de vitória reduzido em 20% (escala 0.80×), preservando o personagem
 * 100% visível na Arena 3D à esquerda + destaque sequencial de 2s por item no centro da tela!
 */
export function drawVictoryResultsHD(g) {
  if (!victoryUI.active) return;
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const en = CFG.lang === 'en';
  const isPort = hdH > hdW;
  const UI_SCALE = 0.80; // Redução global de 20% da tela de resultados
  const enter = Math.min(1, victoryUI.tick / 16);
  const ease = 1 - Math.pow(1 - enter, 3);
  const roster = getBossRosterProgress();

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);

  if (victoryUI.stampShake > 0.2) {
    const sx = (Math.random() - 0.5) * victoryUI.stampShake * 1.1;
    const sy = (Math.random() - 0.5) * victoryUI.stampShake * 1.1;
    g.translate(sx, sy);
  }

  // 1. Sombreamento leve nas laterais/base — mantém o personagem 100% nítido e visível por completo à esquerda!
  if (!isPort) {
    const bgGrad = g.createLinearGradient(0, 0, hdW, 0);
    bgGrad.addColorStop(0, `rgba(4, 12, 24, ${(0.06 * ease).toFixed(3)})`);
    bgGrad.addColorStop(0.36, `rgba(4, 12, 24, ${(0.06 * ease).toFixed(3)})`);
    bgGrad.addColorStop(0.50, `rgba(4, 14, 30, ${(0.38 * ease).toFixed(3)})`);
    bgGrad.addColorStop(1, `rgba(3, 10, 22, ${(0.52 * ease).toFixed(3)})`);
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, hdW, hdH);

    // Sombreamento discreto apenas na base (abaixo dos pés do personagem!) sob os 8 chefes
    const botGrad = g.createLinearGradient(0, 526, 0, hdH);
    botGrad.addColorStop(0, 'rgba(3, 10, 22, 0)');
    botGrad.addColorStop(0.28, `rgba(3, 12, 26, ${(0.62 * ease).toFixed(3)})`);
    botGrad.addColorStop(1, `rgba(2, 8, 18, ${(0.86 * ease).toFixed(3)})`);
    g.fillStyle = botGrad;
    g.fillRect(0, 526, hdW, hdH - 526);
  } else {
    const bgGrad = g.createLinearGradient(0, 0, 0, hdH);
    bgGrad.addColorStop(0, `rgba(4, 12, 24, ${(0.10 * ease).toFixed(3)})`);
    bgGrad.addColorStop(0.32, `rgba(4, 14, 30, ${(0.48 * ease).toFixed(3)})`);
    bgGrad.addColorStop(1, `rgba(2, 8, 18, ${(0.86 * ease).toFixed(3)})`);
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, hdW, hdH);
  }

  g.globalAlpha = ease;

  // 2. Placa compacta do Herói no canto superior esquerdo (-20%) — bem acima da cabeça do personagem!
  const prof = getPlayerProfile();
  const headImg = getPlayerHeadImage();
  const isAiz = G.CUR && G.CUR.id === 'aiz';
  const heroAccent = isAiz ? '#38bdf8' : '#f472b6';
  const pAfter = runRewards.playerAfter || { level: PROG.level, xp: PROG.xp, nextXp: 100 };

  if (!isPort) {
    const hx = 22;
    const hy = 20;
    const hw = 224;
    const hh = 58;
    drawRoundedRectPath(g, hx, hy, hw, hh, 8);
    g.fillStyle = 'rgba(5, 20, 40, 0.82)';
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = heroAccent;
    g.stroke();

    if (headImg) {
      g.imageSmoothingEnabled = false;
      g.drawImage(headImg, hx + 8, hy + 10, 38, 38);
    }
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = '700 12px AixPixel, "Segoe UI", monospace';
    g.fillStyle = '#ffffff';
    g.fillText(`${(G.CUR && G.CUR.n ? G.CUR.n.toUpperCase() : 'AIX')} • ${prof.name}`, hx + 54, hy + 19);

    const bX = hx + 54, bY = hy + 34, bW = hw - 66, bH = 6;
    g.fillStyle = 'rgba(2, 8, 18, 0.85)';
    g.fillRect(bX, bY, bW, bH);
    const fill = Math.round((bW - 2) * Math.max(0, Math.min(1, pAfter.xp / Math.max(1, pAfter.nextXp))));
    if (fill > 0) {
      g.fillStyle = '#58f09c';
      g.fillRect(bX + 1, bY + 1, fill, bH - 2);
    }
    g.font = '600 10px "Segoe UI", system-ui, sans-serif';
    g.fillStyle = '#bae6fd';
    g.fillText(`NV ${pAfter.level} (${pAfter.xp}/${pAfter.nextXp} XP)`, bX, hy + 48);
  }

  // 3. Painel Principal (Cabeçalho BOSS DEFEATED + Retângulo Azul + Rank com Asas) reduzido em 20% (0.80×)
  const slideX = (1 - ease) * 30;
  const rawW = isPort ? hdW - 48 : 834;
  const rawH = isPort ? 416 : 338;
  const scaledW = Math.round(rawW * UI_SCALE);
  const anchorX = isPort ? Math.round((hdW - scaledW) * 0.5) : Math.round(hdW - scaledW - 42 + slideX);
  const anchorY = isPort ? 360 : 148;

  g.save();
  g.translate(anchorX, anchorY);
  g.scale(UI_SCALE, UI_SCALE);

  const boxX = 0;
  const boxY = 0;
  const boxW = rawW;
  const boxH = rawH;
  const divX = isPort ? Math.round(boxW * 0.62) : 540;

  drawPopUpHeader(g, boxX + boxW * 0.5, boxY - 46, boxW, en);
  drawBlueSciFiPanel(g, boxX, boxY, boxW, boxH, divX);

  const leftPad = boxX + 22;
  const valRightX = divX - 54;
  const subRankX = divX - 24;
  const rowsTop = boxY + 34;
  const rowStep = isPort ? 48 : 42;

  for (let i = 0; i < victoryUI.rows.length; i++) {
    const r = victoryUI.rows[i];
    if (!r.shown) continue;
    const ry = rowsTop + i * rowStep;
    const isCurrent = victoryUI.phase === 'tally' && victoryUI.rowIdx === i;

    g.save();
    if (isCurrent) {
      g.fillStyle = 'rgba(56, 189, 248, 0.14)';
      g.fillRect(boxX + 10, ry - 18, divX - boxX - 18, 36);
    }

    g.fillStyle = 'rgba(56, 189, 248, 0.24)';
    g.fillRect(leftPad, ry + 19, divX - leftPad - 12, 1);

    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = `900 ${isPort ? 12 : 16}px Impact, "Arial Black", sans-serif`;
    g.lineWidth = 3.5;
    g.strokeStyle = '#041224';
    g.strokeText(r.label, leftPad, ry);
    g.fillStyle = r.labelCol;
    g.fillText(r.label, leftPad, ry);

    g.textAlign = 'right';
    const hasPts = !r.infoOnly && (r.pts > 0 || isCurrent);
    if (r.infoOnly) {
      g.font = `900 ${isPort ? 16 : 22}px Impact, "Arial Black", sans-serif`;
      g.strokeText(r.valueText, valRightX + 34, ry);
      g.fillStyle = r.valCol;
      g.fillText(r.valueText, valRightX + 34, ry);
    } else {
      const ptsGap = isPort ? 66 : 96;
      g.font = `700 ${isPort ? 10 : 14}px AixPixel, "Segoe UI", monospace`;
      g.strokeText(r.valueText, hasPts ? valRightX - ptsGap : valRightX, ry);
      g.fillStyle = r.valCol;
      g.fillText(r.valueText, hasPts ? valRightX - ptsGap : valRightX, ry);

      if (hasPts) {
        g.font = `700 ${isPort ? 12 : 16}px AixPixel, "Segoe UI", monospace`;
        const pTxt = `+${formatNum(r.curPts)}`;
        g.strokeText(pTxt, valRightX, ry);
        g.fillStyle = isCurrent ? '#fef08a' : '#ffffff';
        g.fillText(pTxt, valRightX, ry);
      }
    }

    if (r.rank && r.done) {
      const pop = 1 + (1 - r.rankPop) * 0.7;
      g.save();
      g.translate(subRankX, ry);
      g.scale(pop, pop);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `900 ${r.rank.length >= 3 ? 13 : 18}px Impact, "Arial Black", sans-serif`;
      g.lineWidth = 3;
      g.strokeStyle = '#041224';
      g.strokeText(r.rank, 0, 0);
      g.fillStyle = getRankColor(r.rank);
      g.fillText(r.rank, 0, 0);
      g.restore();
    }
    g.restore();
  }

  const scoreY = boxY + boxH - 30;
  g.save();
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = `900 ${isPort ? 20 : 24}px Impact, "Arial Black", sans-serif`;
  g.lineWidth = 4;
  g.strokeStyle = '#041224';
  g.strokeText('SCORE:', leftPad, scoreY);
  g.fillStyle = '#fde047';
  g.fillText('SCORE:', leftPad, scoreY);

  g.textAlign = 'right';
  const scoreTxt = `${formatNum(victoryUI.displayedScore)} pts`;
  g.font = `900 ${isPort ? 24 : 30}px Impact, "Arial Black", sans-serif`;
  g.shadowColor = 'rgba(163, 255, 94, 0.55)';
  g.shadowBlur = 10;
  g.strokeText(scoreTxt, divX - 18, scoreY);
  g.fillStyle = victoryUI.phase === 'tally' ? '#fef08a' : '#a3ff5e';
  g.fillText(scoreTxt, divX - 18, scoreY);
  g.shadowBlur = 0;
  g.restore();

  const rankCx = divX + (boxX + boxW - divX) * 0.5;
  const rankTitleY = boxY + 42;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 32px Impact, "Arial Black", sans-serif';
  g.lineWidth = 5;
  g.strokeStyle = '#041224';
  g.strokeText('RANK', rankCx, rankTitleY);
  const rtGrad = g.createLinearGradient(0, rankTitleY - 14, 0, rankTitleY + 14);
  rtGrad.addColorStop(0, '#fef9c3');
  rtGrad.addColorStop(1, '#f59e0b');
  g.fillStyle = rtGrad;
  g.fillText('RANK', rankCx, rankTitleY);
  g.restore();

  if (victoryUI.phase === 'stamp' || victoryUI.phase === 'items_showcase' || victoryUI.phase === 'done') {
    const rankStr = runRewards.stageRank || 'C';
    drawWingedRankStamp(
      g,
      rankCx,
      boxY + Math.round(boxH * 0.50),
      rankStr,
      victoryUI.tick,
      victoryUI.stampScale,
      victoryUI.phaseTick,
      victoryUI.phase === 'stamp',
      en
    );
  } else {
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 13px AixPixel, "Segoe UI", monospace';
    g.fillStyle = 'rgba(125, 211, 252, 0.72)';
    g.fillText(en ? 'CALCULATING...' : 'CALCULANDO...', rankCx, boxY + boxH * 0.52);
    g.restore();
  }

  // Tag dourada holográfica "PERFECT" quando o jogador vence sem sofrer nenhum dano
  if (runRewards.noDamage && (runStats.hitsTaken | 0) === 0) {
    const tagW = 166;
    const tagH = 44;
    const tagCx = boxX + boxW - 58;
    const tagCy = boxY + 6;
    const pulse = 0.5 + 0.5 * Math.sin(victoryUI.tick * 0.14);
    const shimmer = ((victoryUI.tick * 4) % (tagW + 80)) - 40;

    g.save();
    g.translate(tagCx, tagCy);
    g.rotate(0.11);

    drawRoundedRectPath(g, -tagW * 0.5, -tagH * 0.5, tagW, tagH, 10);
    const tBg = g.createLinearGradient(-tagW * 0.5, -tagH * 0.5, tagW * 0.5, tagH * 0.5);
    tBg.addColorStop(0, '#78350f');
    tBg.addColorStop(0.5, '#f59e0b');
    tBg.addColorStop(1, '#ca8a04');
    g.fillStyle = tBg;
    g.shadowColor = `rgba(253, 224, 71, ${(0.55 + pulse * 0.35).toFixed(3)})`;
    g.shadowBlur = 18;
    g.fill();
    g.shadowBlur = 0;

    g.save();
    g.clip();
    g.fillStyle = 'rgba(255, 255, 255, 0.32)';
    g.beginPath();
    g.moveTo(-tagW * 0.5 + shimmer, -tagH * 0.6);
    g.lineTo(-tagW * 0.5 + shimmer + 24, -tagH * 0.6);
    g.lineTo(-tagW * 0.5 + shimmer + 6, tagH * 0.6);
    g.lineTo(-tagW * 0.5 + shimmer - 18, tagH * 0.6);
    g.closePath();
    g.fill();
    g.restore();

    drawRoundedRectPath(g, -tagW * 0.5, -tagH * 0.5, tagW, tagH, 10);
    g.lineWidth = 2.4;
    g.strokeStyle = '#fef9c3';
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 21px Impact, "Arial Black", sans-serif';
    g.lineWidth = 4;
    g.strokeStyle = '#451a03';
    g.strokeText('★ PERFECT ★', 0, -5);
    g.fillStyle = '#fffbeb';
    g.fillText('★ PERFECT ★', 0, -5);

    g.font = '700 9px AixPixel, "Segoe UI", monospace';
    g.fillStyle = '#fef08a';
    g.fillText(en ? 'NO DAMAGE CLEAR' : 'VITÓRIA SEM DANO', 0, 12);
    g.restore();
  }
  g.restore(); // fim escala 0.80× do painel principal

  // 4. Fileira Inferior: 8 Quadros de Chefes (-20% de tamanho, deixando 100% do personagem livre acima!)
  const bosses = roster.list;
  if (!isPort) {
    const slotSize = 76; // 96 * 0.80 ≈ 76
    const slotGap = 19;
    const totalRowW = bosses.length * slotSize + (bosses.length - 1) * slotGap;
    const startX = Math.round((hdW - totalRowW) * 0.5);
    const rowY = 556;
    for (let i = 0; i < bosses.length; i++) {
      drawBossRosterSlot(g, bosses[i], startX + i * (slotSize + slotGap), rowY, slotSize, en);
    }
  } else {
    const cols = 4;
    const slotSize = 90;
    const slotGap = 14;
    const gridW = cols * slotSize + (cols - 1) * slotGap;
    const startX = Math.round((hdW - gridW) * 0.5);
    const startY = 768;
    for (let i = 0; i < bosses.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      drawBossRosterSlot(
        g,
        bosses[i],
        startX + col * (slotSize + slotGap),
        startY + row * (slotSize + 14),
        slotSize,
        en
      );
    }
  }

  // 5. Barra de Ações Pós-Vitória (-20% de tamanho, liberada automaticamente após o último item sair!)
  _menuRects = [];
  if (victoryUI.phase === 'done') {
    const items = getMenuItems();
    const btnY = isPort ? 1004 : 652;
    const btnH = isPort ? 40 : 36;

    if (!isPort) {
      const btnW = 184;
      const btnGap = 14;
      const totalBW = items.length * btnW + (items.length - 1) * btnGap;
      const bx0 = Math.round((hdW - totalBW) * 0.5);

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const bx = bx0 + i * (btnW + btnGap);
        const sel = victoryUI.menuChoice === i;
        const pulse = sel ? 0.5 + 0.5 * Math.sin(victoryUI.tick * 0.16) : 0;

        g.save();
        drawRoundedRectPath(g, bx, btnY, btnW, btnH, 7);
        g.fillStyle = sel ? 'rgba(14, 68, 118, 0.95)' : 'rgba(6, 20, 40, 0.88)';
        g.fill();
        g.lineWidth = sel ? 2.4 : 1.3;
        g.strokeStyle = sel ? '#fde047' : 'rgba(56, 189, 248, 0.5)';
        g.stroke();

        if (sel) {
          g.fillStyle = `rgba(253, 224, 71, ${(0.08 + pulse * 0.1).toFixed(3)})`;
          g.fill();
        }

        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '700 11px AixPixel, "Segoe UI", monospace';
        g.fillStyle = sel ? '#fef08a' : '#cbd5e1';
        g.fillText((sel ? '▶ ' : '') + it.label, bx + btnW * 0.5, btnY + btnH * 0.5 + 1);
        g.restore();

        _menuRects.push({ index: i, x: bx, y: btnY, w: btnW, h: btnH });
      }
    } else {
      const cols = 2;
      const btnW = Math.round((hdW - 110) * 0.5);
      const btnGap = 14;
      const gridW = cols * btnW + btnGap;
      const startX = Math.round((hdW - gridW) * 0.5);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const col = i % cols;
        const row = Math.floor(i / cols);
        const bx = startX + col * (btnW + btnGap);
        const by = btnY + row * (btnH + 12);
        const sel = victoryUI.menuChoice === i;

        g.save();
        drawRoundedRectPath(g, bx, by, btnW, btnH, 7);
        g.fillStyle = sel ? 'rgba(14, 68, 118, 0.95)' : 'rgba(6, 20, 40, 0.88)';
        g.fill();
        g.lineWidth = sel ? 2.2 : 1.3;
        g.strokeStyle = sel ? '#fde047' : 'rgba(56, 189, 248, 0.5)';
        g.stroke();
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '700 12px AixPixel, "Segoe UI", monospace';
        g.fillStyle = sel ? '#fef08a' : '#cbd5e1';
        g.fillText((sel ? '▶ ' : '') + it.label, bx + btnW * 0.5, by + btnH * 0.5 + 1);
        g.restore();

        _menuRects.push({ index: i, x: bx, y: by, w: btnW, h: btnH });
      }
    }
  } else if (victoryUI.phase !== 'items_showcase') {
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '600 12px "Segoe UI", system-ui, sans-serif';
    g.fillStyle = 'rgba(186, 230, 253, 0.85)';
    g.fillText(
      en ? 'Press Enter / Click to skip tally' : 'Aperte Enter ou Clique para acelerar a contagem',
      hdW * 0.5,
      isPort ? hdH - 36 : hdH - 22
    );
    g.restore();
  }

  // 6. Destaque automático no CENTRO da tela (2 segundos por item) após o Rank!
  drawItemSpotlightCenter(g, hdW, hdH, en);

  // Flash breve ao estampar o Rank
  if (victoryUI.stampFlash > 0.02) {
    g.fillStyle = `rgba(255, 250, 220, ${(victoryUI.stampFlash * 0.34).toFixed(3)})`;
    g.fillRect(0, 0, hdW, hdH);
  }

  g.restore();
}
