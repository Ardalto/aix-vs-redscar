/**
 * ComboSystem — Contador de Acertos (Combo) com:
 *  - Mudança de cor a cada 8 hits (8, 16, 24, 32, 40, 48, 56+)
 *  - Anúncio por voz (Web Speech API + fanfarra WebAudio) a cada nível de combo atingido
 *  - Multiplicador progressivo de pontuação (×1.00 até ×3.00) em tempo real e no placar final
 *  - HUD animado em resolução HD nativa (1280x720)
 */

import { G } from '../core/GameState.js';
import { CFG } from '../core/ConfigManager.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { EventBus, EVENTS } from '../core/EventBus.js';

export const COMBO_STEP = 8;
export const COMBO_DURATION_FRAMES = 240; // ~4.0 segundos @ 60Hz para manter a sequência

export const COMBO_TIERS = Object.freeze([
  {
    minHits: 1,
    color: '#38bdf8',
    accent: '#bae6fd',
    glow: 'rgba(56, 189, 248, 0.55)',
    bg: 'rgba(6, 24, 42, 0.84)',
    labelPt: 'COMBO',
    labelEn: 'COMBO',
    voicePt: null,
    voiceEn: null,
    mult: 1.00,
    rank: 'C',
  },
  {
    minHits: 8,
    color: '#4ade80',
    accent: '#bbf7d0',
    glow: 'rgba(74, 222, 128, 0.68)',
    bg: 'rgba(6, 38, 22, 0.88)',
    labelPt: 'BOA!',
    labelEn: 'NICE!',
    voicePt: 'Boa!',
    voiceEn: 'Nice!',
    mult: 1.15,
    rank: 'B',
  },
  {
    minHits: 16,
    color: '#facc15',
    accent: '#fef08a',
    glow: 'rgba(250, 204, 21, 0.75)',
    bg: 'rgba(42, 32, 6, 0.88)',
    labelPt: 'ÓTIMO!',
    labelEn: 'GREAT!',
    voicePt: 'Ótimo!',
    voiceEn: 'Great!',
    mult: 1.30,
    rank: 'A',
  },
  {
    minHits: 24,
    color: '#fb923c',
    accent: '#fed7aa',
    glow: 'rgba(251, 146, 60, 0.80)',
    bg: 'rgba(48, 20, 6, 0.90)',
    labelPt: 'INCRÍVEL!',
    labelEn: 'AWESOME!',
    voicePt: 'Incrível!',
    voiceEn: 'Awesome!',
    mult: 1.50,
    rank: 'S',
  },
  {
    minHits: 32,
    color: '#ff3b4e',
    accent: '#fecdd3',
    glow: 'rgba(255, 59, 78, 0.84)',
    bg: 'rgba(54, 8, 16, 0.90)',
    labelPt: 'ESTILOSO!',
    labelEn: 'STYLISH!',
    voicePt: 'Estiloso!',
    voiceEn: 'Stylish!',
    mult: 1.75,
    rank: 'SS',
  },
  {
    minHits: 40,
    color: '#e879f9',
    accent: '#f5d0fe',
    glow: 'rgba(232, 121, 249, 0.85)',
    bg: 'rgba(46, 8, 54, 0.90)',
    labelPt: 'SELVAGEM!',
    labelEn: 'SAVAGE!',
    voicePt: 'Selvagem!',
    voiceEn: 'Savage!',
    mult: 2.00,
    rank: 'SS',
  },
  {
    minHits: 48,
    color: '#a855f7',
    accent: '#e9d5ff',
    glow: 'rgba(168, 85, 247, 0.88)',
    bg: 'rgba(30, 10, 58, 0.92)',
    labelPt: 'IMPARÁVEL!',
    labelEn: 'UNSTOPPABLE!',
    voicePt: 'Imparável!',
    voiceEn: 'Unstoppable!',
    mult: 2.30,
    rank: 'SSS',
  },
  {
    minHits: 56,
    color: '#ffffff',
    accent: '#fef08a',
    glow: 'rgba(255, 224, 102, 0.92)',
    bg: 'rgba(38, 14, 48, 0.94)',
    labelPt: 'LENDÁRIO!',
    labelEn: 'GODLIKE!',
    voicePt: 'Lendário!',
    voiceEn: 'Godlike!',
    mult: 2.60,
    rank: 'SSS',
    rainbow: true,
  },
]);

export const comboState = {
  hits: 0,
  tier: 0,
  timer: 0,
  maxTimer: COMBO_DURATION_FRAMES,
  mult: 1.00,
  livePoints: 0,
  totalComboScore: 0,
  maxCombo: 0,
  bestTier: 0,
  bestMult: 1.00,
  popScale: 1.0,
  tierFlash: 0,
  announceTimer: 0,
  announceText: '',
  announceColor: '#38bdf8',
  fadeTimer: 0,
  lastHitsShown: 0,
  broken: false,
};

