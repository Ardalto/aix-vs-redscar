/**
 * AttributesSystem — 6 Atributos oficiais (INTEGRIDADE, POTÊNCIA, BLINDAGEM, PROPULSÃO, PROCESSAMENTO, NÚCLEO).
 * - INT foi removido.
 * - Cada personagem (AIX e AIZ) possui seus próprios atributos iniciais e progressão independente:
 *   • AIX: POTÊNCIA (PWR) 3, PROPULSÃO (SPD) 1, INTEGRIDADE (VIT) 1, demais 0.
 *   • AIZ: PROPULSÃO (SPD) 3, POTÊNCIA (PWR) 1, INTEGRIDADE (VIT) 1, demais 0.
 * - NÚCLEO (EN) ativa (Nv >= 1) e amplifica armas e armaduras obtidas dos chefes.
 */

export const MAX_ATTR_LEVEL = 50;

export const ATTR_DEFS = Object.freeze([
  {
    id: 'VIT',
    namePt: 'INTEGRIDADE (HP)',
    nameEn: 'INTEGRITY (HP)',
    short: 'VIT',
    color: '#ff5c77',
    descPt: 'AUMENTA HP MÁXIMO E RESISTÊNCIA VITAL',
    descEn: 'INCREASES MAX HP & VITALITY',
  },
  {
    id: 'PWR',
    namePt: 'POTÊNCIA (FOR)',
    nameEn: 'POWER (STR)',
    short: 'PWR',
    color: '#ff8a3d',
    descPt: 'DANO FÍSICO E IMPACTO DE CARGA',
    descEn: 'PHYSICAL & CHARGE DAMAGE',
  },
  {
    id: 'DEF',
    namePt: 'BLINDAGEM (DEF)',
    nameEn: 'ARMOR (DEF)',
    short: 'DEF',
    color: '#60a5fa',
    descPt: 'REDUZ DANO SOFRIDO E AMPLIA INVUL',
    descEn: 'DAMAGE REDUCTION & INVUL FRAMES',
  },
  {
    id: 'SPD',
    namePt: 'PROPULSÃO (AGI)',
    nameEn: 'PROPULSION (AGI)',
    short: 'SPD',
    color: '#58f09c',
    descPt: 'MOBILIDADE, CORRIDA E DASH VELOZ',
    descEn: 'MOBILITY, RUN & DASH VELOCITY',
  },
  {
    id: 'LUK',
    namePt: 'PROCESSAMENTO (LUK)',
    nameEn: 'PROCESSING (LUK)',
    short: 'LUK',
    color: '#ffe066',
    descPt: 'CRÍTICO, PERFECT RELEASE E DROP RARO',
    descEn: 'CRIT, PERFECT RELEASE & RARE DROP',
  },
  {
    id: 'EN',
    namePt: 'NÚCLEO (EN)',
    nameEn: 'CORE (EN)',
    short: 'EN',
    color: '#e879f9',
    descPt: 'ATIVA E MELHORA ARMAS/ARMADURAS DE BOSS',
    descEn: 'ACTIVATES & BOOSTS BOSS WEAPONS/ARMOR',
  },
]);

/**
 * Tabela oficial normalizada (custo em Pontos de Atributo para atingir cada nível 1..50).
 */
export const ATTR_COST_CURVE = Object.freeze({
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 8,
  7: 13,
  8: 20,
  9: 29,
  10: 40,
  11: 60,
  12: 90,
  13: 135,
  14: 200,
  15: 300,
  16: 450,
  17: 700,
  18: 1000,
  19: 1500,
  20: 2000,
  21: 3000,
  22: 4500,
  23: 7000,
  24: 10000,
  25: 15000,
  26: 20000,
  27: 30000,
  28: 45000,
  29: 70000,
  30: 100000,
  31: 150000,
  32: 200000,
  33: 300000,
  34: 450000,
  35: 700000,
  36: 1000000,
  37: 1500000,
  38: 2000000,
  39: 3000000,
  40: 4500000,
  41: 7000000,
  42: 10000000,
  43: 15000000,
  44: 20000000,
  45: 30000000,
  46: 45000000,
  47: 70000000,
  48: 100000000,
  49: 150000000,
  50: 200000000,
});

