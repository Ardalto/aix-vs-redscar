/**
 * FieldProgressionSystem — Progressão Linear por Fields (0.75 por Field) com separação
 * entre Miniboss e Greatboss (Chefe dos Chefes), sorteio igualitário de 33,33% entre
 * os 3 tipos de Greatboss (Fácil, Intermediário e Difícil) e tabela oficial de margens de drop.
 */

export const FIELD_DIFF_STEP = 0.75;

/**
 * Raridades oficiais de itens e suas margens globais de drop estipuladas.
 */
export const ITEM_RARITIES = Object.freeze({
  common: {
    id: 'common',
    pt: 'COMUM',
    en: 'COMMON',
    color: '#cbd5e1',
    bg: 'rgba(51, 65, 85, 0.90)',
    dropMarginLabel: '40%–100%',
  },
  uncommon: {
    id: 'uncommon',
    pt: 'INCOMUM',
    en: 'UNCOMMON',
    color: '#4ade80',
    bg: 'rgba(20, 83, 45, 0.90)',
    dropMarginLabel: '22%–33%',
  },
  rare: {
    id: 'rare',
    pt: 'RARO',
    en: 'RARE',
    color: '#38bdf8',
    bg: 'rgba(12, 74, 110, 0.92)',
    dropMarginLabel: '15%–22%',
  },
  legendary: {
    id: 'legendary',
    pt: 'LEGENDÁRIO',
    en: 'LEGENDARY',
    color: '#fbbf24',
    bg: 'rgba(120, 53, 15, 0.94)',
    dropMarginLabel: '5%–12%',
  },
});

/**
 * Configuração do Miniboss de cada Field (antecede o Greatboss na progressão linear).
 */
export const MINIBOSS_SPEC = Object.freeze({
  kind: 'miniboss',
  tier: 'miniboss',
  sizeScale: 0.90,
  hpMult: 0.72,
  diffBonus: 0.00,
  dropRate: 0.75,
  minDrops: 1,
  maxDrops: 2,
  allowedRarities: ['common', 'uncommon'],
  rarityWeights: { common: 78, uncommon: 22, rare: 0, legendary: 0 },
  badgePt: 'MINIBOSS',
  badgeEn: 'MINIBOSS',
  color: '#fb923c',
});

/**
 * 3 tipos oficiais de Greatboss (Chefe dos Chefes), cada um com 33,33% (1/3) de chance no sorteio:
 * - Fácil:         tamanho 1.00×, HP +0%,   dificuldade = field (+0.00), taxa de drop alta (95%), itens Comuns
 * - Intermediário: tamanho 1.20× (+20%), HP +50%, dificuldade = field + 0.50, taxa menor (68%), Comum/Incomum/Raro
 * - Difícil:       tamanho 1.50× (+50%), HP +100%, dificuldade = field + 0.50, taxa menor (55%), Comum/Incomum/Raro/Legendário
 */
export const GREATBOSS_TIERS = Object.freeze({
  easy: {
    kind: 'greatboss',
    tier: 'easy',
    lotteryChance: 1 / 3,
    sizeScale: 1.00,
    hpMult: 1.00,
    diffBonus: 0.00,
    dropRate: 0.95,
    minDrops: 2,
    maxDrops: 3,
    allowedRarities: ['common'],
    rarityWeights: { common: 100, uncommon: 0, rare: 0, legendary: 0 },
    badgePt: 'GREATBOSS FÁCIL',
    badgeEn: 'EASY GREATBOSS',
    color: '#4ade80',
  },
  intermediate: {
    kind: 'greatboss',
    tier: 'intermediate',
    lotteryChance: 1 / 3,
    sizeScale: 1.20,
    hpMult: 1.50,
    diffBonus: 0.50,
    dropRate: 0.68,
    minDrops: 1,
    maxDrops: 2,
    allowedRarities: ['common', 'uncommon', 'rare'],
    rarityWeights: { common: 52, uncommon: 33, rare: 15, legendary: 0 },
    badgePt: 'GREATBOSS INTERMEDIÁRIO',
    badgeEn: 'INTERMEDIATE GREATBOSS',
    color: '#38bdf8',
  },
  hard: {
    kind: 'greatboss',
    tier: 'hard',
    lotteryChance: 1 / 3,
    sizeScale: 1.50,
    hpMult: 2.00,
    diffBonus: 0.50,
    dropRate: 0.55,
    minDrops: 1,
    maxDrops: 2,
    allowedRarities: ['common', 'uncommon', 'rare', 'legendary'],
    rarityWeights: { common: 40, uncommon: 30, rare: 22, legendary: 8 },
    badgePt: 'GREATBOSS DIFÍCIL',
    badgeEn: 'HARD GREATBOSS',
    color: '#fbbf24',
  },
});