let _cachedVoices = [];
let _voicesInit = false;

function initVoices() {
  if (_voicesInit || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  _voicesInit = true;
  const load = () => {
    try {
      _cachedVoices = window.speechSynthesis.getVoices() || [];
    } catch {
      _cachedVoices = [];
    }
  };
  load();
  try {
    window.speechSynthesis.onvoiceschanged = load;
  } catch {}
}

function pickVoice(langPref) {
  initVoices();
  if (!_cachedVoices.length) return null;
  const target = langPref === 'en' ? 'en' : 'pt';
  const exact = langPref === 'en' ? 'en-us' : 'pt-br';
  const byExact = _cachedVoices.find((v) => String(v.lang || '').toLowerCase().startsWith(exact));
  if (byExact) return byExact;
  const byPrefix = _cachedVoices.find((v) => String(v.lang || '').toLowerCase().startsWith(target));
  return byPrefix || _cachedVoices[0] || null;
}

export function getComboTierIndex(hits) {
  if (hits <= 0) return 0;
  return Math.min(COMBO_TIERS.length - 1, Math.floor(hits / COMBO_STEP));
}

export function getComboMultiplierForHits(hits) {
  if (hits <= 0) return 1.00;
  const rawTier = Math.floor(hits / COMBO_STEP);
  if (rawTier < COMBO_TIERS.length) {
    return COMBO_TIERS[rawTier].mult;
  }
  const extraTiers = rawTier - (COMBO_TIERS.length - 1);
  return Math.min(3.00, Number((2.60 + extraTiers * 0.10).toFixed(2)));
}

export function getComboTierDef(hits) {
  return COMBO_TIERS[getComboTierIndex(hits)] || COMBO_TIERS[0];
}

export function speakComboAnnouncement(tierDef, rawTierIdx) {
  // 1. Fanfarra sintética imediata (garante impacto sonoro em 100% dos dispositivos)
  sfx('comboUp', Math.min(1.55, 0.92 + rawTierIdx * 0.09), 0.85);

  // 2. Voz anunciadora nativa via Web Speech API (respeita volume e mudo!)
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
  if (AU.isMuted && AU.isMuted()) return;
  const vol = Math.max(0, Math.min(1, (CFG.vol.g || 1) * (CFG.vol.e || 0.7) * 1.15));
  if (vol <= 0.02) return;

  const en = CFG.lang === 'en';
  const phrase = en ? tierDef.voiceEn : tierDef.voicePt;
  if (!phrase) return;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(phrase);
    utter.lang = en ? 'en-US' : 'pt-BR';
    const voice = pickVoice(CFG.lang);
    if (voice) utter.voice = voice;
    utter.volume = vol;
    utter.rate = Math.min(1.35, 1.08 + rawTierIdx * 0.03);
    utter.pitch = Math.min(1.25, 0.94 + rawTierIdx * 0.04);
    window.speechSynthesis.speak(utter);
  } catch {}
}

export function resetComboState() {
  comboState.hits = 0;
  comboState.tier = 0;
  comboState.timer = 0;
  comboState.mult = 1.00;
  comboState.livePoints = 0;
  comboState.totalComboScore = 0;
  comboState.maxCombo = 0;
  comboState.bestTier = 0;
  comboState.bestMult = 1.00;
  comboState.popScale = 1.0;
  comboState.tierFlash = 0;
  comboState.announceTimer = 0;
  comboState.announceText = '';
  comboState.announceColor = COMBO_TIERS[0].color;
  comboState.fadeTimer = 0;
  comboState.lastHitsShown = 0;
  comboState.broken = false;
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch {}
}

export function breakCombo(byDamage = false) {
  if (comboState.hits <= 0) return;
  comboState.lastHitsShown = comboState.hits;
  comboState.broken = !!byDamage;
  comboState.fadeTimer = byDamage ? 52 : 34;
  comboState.hits = 0;
  comboState.tier = 0;
  comboState.timer = 0;
  comboState.mult = 1.00;
  comboState.livePoints = 0;
}

/**
 * Registra um acerto válido no chefe (ou boneco de treino), atualiza cor a cada 8 hits,
 * anuncia por voz ao atingir cada novo nível de combo e acumula pontos multiplicados!
 */