/**
 * Atributos iniciais exclusivos de cada personagem:
 * - AIZ: 3 em PROPULSÃO (SPD), 1 em POTÊNCIA (PWR), 1 em INTEGRIDADE (VIT), resto 0
 * - AIX: 3 em POTÊNCIA (PWR), 1 em PROPULSÃO (SPD), 1 em INTEGRIDADE (VIT), resto 0
 */
export function makeStarterAttributesForChar(charId = 'aix') {
  if (charId === 'aiz') {
    return { VIT: 1, PWR: 1, DEF: 0, SPD: 3, LUK: 0, EN: 0 };
  }
  return { VIT: 1, PWR: 3, DEF: 0, SPD: 1, LUK: 0, EN: 0 };
}

export function makeDefaultAttributes(charId = 'aix') {
  return makeStarterAttributesForChar(charId);
}

export function normalizeAttributes(raw, charId = 'aix') {
  const base = makeStarterAttributesForChar(charId);
  if (!raw || typeof raw !== 'object') return base;
  // Se vier do formato antigo (FOR/AGI/INT/DEX), reinicia no novo perfil limpo do personagem
  const hasNewKeys =
    raw.VIT != null && raw.PWR != null && raw.DEF != null &&
    raw.SPD != null && raw.EN != null && raw.FOR == null && raw.INT == null;
  if (!hasNewKeys) return base;
  const out = { ...base };
  for (const def of ATTR_DEFS) {
    const v = Number(raw[def.id]);
    const minLv = base[def.id] || 0;
    out[def.id] = Number.isFinite(v) ? Math.max(minLv, Math.min(MAX_ATTR_LEVEL, v | 0)) : minLv;
  }
  return out;
}

/**
 * Custo para subir o atributo do nível atual `currentLv` para `currentLv + 1`.
 * Aceita `currentLv = 0` (0 -> 1 custa 1 ponto). Retorna null se já estiver no nível máximo (50).
 */
export function getAttrUpgradeCost(currentLv) {
  const lv = Math.max(0, currentLv | 0);
  if (lv >= MAX_ATTR_LEVEL) return null;
  const target = lv + 1;
  return ATTR_COST_CURVE[target] || 200000000;
}

/**
 * Soma total de pontos gastos para levar um atributo do nível base do personagem até `level` (para Respec 100%).
 */
export function getTotalSpentForLevel(level, baseLevel = 0) {
  let sum = 0;
  const start = Math.max(0, baseLevel | 0);
  const cap = Math.max(start, Math.min(MAX_ATTR_LEVEL, level | 0));
  for (let lv = start + 1; lv <= cap; lv++) {
    sum += ATTR_COST_CURVE[lv] || 0;
  }
  return sum;
}

/**
 * Pontos de atributo entregues ao subir de nível de jogador (escala suave por faixa de nível).
 */
export function getAttrPointsForPlayerLevelUp(newLevel) {
  const lv = Math.max(1, newLevel | 0);
  if (lv <= 5) return 8 + lv * 2;
  if (lv <= 15) return Math.round(18 + (lv - 5) * 8);
  return Math.round(100 + Math.pow(lv - 15, 1.8) * 18);
}

/**
 * Formata valores grandes da curva (ex.: 1500 -> 1.5K, 4500000 -> 4.5M).
 */
export function formatAttrNumber(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v >= 1000000) {
    const m = v / 1000000;
    return (m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)) + 'M';
  }
  if (v >= 1000) {
    const k = v / 1000;
    return (k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)) + 'K';
  }
  return String(v | 0);
}

export const ATTR_PRESETS = Object.freeze([
  { id: 'striker',   pt: 'POTÊNCIA',    en: 'STRIKER',   color: '#ff8a3d', order: ['PWR', 'LUK', 'PWR', 'VIT', 'EN'] },
  { id: 'speedster', pt: 'PROPULSÃO',   en: 'SPEEDSTER', color: '#58f09c', order: ['SPD', 'LUK', 'SPD', 'PWR', 'VIT'] },
  { id: 'tank',      pt: 'BLINDADO',    en: 'TANK',      color: '#60a5fa', order: ['VIT', 'DEF', 'VIT', 'DEF', 'PWR'] },
  { id: 'core',      pt: 'NÚCLEO BOSS', en: 'BOSS CORE', color: '#e879f9', order: ['EN', 'PWR', 'EN', 'DEF', 'LUK'] },
]);

/**
 * Calcula preview legível do ganho real ao subir 1 nível em `attrId` ("ATUAL -> PRÓXIMO").
 */
