/**
 * Player — controle, física, tiros, cachecol, dano, morte e renderização de Aix e Aiz.
 */

import {
  G, MMX, LB_FLOOR, LB_CEILING, LB_LEFT, LB_RIGHT, TUT_CEILING, TUT_WALL_INSET, HALL_FLOOR,
  BOSS_WALL_INSET, BOSS_CEILING, PLAYER_HALF_W, getPlayerHeadHeight, triggerHitstop, rr, R,
} from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { ptx } from '../core/PixelFont.js';
import { rumble } from '../core/InputManager.js';
import { EventBus, EVENTS } from '../core/EventBus.js';
import { getPlayerModifiers, getPlayerMaxHp, recordPlayerAction } from '../systems/ProgressionSystem.js';
import { getLaneZ, LANE_DEFS } from '../core/RushStage3D.js';
import { sendControllerRumble } from '../net/MultiplayerManager.js';

let _p1ContextBackup = null;

/**
 * Executa uma rotina do Player (updP, drawX, hurtP, etc.) temporariamente no contexto do Jogador 2 (G.p2),
 * garantindo física, animações, cachecol e tiros 100% idênticos sem duplicação de código.
 */
export function withPlayer2(fn) {
  if (!G.p2) return;
  const svP = G.p, svCur = G.CUR, svK = G.K, svPK = G.PK, svSc = G.sc;
  _p1ContextBackup = svP;
  G.p = G.p2;
  G.CUR = G.CUR2 || G.CH.aiz || svCur;
  G.K = G.K2 || {};
  G.PK = G.PK2 || {};
  G.sc = G.sc2 || svSc;
  try {
    return fn();
  } finally {
    G.p2 = G.p;
    G.sc2 = G.sc;
    G.p = svP;
    G.CUR = svCur;
    G.K = svK;
    G.PK = svPK;
    G.sc = svSc;
    _p1ContextBackup = null;
  }
}

let _onStartDeath = null;

export function setPlayerHooks({ onStartDeath } = {}) {
  if (typeof onStartDeath === 'function') _onStartDeath = onStartDeath;
}

export function initCharacters(frAix, frAiz) {
  G.FR = frAix;
  G.FRZ = frAiz;
  const AT = AssetLoader.getImage('charAixAtlas');
  const ATZ = AssetLoader.getImage('charAizAtlas');
  G.CH = {
    aix: { id: 'aix', nome: 'Aix', at: AT, fr: frAix, idleN: 12, runL: 1, rsI: 3, wl: [1, [1]], hs: 'scream', stats: [8, 6, 5, 7] },
    aiz: { id: 'aiz', nome: 'Aiz', at: ATZ, fr: frAiz, idleN: 10, runL: 0, rsI: 0, wl: [2, [1, 3]], hs: 'scream2', stats: [8, 6, 5, 7] },
  };
  G.CUR = G.CH.aix;
}

// ---------- sprite helper & outline ----------
const ATDM = new Map();

export function spr(f, x, y, fl, im, sc) {
  if (!f) return;
  const [sx, sy, w, h, ax, ay] = f;
  const k = sc || 1;
  const img = im || AssetLoader.getImage('charAixAtlas');
  if (!img || !img.naturalWidth) return;
  G.g.save();
  G.g.translate(x | 0, y | 0);
  if (fl) G.g.scale(-1, 1);
  G.g.drawImage(img, sx, sy, w, h, -ax * k, -ay * k, w * k, h * k);
  G.g.restore();
}

export function silh(im) {
  let c = ATDM.get(im);
  if (!c && im && im.naturalWidth) {
    c = document.createElement('canvas');
    c.width = im.width;
    c.height = im.height;
    const k = c.getContext('2d');
    k.drawImage(im, 0, 0);
    k.globalCompositeOperation = 'source-in';
    k.fillStyle = '#1c1030';
    k.fillRect(0, 0, c.width, c.height);
    ATDM.set(im, c);
  }
  return c;
}

export function sprO(f, x, y, fl, im) {
  const img = im || AssetLoader.getImage('charAixAtlas');
  const c = silh(img);
  if (c) {
    const [sx, sy, w, h, ax, ay] = f;
    G.g.save();
    G.g.translate(x | 0, y | 0);
    if (fl) G.g.scale(-1, 1);
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      G.g.drawImage(c, sx, sy, w, h, -ax + ox, -ay + oy, w, h);
    }
    G.g.restore();
  }
  spr(f, x, y, fl, img);
}

