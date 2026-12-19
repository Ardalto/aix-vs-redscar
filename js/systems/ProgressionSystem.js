/**
 * ProgressionSystem — Sistema de Aprimoramento, XP (curva dobrando a partir de 0 XP),
 * Rank de Fase (C, B, A, S, SS, SSS), Elementos, Drop Aleatório de 5 Peças por Chefe
 * e XP Automático de Peças por Uso.
 * Persistido em localStorage ('aixProgress1') sem tocar em 'aixControles1' nem 'G.parts'.
 */

import { G, DIFS } from '../core/GameState.js';
import { CFG } from '../core/ConfigManager.js';
import { sfx } from '../core/AudioEngine.js';
import { EventBus, EVENTS } from '../core/EventBus.js';
import { REDSCAR_META } from '../bosses/RedScar.js';
import {
  ATTR_DEFS, ATTR_PRESETS, MAX_ATTR_LEVEL, makeStarterAttributesForChar, normalizeAttributes,
  getAttrUpgradeCost, getTotalSpentForLevel, getAttrPointsForPlayerLevelUp,
  computeAttributeBonuses,
} from './AttributesSystem.js';
import {
  MATERIAL_CATALOG, CONSUMABLE_CATALOG, WEAPON_RECIPES, FUSION_CORES, DECOR_CATALOG,
  makeStarterOwnedDecor, loadPlayerRoomLayout,
} from './RoomDecorSystem.js';
import { getComboRunSummary } from './ComboSystem.js';
import {
  buildLinearEncounter, rollEncounterLoot, getFieldDifficulty, ITEM_RARITIES,
} from './FieldProgressionSystem.js';

export const PROG_STORAGE_KEY = 'aixProgress1';

/**
 * Roster oficial dos 8 Chefes da campanha (usado na Tela de Vitória Pop-up).
 * - Chefes não enfrentados aparecem apenas como silhuetas.
 * - Chefes enfrentados revelam seu retrato.
 * - Chefes vencidos recebem o X vermelho + selo DERROTADO / DEFEATED.
 */
export const BOSS_ROSTER = Object.freeze([
  { id: 'redscar',   namePt: 'REDSCAR',   nameEn: 'REDSCAR',   element: 'fire',    portraitAsset: 'hudBoss', silhouette: 'tyrann',   accent: '#ff4d4d' },
  { id: 'bullshock', namePt: 'BULLSHOCK', nameEn: 'BULLSHOCK', element: 'volt',    portraitAsset: null,      silhouette: 'bull',     accent: '#facc15' },
  { id: 'vessel',    namePt: 'VESSEL',    nameEn: 'VESSEL',    element: 'ice',     portraitAsset: null,      silhouette: 'vessel',   accent: '#38bdf8' },
  { id: 'boss_04',   namePt: '???',       nameEn: '???',       element: 'ice',     portraitAsset: null,      silhouette: 'cyborg',   accent: '#67e8f9' },
  { id: 'boss_05',   namePt: '???',       nameEn: '???',       element: 'volt',    portraitAsset: null,      silhouette: 'phantom',  accent: '#a855f7' },
  { id: 'boss_06',   namePt: '???',       nameEn: '???',       element: 'fire',    portraitAsset: null,      silhouette: 'titan',    accent: '#fb923c' },
  { id: 'boss_07',   namePt: '???',       nameEn: '???',       element: 'neutral', portraitAsset: null,      silhouette: 'valkyrie', accent: '#f472b6' },
  { id: 'boss_08',   namePt: '???',       nameEn: '???',       element: 'fire',    portraitAsset: null,      silhouette: 'overlord', accent: '#ef4444' },
]);

export const ELEMENTS = Object.freeze({
  neutral: { id: 'neutral', pt: 'PLASMA', en: 'PLASMA', color: '#7fe8ff', badge: 'PLS' },
  fire:    { id: 'fire',    pt: 'FOGO',   en: 'FIRE',   color: '#ff6b2b', badge: 'FOG' },
  ice:     { id: 'ice',     pt: 'GELO',   en: 'ICE',    color: '#6cf0ff', badge: 'GEL' },
  volt:    { id: 'volt',    pt: 'RAIO',   en: 'VOLT',   color: '#ffe040', badge: 'RAI' },
});

export const PART_SLOTS = Object.freeze([
  { id: 'helmet', pt: 'CAPACETE', en: 'HELMET', shortPt: 'CAP', shortEn: 'HLM' },
  { id: 'chest',  pt: 'PEITORAL', en: 'CHEST',  shortPt: 'PEI', shortEn: 'CHS' },
  { id: 'arms',   pt: 'BRAÇOS',   en: 'ARMS',   shortPt: 'BRA', shortEn: 'ARM' },
  { id: 'legs',   pt: 'PERNAS',   en: 'LEGS',   shortPt: 'PER', shortEn: 'LEG' },
  { id: 'weapon', pt: 'ARMA',     en: 'WEAPON', shortPt: 'ARM', shortEn: 'WPN' },
]);

/**
 * Catálogo de peças (iniciais + protótipo Cryo + drops elementais de Fogo do RedScar).
 */