export function getAttrDeltaPreview(attrs, attrId, charId = 'aix') {
  const curA = normalizeAttributes(attrs, charId);
  const curLv = Math.max(0, curA[attrId] | 0);
  if (curLv >= MAX_ATTR_LEVEL) return 'NÍVEL MÁXIMO (50)';
  const nextA = { ...curA, [attrId]: curLv + 1 };
  const b0 = computeAttributeBonuses(curA, charId);
  const b1 = computeAttributeBonuses(nextA, charId);
  if (attrId === 'VIT') return `HP MÁX ${32 + b0.maxHpBonus} → ${32 + b1.maxHpBonus}`;
  if (attrId === 'PWR') return `ATQ +${Math.round(b0.atkPct * 100)}% → +${Math.round(b1.atkPct * 100)}%`;
  if (attrId === 'DEF') return `DEF -${Math.round(b0.defPct * 100)}% → -${Math.round(b1.defPct * 100)}% | INVUL +${b1.invBonusFrames}f`;
  if (attrId === 'SPD') return `VEL +${Math.round(b0.spdPct * 100)}% → +${Math.round(b1.spdPct * 100)}%`;
  if (attrId === 'LUK') return `CRIT ${Math.round(b0.critChance * 100)}% → ${Math.round(b1.critChance * 100)}% | x${b1.critMult.toFixed(2)} | DROP +${Math.round(b1.dropLuckBonus * 100)}%`;
  if (curLv === 0) return `ATIVA ARMAS/ARMADURAS DE BOSS (+${Math.round(b1.bossGearBonusPct * 100)}%)`;
  return `GEAR BOSS +${Math.round(b0.bossGearBonusPct * 100)}% → +${Math.round(b1.bossGearBonusPct * 100)}%`;
}

/**
 * Converte níveis de atributos em bônus reais e equilibrados de combate (com retorno decrescente
 * suave para preservar desafio competitivo do Nv 0 ao 50).
 */
export function computeAttributeBonuses(attrs, charId = 'aix') {
  const a = normalizeAttributes(attrs, charId);
  const vit = Math.max(0, a.VIT);
  const pwr = Math.max(0, a.PWR);
  const def = Math.max(0, a.DEF);
  const spd = Math.max(0, a.SPD);
  const luk = Math.max(0, a.LUK);
  const en  = Math.max(0, a.EN);

  // Curva suave: forte impacto inicial, controlada no endgame (Nv 50)
  const smooth = (x, linear, maxCap) => Math.min(maxCap, linear * x / (1 + x * 0.055));

  const maxHpBonus = Math.min(48, Math.max(0, (vit - 1) * 2)); // VIT 1 = 32 HP base; até 80 HP
  const bossGearActive = en >= 1;
  const bossGearBonusPct = bossGearActive
    ? Number((0.15 + smooth(en - 1, 0.075, 1.05)).toFixed(4)) // Nv 1 ativa (+15%), escala até +120%
    : 0;

  return {
    maxHpBonus,
    atkPct: Number(smooth(pwr, 0.026, 0.58).toFixed(4)),             // até +58% dano
    defPct: Number(smooth(def, 0.018, 0.36).toFixed(4)),             // até -36% dano sofrido
    invBonusFrames: Math.min(24, Math.floor(def * 1.1)),             // até +24 frames de invul
    spdPct: Number(smooth(spd, 0.018, 0.36).toFixed(4)),             // até +36% corrida/dash
    chargePct: Number(smooth(en, 0.012, 0.25).toFixed(4)),           // Núcleo ajuda ligeiramente a carga
    elemBonusPct: Number(smooth(en, 0.016, 0.35).toFixed(4)),        // Núcleo potencializa dano elemental
    critChance: Number((0.04 + smooth(luk, 0.015, 0.38)).toFixed(4)),// 4% base -> até 42%
    perfectWindowBonus: Math.min(12, Math.floor(luk * 0.5)),         // até +12 frames Perfect Release
    critMult: Number((1.35 + smooth(luk, 0.018, 0.45)).toFixed(3)),  // 1.35x -> até 1.80x
    dropLuckBonus: Number(smooth(luk, 0.015, 0.25).toFixed(4)),      // até +25% chance de drop inédito
    scrapLuckPct: Number(smooth(luk, 0.02, 0.45).toFixed(4)),        // até +45% peças/materiais bônus
    bossGearActive,
    bossGearBonusPct,
  };
}
