/**
 * RoomDecorSystem — Catálogo de Materiais, Consumíveis, Receitas de Forja de Armas,
 * Itens de Construção/Ornamentação e Layout Persistente da Sala do Jogador (UPD-08, UPD-10, UPD-11).
 * Persistência do layout da sala em localStorage ('aixPlayerRoom1').
 */

export const ROOM_LAYOUT_KEY = 'aixPlayerRoom1';

export const MATERIAL_CATALOG = Object.freeze({
  plasma_core: {
    id: 'plasma_core', pt: 'NÚCLEO PLASMA', en: 'PLASMA CORE',
    color: '#52dcff', descPt: 'CONDUTOR BASE PARA FORJA', descEn: 'BASE FORGE CONDUCTOR',
  },
  pyro_shard: {
    id: 'pyro_shard', pt: 'FRAGMENTO PYRO', en: 'PYRO SHARD',
    color: '#ff6b2b', descPt: 'DROP ÍGNEO DO REDSCAR', descEn: 'FIERY REDSCAR DROP',
  },
  cryo_crystal: {
    id: 'cryo_crystal', pt: 'CRISTAL CRYO', en: 'CRYO CRYSTAL',
    color: '#6cf0ff', descPt: 'CRISTAL DE SUBZERO PURO', descEn: 'PURE SUBZERO CRYSTAL',
  },
  volt_coil: {
    id: 'volt_coil', pt: 'BOBINA VOLT', en: 'VOLT COIL',
    color: '#ffe040', descPt: 'INDUTOR DE ALTA TENSÃO', descEn: 'HIGH-VOLTAGE COIL',
  },
  titanium_alloy: {
    id: 'titanium_alloy', pt: 'LIGA TITÂNIO', en: 'TITANIUM ALLOY',
    color: '#a8c2dc', descPt: 'ESTRUTURA PARA MÓVEIS E BLOCOS', descEn: 'FRAME FOR DECOR & BLOCKS',
  },
});

export const CONSUMABLE_CATALOG = Object.freeze({
  etank_cell: {
    id: 'etank_cell', pt: 'CÉLULA E-TANK', en: 'E-TANK CELL',
    color: '#58f09c', descPt: 'RESTAURA 100% DO HP NA SALA', descEn: 'RESTORES FULL HP IN HUB',
    effect: 'heal',
  },
  charge_booster: {
    id: 'charge_booster', pt: 'BOOSTER CARGA', en: 'CHARGE BOOSTER',
    color: '#ff4545', descPt: '+5 PTS DE ATRIBUTO INSTANTÂNEO', descEn: '+5 INSTANT ATTR POINTS',
    effect: 'attr_pts',
    value: 5,
  },
  luck_module: {
    id: 'luck_module', pt: 'MÓDULO SORTE', en: 'LUCK MODULE',
    color: '#e879f9', descPt: '+35 PEÇAS DE OFICINA', descEn: '+35 WORKSHOP SCRAP',
    effect: 'scrap',
    value: 35,
  },
});

/**
 * Receitas da Área de Criação de Armas no Laboratório (Forja).
 */
export const WEAPON_RECIPES = Object.freeze([
  {
    id: 'weapon_volt_buster',
    partId: 'weapon_volt_buster',
    scrapCost: 35,
    materials: { volt_coil: 1, plasma_core: 1 },
  },
  {
    id: 'weapon_cryo_blade',
    partId: 'weapon_cryo_blade',
    scrapCost: 50,
    materials: { cryo_crystal: 2, titanium_alloy: 1 },
  },
  {
    id: 'fire_weapon_sword',
    partId: 'fire_weapon_sword',
    scrapCost: 65,
    materials: { pyro_shard: 2, plasma_core: 1 },
  },
  {
    id: 'weapon_nova_cannon',
    partId: 'weapon_nova_cannon',
    scrapCost: 90,
    materials: { pyro_shard: 1, cryo_crystal: 1, volt_coil: 1 },
  },
  {
    id: 'weapon_eclipse_buster',
    partId: 'weapon_eclipse_buster',
    scrapCost: 110,
    materials: { pyro_shard: 2, cryo_crystal: 2, plasma_core: 1 },
  },
]);