// ---------- partículas visuais (G.parts com teto adaptativo anti-queda de FPS) ----------
export function P(x, y, vx, vy, l, r, c, gr, ring, z) {
  const maxParts = G.lowPerf ? 64 : 128;
  const pz = z != null ? z : (G.p && G.p.z != null ? G.p.z : LANE_DEFS[0].z);
  if (G.parts.length >= maxParts) {
    // Reutiliza o slot mais antigo em vez de alocar sem limite
    const q = G.parts.shift();
    q.x = x; q.y = y; q.vx = vx; q.vy = vy;
    q.l = l; q.m = l; q.r = r; q.c = c; q.gr = gr || 0; q.ring = ring; q.z = pz;
    G.parts.push(q);
    return;
  }
  G.parts.push({ x, y, vx, vy, l, m: l, r, c, gr: gr || 0, ring, z: pz });
}

export const dust = (x, y, z) => {
  if (G.lowPerf && G.parts.length > 48) return;
  P(x, y, rr(-0.4, 0.4), rr(-0.5, -0.1), 16, rr(2, 3.5), '#d8deea', 0, 0, z);
};

export function boom(x, y, c, n, z) {
  const baseN = n || 8;
  const count = G.lowPerf ? Math.max(3, Math.ceil(baseN * 0.55)) : baseN;
  for (let i = 0; i < count; i++) {
    const a = rr(0, 6.28);
    const s = rr(0.5, 2.5);
    P(x, y, Math.cos(a) * s, Math.sin(a) * s, rr(14, 26), rr(2, 4), i % 2 ? c : '#fff', 0, 0, z);
  }
}

// ---------- cachecol ----------
export function updSc() {
  const { p, sc, T } = G;
  sc[0].x = p.x - p.f * 5;
  sc[0].y = p.y - 20;
  for (let i = 1; i < sc.length; i++) {
    const q = sc[i];
    const vx = (q.x - q.px) * 0.9;
    const vy = (q.y - q.py) * 0.9;
    q.px = q.x;
    q.py = q.y;
    q.x += vx;
    q.y += vy + 0.2 + Math.sin(T * 0.25 + i) * 0.06;
  }
  for (let k = 0; k < 4; k++) {
    for (let i = 1; i < sc.length; i++) {
      const a = sc[i - 1], b = sc[i];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const e = (d - 4.2) / d;
      if (i > 1) {
        a.x += dx * e * 0.5; a.y += dy * e * 0.5;
        b.x -= dx * e * 0.5; b.y -= dy * e * 0.5;
      } else {
        b.x -= dx * e; b.y -= dy * e;
      }
    }
  }
}

// ---------- dano / morte / tiro ----------
export function hurtP(d, fx, force) {
  const { p, v, DF } = G;
  if (p.dead || G.win || (p.inv > 0 && !force)) return;
  const mods = getPlayerModifiers();
  d = Math.max(1, Math.round(d * DF.pd * mods.dmgTakenMult));
  p.hp -= d;
  v.hc = 0;
  if (p.hp > 0) {
    sfx('hurt');
    if (_p1ContextBackup) sendControllerRumble(180, 2);
    else {
      rumble(200, 0.7, 0.4);
      if (G.mp && (G.mp.p1Input === 'phone_qr' || G.mp.phoneP1Connected)) sendControllerRumble(180, 1);
    }
  }
  p.hurt = 22; p.hm = 22; p.hk = 0; p.inv = mods.invFrames;
  p.dash = 0; p.charge = 0; p.stun = 0;
  p.kx = (p.x > fx ? 1 : -1) * 1.3;
  p.vy = -2; p.on = 0;
  G.shake = 6;
  triggerHitstop(3);
  G.fxs.push({ x: p.x, y: p.y - 15, t: 0, k: 'h2' });
  for (let i = 0; i < 8; i++) {
    const a = rr(0, 6.28);
    P(p.x, p.y - 15, Math.cos(a) * 2.4, Math.sin(a) * 2.4, 16, 2, i % 2 ? '#fff' : '#ffe040');
  }
  EventBus.emit(EVENTS.PLAYER_HIT, { damage: d, hp: Math.max(0, p.hp) });
  if (p.hp <= 0) {
    if (G.lab) {
      const mhp = getPlayerMaxHp();
      p.hp = mhp; p.dh = mhp;
    } else if (G.mp && G.mp.active && G.p2) {
      const partner = _p1ContextBackup ? _p1ContextBackup : G.p2;
      if (partner && !partner.dead && partner.hp > 0) {
        // Co-op 2P: se o parceiro ainda está vivo, entra em cooldown de reviver (5s) em vez de encerrar a luta!
        p.hp = 0; p.dh = 0; p.dead = 1; p.reviveTimer = 300;
        boom(p.x, p.y - 16, _p1ContextBackup ? '#38bdf8' : '#f472b6', 14, p.z);
        if (_p1ContextBackup) sendControllerRumble(280);
      } else {
        p.hp = 0; p.dh = 0;
        if (_onStartDeath) _onStartDeath('p');
      }
    } else {
      p.hp = 0; p.dh = 0;
      if (_onStartDeath) _onStartDeath('p');
    }
  }
}