export const PART_CATALOG = Object.freeze({
  // Peças base (Plasma / Neutro)
  helmet_base: {
    id: 'helmet_base', slot: 'helmet', element: 'neutral', weaponKind: null,
    pt: 'CAPACETE BASE', en: 'BASE HELMET',
    descPt: 'CARGA +4% POR NV', descEn: 'CHARGE +4% PER LV',
    stat: { chargePct: 0.04 },
  },
  chest_base: {
    id: 'chest_base', slot: 'chest', element: 'neutral', weaponKind: null,
    pt: 'PEITORAL BASE', en: 'BASE CHEST',
    descPt: 'DEFESA +3% POR NV', descEn: 'DEFENSE +3% PER LV',
    stat: { defPct: 0.03 },
  },
  arms_base: {
    id: 'arms_base', slot: 'arms', element: 'neutral', weaponKind: null,
    pt: 'BRAÇOS BASE', en: 'BASE ARMS',
    descPt: 'ATAQUE +4% POR NV', descEn: 'ATK +4% PER LV',
    stat: { atkPct: 0.04 },
  },
  legs_base: {
    id: 'legs_base', slot: 'legs', element: 'neutral', weaponKind: null,
    pt: 'PERNAS BASE', en: 'BASE LEGS',
    descPt: 'VELOCIDADE +3% POR NV', descEn: 'SPEED +3% PER LV',
    stat: { spdPct: 0.03 },
  },
  weapon_buster_base: {
    id: 'weapon_buster_base', slot: 'weapon', element: 'neutral', weaponKind: 'buster',
    pt: 'BUSTER PLASMA', en: 'PLASMA BUSTER',
    descPt: 'TIRO PADRAO EQUILIBRADO', descEn: 'BALANCED STANDARD BUSTER',
    stat: { atkPct: 0.05 },
  },
  // Protótipo Cryo do Laboratório (fraqueza elemental do RedScar!)
  weapon_cryo_buster: {
    id: 'weapon_cryo_buster', slot: 'weapon', element: 'ice', weaponKind: 'buster',
    pt: 'BUSTER CRYO', en: 'CRYO BUSTER',
    descPt: 'ELEMENTO GELO (FRAQUEZA FOGO)', descEn: 'ICE ELEMENT (FIRE WEAKNESS)',
    stat: { atkPct: 0.06 },
  },

  // Drops aleatórios de FOGO do RedScar (5 slots: capacete, peitoral, braços, pernas, armas)
  fire_helmet: {
    id: 'fire_helmet', slot: 'helmet', element: 'fire', bossId: 'redscar', weaponKind: null,
    pt: 'CAPACETE PYRO', en: 'PYRO HELMET',
    descPt: 'CARGA +8% POR NV', descEn: 'CHARGE +8% PER LV',
    stat: { chargePct: 0.08 },
  },
  fire_chest: {
    id: 'fire_chest', slot: 'chest', element: 'fire', bossId: 'redscar', weaponKind: null,
    pt: 'PEITORAL MAGMA', en: 'MAGMA CHEST',
    descPt: 'DEFESA +6% + INVUL', descEn: 'DEF +6% + INVUL',
    stat: { defPct: 0.06, invFrames: 4 },
  },
  fire_arms: {
    id: 'fire_arms', slot: 'arms', element: 'fire', bossId: 'redscar', weaponKind: null,
    pt: 'MANOPLAS BRASA', en: 'EMBER ARMS',
    descPt: 'ATAQUE +8% POR NV', descEn: 'ATK +8% PER LV',
    stat: { atkPct: 0.08 },
  },
  fire_legs: {
    id: 'fire_legs', slot: 'legs', element: 'fire', bossId: 'redscar', weaponKind: null,
    pt: 'BOTAS PROPULSOR', en: 'JET LEGS',
    descPt: 'CORRIDA E DASH +7%', descEn: 'RUN & DASH +7%',
    stat: { spdPct: 0.07 },
  },
  fire_weapon_buster: {
    id: 'fire_weapon_buster', slot: 'weapon', element: 'fire', bossId: 'redscar', weaponKind: 'buster',
    pt: 'BUSTER REDSCAR', en: 'REDSCAR BUSTER',
    descPt: 'ARMA FOGO +10% ATQ', descEn: 'FIRE BUSTER +10% ATK',
    stat: { atkPct: 0.10 },
  },
  fire_weapon_sword: {
    id: 'fire_weapon_sword', slot: 'weapon', element: 'fire', bossId: 'redscar', weaponKind: 'sword',
    pt: 'ESPADA SOLAR', en: 'SOLAR BLADE',
    descPt: 'ESPADA FOGO +12% ATQ', descEn: 'FIRE BLADE +12% ATK',
    stat: { atkPct: 0.12 },
  },
  // Armas criáveis na Forja do Laboratório (Fase 3)
  weapon_volt_buster: {
    id: 'weapon_volt_buster', slot: 'weapon', element: 'volt', weaponKind: 'buster', crafted: true,
    pt: 'BUSTER VOLT', en: 'VOLT BUSTER',
    descPt: 'RAIO VELOZ +9% ATQ / +4% CARGA', descEn: 'FAST VOLT +9% ATK / +4% CHG',
    stat: { atkPct: 0.09, chargePct: 0.04 },
  },
  weapon_cryo_blade: {
    id: 'weapon_cryo_blade', slot: 'weapon', element: 'ice', weaponKind: 'sword', crafted: true,
    pt: 'LÂMINA CRYO', en: 'CRYO BLADE',
    descPt: 'GELO (FRAQUEZA FOGO) +13% ATQ', descEn: 'ICE (FIRE WEAKNESS) +13% ATK',
    stat: { atkPct: 0.13 },
  },
  weapon_nova_cannon: {
    id: 'weapon_nova_cannon', slot: 'weapon', element: 'volt', weaponKind: 'buster', crafted: true,
    pt: 'CANHÃO NOVA', en: 'NOVA CANNON',
    descPt: 'ARMA SUPREMA +16% ATQ', descEn: 'ULTIMATE WEAPON +16% ATK',
    stat: { atkPct: 0.16 },
  },
  weapon_eclipse_buster: {
    id: 'weapon_eclipse_buster', slot: 'weapon', element: 'ice', weaponKind: 'buster', crafted: true,
    pt: 'BUSTER ECLIPSE', en: 'ECLIPSE BUSTER',
    descPt: 'FUSÃO GELO/FOGO +18% ATQ / +6% CARGA', descEn: 'ICE/FIRE FUSION +18% ATK / +6% CHG',
    stat: { atkPct: 0.18, chargePct: 0.06 },
  },
});

export const BOSS_DROP_TABLES = Object.freeze({
  fire: ['fire_helmet', 'fire_chest', 'fire_arms', 'fire_legs', 'fire_weapon_buster', 'fire_weapon_sword'],
});

// Árvore de Evolução (aprimoramentos permanentes usando XP/Peças acumuladas)
export const UPGRADES = [
  {
    id: 'buster',
    max: 3,
    costs: [40, 85, 150],
    pt: ['BUSTER OVERDRIVE', '+12% DE DANO POR NIVEL'],
    en: ['BUSTER OVERDRIVE', '+12% SHOT DAMAGE PER LV'],
  },
  {
    id: 'charge',
    max: 3,
    costs: [35, 75, 135],
    pt: ['CARGA TURBO', 'CARREGA TIRO MAIS RAPIDO'],
    en: ['TURBO CHARGE', 'FASTER CHARGE SHOT'],
  },
  {
    id: 'armor',
    max: 3,
    costs: [45, 95, 160],
    pt: ['BLINDAGEM', 'REDUZ DANO E AMPLIA INVUL'],
    en: ['ARMOR PLATING', 'LESS DAMAGE AND MORE INVUL'],
  },
  {
    id: 'boots',
    max: 3,
    costs: [30, 65, 120],
    pt: ['PROPULSOR DASH', 'CORRIDA E DASH MAIS VELOZES'],
    en: ['DASH THRUSTER', 'FASTER RUN AND DASH SPEED'],
  },
];

export const MAX_PART_LEVEL = 5;

export function xpForNextLevel(level) {
  // Inicia em 100 XP no nível 1 e dobra a cada nível (100, 200, 400, 800...)
  return 100 * Math.pow(2, Math.max(0, (level | 0) - 1));
}

export function xpForNextPartLevel(level) {
  return 80 * Math.pow(2, Math.max(0, (level | 0) - 1));
}

export const TIME_RANK_TIERS = Object.freeze([
  { rank: 'SSS', maxSec: 90,  spanSec: 90, baseScore: 1000, timeBonusPct: 100 },
  { rank: 'SS',  maxSec: 120, spanSec: 30, baseScore: 820,  timeBonusPct: 80  },
  { rank: 'S',   maxSec: 150, spanSec: 30, baseScore: 680,  timeBonusPct: 60  },
  { rank: 'A',   maxSec: 180, spanSec: 30, baseScore: 550,  timeBonusPct: 40  },
  { rank: 'B',   maxSec: 210, spanSec: 30, baseScore: 430,  timeBonusPct: 20  },
  { rank: 'C',   maxSec: Infinity, spanSec: 30, baseScore: 320, timeBonusPct: 0 },
]);

/**
 * Classifica o Rank da fase exclusivamente pela base temporal:
 * <= 1:30 (90s) = SSS, reduzindo 1 rank a cada 30 segundos (SS, S, A, B, C).
 */
export function classifyTimeRank(timeSec) {
  const s = Math.max(0, Number(timeSec) || 0);
  for (const tier of TIME_RANK_TIERS) {
    if (s <= tier.maxSec) return tier.rank;
  }
  return 'C';
}

/**
 * Retorna dados em tempo real para o HUD de Rank Ao Vivo na arena:
 * rank atual, segundos restantes na faixa, proporção (0..1) e cor.
 */
export function getLiveTimeRankInfo(timeSec) {
  const s = Math.max(0, Number(timeSec) || 0);
  let prevMax = 0;
  for (let i = 0; i < TIME_RANK_TIERS.length; i++) {
    const t = TIME_RANK_TIERS[i];
    if (s <= t.maxSec) {
      if (!Number.isFinite(t.maxSec)) {
        return { rank: 'C', nextRank: null, secLeft: 0, spanSec: 30, progress: 0, color: getRankColor('C') };
      }
      const secLeft = Math.max(0, t.maxSec - s);
      const span = t.maxSec - prevMax;
      const next = TIME_RANK_TIERS[i + 1] ? TIME_RANK_TIERS[i + 1].rank : null;
      return {
        rank: t.rank,
        nextRank: next,
        secLeft,
        spanSec: span,
        progress: Math.max(0, Math.min(1, secLeft / Math.max(1, span))),
        color: getRankColor(t.rank),
      };
    }
    prevMax = t.maxSec;
  }
  return { rank: 'C', nextRank: null, secLeft: 0, spanSec: 30, progress: 0, color: getRankColor('C') };
}

export function classifyStageRank(totalXp) {
  if (totalXp >= 205) return 'SSS';
  if (totalXp >= 185) return 'SS';
  if (totalXp >= 165) return 'S';
  if (totalXp >= 145) return 'A';
  if (totalXp >= 120) return 'B';
  return 'C';
}

