/**
 * GameState — estado centralizado compartilhado entre os módulos do motor.
 * Preserva exatamente as constantes espaciais e físicas aprovadas no Documento Mestre v1.1.
 */

export const LB_FLOOR = 246;
export const LB_CEILING = 17;
export const LB_LEFT = 16;
export const LB_RIGHT = 452;
export const TUT_FLOOR = 246;
export const TUT_CEILING = 24;
export const TUT_WALL_INSET = 20;
export const HALL_FLOOR = 246;
export const BOSS_WALL_INSET = 64;
export const BOSS_CEILING = 21;
export const PLAYER_HALF_W = 16;
export const PLAYER_HEAD_H = 38;
export const BOSS_HALF_W = 32;
export const BOSS_HEAD_H = 58;
export const DH = 131;
export const DW = 46;
export const LOCKY = 129;

export const DIFS = {
  e: { code: 'e', pd: 0.6,  wt: 1.6,  sp: 0.82, rs: 2,    rg: 14, scoreMult: 0.75, xpMult: 0.80, tagPt: 'FAC', tagEn: 'EAS' },
  n: { code: 'n', pd: 1.0,  wt: 1.0,  sp: 1.0,  rs: 1,    rg: 20, scoreMult: 1.00, xpMult: 1.00, tagPt: 'NOR', tagEn: 'NOR' },
  h: { code: 'h', pd: 1.35, wt: 0.82, sp: 1.14, rs: 1,    rg: 24, scoreMult: 1.50, xpMult: 1.35, tagPt: 'DIF', tagEn: 'HRD' },
  x: { code: 'x', pd: 1.75, wt: 0.68, sp: 1.26, rs: 0.85, rg: 28, scoreMult: 2.25, xpMult: 1.80, tagPt: 'CAC', tagEn: 'HNT' },
};

export const MMX = {
  dmg: [1, 2, 4],
  spd: [4.5, 5.5, 6.5],
};

export const G = {
  // Canvas e contexto
  cv: null,
  g: null,
  W: 512,
  H: 288,
  HD_W: 1280,
  HD_H: 720,
  PORT: false,
  FY: 232,
  INGAME: false,
  RES: 1,
  ROT: 0,
  ORLOCK: false,
  AW: 398,
  AH: 224,
  CVR: { x: 0, y: 0, w: 1, h: 1 },
  FSDONE: 0,

  // Fluxo geral
  scene: 'title',
  paused: false,
  confirmMenuOpen: false,
  devMode: false,
  lowPerf: false,
  shopOpen: false,
  bagOpen: false,
  labModal: null,
  buildMode: false,
  continues: 3,
  maxContinues: 3,
  bossDeaths: 0,
  continueModal: { active: false, choice: 0, timer: 0 },
  victoryCamera: false,
  maxed: false,
  gpHide: 0,
  lab: 0,
  labAnim: '',
  fromOpt: 0,
  ph: 'corr',
  cam: 0,
  door: { o: 0, st: 0 },
  orb: null,
  rin: 0,
  fw: 0,

  // Controles em tempo real
  K: {},
  PK: {},
  PG: {},
  inputMode: 'kb',
  gpFamily: 'xbox',
  tut: null,

  // Dificuldade e personagens
  DF: DIFS.n,
  FR: null,
  FRZ: null,
  CH: {},
  CUR: null,

  // Simulação de gameplay
  T: 0,
  p: null,
  v: null,
  S: [],
  eb: [],
  fires: [],
  parts: [], // ATENÇÃO: partículas visuais (NUNCA usar para moeda de peças)
  sc: [],
  win: 0,
  over: 0,
  shake: 0,
  hitstop: 0,
  fxs: [],
  plats: [],
  dth: null,
  AL: -1,
  wend: 0,
  wh: 0,
  cf: 0,

  // Cenários, portas e transição contínua Leaderboard -> Corredor -> Arena
  DOORX: 398 - 46,
  SCN_KEY: '',
  bossBgIndex: Math.random() < 0.5 ? 0 : 1,
  lbEntry: { active: 0, frame: 0, tick: 0, mode: 'closed' },
  lbBoss: { frame: 0, mode: 'closed', tick: 0 },
  hallCamX: 0,
  hallEntryWalk: 0,
  hallPromptDismissed: 0,
  hallEntryStartX: 0,
  hallEntryStartCam: 0,
  hallEntryTick: 0,
  hallEntryDuration: 0,
  hallOrbAppearTick: 0,
  hallEntryStage: 0,
  hallEntryPanTick: 0,
  hallEntryStopX: 0,
  lbOrbSequenceDone: 0,
  hallEntryDelay: 0,
  hallTransitionPanTick: 0,
  hallArenaReveal: 0,
  hallLeftDoor: { frame: 0, mode: 'closed', tick: 0 },
  hallBossDoor: { frame: 0, mode: 'closed', tick: 0 },
  hallDialog: { active: 0, choice: 0 },
  hallBossSeq: { mode: 'idle', tick: 0 },
  hallPanelFrame: 0,
  bossDoorFrame: 0,
  bossDoorCloseTick: -1,

  // Sprite flash cache do chefe
  VW: null,

  // Menu v2 state
  MS: null,
};

export const bossFloorY = () => G.H - 20;
export const bossDoorFloorY = () => G.H - 43;
export const triggerHitstop = (frames) => {
  if (frames > G.hitstop) G.hitstop = frames | 0;
};
export const rnd = Math.random;
export const rr = (a, b) => a + rnd() * (b - a);
export const R = (c, x, y, w, h) => {
  G.g.fillStyle = c;
  G.g.fillRect(x | 0, y | 0, w, h);
};

export function dot(x, y, r) {
  x = Math.round(x);
  y = Math.round(y);
  r = Math.max(1, Math.round(r));
  if (r <= 1) {
    G.g.fillRect(x, y, 2, 2);
    return;
  }
  G.g.fillRect(x - r + 1, y - r, 2 * r - 2, 2 * r);
  G.g.fillRect(x - r, y - r + 1, 2 * r, 2 * r - 2);
}

export const hit = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export const pb = () => ({ x: G.p.x - 6, y: G.p.y - 30, w: 12, h: 30 });
export const bossLeanX = () => {
  const { v } = G;
  return (v.s == 'dh' && v.t > 14) || v.s == 'ch' ? v.f * 3 : 0;
};
export const vb = () => {
  const x = G.v.x + bossLeanX();
  return { x: x - 23, y: G.v.y - BOSS_HEAD_H, w: 46, h: BOSS_HEAD_H };
};
export const bossShieldBox = () => {
  const { v, W } = G;
  const x = v.x + bossLeanX();
  const rawX1 = v.f > 0 ? x + 8 : x - 34;
  const rawX2 = rawX1 + 26;
  const x1 = Math.max(BOSS_WALL_INSET, Math.min(W - BOSS_WALL_INSET, rawX1));
  const x2 = Math.max(BOSS_WALL_INSET, Math.min(W - BOSS_WALL_INSET, rawX2));
  return { x: x1, y: v.y - 28, w: Math.max(0, x2 - x1), h: 28 };
};