export function registerComboHit({ shotLevel = 0, isCrit = false, isPerfect = false, isWeakness = false } = {}) {
  const prevRawTier = comboState.hits > 0 ? Math.floor(comboState.hits / COMBO_STEP) : 0;

  comboState.hits += 1;
  comboState.timer = COMBO_DURATION_FRAMES;
  comboState.fadeTimer = 0;
  comboState.broken = false;

  const newRawTier = Math.floor(comboState.hits / COMBO_STEP);
  const clampedTier = Math.min(COMBO_TIERS.length - 1, newRawTier);
  const def = COMBO_TIERS[clampedTier] || COMBO_TIERS[0];
  const mult = getComboMultiplierForHits(comboState.hits);

  comboState.tier = clampedTier;
  comboState.mult = mult;
  comboState.popScale = newRawTier > prevRawTier ? 1.72 : 1.38;

  // Pontuação por acerto escalada pelo multiplicador de combo ativo
  const baseHitPts = 12 + (shotLevel | 0) * 8 + (isPerfect ? 12 : 0) + (isCrit ? 8 : 0) + (isWeakness ? 6 : 0);
  const gainedPts = Math.round(baseHitPts * mult);
  comboState.livePoints += gainedPts;
  comboState.totalComboScore += gainedPts;

  if (comboState.hits > comboState.maxCombo) comboState.maxCombo = comboState.hits;
  if (clampedTier > comboState.bestTier) comboState.bestTier = clampedTier;
  if (mult > comboState.bestMult) comboState.bestMult = mult;

  // Subiu de nível de combo (a cada 8 hits: 8, 16, 24, 32, 40, 48, 56...)?
  if (newRawTier > prevRawTier && comboState.hits >= COMBO_STEP) {
    const en = CFG.lang === 'en';
    comboState.tierFlash = 1.0;
    comboState.announceTimer = 92;
    comboState.announceText = en ? def.labelEn : def.labelPt;
    comboState.announceColor = def.color;
    speakComboAnnouncement(def, newRawTier);
  }

  return {
    hits: comboState.hits,
    tier: clampedTier,
    mult,
    gainedPts,
    leveledUp: newRawTier > prevRawTier && comboState.hits >= COMBO_STEP,
  };
}

export function stepComboSystem() {
  if (comboState.popScale > 1.0) {
    comboState.popScale = Math.max(1.0, comboState.popScale - 0.065);
  }
  if (comboState.tierFlash > 0) {
    comboState.tierFlash = Math.max(0, comboState.tierFlash - 0.04);
  }
  if (comboState.announceTimer > 0) {
    comboState.announceTimer--;
  }
  if (comboState.fadeTimer > 0) {
    comboState.fadeTimer--;
  }
  if (comboState.hits > 0) {
    // Pausa o decaimento durante hitstop/vitória/morte
    if (!G.win && !G.dth && !G.paused && G.ph === 'boss') {
      comboState.timer--;
      if (comboState.timer <= 0) {
        breakCombo(false);
      }
    }
  }
}

export function getComboRunSummary() {
  const bestDef = COMBO_TIERS[Math.min(COMBO_TIERS.length - 1, comboState.bestTier)] || COMBO_TIERS[0];
  return {
    maxCombo: comboState.maxCombo | 0,
    bestTier: comboState.bestTier | 0,
    bestMult: Number((comboState.bestMult || 1).toFixed(2)),
    totalComboScore: comboState.totalComboScore | 0,
    comboRank: comboState.maxCombo >= 8 ? bestDef.rank : 'C',
  };
}

export function initComboSystem() {
  initVoices();
  EventBus.on(EVENTS.RUN_STARTED, () => resetComboState());
  EventBus.on(EVENTS.PLAYER_HIT, () => {
    if (G.ph === 'boss') breakCombo(true);
  });
}

function resolveDisplayColor(def, tick) {
  if (def.rainbow) {
    const hue = (tick * 6) % 360;
    return `hsl(${hue}, 100%, 66%)`;
  }
  return def.color;
}

/**
 * Renderiza o contador de combo animado em resolução HD nativa (1280x720) no canto superior direito
 * abaixo da barra de vida do RedScar.
 */