export function getRankColor(rank) {
  switch (rank) {
    case 'SSS': return '#ff4545';
    case 'SS':  return '#ffe04d';
    case 'S':   return '#58f09c';
    case 'A':   return '#7fe8ff';
    case 'B':   return '#a8c8ff';
    default:    return '#c0ccd8';
  }
}

const makeDefaultOwnedParts = () => ({
  helmet_base:        { level: 1, xp: 0 },
  chest_base:         { level: 1, xp: 0 },
  arms_base:          { level: 1, xp: 0 },
  legs_base:          { level: 1, xp: 0 },
  weapon_buster_base: { level: 1, xp: 0 },
  weapon_cryo_buster: { level: 1, xp: 0 },
});

const makeStarterMaterials = () => ({
  plasma_core: 2,
  pyro_shard: 1,
  cryo_crystal: 2,
  volt_coil: 1,
  titanium_alloy: 3,
});

const makeStarterConsumables = () => ({
  etank_cell: 2,
  charge_booster: 1,
  luck_module: 1,
});

const makeDefaultCharProg = (charId = 'aix') => ({
  level: 1,
  xp: 0,
  totalXpEarned: 0,
  attrPoints: 15,
  attributes: makeStarterAttributesForChar(charId),
});

export function getActiveCharId() {
  return (G.CUR && G.CUR.id === 'aiz') ? 'aiz' : 'aix';
}

export function getCharProg(charId = getActiveCharId()) {
  const id = charId === 'aiz' ? 'aiz' : 'aix';
  if (!PROG.chars || typeof PROG.chars !== 'object') {
    PROG.chars = {
      aix: makeDefaultCharProg('aix'),
      aiz: makeDefaultCharProg('aiz'),
    };
  }
  if (!PROG.chars[id]) PROG.chars[id] = makeDefaultCharProg(id);
  return PROG.chars[id];
}

export function syncActiveCharProg() {
  const id = getActiveCharId();
  const cp = getCharProg(id);
  cp.attributes = normalizeAttributes(cp.attributes, id);
  PROG.level = cp.level;
  PROG.xp = cp.xp;
  PROG.totalXpEarned = cp.totalXpEarned;
  PROG.attrPoints = cp.attrPoints;
  PROG.attributes = cp.attributes;
  return cp;
}

const DEFAULT_PROG = () => {
  const aix = makeDefaultCharProg('aix');
  const aiz = makeDefaultCharProg('aiz');
  return {
    attrV2: true,
    chars: { aix, aiz },
    xp: aix.xp,
    totalXpEarned: aix.totalXpEarned,
    level: aix.level,
    scrap: 60,
    attrPoints: aix.attrPoints,
    attributes: aix.attributes,
    materials: makeStarterMaterials(),
    consumables: makeStarterConsumables(),
    ownedDecor: makeStarterOwnedDecor(),
    overclockedWeapons: {},
    labRecords: { bestDps15s: 0, perfectDrillCleared: false, laneDrillCleared: false },
    upgrades: { buster: 0, charge: 0, armor: 0, boots: 0 },
    ownedParts: makeDefaultOwnedParts(),
    equipped: {
      helmet: 'helmet_base',
      chest: 'chest_base',
      arms: 'arms_base',
      legs: 'legs_base',
      weapon: 'weapon_buster_base',
    },
    bossesDefeated: 0,
    encounteredBosses: [],
    defeatedBosses: [],
    linearField: 1,
    stageInField: 'miniboss', // 'miniboss' -> 'greatboss' -> linearField + 1
  };
};

export let PROG = DEFAULT_PROG();

export const combatTelemetry = {
  totalDamage: 0,
  weaknessDamage: 0,
  shotsFired: 0,
  chargedShots: 0,
  dashesUsed: 0,
  jumpsUsed: 0,
  hitsTaken: 0,
  fightFrames: 0,
};

export const runRewards = {
  baseXp: 0,
  timeBonusPct: 0,
  timeBonusXp: 0,
  weaknessBonusPct: 0,
  weaknessBonusXp: 0,
  noDamageBonusPct: 0,
  diffCode: 'n',
  diffMult: 1,
  maxCombo: 0,
  comboMult: 1,
  comboBonusScore: 0,
  comboRank: 'C',
  score: 0,
  xpGained: 0,
  stageRank: 'C',
  timeSec: 0,
  scrapGained: 0,
  attrPtsGained: 0,
  leveledUp: false,
  playerBefore: { level: 1, xp: 0, nextXp: 100 },
  playerAfter: { level: 1, xp: 0, nextXp: 100 },
  droppedPart: null, // { id, isNew, bonusXp, scrapBonus }
  droppedMaterials: [], // [{ id, qty }]
  rarityDrops: [], // [{ type, id, pt, en, qty, rarity, rarityPt, rarityEn, rarityColor, rarityBg, isNew }]
  encounter: null,
  nextEncounterPreview: null,
  bossId: 'redscar',
  partProgress: [],  // [{ slot, partId, namePt, nameEn, element, gainedXp, beforeLv, afterLv, beforeXp, afterXp, nextXp, leveledUp }]
  noDamage: true,
  bossRewarded: false,
  defeatSettled: false,
};

function loadProg() {
  try {
    const raw = localStorage.getItem(PROG_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        const d = DEFAULT_PROG();
        const owned = makeDefaultOwnedParts();
        if (p.ownedParts && typeof p.ownedParts === 'object') {
          for (const k of Object.keys(p.ownedParts)) {
            if (!PART_CATALOG[k]) continue;
            const entry = p.ownedParts[k];
            owned[k] = {
              level: Math.max(1, Math.min(MAX_PART_LEVEL, Number(entry && entry.level) || 1)),
              xp: Math.max(0, Number(entry && entry.xp) || 0),
            };
          }
        }
        const eq = { ...d.equipped };
        if (p.equipped && typeof p.equipped === 'object') {
          for (const sl of PART_SLOTS) {
            const pid = p.equipped[sl.id];
            if (pid && owned[pid] && PART_CATALOG[pid] && PART_CATALOG[pid].slot === sl.id) {
              eq[sl.id] = pid;
            }
          }
        }
        const mats = makeStarterMaterials();
        if (p.materials && typeof p.materials === 'object') {
          for (const k of Object.keys(MATERIAL_CATALOG)) {
            if (p.materials[k] != null) mats[k] = Math.max(0, Number(p.materials[k]) | 0);
          }
        }
        const cons = makeStarterConsumables();
        if (p.consumables && typeof p.consumables === 'object') {
          for (const k of Object.keys(CONSUMABLE_CATALOG)) {
            if (p.consumables[k] != null) cons[k] = Math.max(0, Number(p.consumables[k]) | 0);
          }
        }
        const dec = makeStarterOwnedDecor();
        if (p.ownedDecor && typeof p.ownedDecor === 'object') {
          for (const k of Object.keys(DECOR_CATALOG)) {
            if (p.ownedDecor[k] != null) dec[k] = Math.max(0, Number(p.ownedDecor[k]) | 0);
          }
        }
        const needsAttrReset = p.attrV2 !== true;
        const loadCharEntry = (rawChar, charId, fallbackLegacy = false) => {
          const base = makeDefaultCharProg(charId);
          const src = (rawChar && typeof rawChar === 'object') ? rawChar : (fallbackLegacy ? p : null);
          if (!src) return base;
          return {
            level: Math.max(1, Number(src.level) || 1),
            xp: Math.max(0, Number(src.xp) || 0),
            totalXpEarned: Math.max(0, Number(src.totalXpEarned) || 0),
            attrPoints: src.attrPoints != null ? Math.max(0, Number(src.attrPoints) || 0) : 15,
            attributes: needsAttrReset ? makeStarterAttributesForChar(charId) : normalizeAttributes(src.attributes, charId),
          };
        };
        const chars = {
          aix: loadCharEntry(p.chars && p.chars.aix, 'aix', !p.chars),
          aiz: loadCharEntry(p.chars && p.chars.aiz, 'aiz', false),
        };
        PROG = {
          attrV2: true,
          chars,
          xp: chars.aix.xp,
          totalXpEarned: chars.aix.totalXpEarned,
          level: chars.aix.level,
          scrap: Math.max(0, Number(p.scrap) || 0),
          attrPoints: chars.aix.attrPoints,
          attributes: chars.aix.attributes,
          materials: mats,
          consumables: cons,
          ownedDecor: dec,
          overclockedWeapons: (p.overclockedWeapons && typeof p.overclockedWeapons === 'object') ? { ...p.overclockedWeapons } : {},
          labRecords: {
            bestDps15s: Math.max(0, Number(p.labRecords && p.labRecords.bestDps15s) || 0),
            perfectDrillCleared: !!(p.labRecords && p.labRecords.perfectDrillCleared),
            laneDrillCleared: !!(p.labRecords && p.labRecords.laneDrillCleared),
          },
          bossesDefeated: Math.max(0, Number(p.bossesDefeated) || 0),
          encounteredBosses: Array.isArray(p.encounteredBosses)
            ? [...new Set(p.encounteredBosses.filter((id) => typeof id === 'string'))]
            : ((Number(p.bossesDefeated) || 0) > 0 ? ['redscar'] : []),
          defeatedBosses: Array.isArray(p.defeatedBosses)
            ? [...new Set(p.defeatedBosses.filter((id) => typeof id === 'string'))]
            : ((Number(p.bossesDefeated) || 0) > 0 ? ['redscar'] : []),
          upgrades: {
            buster: Math.max(0, Math.min(3, Number(p.upgrades && p.upgrades.buster) || 0)),
            charge: Math.max(0, Math.min(3, Number(p.upgrades && p.upgrades.charge) || 0)),
            armor: Math.max(0, Math.min(3, Number(p.upgrades && p.upgrades.armor) || 0)),
            boots: Math.max(0, Math.min(3, Number(p.upgrades && p.upgrades.boots) || 0)),
          },
          ownedParts: owned,
          equipped: eq,
          linearField: Math.max(1, Number(p.linearField) || 1),
          stageInField: p.stageInField === 'greatboss' ? 'greatboss' : 'miniboss',
        };
        return;
      }
    }
  } catch {}
  PROG = DEFAULT_PROG();
}