/**
 * Núcleos aceitos na aba Fusão Elemental da Forja do Laboratório.
 */
export const FUSION_CORES = Object.freeze([
  { matId: 'plasma_core',  element: 'neutral', scrapCost: 20, pt: 'NÚCLEO PLASMA',  en: 'PLASMA CORE',  color: '#7fe8ff' },
  { matId: 'pyro_shard',   element: 'fire',    scrapCost: 25, pt: 'FRAGMENTO PYRO', en: 'PYRO SHARD',   color: '#ff6b2b' },
  { matId: 'cryo_crystal', element: 'ice',     scrapCost: 25, pt: 'CRISTAL CRYO',   en: 'CRYO CRYSTAL', color: '#6cf0ff' },
  { matId: 'volt_coil',    element: 'volt',    scrapCost: 25, pt: 'BOBINA VOLT',    en: 'VOLT COIL',    color: '#ffe040' },
]);

/**
 * Temas visuais completos (parede, piso e iluminação neon) da Sala do Jogador.
 */
export const ROOM_THEMES = Object.freeze([
  {
    id: 'cyber_blue', pt: 'CYBER AZUL', en: 'CYBER BLUE',
    wallTop: '#081428', wallBot: '#122848', grid: '#1e4675',
    accent: '#38bdf8', floorTop: '#091024', floorBot: '#142447', ceil: '#0b162d',
  },
  {
    id: 'redscar_forge', pt: 'FORJA REDSCAR', en: 'REDSCAR FORGE',
    wallTop: '#1f0b12', wallBot: '#38141c', grid: '#6e232c',
    accent: '#ff5a3c', floorTop: '#180a10', floorBot: '#2e141c', ceil: '#17090e',
  },
  {
    id: 'emerald_lab', pt: 'LAB ESMERALDA', en: 'EMERALD LAB',
    wallTop: '#061c18', wallBot: '#0f362e', grid: '#1b6456',
    accent: '#34d399', floorTop: '#071714', floorBot: '#102e28', ceil: '#081b17',
  },
  {
    id: 'synthwave', pt: 'SYNTHWAVE', en: 'SYNTHWAVE',
    wallTop: '#16092b', wallBot: '#2e1152', grid: '#68249c',
    accent: '#e879f9', floorTop: '#120824', floorBot: '#251042', ceil: '#140826',
  },
  {
    id: 'obsidian_gold', pt: 'OBSIDIANA OURO', en: 'OBSIDIAN GOLD',
    wallTop: '#121216', wallBot: '#232028', grid: '#594822',
    accent: '#fbbf24', floorTop: '#0e0e12', floorBot: '#1e1b22', ceil: '#101014',
  },
]);

/**
 * Catálogo completo de construção & ornamentação da Sala do Jogador.
 * kind:
 *  - 'platform': bloco 3D sólido que vira plataforma pulável na rua (Rua 1 ou Rua 2)!
 *  - 'floor': móvel/objeto 3D posicionado no piso da rua (Rua 1 ou Rua 2)
 *  - 'wall': item fixado na parede traseira 3D da sala (pôster, janela, luminária, monitor)
 */