export function xDie() {
  const { p, CUR } = G;
  p.dead = 1;
  p.vis = 0;
  rumble(700, 0.9, 0.8);
  AU.stop('charge');
  AU.music(0, 1.5);
  sfx('xdie', 0.95, 1.05, 1);
  G.shake = 18;
  const cs = CUR && CUR.id === 'aiz'
    ? ['#ffffff', '#38bdf8', '#7fe8ff', '#a78bfa', '#ffe066']
    : ['#ffffff', '#6fd0ff', '#ff5fa2', '#f472b6', '#ffe066'];
  // Onda final de partículas luminosas (estilo dissolução digital)
  for (let i = 0; i < 84; i++) {
    const a = rr(0, 6.28);
    const s = rr(0.7, 5.4);
    P(p.x + rr(-6, 6), p.y - rr(6, 26), Math.cos(a) * s, Math.sin(a) * s - 0.5, rr(36, 78), rr(1.8, 4.2), cs[i % cs.length], -0.015, 0, p.z);
  }
  P(p.x, p.y - 16, 2.8, 0, 28, 3.5, cs[1], 0, 1, p.z);
  P(p.x, p.y - 16, 4.6, 0, 38, 3.5, cs[2], 0, 1, p.z);
}

export const CHARGE_TAP_FRAMES = 10;
export const PERFECT_RELEASE_WINDOW = 21; // ~0.35s @ 60Hz

export function isPerfectChargeWindow(charge, charge2, bonusFrames = 0) {
  return charge >= charge2 && charge <= charge2 + PERFECT_RELEASE_WINDOW + (bonusFrames | 0);
}

export function shoot(lv, perfect = false) {
  const { p } = G;
  const mods = getPlayerModifiers();
  p.sh = 10;
  sfx('shot' + lv);
  if (perfect) sfx('ch2', 1.28, 0.85);
  const x = p.x + p.f * 11;
  const overMult = perfect ? 1.15 : 1;
  const dmg = Number((MMX.dmg[lv] * mods.dmgMult * overMult).toFixed(2));
  const spd = MMX.spd[lv] * (perfect ? 1.12 : 1);
  const el = mods.weaponElement || 'neutral';
  const lane = p.targetLane != null ? p.targetLane : 0;
  const z = p.z != null ? p.z : getLaneZ(lane);
  G.S.push({ x, x0: x, y: p.y - 18, vx: p.f * spd, lv, dmg, el, lane, z, perfect: !!perfect, life: 90 });
  recordPlayerAction(lv >= 1 ? 'charged' : 'shot');
  const muzzleCol = perfect ? '#ff2a2a' : lv === 2 ? '#ff3b3b' : el === 'ice' ? '#7cf7ff' : el === 'fire' ? '#ff8a3d' : '#fff';
  boom(x, p.y - 18, muzzleCol, perfect ? 9 : 3);
  if (perfect) {
    P(x, p.y - 18, 2.2, 0, 14, 3, '#ff2a2a', 0, 1);
    P(x, p.y - 18, 1.4, 0, 10, 2, '#ffffff', 0, 1);
    G.shake = Math.max(G.shake, 3);
  }
}

const FOOT_HALF_W = 9;

export function sup() {
  const plLane = G.p.lane != null ? G.p.lane : 0;
  if (G.p.laneTimer > 0) return null;
  for (const q of G.plats) {
    const ql = q.lane != null ? q.lane : 0;
    if (ql !== plLane) continue;
    if (G.p.x + FOOT_HALF_W > q.x && G.p.x - FOOT_HALF_W < q.x + q.w && Math.abs(G.p.y - q.y) <= 2) return q;
  }
  return null;
}

export function triggerPlayerLaneSwitch(targetLane) {
  const { p } = G;
  if (!p || p.dead || p.laneTimer > 0 || p.laneCD > 0) return false;
  const cur = p.targetLane != null ? p.targetLane : 0;
  const next = targetLane != null ? targetLane : (1 - cur);
  if (next === cur) return false;
  p.targetLane = next;
  p.laneStartZ = p.z != null ? p.z : getLaneZ(cur);
  p.laneEndZ = getLaneZ(next);
  p.laneTimer = 14;
  p.laneDur = 14;
  p.laneCD = 18;
  p.dash = 0;
  p.inv = Math.max(p.inv || 0, 18);
  if (p.on) { p.vy = -2.2; p.on = 0; }
  sfx('dash', next === 1 ? 0.78 : 1.25);
  const col = LANE_DEFS[next].cor;
  for (let i = 0; i < 8; i++) {
    P(p.x + rr(-8, 8), p.y - rr(6, 26), rr(-1.4, 1.4), rr(-1.6, 0.2), 18, rr(2, 3.4), col);
  }
  return true;
}