function saveProg() {
  try {
    const id = getActiveCharId();
    const cp = getCharProg(id);
    cp.level = Math.max(1, Number(PROG.level) || 1);
    cp.xp = Math.max(0, Number(PROG.xp) || 0);
    cp.totalXpEarned = Math.max(0, Number(PROG.totalXpEarned) || 0);
    cp.attrPoints = Math.max(0, Number(PROG.attrPoints) || 0);
    cp.attributes = normalizeAttributes(PROG.attributes, id);
    PROG.attributes = cp.attributes;
    localStorage.setItem(PROG_STORAGE_KEY, JSON.stringify(PROG));
  } catch {}
}

export function resetRunRewards() {
  syncActiveCharProg();
  combatTelemetry.totalDamage = 0;
  combatTelemetry.weaknessDamage = 0;
  combatTelemetry.shotsFired = 0;
  combatTelemetry.chargedShots = 0;
  combatTelemetry.dashesUsed = 0;
  combatTelemetry.jumpsUsed = 0;
  combatTelemetry.hitsTaken = 0;
  combatTelemetry.fightFrames = 0;

  runRewards.baseXp = 0;
  runRewards.timeBonusPct = 0;
  runRewards.timeBonusXp = 0;
  runRewards.weaknessBonusPct = 0;
  runRewards.weaknessBonusXp = 0;
  runRewards.noDamageBonusPct = 0;
  runRewards.diffCode = CFG.df || 'n';
  runRewards.diffMult = (DIFS[CFG.df] || DIFS.n).scoreMult || 1;
  runRewards.maxCombo = 0;
  runRewards.comboMult = 1;
  runRewards.comboBonusScore = 0;
  runRewards.comboRank = 'C';
  runRewards.score = 0;
  runRewards.xpGained = 0;
  runRewards.stageRank = 'C';
  runRewards.timeSec = 0;
  runRewards.scrapGained = 0;
  runRewards.attrPtsGained = 0;
  runRewards.leveledUp = false;
  runRewards.playerBefore = { level: PROG.level, xp: PROG.xp, nextXp: xpForNextLevel(PROG.level) };
  runRewards.playerAfter = { level: PROG.level, xp: PROG.xp, nextXp: xpForNextLevel(PROG.level) };
  runRewards.droppedPart = null;
  runRewards.droppedMaterials = [];
  runRewards.rarityDrops = [];
  runRewards.encounter = G.encounter ? { ...G.encounter } : null;
  runRewards.nextEncounterPreview = null;
  runRewards.bossId = 'redscar';
  runRewards.partProgress = [];
  runRewards.noDamage = true;
  runRewards.bossRewarded = false;
  runRewards.defeatSettled = false;
}

export function getEquippedPart(slotId) {
  const pid = PROG.equipped && PROG.equipped[slotId];
  const def = pid && PART_CATALOG[pid];
  if (!def) return null;
  const st = (PROG.ownedParts && PROG.ownedParts[pid]) || { level: 1, xp: 0 };
  return { ...def, level: st.level, xp: st.xp, nextXp: xpForNextPartLevel(st.level) };
}

export function getEquippedWeaponElement() {
  const w = getEquippedPart('weapon');
  return (w && w.element) || 'neutral';
}

export function getOwnedPartsBySlot(slotId) {
  const list = [];
  for (const pid of Object.keys(PROG.ownedParts)) {
    const def = PART_CATALOG[pid];
    if (!def || def.slot !== slotId) continue;
    const st = PROG.ownedParts[pid];
    list.push({
      ...def,
      level: st.level,
      xp: st.xp,
      nextXp: xpForNextPartLevel(st.level),
      equipped: PROG.equipped[slotId] === pid,
    });
  }
  return list;
}

export function equipPart(partId) {
  const def = PART_CATALOG[partId];
  if (!def || !PROG.ownedParts[partId]) return false;
  PROG.equipped[def.slot] = partId;
  saveProg();
  sfx('mok');
  return true;
}

export function recordPlayerAction(action) {
  if (G.lab || G.ph !== 'boss') return;
  if (action === 'shot') combatTelemetry.shotsFired++;
  else if (action === 'charged') { combatTelemetry.shotsFired++; combatTelemetry.chargedShots++; }
  else if (action === 'dash') combatTelemetry.dashesUsed++;
  else if (action === 'jump') combatTelemetry.jumpsUsed++;
}

export function recordBossDamage(damage, weaponElement, bossMeta = REDSCAR_META) {
  if (G.lab || damage <= 0) return { isWeakness: false };
  const isWeakness = !!(bossMeta && bossMeta.weakness && weaponElement === bossMeta.weakness);
  combatTelemetry.totalDamage += damage;
  if (isWeakness) combatTelemetry.weaknessDamage += damage;
  return { isWeakness };
}

export function syncFightTimerFrames(frames) {
  combatTelemetry.fightFrames = Math.max(0, frames | 0);
}

function grantPlayerXP(amount) {
  const cp = syncActiveCharProg();
  const n = Math.max(0, Math.round(amount || 0));
  runRewards.playerBefore = { level: cp.level, xp: cp.xp, nextXp: xpForNextLevel(cp.level) };
  if (n > 0) {
    cp.xp += n;
    cp.totalXpEarned += n;
    while (cp.xp >= xpForNextLevel(cp.level)) {
      cp.xp -= xpForNextLevel(cp.level);
      cp.level++;
      runRewards.leveledUp = true;
      PROG.scrap += 20;
      runRewards.scrapGained += 20;
      const ptsGain = getAttrPointsForPlayerLevelUp(cp.level);
      cp.attrPoints = (cp.attrPoints || 0) + ptsGain;
    }
  }
  syncActiveCharProg();
  runRewards.playerAfter = { level: cp.level, xp: cp.xp, nextXp: xpForNextLevel(cp.level) };
}