export const DECOR_CATALOG = Object.freeze({
  plat_cyber: {
    id: 'plat_cyber', kind: 'platform', w: 64, h: 10,
    pt: 'BLOCO PLATAFORMA', en: 'PLATFORM BLOCK',
    color: '#38bdf8', scrapCost: 15, materials: { titanium_alloy: 1 },
    descPt: 'BLOCO SÓLIDO PULÁVEL (R1/R2)', descEn: 'JUMPABLE 3D PLATFORM (L1/L2)',
  },
  plat_neon: {
    id: 'plat_neon', kind: 'platform', w: 88, h: 10,
    pt: 'PONTE NEON LARGA', en: 'WIDE NEON BRIDGE',
    color: '#e879f9', scrapCost: 25, materials: { titanium_alloy: 1, plasma_core: 1 },
    descPt: 'PLATAFORMA LONGA DE PARKOUR', descEn: 'LONG PARKOUR PLATFORM',
  },
  cyber_sofa: {
    id: 'cyber_sofa', kind: 'floor', w: 46, h: 24,
    pt: 'SOFÁ CYBER', en: 'CYBER SOFA',
    color: '#38bdf8', scrapCost: 20, materials: { titanium_alloy: 1 },
    descPt: 'SOFÁ FUTURISTA COM LED', descEn: 'FUTURISTIC LED SOFA',
  },
  tech_desk: {
    id: 'tech_desk', kind: 'floor', w: 42, h: 28,
    pt: 'MESA HOLO-PC', en: 'HOLO-PC DESK',
    color: '#58f09c', scrapCost: 25, materials: { plasma_core: 1 },
    descPt: 'ESTAÇÃO GAMER COM 2 TELAS', descEn: 'DUAL-SCREEN TECH DESK',
  },
  armor_stand: {
    id: 'armor_stand', kind: 'floor', w: 26, h: 46,
    pt: 'EXPOSITOR ARMADURA', en: 'ARMOR DISPLAY',
    color: '#ffe066', scrapCost: 30, materials: { titanium_alloy: 1 },
    descPt: 'EXIBE SUA ARMADURA NA SALA', descEn: 'DISPLAYS ARMOR IN ROOM',
  },
  holo_trophy: {
    id: 'holo_trophy', kind: 'floor', w: 22, h: 36,
    pt: 'TROFÉU HOLOGRÁFICO', en: 'HOLO TROPHY',
    color: '#fbbf24', scrapCost: 35, materials: { pyro_shard: 1 },
    descPt: 'TROFÉU DOURADO DE CAÇADOR', descEn: 'GOLDEN HUNTER TROPHY',
  },
  neon_plant: {
    id: 'neon_plant', kind: 'floor', w: 20, h: 30,
    pt: 'PLANTA BIOLUMINESC.', en: 'NEON PLANT',
    color: '#34d399', scrapCost: 15, materials: {},
    descPt: 'VASO COM FLORA CIBER-VERDE', descEn: 'CYBER-GREEN BIO PLANT',
  },
  mini_arcade: {
    id: 'mini_arcade', kind: 'floor', w: 26, h: 44,
    pt: 'FLÍPERAMA RETRÔ', en: 'RETRO ARCADE',
    color: '#e879f9', scrapCost: 40, materials: { volt_coil: 1 },
    descPt: 'CABINE ARCADE 16-BIT ANIMADA', descEn: 'ANIMATED 16-BIT ARCADE',
  },
  poster_redscar: {
    id: 'poster_redscar', kind: 'wall', w: 36, h: 48,
    pt: 'PÔSTER REDSCAR', en: 'REDSCAR POSTER',
    color: '#ff5a3c', scrapCost: 15, materials: {},
    descPt: 'ARTE DE PAREDE DO CHEFE', descEn: 'BOSS WALL POSTER',
  },
  star_window: {
    id: 'star_window', kind: 'wall', w: 72, h: 42,
    pt: 'JANELA ESTELAR', en: 'STAR WINDOW',
    color: '#7fe8ff', scrapCost: 30, materials: { cryo_crystal: 1 },
    descPt: 'JANELA PANORÂMICA ESPACIAL', descEn: 'SPACE VIEW WINDOW',
  },
  plasma_lamp: {
    id: 'plasma_lamp', kind: 'wall', w: 18, h: 34,
    pt: 'LUMINÁRIA PLASMA', en: 'PLASMA LAMP',
    color: '#52dcff', scrapCost: 12, materials: {},
    descPt: 'LUZ NEON DE PAREDE', descEn: 'NEON WALL SCONCE',
  },
  orbby_banner: {
    id: 'orbby_banner', kind: 'wall', w: 48, h: 28,
    pt: 'PAINEL ORBBY', en: 'ORBBY BANNER',
    color: '#58f09c', scrapCost: 20, materials: {},
    descPt: 'LETREIRO NEON DO ORBBY', descEn: 'ORBBY NEON SIGN',
  },
});