export function updP() {
  const { p, v, K, PK, W, FY, T, ph } = G;
  if (p.dead) return;
  if (p.tpt < 152 && (G.AL < 0 || G.AL >= 200)) {
    if ((p.tpt & 3) == 0) sfx('tp' + (p.tpt >> 2));
    p.tpt++;
  }
  const hallLocked = ph == 'hall' && (
    G.hallEntryWalk || G.hallOrbAppearTick > 0 || G.hallDialog.active ||
    (G.hallBossSeq.mode != 'idle' && G.hallBossSeq.mode != 'dismiss')
  );
  const mods = getPlayerModifiers();
  const tutLocked = ph == 'tutorial' && !!(G.tut && G.tut.exiting);
  const uiLocked = !!(G.shopOpen || G.bagOpen || G.labModal || G.buildMode);
  const free = !p.hurt && !p.stun && !G.win && !uiLocked && !hallLocked && !tutLocked &&
    (ph == 'corr' || ph == 'hall' || ph == 'tutorial' || ph == 'lab_room' || ph == 'player_room' || (ph == 'boss' && v.s != 'intro' && (G.AL < 0 || G.AL >= 200))) &&
    p.tpt >= 152 && !G.rin && !(G.lab && G.labAnim);

  if (p.inv > 0 && !G.win) p.inv--;
  if (p.hurt > 0) p.hurt--;
  if (p.sh > 0) p.sh--;
  if (p.stun > 0 && p.stun < 900) p.stun--;
  if (p.laneCD > 0) p.laneCD--;
  if (p.lane == null) { p.lane = 0; p.targetLane = 0; p.z = getLaneZ(0); }
  if (p.laneTimer > 0) {
    p.laneTimer--;
    const u = 1 - Math.max(0, p.laneTimer / Math.max(1, p.laneDur || 14));
    const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    p.z = p.laneStartZ + (p.laneEndZ - p.laneStartZ) * ease;
    if (p.laneTimer <= 0) {
      p.lane = p.targetLane;
      p.z = p.laneEndZ;
      // Segurança de troca de rua: se terminar sobrepondo o topo de uma plataforma na nova rua, pousa limpo
      for (const q of G.plats) {
        if ((q.lane != null ? q.lane : 0) !== p.lane) continue;
        if (p.x + FOOT_HALF_W > q.x && p.x - FOOT_HALF_W < q.x + q.w && p.y >= q.y - 4 && p.y <= q.y + 12) {
          p.y = q.y; p.vy = 0; p.on = 1;
          break;
        }
      }
    }
  }

  const d = (K.R ? 1 : 0) - (K.L ? 1 : 0);
  const bossMinX = BOSS_WALL_INSET + PLAYER_HALF_W;
  const bossMaxX = W - BOSS_WALL_INSET - PLAYER_HALF_W;
  const tutMinX = TUT_WALL_INSET + PLAYER_HALF_W;
  const tutMaxX = W - TUT_WALL_INSET - PLAYER_HALF_W;
  const lbMinX = LB_LEFT + PLAYER_HALF_W;
  const lbMaxX = LB_RIGHT - PLAYER_HALF_W;
  const wd = ph == 'boss'
    ? (p.x <= bossMinX + 0.5 ? -1 : p.x >= bossMaxX - 0.5 ? 1 : 0)
    : ph == 'tutorial'
      ? (p.x <= tutMinX + 0.5 ? -1 : p.x >= tutMaxX - 0.5 ? 1 : 0)
      : (ph == 'corr' || ph == 'open' || ph == 'lab_room' || ph == 'player_room')
        ? (p.x <= lbMinX + 0.5 ? -1 : p.x >= lbMaxX - 0.5 ? 1 : 0)
        : ph == 'hall'
          ? (p.x <= W + PLAYER_HALF_W + 0.5 ? -1 : p.x >= 2 * W - PLAYER_HALF_W - 0.5 ? 1 : 0)
          : (p.x <= PLAYER_HALF_W + 0.5 ? -1 : p.x >= W - PLAYER_HALF_W - 0.5 ? 1 : 0);

  p.wl = free && !p.on && wd && d == wd && p.vy > -0.5 ? wd : 0;
  if (p.wl) {
    if (p.ws == 0) sfx('wgrab');
    p.ws++;
    p.wcoy = 5;
    p.wcd = p.wl;
  } else {
    p.ws = 0;
    if (p.wcoy > 0) p.wcoy--;
  }
  if (p.on) p.coy = 6;
  else if (p.coy > 0) p.coy--;
  if (p.wk > 0) p.wk--;

  if (free) {
    const jumpPressed = !!(K.J && !PK.J);
    if (ph != 'hall' && jumpPressed) p.jbuf = 6;
    else if (p.jbuf > 0) p.jbuf--;

    // Troca de Rua (Project RUSH 2 Ruas): ↑/W + Dash -> Rua 2 (Fundo), ↓/S + Dash -> Rua 1 (Frente), ou botão RUA
    let switchedLane = false;
    const canSwitchLane = ph === 'boss' || ph === 'tutorial' || ph === 'corr';
    if (canSwitchLane && p.laneTimer <= 0 && p.laneCD <= 0) {
      if (K.LANE && !PK.LANE) {
        switchedLane = triggerPlayerLaneSwitch(1 - (p.targetLane || 0));
      } else if (K.D && !PK.D) {
        if (K.U && (p.targetLane || 0) === 0) switchedLane = triggerPlayerLaneSwitch(1);
        else if (K.DN && (p.targetLane || 0) === 1) switchedLane = triggerPlayerLaneSwitch(0);
      }
    }

    if (!switchedLane && K.D && !PK.D && p.on && !p.dash && p.laneTimer <= 0) {
      p.dash = 24; p.dd = p.f; sfx('dash');
      recordPlayerAction('dash');
      for (let i = 0; i < 4; i++) dust(p.x - p.f * 8, p.y - 1);
    }
    if (p.dash > 0) {
      if (d && d != p.dd) p.dash = 0;
      else {
        p.vx = p.dd * mods.dashSpd;
        if (p.on) { p.dash--; if (T % 3 == 0) dust(p.x - p.dd * 8, p.y - 1); }
      }
    }
    if (p.wk > 0) { p.vx = p.kd * 2.6; p.f = p.kd; }
    else if (!p.dash) { p.vx = d * (p.on ? mods.runSpd : 1.8); if (d) p.f = d; }
    else p.f = p.dd;
    if (p.wl) { p.f = -wd; p.vx = wd; }
    if (p.on || p.wl) p.dj = 1;

    if (p.jbuf > 0 && (p.on || p.coy > 0)) {
      p.vy = -5.4; p.on = 0; p.coy = 0; p.jbuf = 0; p.dj = 1;
      recordPlayerAction('jump');
      sfx('jump'); dust(p.x, p.y - 1); dust(p.x + 4, p.y - 1);
    } else if (p.jbuf > 0 && (p.wl || p.wcoy > 0)) {
      const wallSide = p.wl || p.wcd || wd || -p.f;
      p.vy = -5.4; p.wk = 10; p.kd = -wallSide; p.wl = 0; p.wcoy = 0; p.jbuf = 0; p.dash = 0; p.dj = 1;
      recordPlayerAction('jump');
      sfx('jump', 1.15);
      for (let i = 0; i < 4; i++) dust(p.x, p.y - 8);
    } else if (jumpPressed && !p.on && p.coy <= 0 && !p.wl && p.wcoy <= 0 && p.dj > 0) {
      p.dj = 0; p.jbuf = 0; p.vy = -5; sfx('djump'); G.fxs.push({ x: p.x, y: p.y - 2, t: 0, k: 'h1', z: p.z });
      recordPlayerAction('jump');
      dust(p.x - 3, p.y - 2); dust(p.x + 3, p.y - 2);
    }
    if (!K.J && p.vy < -1.5) p.vy = -1.5;
    if (K.S) {
      p.charge++;
    } else if (p.charge > 0) {
      if (p.charge >= mods.charge2) {
        shoot(2, isPerfectChargeWindow(p.charge, mods.charge2, mods.perfectWindowBonus));
      } else if (p.charge >= mods.charge1) {
        shoot(1, false);
      } else if (G.S.filter((s) => !s.lv).length < 3) {
        // Tap curto (ou soltar antes do nível 1): dispara tiro normal sem engolir input
        shoot(0, false);
      }
      p.charge = 0;
    }
  } else {
    if (p.hurt) p.kx *= 0.97;
    const doorWalk = !!(G.rin || G.hallEntryWalk || (ph == 'hall' && G.hallBossSeq && G.hallBossSeq.mode == 'enter') || (ph == 'tutorial' && G.tut && G.tut.exiting));
    if (!doorWalk) p.vx = p.hurt ? p.kx || 0 : 0;
    p.charge = 0;
    p.jbuf = 0;
  }

  if (p.stun > 0 && T % 4 == 0) boom(p.x + rr(-6, 6), p.y - rr(2, 28), '#ffe040', 2);
  if (p.y < FY - 0.5 && !sup()) p.on = 0;
  p.vy = p.wl ? (p.ws < 18 ? 0 : 1.2) : Math.min(6, p.vy + 0.25);
  if (p.wl && p.ws >= 18 && T % 4 == 0) {
    dust(p.x - wd * 3, p.y - 6);
    if (T % 8 == 0) sfx('wslide');
  }

  const doorWalk = !!(G.rin || G.hallEntryWalk || (ph == 'hall' && G.hallBossSeq && G.hallBossSeq.mode == 'enter') || (ph == 'tutorial' && G.tut && G.tut.exiting));
  if (!doorWalk) {
    p.x = ph == 'corr' || ph == 'open' || ph == 'lab_room' || ph == 'player_room'
      ? Math.max(G.rin ? -14 : LB_LEFT + PLAYER_HALF_W, Math.min(LB_RIGHT - PLAYER_HALF_W, p.x + p.vx))
      : ph == 'tutorial'
        ? Math.max(tutMinX, Math.min(G.tut && G.tut.exiting ? W + 32 : tutMaxX, p.x + p.vx))
        : ph == 'hall'
          ? Math.max(G.hallEntryWalk ? LB_LEFT + PLAYER_HALF_W : W + PLAYER_HALF_W, Math.min(G.hallBossSeq.mode == 'enter' ? 2 * W + 48 : 2 * W - PLAYER_HALF_W, p.x + p.vx))
          : ph == 'boss'
            ? Math.max(bossMinX, Math.min(bossMaxX, p.x + p.vx))
            : Math.max(PLAYER_HALF_W, Math.min(ph == 'trans' ? W + 144 : W - PLAYER_HALF_W, p.x + p.vx));
  }

  p.y += p.vy;
  if (ph == 'hall' && (G.hallEntryWalk || G.hallBossSeq.mode == 'enter')) {
    p.y = HALL_FLOOR; p.vy = 0; p.on = 1;
  }
  const headH = getPlayerHeadHeight();
  if ((ph == 'hall' || ph == 'lab_room' || ph == 'player_room') && p.y - headH < LB_CEILING) {
    p.y = LB_CEILING + headH;
    if (p.vy < 0) p.vy = 0;
  }
  if (ph == 'tutorial' && p.y - headH < TUT_CEILING) {
    p.y = TUT_CEILING + headH;
    if (p.vy < 0) p.vy = 0;
  }
  if ((ph == 'corr' || ph == 'open') && p.y - headH < LB_CEILING) {
    p.y = LB_CEILING + headH;
    if (p.vy < 0) p.vy = 0;
  }
  if (ph == 'boss' && p.y - headH < BOSS_CEILING) {
    p.y = BOSS_CEILING + headH;
    if (p.vy < 0) p.vy = 0;
    p.on = 0; p.wl = 0; p.ws = 0;
  }
  if (p.y >= FY) {
    if (!p.on) {
      if (p.vy > 2) sfx('land');
      dust(p.x - 3, p.y - 1); dust(p.x + 3, p.y - 1);
      if (p.dash) p.dash = 0;
    }
    p.y = FY; p.vy = 0; p.on = 1;
  } else if (p.vy > 0 && p.laneTimer <= 0) {
    const plLane = p.lane != null ? p.lane : 0;
    for (const q of G.plats) {
      const ql = q.lane != null ? q.lane : 0;
      if (ql !== plLane) continue;
      if (p.x + FOOT_HALF_W > q.x && p.x - FOOT_HALF_W < q.x + q.w && p.y >= q.y && p.y - p.vy <= q.y + 4) {
        if (!p.on) { dust(p.x - 3, q.y - 1); dust(p.x + 3, q.y - 1); p.dash = 0; }
        p.y = q.y; p.vy = 0; p.on = 1;
      }
    }
  }

  if (p.on && p.vx && !p.dash && !doorWalk) { p.wt += 0.3; p.ra++; }
  else if (ph != 'trans' && !doorWalk) p.ra = 0;
  p.ia = p.on && !p.vx && !p.dash && !(p.sh > 0) ? p.ia + 1 : 0;

  if (p.charge > CHARGE_TAP_FRAMES && T % 2 == 0) {
    const lv = p.charge >= mods.charge2 ? 2 : p.charge >= mods.charge1 ? 1 : 0;
    const perf = isPerfectChargeWindow(p.charge, mods.charge2, mods.perfectWindowBonus);
    const bx = p.x + p.f * 9, by = p.y - 18, a = rr(0, 6.28), r = rr(16, 26);
    const col = perf ? (T % 4 < 2 ? '#ffffff' : '#ff2a2a') : ['#bfefff', '#5ad0ff', '#ff2a2a'][lv];
    P(bx + Math.cos(a) * r, by + Math.sin(a) * r, -Math.cos(a) * r / 10, -Math.sin(a) * r / 10, 10, perf ? 2.4 : lv ? 2 : 1.5, col);
  }
  if (p.dh > p.hp) p.dh = Math.max(p.hp, p.dh - 0.5);
  updSc();
  if (p.charge > CHARGE_TAP_FRAMES) AU.loop('charge', 0.8 + (Math.min(p.charge, mods.charge2) / mods.charge2) * 0.9);
  else AU.stop('charge');
  if (p.charge == mods.charge1) sfx('ch1');
  if (p.charge == mods.charge2) {
    sfx('ch2');
    // Anel visual nítido marcando o início da janela Perfect Release (vermelho + branco)
    P(p.x + p.f * 9, p.y - 18, 1.9, 0, 14, 3, '#ff2a2a', 0, 1);
    P(p.x + p.f * 9, p.y - 18, 1.1, 0, 10, 2, '#ffffff', 0, 1);
  }
}