function grantEquippedPartsXP(totalFightXp) {
  const results = [];
  for (const sl of PART_SLOTS) {
    const pid = PROG.equipped[sl.id];
    const def = PART_CATALOG[pid];
    if (!def || !PROG.ownedParts[pid]) continue;
    const st = PROG.ownedParts[pid];
    const beforeLv = st.level;
    const beforeXp = st.xp;

    // Cada peça equipada ganha XP automaticamente por uso durante a luta
    let usageBonus = 0;
    if (sl.id === 'weapon') usageBonus = Math.min(40, combatTelemetry.shotsFired * 2);
    else if (sl.id === 'arms') usageBonus = Math.min(35, combatTelemetry.shotsFired * 1.5);
    else if (sl.id === 'helmet') usageBonus = Math.min(35, combatTelemetry.chargedShots * 6 + 8);
    else if (sl.id === 'legs') usageBonus = Math.min(35, (combatTelemetry.dashesUsed + combatTelemetry.jumpsUsed) * 2);
    else if (sl.id === 'chest') usageBonus = Math.min(35, (runRewards.noDamage ? 25 : 12) + combatTelemetry.hitsTaken * 3);

    const gained = Math.max(8, Math.round(totalFightXp * 0.40 + usageBonus));
    let leveled = false;
    if (st.level < MAX_PART_LEVEL) {
      st.xp += gained;
      while (st.level < MAX_PART_LEVEL && st.xp >= xpForNextPartLevel(st.level)) {
        st.xp -= xpForNextPartLevel(st.level);
        st.level++;
        leveled = true;
      }
      if (st.level >= MAX_PART_LEVEL) st.xp = 0;
    }

    results.push({
      slot: sl.id,
      slotPt: sl.shortPt,
      slotEn: sl.shortEn,
      partId: pid,
      namePt: def.pt,
      nameEn: def.en,
      element: def.element,
      gainedXp: gained,
      beforeLv,
      afterLv: st.level,
      beforeXp,
      afterXp: st.xp,
      nextXp: xpForNextPartLevel(st.level),
      leveledUp: leveled,
    });
  }
  runRewards.partProgress = results;
}

function rollBossPartDrop(bossMeta = REDSCAR_META) {
  const pool = BOSS_DROP_TABLES[bossMeta.element] || BOSS_DROP_TABLES.fire;
  if (!pool || !pool.length) return null;

  const missing = pool.filter((id) => !PROG.ownedParts[id]);
  const attrBonus = computeAttributeBonuses(PROG.attributes);
  const newDropChance = Math.min(0.95, 0.75 + (attrBonus.dropLuckBonus || 0));
  let chosenId;
  if (missing.length > 0 && Math.random() < newDropChance) {
    chosenId = missing[Math.floor(Math.random() * missing.length)];
  } else {
    chosenId = pool[Math.floor(Math.random() * pool.length)];
  }

  const def = PART_CATALOG[chosenId];
  const isNew = !PROG.ownedParts[chosenId];
  let bonusXp = 0;
  let scrapBonus = 0;

  if (isNew) {
    PROG.ownedParts[chosenId] = { level: 1, xp: 0 };
  } else {
    // Peça repetida concede XP de aprimoramento direto naquela peça + peças de reparo
    bonusXp = 35;
    scrapBonus = 25;
    const st = PROG.ownedParts[chosenId];
    if (st.level < MAX_PART_LEVEL) {
      st.xp += bonusXp;
      while (st.level < MAX_PART_LEVEL && st.xp >= xpForNextPartLevel(st.level)) {
        st.xp -= xpForNextPartLevel(st.level);
        st.level++;
      }
    }
    PROG.scrap += scrapBonus;
    runRewards.scrapGained += scrapBonus;
  }

  return {
    id: chosenId,
    slot: def.slot,
    element: def.element,
    namePt: def.pt,
    nameEn: def.en,
    isNew,
    bonusXp,
    scrapBonus,
  };
}

/**
 * Calcula e aplica pontuação competitiva (medida pelo nível de dificuldade + Rank 1:30 SSS / degraus de 30s
 * + bônus No-Damage +20% + Fraqueza Elemental até +10%), XP final, drop aleatório e XP das 5 peças equipadas.
 */
export function markBossEncountered(bossId = 'redscar') {
  if (!bossId || G.lab) return;
  if (!Array.isArray(PROG.encounteredBosses)) PROG.encounteredBosses = [];
  if (!PROG.encounteredBosses.includes(bossId)) {
    PROG.encounteredBosses.push(bossId);
    saveProg();
  }
}

export function getBossRosterProgress() {
  const enc = new Set(Array.isArray(PROG.encounteredBosses) ? PROG.encounteredBosses : []);
  const def = new Set(Array.isArray(PROG.defeatedBosses) ? PROG.defeatedBosses : []);
  if ((PROG.bossesDefeated || 0) > 0 && def.size === 0) {
    enc.add('redscar');
    def.add('redscar');
  }
  const list = BOSS_ROSTER.map((b) => ({
    ...b,
    encountered: enc.has(b.id) || def.has(b.id),
    defeated: def.has(b.id),
  }));
  const defeatedCount = list.filter((b) => b.defeated).length;
  return { list, defeatedCount, totalCount: list.length };
}

export function getLinearProgress() {
  const fieldNum = Math.max(1, Number(PROG.linearField) || 1);
  const stageInField = PROG.stageInField === 'greatboss' ? 'greatboss' : 'miniboss';
  return {
    fieldNum,
    stageInField,
    fieldDiff: getFieldDifficulty(fieldNum),
  };
}

export function prepareCurrentEncounter({ is2P = false, forcedTier = null } = {}) {
  const lp = getLinearProgress();
  const enc = buildLinearEncounter(lp.fieldNum, lp.stageInField, { is2P, forcedTier });
  G.encounter = enc;
  return enc;
}