export function drawComboHUD_HD(g) {
  if (G.ph !== 'boss') return;
  const active = comboState.hits > 0;
  const fading = !active && comboState.fadeTimer > 0;
  if (!active && !fading) return;

  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const isPort = hdH > hdW;
  const en = CFG.lang === 'en';
  const showHits = active ? comboState.hits : comboState.lastHitsShown;
  const def = getComboTierDef(showHits);
  const col = resolveDisplayColor(def, G.T || 0);
  const alpha = active ? 1 : Math.min(1, comboState.fadeTimer / 28);

  const panelW = isPort ? 210 : 244;
  const panelH = 112;
  const rx = hdW - (isPort ? 18 : 26);
  const topY = isPort ? 204 : 212;
  const px = rx - panelW;

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = alpha;

  // Painel chanfrado translúcido com borda da cor do nível de combo (muda a cada 8 hits!)
  const cut = 12;
  g.beginPath();
  g.moveTo(px + cut, topY);
  g.lineTo(rx, topY);
  g.lineTo(rx, topY + panelH - cut);
  g.lineTo(rx - cut, topY + panelH);
  g.lineTo(px, topY + panelH);
  g.lineTo(px, topY + cut);
  g.closePath();
  g.fillStyle = def.bg;
  g.fill();
  g.lineWidth = 2.2;
  g.strokeStyle = col;
  g.stroke();

  // Flash brilhante quando sobe de nível (a cada 8 hits)
  if (comboState.tierFlash > 0.02) {
    g.save();
    g.fillStyle = col;
    g.globalAlpha = comboState.tierFlash * 0.36 * alpha;
    g.fill();
    g.restore();
  }

  // Barra lateral luminosa
  g.fillStyle = col;
  g.fillRect(rx - 5, topY + 2, 5, panelH - cut - 2);

  // Número gigante de HITS com pop animado
  const numCx = px + 68;
  const numCy = topY + 42;
  g.save();
  g.translate(numCx, numCy);
  g.scale(comboState.popScale, comboState.popScale);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 46px Impact, "Arial Black", sans-serif';
  g.shadowColor = def.glow;
  g.shadowBlur = 16;
  g.lineWidth = 4;
  g.strokeStyle = '#070a12';
  g.strokeText(String(showHits), 0, 0);
  g.fillStyle = col;
  g.fillText(String(showHits), 0, 0);
  g.restore();

  // Rótulo HITS + Nome do Nível de Combo
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.font = '700 13px AixPixel, "Segoe UI", monospace';
  g.fillStyle = '#e2e8f0';
  g.fillText(showHits === 1 ? 'HIT' : 'HITS', px + 114, topY + 24);

  const tierLabel = fading && comboState.broken
    ? (en ? 'BROKEN!' : 'QUEBROU!')
    : (en ? def.labelEn : def.labelPt);
  g.font = '700 16px AixPixel, "Segoe UI", monospace';
  g.shadowColor = def.glow;
  g.shadowBlur = 8;
  g.fillStyle = fading && comboState.broken ? '#ff5266' : col;
  g.fillText(tierLabel, px + 114, topY + 48);
  g.shadowBlur = 0;

  // Badge do Multiplicador de Pontuação (×1.00 .. ×3.00) + pontos ao vivo
  const multVal = active ? comboState.mult : getComboMultiplierForHits(showHits);
  const multY = topY + 76;
  g.fillStyle = 'rgba(0, 0, 0, 0.45)';
  g.fillRect(px + 12, multY - 11, 78, 22);
  g.strokeStyle = col;
  g.lineWidth = 1.4;
  g.strokeRect(px + 12, multY - 11, 78, 22);
  g.textAlign = 'center';
  g.font = '700 14px AixPixel, "Segoe UI", monospace';
  g.fillStyle = '#fde047';
  g.fillText(`x${multVal.toFixed(2)}`, px + 51, multY + 1);

  g.textAlign = 'right';
  g.font = '700 13px AixPixel, "Segoe UI", monospace';
  g.fillStyle = '#f8fafc';
  g.fillText(`+${comboState.totalComboScore} PTS`, rx - 14, multY + 1);

  // Barra de tempo do combo (drenando suavemente)
  const barX = px + 12;
  const barY = topY + panelH - 14;
  const barW = panelW - 28;
  const barH = 6;
  g.fillStyle = 'rgba(4, 10, 20, 0.85)';
  g.fillRect(barX, barY, barW, barH);
  if (active) {
    const ratio = Math.max(0, Math.min(1, comboState.timer / comboState.maxTimer));
    const urgent = ratio < 0.25 && ((G.T || 0) % 10 < 5);
    g.fillStyle = urgent ? '#ff3b4e' : col;
    g.fillRect(barX + 1, barY + 1, Math.round((barW - 2) * ratio), barH - 2);
  }

  // Banner central/flutuante breve ao subir de nível de combo (a cada 8 hits)
  if (comboState.announceTimer > 0 && comboState.announceText) {
    const u = 1 - comboState.announceTimer / 92;
    const aAnn = u < 0.15 ? (u / 0.15) : u > 0.72 ? Math.max(0, (1 - u) / 0.28) : 1;
    const sc = u < 0.16 ? (1.6 - 0.6 * (u / 0.16)) : 1.0;
    const annY = topY - 26 - u * 16;
    const annX = px + panelW * 0.5;
    g.save();
    g.globalAlpha = aAnn;
    g.translate(annX, annY);
    g.scale(sc, sc);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 24px Impact, "Arial Black", sans-serif';
    g.shadowColor = def.glow;
    g.shadowBlur = 14;
    g.lineWidth = 4;
    g.strokeStyle = '#070a12';
    const callout = `${comboState.announceText}  x${comboState.mult.toFixed(2)}`;
    g.strokeText(callout, 0, 0);
    g.fillStyle = col;
    g.fillText(callout, 0, 0);
    g.restore();
  }

  g.restore();
}