const FIELD_NAMES = [
  { pt: 'FIELD 1 — SETOR IGNIS',     en: 'FIELD 1 — IGNIS SECTOR',     bossId: 'redscar' },
  { pt: 'FIELD 2 — SETOR VOLT',      en: 'FIELD 2 — VOLT SECTOR',      bossId: 'bullshock' },
  { pt: 'FIELD 3 — SETOR CRYO',      en: 'FIELD 3 — CRYO SECTOR',      bossId: 'vessel' },
  { pt: 'FIELD 4 — SETOR CIBER',     en: 'FIELD 4 — CYBER SECTOR',     bossId: 'boss_04' },
  { pt: 'FIELD 5 — SETOR ESPECTRO',  en: 'FIELD 5 — PHANTOM SECTOR',   bossId: 'boss_05' },
  { pt: 'FIELD 6 — SETOR TITÃ',      en: 'FIELD 6 — TITAN SECTOR',     bossId: 'boss_06' },
  { pt: 'FIELD 7 — SETOR VALQUÍRIA', en: 'FIELD 7 — VALKYRIE SECTOR',  bossId: 'boss_07' },
  { pt: 'FIELD 8 — SETOR OVERLORD',  en: 'FIELD 8 — OVERLORD SECTOR',  bossId: 'boss_08' },
];

/**
 * Itens dropáveis separados por raridade (materiais, consumíveis, peças e núcleos).
 */
export const RARITY_LOOT_POOL = Object.freeze({
  common: [
    { type: 'material', id: 'titanium_alloy', pt: 'LIGA DE TITÂNIO', en: 'TITANIUM ALLOY', qty: 1 },
    { type: 'material', id: 'pyro_shard',     pt: 'ESTILHAÇO PYRO',  en: 'PYRO SHARD',     qty: 1 },
    { type: 'consumable', id: 'med_kit',      pt: 'KIT MÉDICO',      en: 'MED KIT',        qty: 1 },
    { type: 'scrap',    id: 'scrap_common',   pt: 'LOTE DE PEÇAS',   en: 'SCRAP PACK',     qty: 25 },
  ],
  uncommon: [
    { type: 'material', id: 'plasma_core',    pt: 'NÚCLEO PLASMA',   en: 'PLASMA CORE',    qty: 1 },
    { type: 'material', id: 'cryo_crystal',   pt: 'CRISTAL CRYO',    en: 'CRYO CRYSTAL',   qty: 1 },
    { type: 'material', id: 'volt_coil',      pt: 'BOBINA VOLT',     en: 'VOLT COIL',      qty: 1 },
    { type: 'consumable', id: 'energy_cell',  pt: 'CÉLULA ENERGIA',  en: 'ENERGY CELL',    qty: 1 },
  ],
  rare: [
    { type: 'part',     id: 'fire_helmet',    pt: 'CAPACETE PYRO',   en: 'PYRO HELMET',    qty: 1 },
    { type: 'part',     id: 'fire_chest',     pt: 'PEITORAL MAGMA',  en: 'MAGMA CHEST',    qty: 1 },
    { type: 'part',     id: 'fire_arms',      pt: 'MANOPLAS BRASA',  en: 'EMBER ARMS',     qty: 1 },
    { type: 'part',     id: 'fire_legs',      pt: 'BOTAS PROPULSOR', en: 'JET LEGS',       qty: 1 },
    { type: 'part',     id: 'fire_weapon_buster', pt: 'BUSTER REDSCAR', en: 'REDSCAR BUSTER', qty: 1 },
    { type: 'material', id: 'boss_core',      pt: 'NÚCLEO DE BOSS',  en: 'BOSS CORE',      qty: 1 },
  ],
  legendary: [
    { type: 'part',     id: 'fire_weapon_sword',     pt: 'ESPADA SOLAR',    en: 'SOLAR BLADE',    qty: 1 },
    { type: 'part',     id: 'weapon_eclipse_buster', pt: 'BUSTER ECLIPSE',  en: 'ECLIPSE BUSTER', qty: 1 },
    { type: 'part',     id: 'weapon_nova_cannon',    pt: 'CANHÃO NOVA',     en: 'NOVA CANNON',    qty: 1 },
    { type: 'legend_bundle', id: 'omega_core',       pt: 'NÚCLEO ÔMEGA',    en: 'OMEGA CORE',     qty: 1 },
  ],
});