export function settleBossVictory(bossMeta = REDSCAR_META, fightFrames = combatTelemetry.fightFrames) {
  if (G.lab || runRewards.bossRewarded) return runRewards;
  runRewards.bossRewarded = true;
  const bossId = (bossMeta && bossMeta.id) || 'redscar';
  runRewards.bossId = bossId;
  PROG.bossesDefeated++;
  if (!Array.isArray(PROG.encounteredBosses)) PROG.encounteredBosses = [];
  if (!Array.isArray(PROG.defeatedBosses)) PROG.defeatedBosses = [];
  if (!PROG.encounteredBosses.includes(bossId)) PROG.encounteredBosses.push(bossId);
  if (!PROG.defeatedBosses.includes(bossId)) PROG.defeatedBosses.push(bossId);

  const diff = DIFS[CFG.df] || DIFS.n;
  const timeSec = Math.max(1, Math.round((fightFrames || 60) / 60));
  const stageRank = classifyTimeRank(timeSec);
  const tier = TIME_RANK_TIERS.find((t) => t.rank === stageRank) || TIME_RANK_TIERS[TIME_RANK_TIERS.length - 1];

  const baseXp = bossMeta.baseXp || 100;
  const timeBonusPct = tier.timeBonusPct;
  const timeBonusXp = Math.round(baseXp * (timeBonusPct / 100));
  const subtotalXp = baseXp + timeBonusXp;

  // Dano máximo causado por arma correta (elemento fraqueza do boss): até +10%
  const weaknessRatio = combatTelemetry.totalDamage > 0
    ? Math.min(1, combatTelemetry.weaknessDamage / combatTelemetry.totalDamage)
    : 0;
  const weaknessBonusPct = Math.round(weaknessRatio * 10);
  const weaknessBonusXp = Math.round(subtotalXp * (weaknessBonusPct / 100));
  const noDamageBonusPct = runRewards.noDamage ? 20 : 0;

  // Pontuação competitiva escalada pela dificuldade linear do Field (0.75 por Field + 0.50 Greatboss) + Combo
  const enc = G.encounter || prepareCurrentEncounter();
  const fieldScoreMult = Math.max(0.75, Number(enc.scoreMult) || 0.75);
  const combo = getComboRunSummary();
  const speedPrecisionBonus = Math.max(0, Math.round((90 - Math.min(90, timeSec)) * 2.2));
  const rawScore = (tier.baseScore + speedPrecisionBonus) * (1 + (noDamageBonusPct + weaknessBonusPct) / 100);
  const comboBonusScore = Math.round(rawScore * Math.max(0, (combo.bestMult || 1) - 1)) + (combo.totalComboScore || 0);
  const finalScore = Math.max(100, Math.round((rawScore + comboBonusScore) * (diff.scoreMult || 1) * fieldScoreMult));
  const totalXp = Math.max(50, Math.round((subtotalXp + weaknessBonusXp) * (diff.xpMult || 1) * Math.max(0.75, fieldScoreMult)));

  runRewards.timeSec = timeSec;
  runRewards.baseXp = baseXp;
  runRewards.timeBonusPct = timeBonusPct;
  runRewards.timeBonusXp = timeBonusXp;
  runRewards.weaknessBonusPct = weaknessBonusPct;
  runRewards.weaknessBonusXp = weaknessBonusXp;
  runRewards.noDamageBonusPct = noDamageBonusPct;
  runRewards.diffCode = diff.code || 'n';
  runRewards.diffMult = diff.scoreMult || 1;
  runRewards.maxCombo = combo.maxCombo || 0;
  runRewards.comboMult = combo.bestMult || 1;
  runRewards.comboBonusScore = comboBonusScore;
  runRewards.comboRank = combo.comboRank || 'C';
  runRewards.score = finalScore;
  runRewards.xpGained = totalXp;
  runRewards.stageRank = stageRank;

  // Peças de aprimoramento (moeda de oficina) + Pontos de Atributo + Materiais + drop aleatório do chefe
  const cp = syncActiveCharProg();
  const attrBonus = computeAttributeBonuses(cp.attributes, getActiveCharId());
  const scrapMult = (diff.xpMult || 1) * (1 + (attrBonus.scrapLuckPct || 0));
  const scrapReward = Math.round((35 + timeBonusPct * 0.25 + (runRewards.noDamage ? 25 : 0)) * scrapMult);
  PROG.scrap += scrapReward;
  runRewards.scrapGained += scrapReward;

  // Pontos de atributo por vitória (escala com dificuldade + rank — exclusivo do personagem ativo)
  const attrPtsBefore = cp.attrPoints || 0;
  const attrPtsVictory = Math.max(8, Math.round((12 + timeBonusPct * 0.12) * (diff.xpMult || 1)));
  cp.attrPoints = attrPtsBefore + attrPtsVictory;
  syncActiveCharProg();

  // Drops por Raridade (Comum / Incomum / Raro / Legendário) conforme Miniboss ou Greatboss (Fácil / Intermediário / Difícil)
  PROG.materials = PROG.materials || makeStarterMaterials();
  PROG.consumables = PROG.consumables || makeStarterConsumables();
  const rolledLoot = rollEncounterLoot(enc, attrBonus.dropLuckBonus || 0);
  const droppedMats = [];
  const rarityDrops = [];

  for (const item of rolledLoot) {
    const entry = { ...item, isNew: false };
    if (item.type === 'material') {
      PROG.materials[item.id] = (PROG.materials[item.id] || 0) + (item.qty || 1);
      droppedMats.push({ id: item.id, qty: item.qty || 1 });
    } else if (item.type === 'consumable') {
      PROG.consumables[item.id] = (PROG.consumables[item.id] || 0) + (item.qty || 1);
    } else if (item.type === 'scrap') {
      const bonusScrap = Math.round((item.qty || 25) * Math.max(1, enc.fieldDiff));
      PROG.scrap += bonusScrap;
      runRewards.scrapGained += bonusScrap;
      entry.qty = bonusScrap;
    } else if (item.type === 'part' && PART_CATALOG[item.id]) {
      if (!PROG.ownedParts[item.id]) {
        PROG.ownedParts[item.id] = { level: 1, xp: 0 };
        entry.isNew = true;
      } else {
        PROG.scrap += 35;
        runRewards.scrapGained += 35;
      }
    } else if (item.type === 'legend_bundle') {
      PROG.scrap += 200;
      runRewards.scrapGained += 200;
      PROG.materials.boss_core = (PROG.materials.boss_core || 0) + 3;
      droppedMats.push({ id: 'boss_core', qty: 3 });
      entry.isNew = true;
    }
    rarityDrops.push(entry);
  }
  runRewards.droppedMaterials = droppedMats;
  runRewards.rarityDrops = rarityDrops;
  runRewards.encounter = { ...enc };

  // Progressão Linear: Miniboss -> Greatboss -> Próximo Field (+0.75 dificuldade)
  if (enc.stageInField === 'miniboss') {
    PROG.stageInField = 'greatboss';
  } else {
    PROG.linearField = Math.max(1, Number(PROG.linearField) || 1) + 1;
    PROG.stageInField = 'miniboss';
  }
  runRewards.nextEncounterPreview = getLinearProgress();

  grantPlayerXP(totalXp);
  runRewards.attrPtsGained = Math.max(0, (PROG.attrPoints || 0) - attrPtsBefore);
  grantEquippedPartsXP(totalXp);
  runRewards.droppedPart = enc.tier === 'easy' ? null : rollBossPartDrop(bossMeta);

  saveProg();

  EventBus.emit(EVENTS.XP_CHANGED, {
    xp: PROG.xp,
    nextXp: xpForNextLevel(PROG.level),
    level: PROG.level,
    delta: totalXp,
    score: finalScore,
    leveledUp: runRewards.leveledUp,
    stageRank,
    reason: 'boss_defeated',
  });
  EventBus.emit(EVENTS.PARTS_CHANGED, {
    parts: PROG.scrap,
    delta: runRewards.scrapGained,
    droppedPart: runRewards.droppedPart,
    reason: 'boss_defeated',
  });

  return runRewards;
}

export function settleDefeatTelemetry() {
  if (G.lab || runRewards.bossRewarded || runRewards.defeatSettled) return;
  runRewards.defeatSettled = true;
  // Em derrota, peças usadas ainda ganham uma pequena experiência de treino (sem drop de peça do chefe)
  const partialXp = Math.min(25, Math.round((combatTelemetry.totalDamage / 40) * 25));
  if (partialXp > 0) {
    runRewards.xpGained = partialXp;
    grantPlayerXP(partialXp);
    grantEquippedPartsXP(partialXp);
    saveProg();
  }
}

export function getUpgradeLevel(id) {
  return (PROG.upgrades && PROG.upgrades[id]) || 0;
}

export function getUpgradeCost(id) {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) return null;
  const lv = getUpgradeLevel(id);
  return lv >= def.max ? null : def.costs[lv];
}

export function canAffordAnyUpgrade() {
  for (const u of UPGRADES) {
    const c = getUpgradeCost(u.id);
    if (c !== null && PROG.scrap >= c) return true;
  }
  return false;
}

export function purchaseUpgrade(id) {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) return false;
  const lv = getUpgradeLevel(id);
  if (lv >= def.max) return false;
  const cost = def.costs[lv];
  if (PROG.scrap < cost) return false;

  PROG.scrap -= cost;
  PROG.upgrades[id] = lv + 1;
  saveProg();
  sfx('oconn');
  sfx('mok');
  EventBus.emit(EVENTS.PARTS_CHANGED, { parts: PROG.scrap, delta: -cost, reason: 'upgrade' });
  EventBus.emit(EVENTS.UPGRADE_PURCHASED, { id, level: lv + 1, cost });
  return true;
}

export function upgradeAttribute(attrId) {
  const cp = syncActiveCharProg();
  if (!cp.attributes || !ATTR_DEFS.some((a) => a.id === attrId)) return { ok: false, reason: 'invalid' };
  const cur = Math.max(0, cp.attributes[attrId] | 0);
  if (cur >= MAX_ATTR_LEVEL) return { ok: false, reason: 'max' };
  const cost = getAttrUpgradeCost(cur);
  if (cost === null || (cp.attrPoints || 0) < cost) return { ok: false, reason: 'points', cost };
  cp.attrPoints -= cost;
  cp.attributes[attrId] = cur + 1;
  syncActiveCharProg();
  saveProg();
  sfx('oconn');
  sfx('mok');
  if (attrId === 'VIT' && G.p) {
    const newMax = getPlayerMaxHp();
    G.p.hp = Math.min(newMax, G.p.hp + 2);
    G.p.dh = G.p.hp;
  }
  return { ok: true, newLevel: cur + 1, cost };
}