export function drawXs() {
  const { p, T, dth, wh, CUR, FR } = G;
  const C = CUR, F = C.fr, im = C.at;
  const sp = (f, x, y, fl) => spr(f, x, y, fl, im);
  const y = p.y | 0, x = p.x | 0, fl = p.f < 0, sh = p.sh > 0, vy = p.vy, hn = F.hurt.length;
  let a;

  if (G.lab && G.labAnim) {
    const own = !!F[G.labAnim];
    const L = F[G.labAnim] || FR[G.labAnim];
    const i = Math.floor(T / (G.labAnim == 'tp' ? 4 : 8)) % L.length;
    spr(L[i], x, y, fl, own ? im : AssetLoader.getImage('charAixAtlas'));
    ptx(G.labAnim + ' ' + (i + 1) + '/' + L.length, 20, 17, '#ffffff', 1, 'left');
    return;
  }
  if (dth && dth.w == 'v' && dth.ph == 3) {
    const k = Math.max(0, dth.t - 1);
    if (k < 152) sp(F.tp[Math.max(0, F.tp.length - 1 - (((k * F.tp.length) / 152) | 0))], x, y, 0);
    return;
  }
  if (p.dying) {
    const frame = F.hurt[dth && dth.t >= 8 ? Math.min(hn - 1, (((dth.t - 8) * hn) / 54) | 0) : 0];
    const dis = Math.max(0, Math.min(1, p.dissolve || 0));
    if (dis >= 0.98) return;
    if (dis > 0) {
      // Efeito visual de desmaterialização em fatias cintilantes antes do estouro de partículas
      const [sx, sy, w, h, ax, ay] = frame;
      const alpha = Math.max(0, 1 - dis * 1.05);
      G.g.save();
      G.g.translate(x | 0, y | 0);
      if (fl) G.g.scale(-1, 1);
      G.g.globalAlpha = alpha;
      const slices = 8;
      const shSlice = Math.max(1, h / slices);
      for (let i = 0; i < slices; i++) {
        const jitter = ((T + i * 7) % 3 - 1) * dis * 5;
        const lift = -dis * (slices - i) * 1.4;
        const syOff = Math.floor(i * shSlice);
        const drawH = Math.min(h - syOff, Math.ceil(shSlice));
        if (drawH <= 0) continue;
        G.g.drawImage(im, sx, sy + syOff, w, drawH, -ax + jitter, -ay + syOff + lift, w, drawH);
      }
      if ((T & 3) < 2) {
        G.g.globalCompositeOperation = 'lighter';
        G.g.globalAlpha = alpha * 0.55;
        G.g.drawImage(im, sx, sy, w, h, -ax, -ay - dis * 6, w, h);
      }
      G.g.restore();
      return;
    }
    spr(frame, x, y, fl, im);
    return;
  }
  if (p.tpt < 152) a = F.tp[Math.min(F.tp.length - 1, ((p.tpt * F.tp.length) / 152) | 0)];
  else if (p.stun > 0 && !p.hurt) a = F.hurt[Math.max(0, hn - 2) + ((T >> 3) & 1)];
  else if (p.hurt > 0) a = F.hurt[p.hk ? Math.min(hn - 1, (((p.hm - p.hurt) * hn) / p.hm) | 0) : Math.min(1, (((p.hm - p.hurt) * 2) / p.hm) | 0)];
  else if (p.wl) a = F.lf[sh ? C.wl[1][((T / 3) | 0) % C.wl[1].length] : C.wl[0]];
  else if (!p.on) {
    const jn = F.jump.length, jsn = F.js.length;
    a = sh
      ? F.js[jsn <= 4 ? (vy < -2 ? 0 : vy < 0 ? 1 : vy < 2 ? 2 : 3) : Math.min(jsn - 1, Math.max(0, ((vy + 4.5) / 1.8) | 0))]
      : F.jump[jn >= 5 ? (vy < -2 ? 0 : vy < 0 ? 1 : vy < 1 ? 2 : 3 + ((T >> 3) & 1)) : (vy < -1.5 ? 0 : vy < 1 ? 1 : 2)];
  } else if (p.dash > 0) {
    const e = 24 - p.dash, dn = F.dash.length;
    a = F.dash[e < 3 ? 0 : e < 6 ? 1 : 2 + ((T >> 2) % (dn - 2))];
  } else if (p.vx) {
    const rn = F.rs.length, ri = C.rsI, ln = F.run.length, rl = C.runL;
    a = sh
      ? (p.ra < 2 * ri ? F.rs[Math.min(ri - 1, p.ra >> 1)] : F.rs[ri + (((p.ra - 2 * ri) >> 2) % (rn - ri))])
      : (rl && p.ra < 4 ? F.run[0] : F.run[rl + (((p.ra - (rl ? 4 : 0)) >> 2) % (ln - rl))]);
  } else if (sh) a = F.rs[0];
  else {
    const ln = F.low1.length, iN = C.idleN;
    a = p.hp <= 3 ? F.low2[(T >> 3) % ln] : p.hp <= 9 ? F.low1[((T / 10) | 0) % ln] : F.idle[p.ia < 10 ? 0 : 1 + ((((p.ia - 10) / 10) | 0) % (iN - 1))];
  }

  // Sincroniza a altura real da cabeça do frame ativo (ay) com o colisor do jogador (exceto teleporte)
  if (a && p.tpt >= 152 && a[5] >= 22 && a[5] <= 36) {
    p.headH = a[5];
  } else if (p.tpt >= 152) {
    p.headH = C.id === 'aiz' ? 33 : 32;
  }

  if (p.inv > 0 && !G.win && !p.hurt && ((p.inv >> 2) & 1)) G.g.globalAlpha = 0.3;
  sp(a, x, y, fl);
  G.g.globalAlpha = 1;

  // Etiqueta P1 / P2 discreta acima do personagem quando em modo Multiplayer 2P
  if (G.mp && G.mp.active && G.p2 && p.tpt >= 152) {
    const isP2 = !!_p1ContextBackup;
    const tagCol = isP2 ? '#38bdf8' : '#f472b6';
    const tagY = y - (p.headH || 32) - 10;
    ptx(isP2 ? 'P2' : 'P1', x, tagY, tagCol, 1);
  }
}