/**
 * Calcula a pontuação/dificuldade linear do Field:
 * Field 1 = 0.75, Field 2 = 1.50, Field 3 = 2.25, Field N = N × 0.75.
 */
export function getFieldDifficulty(fieldNum = 1) {
  const n = Math.max(1, fieldNum | 0);
  return Math.round(n * FIELD_DIFF_STEP * 100) / 100;
}

export function getFieldMeta(fieldNum = 1) {
  const n = Math.max(1, fieldNum | 0);
  const def = FIELD_NAMES[n - 1] || {
    pt: `FIELD ${n} — SETOR ÔMEGA`,
    en: `FIELD ${n} — OMEGA SECTOR`,
    bossId: 'redscar',
  };
  return {
    fieldNum: n,
    fieldDiff: getFieldDifficulty(n),
    namePt: def.pt,
    nameEn: def.en,
    bossId: def.bossId,
  };
}

/**
 * Sorteio igualitário com exatamente 33,33% (1/3) de chance para cada Greatboss.
 */
export function rollGreatbossTier() {
  const r = Math.random();
  if (r < 1 / 3) return GREATBOSS_TIERS.easy;
  if (r < 2 / 3) return GREATBOSS_TIERS.intermediate;
  return GREATBOSS_TIERS.hard;
}

/**
 * Constrói os parâmetros completos do encontro atual (Miniboss ou Greatboss sorteado).
 */
export function buildLinearEncounter(fieldNum = 1, stageInField = 'miniboss', { is2P = false, forcedTier = null } = {}) {
  const meta = getFieldMeta(fieldNum);
  const isGreat = stageInField === 'greatboss';
  const spec = isGreat
    ? (forcedTier && GREATBOSS_TIERS[forcedTier] ? GREATBOSS_TIERS[forcedTier] : rollGreatbossTier())
    : MINIBOSS_SPEC;

  const effectiveDiff = Math.round((meta.fieldDiff + spec.diffBonus) * 100) / 100;
  // Base HP do Field 1 (0.75) = 40; cresce linearmente com o nível do Field (+0.75/Field)
  const baseFieldHp = Math.round(40 * (0.82 + meta.fieldDiff * 0.24));
  const maxHp = Math.max(24, Math.round(baseFieldHp * spec.hpMult * (is2P ? 1.5 : 1.0)));

  // Escala de agressividade e dano acompanhando o nível de dificuldade do Field + Greatboss
  const diffAboveBase = Math.max(0, effectiveDiff - FIELD_DIFF_STEP);
  const speedMult = Math.min(1.75, Math.round((1 + diffAboveBase * 0.12) * 100) / 100);
  const dmgMult = Math.min(2.20, Math.round((1 + diffAboveBase * 0.15) * 100) / 100);

  return {
    fieldNum: meta.fieldNum,
    fieldNamePt: meta.namePt,
    fieldNameEn: meta.nameEn,
    bossId: meta.bossId,
    stageInField: isGreat ? 'greatboss' : 'miniboss',
    kind: spec.kind,
    tier: spec.tier,
    badgePt: spec.badgePt,
    badgeEn: spec.badgeEn,
    color: spec.color,
    fieldDiff: meta.fieldDiff,
    diffBonus: spec.diffBonus,
    effectiveDiff,
    scoreMult: effectiveDiff,
    sizeScale: spec.sizeScale,
    hpMult: spec.hpMult,
    maxHp,
    speedMult,
    dmgMult,
    dropRate: spec.dropRate,
    minDrops: spec.minDrops,
    maxDrops: spec.maxDrops,
    allowedRarities: spec.allowedRarities,
    rarityWeights: spec.rarityWeights,
  };
}