export function respecAttributes() {
  const id = getActiveCharId();
  const cp = syncActiveCharProg();
  if (!cp.attributes) return 0;
  const base = makeStarterAttributesForChar(id);
  let refund = 0;
  for (const def of ATTR_DEFS) {
    const minLv = base[def.id] || 0;
    refund += getTotalSpentForLevel(cp.attributes[def.id] || minLv, minLv);
    cp.attributes[def.id] = minLv;
  }
  if (refund > 0) {
    cp.attrPoints = (cp.attrPoints || 0) + refund;
    syncActiveCharProg();
    saveProg();
    if (G.p) {
      const maxHp = getPlayerMaxHp();
      G.p.hp = Math.min(maxHp, G.p.hp);
      G.p.dh = Math.min(maxHp, G.p.dh);
    }
    sfx('cardsw');
  }
  return refund;
}

/**
 * Aplica um preset de build distribuindo automaticamente todos os pontos disponíveis
 * seguindo exatamente os custos normalizados Nv 0..50.
 */
export function applyAttributePreset(presetId) {
  const cp = syncActiveCharProg();
  const preset = ATTR_PRESETS.find((p) => p.id === presetId);
  if (!preset || !cp.attributes) return { spent: 0, levelsGained: 0 };
  let spent = 0;
  let levelsGained = 0;
  let safety = 0;
  while (safety++ < 250) {
    let upgradedAny = false;
    for (const statId of preset.order) {
      const cur = Math.max(0, cp.attributes[statId] | 0);
      if (cur >= MAX_ATTR_LEVEL) continue;
      const cost = getAttrUpgradeCost(cur);
      if (cost !== null && (cp.attrPoints || 0) >= cost) {
        cp.attrPoints -= cost;
        cp.attributes[statId] = cur + 1;
        spent += cost;
        levelsGained++;
        upgradedAny = true;
      }
    }
    if (!upgradedAny) break;
  }
  if (levelsGained > 0) {
    syncActiveCharProg();
    saveProg();
    sfx('oconn');
    sfx('mok');
  } else {
    sfx('mnav', 0.7);
  }
  return { spent, levelsGained };
}

/**
 * Calcula sinergia do conjunto de armadura equipado (2+ peças do mesmo elemento).
 */
export function getArmorSetSynergy() {
  const counts = { neutral: 0, fire: 0, ice: 0, volt: 0 };
  for (const sl of ['helmet', 'chest', 'arms', 'legs']) {
    const p = getEquippedPart(sl);
    if (p && counts[p.element] != null) counts[p.element]++;
  }
  let bestEl = 'neutral', bestCount = 0;
  for (const [el, c] of Object.entries(counts)) {
    if (el !== 'neutral' && c > bestCount) { bestEl = el; bestCount = c; }
  }
  if (bestCount >= 4) return { element: bestEl, count: bestCount, bonusPct: 0.15, labelPt: `SET ${ELEMENTS[bestEl].pt} 4/4 (+15%)`, labelEn: `${ELEMENTS[bestEl].en} SET 4/4 (+15%)` };
  if (bestCount >= 2) return { element: bestEl, count: bestCount, bonusPct: 0.08, labelPt: `SET ${ELEMENTS[bestEl].pt} ${bestCount}/4 (+8%)`, labelEn: `${ELEMENTS[bestEl].en} SET ${bestCount}/4 (+8%)` };
  return { element: 'neutral', count: counts.neutral, bonusPct: 0, labelPt: 'SET PADRÃO (EQUIPE 2+ ELEMENTAIS)', labelEn: 'BASE SET (EQUIP 2+ ELEMENTAL)' };
}

/**
 * Aprimora diretamente o nível de uma peça possuída usando Peças de Oficina (Cápsula de Armaduras).
 */
export function getDirectPartUpgradeCost(partId) {
  const st = PROG.ownedParts && PROG.ownedParts[partId];
  if (!st || st.level >= MAX_PART_LEVEL) return null;
  return 25 * st.level;
}

export function upgradePartWithScrap(partId) {
  const cost = getDirectPartUpgradeCost(partId);
  if (cost === null) return { ok: false, reason: 'max' };
  if (PROG.scrap < cost) return { ok: false, reason: 'scrap', cost };
  PROG.scrap -= cost;
  const st = PROG.ownedParts[partId];
  st.level = Math.min(MAX_PART_LEVEL, st.level + 1);
  st.xp = 0;
  saveProg();
  sfx('oconn');
  sfx('mok');
  return { ok: true, newLevel: st.level, cost };
}

/**
 * Fusão Elemental na Forja: infunde um núcleo elemental em qualquer arma possuída,
 * elevando seu nível (+1 até Nv 5) e aplicando Overclock Elemental (+10% dano).
 */
export function fuseWeaponElement(partId, matId) {
  const def = PART_CATALOG[partId];
  const core = FUSION_CORES.find((c) => c.matId === matId);
  if (!def || def.slot !== 'weapon' || !PROG.ownedParts[partId] || !core) return { ok: false, reason: 'invalid' };
  const st = PROG.ownedParts[partId];
  const oc = (PROG.overclockedWeapons && PROG.overclockedWeapons[partId]) || 0;
  if (st.level >= MAX_PART_LEVEL && oc >= 3) return { ok: false, reason: 'max' };
  const haveMat = (PROG.materials && PROG.materials[matId]) || 0;
  if (haveMat < 1 || PROG.scrap < core.scrapCost) return { ok: false, reason: 'cost' };

  PROG.materials[matId] = haveMat - 1;
  PROG.scrap -= core.scrapCost;
  let lvUp = false;
  if (st.level < MAX_PART_LEVEL) {
    st.level++;
    st.xp = 0;
    lvUp = true;
  }
  PROG.overclockedWeapons = PROG.overclockedWeapons || {};
  PROG.overclockedWeapons[partId] = Math.min(3, oc + 1);
  saveProg();
  sfx('oconn');
  sfx('mok');
  return { ok: true, newLevel: st.level, overclock: PROG.overclockedWeapons[partId], lvUp };
}

/**
 * Salva recordes dos desafios cronometrados do Laboratório e entrega recompensas de conquista.
 */
export function recordLabDrillResult(drillId, value) {
  PROG.labRecords = PROG.labRecords || { bestDps15s: 0, perfectDrillCleared: false, laneDrillCleared: false };
  let rewardPts = 0;
  let rewardScrap = 0;
  let isRecord = false;
  if (drillId === 'dps15') {
    const dps = Number(Number(value || 0).toFixed(1));
    if (dps > (PROG.labRecords.bestDps15s || 0)) {
      isRecord = true;
      PROG.labRecords.bestDps15s = dps;
      rewardPts = dps >= 18 ? 6 : dps >= 10 ? 4 : 2;
      rewardScrap = dps >= 18 ? 30 : 15;
    }
  } else if (drillId === 'perfect' && value) {
    if (!PROG.labRecords.perfectDrillCleared) {
      isRecord = true;
      PROG.labRecords.perfectDrillCleared = true;
      rewardPts = 6;
      rewardScrap = 30;
    } else {
      rewardScrap = 10;
    }
  } else if (drillId === 'lane' && value) {
    if (!PROG.labRecords.laneDrillCleared) {
      isRecord = true;
      PROG.labRecords.laneDrillCleared = true;
      rewardPts = 6;
      rewardScrap = 30;
    } else {
      rewardScrap = 10;
    }
  }
  if (rewardPts > 0) {
    const cp = syncActiveCharProg();
    cp.attrPoints = (cp.attrPoints || 0) + rewardPts;
    syncActiveCharProg();
  }
  if (rewardScrap > 0) PROG.scrap += rewardScrap;
  saveProg();
  return { isRecord, rewardPts, rewardScrap };
}

