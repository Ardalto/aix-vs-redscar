/**
 * AttributesSystem — Atributos FOR, AGI, INT, DEX, LUK (UPD-12).
 * Implementa exatamente a curva de custos normalizada Nv 1..50 aprovada na Base de Dados
 * (série contínua 1 / 1.5 / 2 / 3 / 4.5 / 7 em potências de 10: Nv 1-4 [1..4],
 * Nv 5-12 [5..90], Nv 13 = 135, Nv 14-41 [200..7M], Nv 42-47 [10M..70M], Nv 48-50 [100M..200M]).
 */

export const MAX_ATTR_LEVEL = 50;

export const ATTR_DEFS = Object.freeze([
  {
    id: 'FOR',
    namePt: 'FORÇA',
    nameEn: 'STRENGTH',
    short: 'FOR',
    color: '#ff6b57',
    descPt: 'DANO FÍSICO E IMPACTO DE CARGA',
    descEn: 'PHYSICAL & CHARGE DAMAGE',
  },
  {
    id: 'AGI',
    namePt: 'AGILIDADE',
    nameEn: 'AGILITY',
    short: 'AGI',
    color: '#58f09c',
    descPt: 'VELOCIDADE DE CORRIDA E DASH',
    descEn: 'RUN & DASH VELOCITY',
  },
  {
    id: 'INT',
    namePt: 'INTELIGÊNCIA',
    nameEn: 'INTELLIGENCE',
    short: 'INT',
    color: '#52dcff',
    descPt: 'CARGA RÁPIDA E DANO ELEMENTAL',
    descEn: 'FAST CHARGE & ELEMENTAL DMG',
  },
  {
    id: 'DEX',
    namePt: 'DESTREZA',
    nameEn: 'DEXTERITY',
    short: 'DEX',
    color: '#ffe066',
    descPt: 'CRÍTICO TÉCNICO E PERFECT RELEASE',
    descEn: 'TECH CRIT & PERFECT RELEASE',
  },
  {
    id: 'LUK',
    namePt: 'SORTE',
    nameEn: 'LUCK',
    short: 'LUK',
    color: '#e879f9',
    descPt: 'DANO CRÍTICO, DROP RARO E PEÇAS',
    descEn: 'CRIT MULT, RARE DROP & SCRAP',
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

export function makeDefaultAttributes() {
  return { FOR: 1, AGI: 1, INT: 1, DEX: 1, LUK: 1 };
}

export function normalizeAttributes(raw) {
  const out = makeDefaultAttributes();
  if (!raw || typeof raw !== 'object') return out;
  for (const def of ATTR_DEFS) {
    const v = Number(raw[def.id]);
    out[def.id] = Number.isFinite(v) ? Math.max(1, Math.min(MAX_ATTR_LEVEL, v | 0)) : 1;
  }
  return out;
}

/**
 * Custo para subir o atributo do nível atual `currentLv` para `currentLv + 1`.
 * Retorna null se já estiver no nível máximo (50).
 */
export function getAttrUpgradeCost(currentLv) {
  const lv = Math.max(1, currentLv | 0);
  if (lv >= MAX_ATTR_LEVEL) return null;
  const target = lv + 1;
  return ATTR_COST_CURVE[target] || 200000000;
}

/**
 * Soma total de pontos gastos para levar um atributo do nível 1 até `level` (para Respec 100%).
 */
export function getTotalSpentForLevel(level) {
  let sum = 0;
  const cap = Math.max(1, Math.min(MAX_ATTR_LEVEL, level | 0));
  for (let lv = 2; lv <= cap; lv++) {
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
  { id: 'warrior',   pt: 'GUERREIRO',   en: 'WARRIOR',   color: '#ff6b57', order: ['FOR', 'DEX', 'FOR', 'LUK', 'AGI'] },
  { id: 'speedster', pt: 'VELOCISTA',   en: 'SPEEDSTER', color: '#58f09c', order: ['AGI', 'DEX', 'AGI', 'FOR', 'LUK'] },
  { id: 'elemental', pt: 'ELEMENTAL',   en: 'ELEMENTAL', color: '#52dcff', order: ['INT', 'LUK', 'INT', 'DEX', 'FOR'] },
  { id: 'balanced',  pt: 'EQUILIBRADO', en: 'BALANCED',  color: '#ffe066', order: ['FOR', 'AGI', 'INT', 'DEX', 'LUK'] },
]);

/**
 * Calcula preview legível do ganho real ao subir 1 nível em `attrId` ("ATUAL -> PRÓXIMO").
 */
export function getAttrDeltaPreview(attrs, attrId) {
  const curA = normalizeAttributes(attrs);
  const curLv = curA[attrId] || 1;
  if (curLv >= MAX_ATTR_LEVEL) return 'NÍVEL MÁXIMO (50)';
  const nextA = { ...curA, [attrId]: curLv + 1 };
  const b0 = computeAttributeBonuses(curA);
  const b1 = computeAttributeBonuses(nextA);
  if (attrId === 'FOR') return `ATQ +${Math.round(b0.atkPct * 100)}% → +${Math.round(b1.atkPct * 100)}%`;
  if (attrId === 'AGI') return `VEL +${Math.round(b0.spdPct * 100)}% → +${Math.round(b1.spdPct * 100)}%`;
  if (attrId === 'INT') return `CARGA -${Math.round(b0.chargePct * 100)}% → -${Math.round(b1.chargePct * 100)}% | ELEM +${Math.round(b1.elemBonusPct * 100)}%`;
  if (attrId === 'DEX') return `CRIT ${Math.round(b0.critChance * 100)}% → ${Math.round(b1.critChance * 100)}% | PERF +${b1.perfectWindowBonus}f`;
  return `CRIT x${b0.critMult.toFixed(2)} → x${b1.critMult.toFixed(2)} | DROP +${Math.round(b1.dropLuckBonus * 100)}%`;
}

/**
 * Converte níveis de atributos em bônus reais e equilibrados de combate (com retorno decrescente
 * suave para preservar desafio competitivo do Nv 1 ao 50).
 */
export function computeAttributeBonuses(attrs) {
  const a = normalizeAttributes(attrs);
  const f = a.FOR - 1;
  const g = a.AGI - 1;
  const i = a.INT - 1;
  const d = a.DEX - 1;
  const l = a.LUK - 1;

  // Curva suave: forte impacto inicial, controlada no endgame (Nv 50)
  const smooth = (x, linear, maxCap) => Math.min(maxCap, linear * x / (1 + x * 0.055));

  return {
    atkPct: Number(smooth(f, 0.025, 0.55).toFixed(4)),            // até +55% dano
    spdPct: Number(smooth(g, 0.016, 0.34).toFixed(4)),            // até +34% corrida/dash
    chargePct: Number(smooth(i, 0.018, 0.35).toFixed(4)),         // até -35% tempo de carga
    elemBonusPct: Number(smooth(i, 0.015, 0.30).toFixed(4)),      // até +30% bônus elemental
    critChance: Number((0.04 + smooth(d, 0.014, 0.36)).toFixed(4)), // 4% base -> até 40%
    perfectWindowBonus: Math.min(12, Math.floor(d * 0.5)),        // até +12 frames na janela Perfect Release
    critMult: Number((1.35 + smooth(l, 0.018, 0.45)).toFixed(3)), // 1.35x -> até 1.80x
    dropLuckBonus: Number(smooth(l, 0.015, 0.25).toFixed(4)),     // até +25% chance de drop inédito
    scrapLuckPct: Number(smooth(l, 0.02, 0.45).toFixed(4)),       // até +45% peças/materiais bônus
  };
}