/**
 * Sorteia uma raridade respeitando as margens estipuladas para o encontro e o bônus de LUK.
 */
export function rollItemRarity(encounter, lukDropBonus = 0) {
  const weights = encounter && encounter.rarityWeights
    ? { ...encounter.rarityWeights }
    : { common: 100, uncommon: 0, rare: 0, legendary: 0 };

  // Bônus sutil de LUK eleva levemente Raro/Legendário dentro da margem estipulada (até +4% legendário)
  const lukPct = Math.max(0, Math.min(0.15, Number(lukDropBonus) || 0)) * 100;
  if (weights.legendary > 0) {
    const addLeg = Math.min(4, lukPct * 0.28);
    weights.legendary = Math.min(12, weights.legendary + addLeg);
    weights.common = Math.max(20, weights.common - addLeg);
  }
  if (weights.rare > 0) {
    const addRare = Math.min(4, lukPct * 0.25);
    weights.rare = Math.min(26, weights.rare + addRare);
    weights.common = Math.max(20, weights.common - addRare);
  }

  const order = ['common', 'uncommon', 'rare', 'legendary'];
  let total = 0;
  for (const r of order) total += Math.max(0, weights[r] || 0);
  if (total <= 0) return 'common';

  let roll = Math.random() * total;
  for (const r of order) {
    const w = Math.max(0, weights[r] || 0);
    if (w <= 0) continue;
    if (roll < w) return r;
    roll -= w;
  }
  return 'common';
}

/**
 * Gera a lista de itens dropados para o encontro atual respeitando:
 * - Taxa de drop (maior no Greatboss Fácil, menor no Intermediário e Difícil)
 * - Pool de raridades permitido por cada tier
 */
export function rollEncounterLoot(encounter, lukDropBonus = 0) {
  const enc = encounter || buildLinearEncounter(1, 'miniboss');
  const drops = [];
  const effRate = Math.min(0.98, Math.max(0.15, (enc.dropRate || 0.75) + (Number(lukDropBonus) || 0) * 0.5));
  const rolls = enc.maxDrops || 2;
  const guaranteedMin = enc.minDrops || 1;

  for (let i = 0; i < rolls; i++) {
    const mustDrop = i === 0 && Math.random() < Math.min(0.99, effRate + 0.22);
    if (!mustDrop && Math.random() > effRate) continue;
    const rarity = rollItemRarity(enc, lukDropBonus);
    const pool = RARITY_LOOT_POOL[rarity] || RARITY_LOOT_POOL.common;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    const rMeta = ITEM_RARITIES[rarity] || ITEM_RARITIES.common;
    drops.push({
      ...picked,
      rarity,
      rarityPt: rMeta.pt,
      rarityEn: rMeta.en,
      rarityColor: rMeta.color,
      rarityBg: rMeta.bg,
    });
  }

  // Garante o mínimo estipulado caso o primeiro sorteio falhe em Greatboss Fácil (taxa alta)
  while (drops.length < guaranteedMin && enc.tier === 'easy') {
    const pool = RARITY_LOOT_POOL.common;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    const rMeta = ITEM_RARITIES.common;
    drops.push({
      ...picked,
      rarity: 'common',
      rarityPt: rMeta.pt,
      rarityEn: rMeta.en,
      rarityColor: rMeta.color,
      rarityBg: rMeta.bg,
    });
  }

  return drops;
}