export function canCraftRecipe(recipe) {
  if (!recipe || PROG.ownedParts[recipe.partId]) return false;
  if (PROG.scrap < (recipe.scrapCost || 0)) return false;
  for (const [matId, qty] of Object.entries(recipe.materials || {})) {
    if (((PROG.materials && PROG.materials[matId]) || 0) < qty) return false;
  }
  return true;
}

export function craftWeapon(recipeId) {
  const rec = WEAPON_RECIPES.find((r) => r.id === recipeId);
  if (!rec) return { ok: false, reason: 'invalid' };
  if (PROG.ownedParts[rec.partId]) return { ok: false, reason: 'owned' };
  if (!canCraftRecipe(rec)) return { ok: false, reason: 'materials' };
  PROG.scrap -= rec.scrapCost || 0;
  for (const [matId, qty] of Object.entries(rec.materials || {})) {
    PROG.materials[matId] = Math.max(0, (PROG.materials[matId] || 0) - qty);
  }
  PROG.ownedParts[rec.partId] = { level: 1, xp: 0 };
  PROG.equipped.weapon = rec.partId;
  saveProg();
  sfx('oconn');
  sfx('mok');
  return { ok: true, partId: rec.partId };
}

export function canCraftDecor(decorId) {
  const def = DECOR_CATALOG[decorId];
  if (!def) return false;
  if (PROG.scrap < (def.scrapCost || 0)) return false;
  for (const [matId, qty] of Object.entries(def.materials || {})) {
    if (((PROG.materials && PROG.materials[matId]) || 0) < qty) return false;
  }
  return true;
}

export function craftDecor(decorId) {
  const def = DECOR_CATALOG[decorId];
  if (!def || !canCraftDecor(decorId)) return false;
  PROG.scrap -= def.scrapCost || 0;
  for (const [matId, qty] of Object.entries(def.materials || {})) {
    PROG.materials[matId] = Math.max(0, (PROG.materials[matId] || 0) - qty);
  }
  PROG.ownedDecor = PROG.ownedDecor || makeStarterOwnedDecor();
  PROG.ownedDecor[decorId] = (PROG.ownedDecor[decorId] || 0) + 1;
  saveProg();
  sfx('oconn');
  sfx('mok');
  return true;
}

export function useConsumable(consId) {
  const def = CONSUMABLE_CATALOG[consId];
  if (!def || !PROG.consumables || (PROG.consumables[consId] || 0) <= 0) return { ok: false, msg: '' };
  PROG.consumables[consId]--;
  let msg = '';
  if (def.effect === 'heal') {
    if (G.p) {
      const maxHp = getPlayerMaxHp();
      G.p.hp = maxHp;
      G.p.dh = maxHp;
    }
    msg = 'HP 100% RESTAURADO!';
  } else if (def.effect === 'attr_pts') {
    const cp = syncActiveCharProg();
    cp.attrPoints = (cp.attrPoints || 0) + (def.value || 5);
    syncActiveCharProg();
    msg = `+${def.value || 5} PTS DE ATRIBUTO!`;
  } else if (def.effect === 'scrap') {
    PROG.scrap += def.value || 35;
    msg = `+${def.value || 35} PEÇAS DE OFICINA!`;
  }
  saveProg();
  sfx('mok');
  return { ok: true, msg };
}

export function getPlayerMaxHp() {
  const id = getActiveCharId();
  const cp = syncActiveCharProg();
  const attr = computeAttributeBonuses(cp.attributes, id);
  return 32 + (attr.maxHpBonus || 0);
}

export function isBossGearActive() {
  const cp = syncActiveCharProg();
  return !!(cp.attributes && (cp.attributes.EN | 0) >= 1);
}

/**
 * Modificadores ativos de combate e movimentação combinando Árvore de Evolução + 5 Peças Equipadas + 6 Atributos do personagem ativo.
 * Armas e armaduras dos bosses (def.bossId) são ativadas (EN >= 1) e melhoradas pelo atributo NÚCLEO (EN).
 */
export function getPlayerModifiers() {
  const id = getActiveCharId();
  const cp = syncActiveCharProg();
  const busterLv = getUpgradeLevel('buster');
  const chargeLv = getUpgradeLevel('charge');
  const armorLv = getUpgradeLevel('armor');
  const bootsLv = getUpgradeLevel('boots');

  const helm = getEquippedPart('helmet');
  const chest = getEquippedPart('chest');
  const arms = getEquippedPart('arms');
  const legs = getEquippedPart('legs');
  const weapon = getEquippedPart('weapon');
  const attr = computeAttributeBonuses(cp.attributes, id);
  const setSyn = getArmorSetSynergy();
  const ocLv = (weapon && PROG.overclockedWeapons && PROG.overclockedWeapons[weapon.id]) || 0;

  // Peças de boss (def.bossId) só ativam se NÚCLEO (EN) >= 1 e escalam com bossGearBonusPct
  const partMult = (part) => {
    if (!part) return 0;
    if (!part.bossId) return 1;
    return attr.bossGearActive ? (1 + attr.bossGearBonusPct) : 0;
  };

  const partAtkBonus =
    ((arms && arms.stat.atkPct ? arms.stat.atkPct * arms.level * partMult(arms) : 0) +
     (weapon && weapon.stat.atkPct ? weapon.stat.atkPct * weapon.level * partMult(weapon) : 0) +
     setSyn.bonusPct + ocLv * 0.08);
  const helmCharge =
    (helm && helm.stat.chargePct ? helm.stat.chargePct * helm.level * partMult(helm) : 0) +
    (weapon && weapon.stat.chargePct ? weapon.stat.chargePct * weapon.level * partMult(weapon) : 0);
  const partChargeMult = Math.max(0.55, 1 - helmCharge - attr.chargePct);
  const partDefBonus = (chest && chest.stat.defPct ? chest.stat.defPct * chest.level * partMult(chest) : 0) + attr.defPct;
  const partInvBonus = (chest && chest.stat.invFrames ? Math.round(chest.stat.invFrames * chest.level * partMult(chest)) : 0) + attr.invBonusFrames;
  const partSpdBonus = (legs && legs.stat.spdPct ? legs.stat.spdPct * legs.level * partMult(legs) : 0) + attr.spdPct;

  const baseCh1 = [40, 34, 28, 22][chargeLv] || 40;
  const baseCh2 = [90, 76, 62, 50][chargeLv] || 90;

  return {
    maxHp: 32 + (attr.maxHpBonus || 0),
    dmgMult: Number((1 + busterLv * 0.12 + partAtkBonus + attr.atkPct).toFixed(3)),
    charge1: Math.max(14, Math.round(baseCh1 * partChargeMult)),
    charge2: Math.max(32, Math.round(baseCh2 * partChargeMult)),
    dmgTakenMult: Math.max(0.42, ([1, 0.88, 0.78, 0.68][armorLv] || 1) - partDefBonus),
    invFrames: 70 + armorLv * 8 + partInvBonus,
    dashSpd: Number((3.5 + bootsLv * 0.32 + partSpdBonus * 2.2).toFixed(2)),
    runSpd: Number((2.2 + bootsLv * 0.14 + partSpdBonus * 1.4).toFixed(2)),
    weaponElement: (weapon && (!weapon.bossId || attr.bossGearActive)) ? (weapon.element || 'neutral') : 'neutral',
    weaponKind: (weapon && weapon.weaponKind) || 'buster',
    elemBonusMult: Number((1 + attr.elemBonusPct).toFixed(3)),
    critChance: attr.critChance,
    critMult: attr.critMult,
    perfectWindowBonus: attr.perfectWindowBonus,
    bossGearActive: attr.bossGearActive,
    bossGearBonusPct: attr.bossGearBonusPct,
  };
}

export function initProgressionSystem() {
  loadProg();
  loadPlayerRoomLayout();
  resetRunRewards();
  EventBus.on(EVENTS.RUN_STARTED, () => resetRunRewards());
  EventBus.on(EVENTS.PLAYER_HIT, () => {
    if (G.ph === 'boss' && !G.lab) {
      combatTelemetry.hitsTaken++;
      runRewards.noDamage = false;
    }
  });
  EventBus.on(EVENTS.RUN_FINISHED, (payload) => {
    if (payload && !payload.win) settleDefeatTelemetry();
  });
}