export function makeStarterOwnedDecor() {
  return {
    plat_cyber: 3,
    cyber_sofa: 1,
    tech_desk: 1,
    neon_plant: 2,
    plasma_lamp: 2,
    poster_redscar: 1,
    star_window: 1,
  };
}

export function makeDefaultRoomLayout() {
  return {
    themeId: 'cyber_blue',
    items: [
      { uid: 'init_1', decorId: 'star_window', x: 220, y: 66, lane: 1 },
      { uid: 'init_2', decorId: 'poster_redscar', x: 112, y: 74, lane: 1 },
      { uid: 'init_3', decorId: 'plasma_lamp', x: 356, y: 78, lane: 1 },
      { uid: 'init_4', decorId: 'cyber_sofa', x: 130, y: 246, lane: 1 },
      { uid: 'init_5', decorId: 'tech_desk', x: 308, y: 246, lane: 1 },
      { uid: 'init_6', decorId: 'neon_plant', x: 84, y: 246, lane: 0 },
      { uid: 'init_7', decorId: 'plat_cyber', x: 206, y: 194, lane: 0 },
    ],
  };
}

export let ROOM_LAYOUT = makeDefaultRoomLayout();
let nextUid = 100;

export function loadPlayerRoomLayout() {
  try {
    const raw = localStorage.getItem(ROOM_LAYOUT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const themeOk = ROOM_THEMES.some((t) => t.id === parsed.themeId);
        const items = Array.isArray(parsed.items)
          ? parsed.items
              .filter((it) => it && DECOR_CATALOG[it.decorId])
              .map((it, idx) => ({
                uid: String(it.uid || `rm_${idx}_${Date.now()}`),
                decorId: it.decorId,
                x: Math.max(24, Math.min(460, Number(it.x) || 120)),
                y: Math.max(40, Math.min(246, Number(it.y) || 246)),
                lane: it.lane === 1 ? 1 : 0,
              }))
          : [];
        ROOM_LAYOUT = {
          themeId: themeOk ? parsed.themeId : 'cyber_blue',
          items,
        };
        return ROOM_LAYOUT;
      }
    }
  } catch {}
  ROOM_LAYOUT = makeDefaultRoomLayout();
  return ROOM_LAYOUT;
}

export function savePlayerRoomLayout() {
  try {
    localStorage.setItem(ROOM_LAYOUT_KEY, JSON.stringify(ROOM_LAYOUT));
  } catch {}
}

export function getRoomTheme(themeId = ROOM_LAYOUT.themeId) {
  return ROOM_THEMES.find((t) => t.id === themeId) || ROOM_THEMES[0];
}

export function setRoomTheme(themeId) {
  if (!ROOM_THEMES.some((t) => t.id === themeId)) return false;
  ROOM_LAYOUT.themeId = themeId;
  savePlayerRoomLayout();
  return true;
}

export function countPlacedDecor(decorId) {
  let n = 0;
  for (const it of ROOM_LAYOUT.items) {
    if (it.decorId === decorId) n++;
  }
  return n;
}

export function placeRoomDecorItem(decorId, x, y, lane = 0) {
  const def = DECOR_CATALOG[decorId];
  if (!def) return null;
  const item = {
    uid: `item_${++nextUid}_${Date.now() % 10000}`,
    decorId,
    x: Math.round(Math.max(26, Math.min(458 - def.w, x))),
    y: def.kind === 'floor' ? 246 : Math.round(Math.max(44, Math.min(224, y))),
    lane: def.kind === 'wall' ? 1 : (lane === 1 ? 1 : 0),
  };
  ROOM_LAYOUT.items.push(item);
  savePlayerRoomLayout();
  return item;
}

export function removeRoomDecorItem(uid) {
  const idx = ROOM_LAYOUT.items.findIndex((it) => it.uid === uid);
  if (idx < 0) return false;
  ROOM_LAYOUT.items.splice(idx, 1);
  savePlayerRoomLayout();
  return true;
}

export function clearPlayerRoomItems() {
  ROOM_LAYOUT.items = [];
  savePlayerRoomLayout();
}