export function drawX() {
  const { p, CUR, T, sc } = G;
  if (p.dead || !p.vis) return;
  if (CUR && CUR.at && CUR.at.naturalWidth) { drawXs(); return; }
  if (p.inv > 0 && !G.win && !p.hurt && ((p.inv >> 1) % 2)) return;
  const f = p.f, x = p.x | 0, y = p.y | 0, X = x + (p.hurt ? -f * 2 : 0);
  G.g.fillStyle = '#d8202a';
  for (let i = 1; i < sc.length; i++) {
    const a = sc[i - 1], b = sc[i], w = Math.max(2, 5 - i * 0.5) | 0;
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      G.g.fillRect((a.x + (b.x - a.x) * t) | 0, (a.y + (b.y - a.y) * t) | 0, w + 1, w + 1);
    }
  }
  let tint = null;
  if (p.charge >= 90) tint = ['#ffe040', '#fff', '#ff2a2a'][(T >> 1) % 3];
  else if (p.charge >= 40) tint = ['#40d0ff', '#fff'][(T >> 2) % 2];
  if (p.stun > 0 && T % 4 < 2) tint = '#ffe040';
  const dr = tint || '#2f9a4a', air = !p.on, sw = p.on && p.vx && !p.dash ? Math.sin(p.wt * 2) * 2 : 0;
  const sk = '#f5c09a', hair = '#f2c14e';
  const L = (ox, dy) => {
    R(sk, X + ox, y - 13, 3, 5);
    R('#c01818', X + ox - 1, y - 9 + dy, 5, 9 - dy);
    R('#7a1010', X + ox - 1, y - 2, 5, 2);
    R('#9aa0b0', X + ox, y - 9 + dy, 3, 1);
  };
  if (air) { L(-5, -2); L(2, -2); } else { L(-5 + sw, 0); L(2 - sw, 0); }
  R(dr, X - 4, y - 21, 8, 6); R(dr, X - 6, y - 15, 12, 4); R('#1f7a34', X - 6, y - 12, 12, 1);
  R(sk, X - f * 7 - 1, y - 18, 3, 3); R('#d8202a', X - 5, y - 22, 10, 3);
  R(hair, X - 6, y - 31, 12, 6); R(hair, X - 2, y - 33, 3, 2);
  R(hair, f > 0 ? X - 6 : X, y - 26, 6, 5); R(sk, f > 0 ? X : X - 6, y - 26, 6, 5);
  R('#2fa84a', X + (f > 0 ? 3 : -5), y - 25, 2, 2);
  R('#d8dce6', X - 6, y - 32, 12, 2); R('#d8dce6', X - 2, y - 27, 4, 5); R('#3fe06a', X - 1, y - 25, 2, 2);
  const bl = p.sh > 6 ? 2 : 0, cx = f > 0 ? X + 10 + bl : X - 16 - bl;
  R(sk, f > 0 ? X + 4 : X - 10 - bl, y - 18, 6 + bl, 4);
  R('#8a8f9c', cx, y - 19, 6, 6); R('#3a3f4c', f > 0 ? cx + 4 : cx, y - 19, 2, 6);
  R('#3fe06a', f > 0 ? cx + 1 : cx + 3, y - 17, 2, 2);
  if (p.sh > 6) R('#fff', f > 0 ? cx + 7 : cx - 4, y - 17, 3, 3);
}
