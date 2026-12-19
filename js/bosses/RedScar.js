/**
 * RedScar — chefe principal (elemento nativo: FOGO, fraqueza: GELO/CRYO).
 * Integra todas as 9 animações oficiais em spritesheet sincronizadas quadro-a-quadro
 * com os 7 VFX procedurais 16-bit (Barreira de Lava em Arco, Lâmina de Fogo, Disparo de Fogo,
 * Bola de Fogo, Propulsão JetPack, Esfera Eletro-Plasma e Torres de Chamas).
 */

import {
  G, BOSS_WALL_INSET, BOSS_CEILING, BOSS_HALF_W, BOSS_HEAD_H, PLAYER_HALF_W,
  bossLeanX, triggerHitstop, rnd, rr, R, dot, hit, pb, vb,
} from '../core/GameState.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { sfx } from '../core/AudioEngine.js';
import { rumble } from '../core/InputManager.js';
import { P, dust, boom, hurtP } from '../entities/Player.js';
import { getLaneZ, LANE_DEFS } from '../core/RushStage3D.js';
import { EventBus, EVENTS } from '../core/EventBus.js';
import {
  onBossProjectileSpawn,
  onBossDashImpact,
  onBossLavaBarrierRaise,
  onBossLavaBarrierShatter,
  setBossThrusterStage,
} from '../vfx/BossVFXManager.js';

export const REDSCAR_META = Object.freeze({
  id: 'redscar',
  name: 'REDSCAR',
  element: 'fire',
  weakness: 'ice',
  baseXp: 100,
});

// Catálogo oficial de animações do RedScar (sprites voltados nativamente para a ESQUERDA)
const ANIMS = {
  idle:        { asset: 'bossRedScarIdle',       fw: 72,  fh: 72,  frames: 16, cx: 35, footY: 64, tpf: 6 },
  defence:     { asset: 'bossRedScarDefence',    fw: 150, fh: 100, frames: 19, cx: 100, footY: 80, tpf: 4 },
  slash_dash:  { asset: 'bossRedScarSlashDash',  fw: 200, fh: 72,  frames: 23, cx: 100, footY: 64, tpf: 3 },
  fire_shoot:  { asset: 'bossRedScarFireShoot',  fw: 72,  fh: 72,  frames: 18, cx: 36, footY: 64, tpf: 3 },
  climb_fire:  { asset: 'bossRedScarClimbFire',  fw: 72,  fh: 100, frames: 17, cx: 39, footY: 74, tpf: 3, ceiling: true },
  ignition:    { asset: 'bossRedScarIgnition',   fw: 100, fh: 150, frames: 22, cx: 52, footY: 112, tpf: 3 },
  tri_shoot:   { asset: 'bossRedScarTriShoot',   fw: 72,  fh: 72,  frames: 16, cx: 29, footY: 64, tpf: 3 },
  flame_tower: { asset: 'bossRedScarFlameTower', fw: 72,  fh: 72,  frames: 16, cx: 36, footY: 64, tpf: 3 },
  // Frames 0..14 (exclui o frame 15 que retorna à pose idle)
  defeated:    { asset: 'bossRedScarDefeated',   fw: 72,  fh: 72,  frames: 15, cx: 36, footY: 64, tpf: 8 },
};

// Coordenadas exatas da boca do buster em Climb-Up-Fire (72x100, cx=39, ancorado em BOSS_CEILING):
//  band 0 (horizontal, frames 3..6):  px=23, py=37 -> dx = 39 - 23 = +16
//  band 1 (45 graus,   frames 7..11): px=27, py=57 -> dx = 39 - 27 = +12
//  band 2 (90 graus,   frames 12..15): px=46, py=66 -> dx = 39 - 46 = -7
const CLIMB_FIRE_BANDS = [
  { start: 2,  end: 5,  fire: 3,  muzzleDx: 16, muzzlePy: 37 },
  { start: 6,  end: 10, fire: 8,  muzzleDx: 12, muzzlePy: 57 },
  { start: 11, end: 14, fire: 12, muzzleDx: -7, muzzlePy: 66 },
];

function getClimbFireMuzzle(v) {
  const f0 = v.anim ? (v.anim.frame | 0) : 2;
  const idx = f0 >= 11 ? 2 : f0 >= 6 ? 1 : 0;
  const b = CLIMB_FIRE_BANDS[idx] || CLIMB_FIRE_BANDS[0];
  return {
    x: v.x + (v.f || -1) * b.muzzleDx,
    y: BOSS_CEILING + b.muzzlePy,
  };
}

let _onStartDeath = null;

export function setRedScarHooks({ onStartDeath } = {}) {
  if (typeof onStartDeath === 'function') _onStartDeath = onStartDeath;
}

export function initRedScarAssets() {
  const VIM = AssetLoader.getImage('bossRedScar');
  const buildWhiteFlash = () => {
    if (!VIM || !VIM.naturalWidth) return;
    const c = document.createElement('canvas');
    c.width = VIM.width;
    c.height = VIM.height;
    const q = c.getContext('2d');
    q.drawImage(VIM, 0, 0);
    q.globalCompositeOperation = 'source-in';
    q.fillStyle = '#fff';
    q.fillRect(0, 0, c.width, c.height);
    G.VW = c;
  };
  if (VIM && VIM.complete && VIM.naturalWidth) buildWhiteFlash();
  if (VIM) {
    const prev = VIM.onload;
    VIM.onload = (ev) => {
      buildWhiteFlash();
      if (typeof prev === 'function') prev(ev);
    };
  }
}

function setAnim(id, frame0 = 0) {
  const { v } = G;
  if (!v) return;
  v.anim = {
    id,
    frame: frame0, // 0-based (PDF usa 1-based = frame + 1)
    tick: 0,
    triggeredFrame: -1,
    phase: 'enter',
    shotsLeft: 0,
    subMode: '',
  };
}

function ensureAnim(id) {
  const { v } = G;
  if (!v.anim || v.anim.id !== id) setAnim(id, 0);
  return v.anim;
}

export function setRedScarDefeatedAnim() {
  setAnim('defeated', 0);
}

export function stepRedScarDefeatedAnim(tick, totalTicks = 150) {
  const { v } = G;
  if (!v) return;
  const a = ensureAnim('defeated');
  const ratio = Math.max(0, Math.min(1, tick / Math.max(1, totalTicks)));
  a.frame = Math.min(ANIMS.defeated.frames - 1, Math.floor(ratio * ANIMS.defeated.frames));
}

export const go = (s) => {
  const { v } = G;
  // Se estava em barreira e foi interrompido (ex.: stagger/rage), desfaz a barreira
  if (v.s === 'bar' && s !== 'bar' && v.bar) {
    v.bar = 0;
    onBossLavaBarrierShatter();
  }
  v.s = s;
  v.t = 0;

  if (s === 'bar') setAnim('defence', 0);
  else if (s === 'dh' || s === 'ch') setAnim('slash_dash', 0);
  else if (s === 'aa') setAnim('fire_shoot', 0);
  else if (s === 'cr') setAnim('ignition', 0);
  else if (s === 'sp') setAnim('tri_shoot', 0);
  else if (s === 'ft') setAnim('flame_tower', 0);
  else if (s === 'fl') {
    const a = ensureAnim('ignition');
    a.frame = v.y < G.FY ? 8 : 17; // frame aéreo durante queda; frame 17 apenas ao pousar no chão
    a.tick = 0;
  } else if (s === 'jn' || s === 'rs') {
    setAnim('ignition', 5); // inicia no disparo de propulsão -> frames aéreos 6..10
  } else {
    setAnim('idle', 0);
  }
};

export function eshot(k, x, y, tx, ty, s, dmg) {
  sfx('vshot');
  const a = Math.atan2(ty - y, tx - x);
  const proj = { k, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0 };
  if (dmg != null) proj.dmg = dmg;
  G.eb.push(proj);
  onBossProjectileSpawn(proj);
  return proj;
}

export function raiseShield() {
  const { v } = G;
  v.pend = 0; v.rfc = 0; v.att = 0; v.bar = 0; v.inv = 12; v.vx *= 0.3;
  go('bar');
}

export function rush() {
  const { p, v } = G;
  v.pr = 0; v.far = 0; v.cp = 0; v.pn = 1; v.att = 0; v.bar = 0;
  go('rs');
  sfx('vdash', 0.7);
  v.f = p.x > v.x ? 1 : -1;
  v.vy = -5.5;
  v.vx = (p.x - v.x) / 55;
}

export function startJn() {
  const { v, W } = G;
  go('jn');
  v.att = 0;
  const minX = BOSS_WALL_INSET + BOSS_HALF_W + 4;
  const maxX = W - BOSS_WALL_INSET - BOSS_HALF_W - 4;
  const tx = v.x < W / 2 ? maxX : minX;
  v.vy = -6;
  v.vx = (tx - v.x) / 60;
  v.f = v.vx > 0 ? 1 : -1;
}

export function startFlameTower() {
  const { p, v } = G;
  v.att = 0;
  v.vx = 0;
  v.f = p.x > v.x ? 1 : -1;
  go('ft');
}

export function antiAir() {
  const { p, v } = G;
  v.air = 0; v.pn = 1; v.att = 0;
  go('aa');
  v.f = p.x > v.x ? 1 : -1;
}

export function punish() {
  const { p, v } = G;
  v.cp = 0; v.pn = 1; v.att = 0;
  v.f = p.x > v.x ? 1 : -1;
  if (Math.abs(p.x - v.x) < 120) {
    go('dh');
  } else {
    startFlameTower();
  }
}

export function choose() {
  const { p, v } = G;
  const d = Math.abs(p.x - v.x);
  // 5 ataques principais: Flame Tower (ft), Climb-Up (cr), Tri-Shoot (sp), Slash Dash (dh), Fire Shoot (aa)
  const w = v.rage
    ? (d > 95 ? [0.22, 0.22, 0.16, 0.28, 0.12] : [0.16, 0.14, 0.20, 0.38, 0.12])
    : (d > 95 ? [0.24, 0.22, 0.22, 0.16, 0.16] : [0.18, 0.16, 0.20, 0.30, 0.16]);
  const r = rnd();
  let acc = 0;
  let a = 0;
  for (let i = 0; i < w.length; i++) {
    acc += w[i];
    if (r < acc) { a = i; break; }
  }
  if (a === v.last) a = (a + 1) % w.length;
  v.last = a;
  v.att = 0;
  const states = ['ft', 'cr', 'sp', 'dh', 'aa'];
  v.f = p.x > v.x ? 1 : -1;
  if (states[a] === 'ft' && rnd() < 0.45) {
    startJn();
  } else {
    go(states[a]);
  }
}

export function vDie() {
  triggerHitstop(6);
  onBossLavaBarrierShatter();
  setBossThrusterStage(0);
  EventBus.emit(EVENTS.BOSS_DEFEATED, { bossId: REDSCAR_META.id, boss: REDSCAR_META });
  if (_onStartDeath) _onStartDeath('v');
}

export function bigBoomV() {
  const { v } = G;
  sfx('vdie');
  rumble(1000, 1, 1);
  v.vis = 0;
  G.shake = 26;
  const cs = ['#fff', '#ffd060', '#ff8020', '#d080ff'];
  for (let i = 0; i < 80; i++) {
    const a = rr(0, 6.28), s = rr(1, 6.5);
    P(v.x, v.y - 24, Math.cos(a) * s, Math.sin(a) * s, rr(40, 95), rr(2, 5), cs[i % 4]);
  }
  P(v.x, v.y - 24, 3, 0, 36, 4, '#fff', 0, 1);
  P(v.x, v.y - 24, 5, 0, 46, 4, '#ffd060', 0, 1);
}

export function updV() {
  const { p, v, W, FY, T, DF, K } = G;
  if (!v.anim) setAnim('idle', 0);
  v.t++;
  if (v.fl > 0) v.fl--;
  if (v.inv > 0) v.inv--;
  if (v.bf > 0) v.bf--;
  if (v.bcd > 0) v.bcd--;
  if (v.tl > 0) v.tl--;
  if (v.tl == 9) sfx('tell');
  if (v.hct > 0) v.hct--; else v.hc = 0;

  if (v.s == 'drop') {
    const a = ensureAnim('ignition');
    a.frame = 8; // pose aérea limpa (sem nuvem de poeira de pouso no ar)
    v.vy = (v.vy || 0) + 0.55;
    v.y += v.vy;
    if (v.y >= FY) {
      v.y = FY; v.vy = 0;
      go('intro');
      setAnim('ignition', 17); // toca impacto/poeira de pouso f17..f21 no chão
      sfx('bomb');
      G.shake = 12;
      rumble(320, 0.65, 0.5);
      boom(v.x, FY - 28, '#d080ff', 18);
    }
    return;
  }

  if (v.dead) {
    const a = ensureAnim('defeated');
    a.tick++;
    if (a.tick >= ANIMS.defeated.tpf && a.frame < ANIMS.defeated.frames - 1) {
      a.tick = 0;
      a.frame++;
    }
    if (v.t % 4 == 0 && v.t < 70) boom(v.x + rr(-12, 12), v.y - rr(0, 38), '#ffb030', 6);
    if (v.t == 70) {
      const cs = ['#fff', '#ffd060', '#ff8020'];
      for (let i = 0; i < 50; i++) {
        const ang = rr(0, 6.28), s = rr(1, 5);
        P(v.x, v.y - 19, Math.cos(ang) * s, Math.sin(ang) * s, rr(40, 80), rr(2, 5), cs[i % 3]);
      }
      P(v.x, v.y - 19, 3, 0, 30, 4, '#fff', 0, 1);
      G.shake = 22;
    }
    if (v.t >= 70) v.vis = 0;
    return;
  }

  if (G.lab && v.labOnce && (v.s === 'idle' || v.s === 'rec')) {
    v.labOnce = 0;
    v.vx = 0;
    v.s = 'dummy';
    setAnim('idle', 0);
  }

  // Sincronização de 2 Ruas do RedScar (acompanha o jogador entre Rua 1 e Rua 2)
  if (v.lane == null) { v.lane = 0; v.targetLane = 0; v.z = getLaneZ(0); v.laneTimer = 0; v.laneWait = 0; }
  if (v.laneTimer > 0) {
    v.laneTimer--;
    const u = 1 - Math.max(0, v.laneTimer / 16);
    const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    v.z = v.laneStartZ + (v.laneEndZ - v.laneStartZ) * ease;
    if (v.laneTimer <= 0) { v.lane = v.targetLane; v.z = v.laneEndZ; }
  } else if (v.s != 'intro' && v.s != 'drop' && v.s != 'dummy' && !v.dead && !p.dead && !G.win) {
    const pLane = p.targetLane != null ? p.targetLane : 0;
    if (v.targetLane !== pLane) {
      v.laneWait = (v.laneWait || 0) + 1;
      const reactFrames = Math.max(26, Math.round(54 * (DF.wt || 1)));
      if (v.laneWait >= reactFrames && (v.s === 'idle' || v.s === 'rec' || v.s === 'bar')) {
        v.laneWait = 0;
        v.targetLane = pLane;
        v.laneStartZ = v.z;
        v.laneEndZ = getLaneZ(pLane);
        v.laneTimer = 16;
        sfx('dash', 0.65);
        boom(v.x, v.y - 24, LANE_DEFS[pLane].cor, 8);
      }
    } else {
      v.laneWait = 0;
    }
  }

  const dx = p.x - v.x;
  if (v.s != 'intro' && v.s != 'dummy' && !p.dead && !G.win) {
    if (Math.abs(p.x - v.ax) >= 14) { v.ax = p.x; v.cp = 0; }
    else if (p.on) v.cp++;
    v.air = !p.on && !p.wl ? v.air + 1 : Math.max(0, v.air - 2);
    const ad = Math.abs(dx);
    v.far = ad > 115 ? v.far + 1 : ad < 85 ? 0 : v.far;
    if (T % 30 == 0 && v.pr > 0) v.pr--;
    if (v.s == 'idle' || v.s == 'rec') {
      if (v.cp >= 120) punish();
      else if (v.pr >= (v.rage ? 5 : 8) * DF.rs || v.far >= (v.rage ? 130 : 210) * DF.rs) rush();
      else if (v.air >= 150) antiAir();
    }
    if (v.rage && T % 4 == 0) P(v.x + rr(-8, 8), v.y - rr(0, 38), 0, -0.8, 16, 2, '#d080ff');
    if (!v.rage && v.hp <= DF.rg) {
      v.rage = 1;
      if (v.s != 'gr' && v.s != 'ch' && v.s != 'vul') {
        v.att = 0; v.bar = 0; v.pn = 0;
        go('rg'); sfx('rage'); v.inv = 50; G.shake = 14;
        boom(v.x, v.y - 19, '#d080ff', 20);
      }
    }
  }

  switch (v.s) {
    case 'dummy': {
      const a = ensureAnim('idle');
      a.tick++;
      if (a.tick >= ANIMS.idle.tpf) { a.tick = 0; a.frame = (a.frame + 1) % ANIMS.idle.frames; }
      break;
    }

    case 'intro': {
      if (v.anim && v.anim.id === 'ignition' && v.anim.frame >= 17) {
        v.anim.tick++;
        if (v.anim.tick >= 4) {
          v.anim.tick = 0;
          if (v.anim.frame < ANIMS.ignition.frames - 1) v.anim.frame++;
          else setAnim('idle', 0);
        }
      } else {
        const a = ensureAnim('idle');
        a.tick++;
        if (a.tick >= ANIMS.idle.tpf) { a.tick = 0; a.frame = (a.frame + 1) % ANIMS.idle.frames; }
      }
      if (G.ph != 'boss' || (G.AL >= 0 && G.AL < 200)) { v.t = 0; break; }
      if (v.t % 3 == 0 && v.dh < 40) sfx('bar', 1 + (v.dh / 40) * 0.8);
      v.dh = Math.min(40, v.dh + 40 / 90);
      if (v.t > 110 && p.tpt >= 152) go('idle');
      break;
    }

    case 'idle': {
      // Idle: animação segue normal completa em loop (1..16)
      const a = ensureAnim('idle');
      a.tick++;
      if (a.tick >= ANIMS.idle.tpf) { a.tick = 0; a.frame = (a.frame + 1) % ANIMS.idle.frames; }
      v.pn = 0; v.f = dx > 0 ? 1 : -1;
      if (v.pend) { v.pend = 0; v.rfc = 0; go('bar'); break; }
      if (v.t > (v.rage ? 12 + rr(0, 10) : 28 + rr(0, 18)) * DF.wt) choose();
      break;
    }

    case 'ft': {
      // Flame Tower (Flame_tower):
      // Segue normal até o frame 7; no frame 8 dispara Fire-Ball em direção ao chão;
      // quando a bola de fogo atinge o chão, inicia Flame_tower no ponto exato do impacto.
      // Animação continua normal em simultâneo até o frame 16.
      const a = ensureAnim('flame_tower');
      if (v.t === 1) v.f = dx > 0 ? 1 : -1;
      a.tick++;
      if (a.tick >= ANIMS.flame_tower.tpf) {
        a.tick = 0;
        if (a.frame < ANIMS.flame_tower.frames - 1) a.frame++;
        else { go('rec'); break; }
      }
      const f1 = a.frame + 1;
      if (f1 === 8 && a.triggeredFrame !== 8) {
        a.triggeredFrame = 8;
        sfx('bomb');
        const targetX = Math.max(BOSS_WALL_INSET + 26, Math.min(W - BOSS_WALL_INSET - 26, p.x));
        const bomb = {
          k: 'bomb',
          x: v.x + v.f * 14,
          y: v.y - 34,
          vx: Math.max(-3.6, Math.min(3.6, (targetX - v.x) / 28)),
          vy: -1.4,
          t: 0,
        };
        G.eb.push(bomb);
        onBossProjectileSpawn(bomb);
      }
      break;
    }

    case 'jn': {
      // Salto com propulsão cruzando a arena + bola de fogo que gera Flame_tower no solo
      const a = ensureAnim('ignition');
      a.tick++;
      if (a.tick >= 4 && a.frame < 9) { a.tick = 0; a.frame++; }
      v.vy += 0.2; v.x += v.vx; v.y += v.vy;
      if (v.t == 28) {
        sfx('bomb');
        const bomb = {
          k: 'bomb',
          x: v.x + v.f * 8,
          y: v.y - 30,
          vx: Math.max(-3.5, Math.min(3.5, (p.x - v.x) / 36)),
          vy: -1,
          t: 0,
        };
        G.eb.push(bomb);
        onBossProjectileSpawn(bomb);
      }
      if (v.t > 10 && v.y >= FY) {
        v.y = FY; v.vx = 0; dust(v.x, v.y);
        if (v.rage && rnd() < 0.55) go('cr'); else { go('idle'); v.t = 20; }
      }
      break;
    }

    case 'cr': {
      // Ignition Breath of Fire (Propulsão_JetPack) + Climb-Up-Fire / Climb-Up-Breath of Fire:
      // 1..7 no chão (frame 4 = estágio 1 IGNITION, frame 6 = estágio 2 chamas longas),
      // frame 8 dispara ao teto (estágio 3 chamas curtas),
      // ao chegar no teto: frame 9 estágio 4 falha de motor (3 falhas),
      // pendurado no teto: loop 11..17, alternando para Climb-Up-Fire / Climb-Up-Breath ao atirar!
      const ceilY = BOSS_CEILING + BOSS_HEAD_H + 2;
      if (!v.att) {
        const a = ensureAnim('ignition');
        const f1 = a.frame + 1;
        if (f1 < 8) {
          v.f = dx > 0 ? 1 : -1;
          if (f1 === 1 && v.t === 1) for (let i = 0; i < 5; i++) dust(v.x + rr(-8, 8), FY - 1);
          if (f1 === 4 && a.triggeredFrame !== 4) {
            a.triggeredFrame = 4;
            setBossThrusterStage(1, 0, -240);
          }
          if (f1 === 6 && a.triggeredFrame !== 6) {
            a.triggeredFrame = 6;
            setBossThrusterStage(2, 0, -360);
            sfx('vdash', 0.85);
          }
          a.tick++;
          if (a.tick >= 3) { a.tick = 0; a.frame++; }
        } else {
          // Frame 8 (1-based): dispara ao teto com estágio 3 (chamas curtas)
          if (a.triggeredFrame !== 8) {
            a.triggeredFrame = 8;
            const minX = BOSS_WALL_INSET + BOSS_HALF_W + 4;
            const maxX = W - BOSS_WALL_INSET - BOSS_HALF_W - 4;
            v.cx = p.x < W / 2 ? maxX : minX;
            v.vy = -2.2;
            v.vx = 0;
            setBossThrusterStage(3, 0, -420);
          }
          v.vy = Math.max(-10.5, v.vy - 0.58);
          v.vx = (v.vx + (v.cx - v.x) * 0.0045) * 0.97;
          v.x += v.vx; v.y += v.vy;
          if (v.y <= ceilY) {
            v.y = ceilY; v.att = 1; v.at = 0; v.vy = 0; v.vx = 0;
            G.shake = 12; sfx('ceil');
            // Entra direto no primeiro frame com gancho no teto (f11 -> 11..16)
            a.frame = 11;
            a.tick = 0;
            a.triggeredFrame = 9;
            a.phase = 'ceil_stall';
            a.shotsLeft = v.rage ? 6 : 4;
            setBossThrusterStage(4, 0, 120);
            for (let i = 0; i < 10; i++) P(v.x + rr(-10, 10), BOSS_CEILING, rr(-1, 1), rr(0.5, 2), 22, 2, '#8d9bb5', 0.1);
            boom(v.x + v.f * 10, BOSS_CEILING, '#7fe8ff', 10);
          }
        }
      } else {
        v.at++;
        v.f = dx > 0 ? 1 : -1;
        v.y = ceilY + (v.at < 6 ? (6 - v.at) * 0.8 : 0) + Math.sin(v.at * 0.18);

        const a = v.anim;
        if (a.id === 'ignition') {
          a.tick++;
          if (a.phase === 'ceil_stall') {
            if (a.frame < 11) a.frame = 11;
            if (a.tick >= 5) {
              a.tick = 0;
              a.frame++;
              if (a.frame >= 13) a.phase = 'hang'; // mantém exclusivamente frames com gancho 11..16
            }
          } else if (a.phase === 'hang') {
            if (a.frame < 11) a.frame = 11;
            if (a.tick >= 5) {
              a.tick = 0;
              a.frame = a.frame >= 16 ? 11 : a.frame + 1;
            }
            if (v.at >= 26 && a.shotsLeft > 0) {
              // Troca para Climb-Up-Fire (ou Climb-Up-Breath of Fire) enquanto pendurado
              const remain = a.shotsLeft;
              setAnim('climb_fire', 0);
              v.anim.shotsLeft = remain;
              v.anim.phase = 'enter';
            } else if (a.shotsLeft <= 0 && v.at >= 42) {
              v.att = 0; v.vy = 0;
              setBossThrusterStage(0);
              go('fl');
            }
          }
        } else if (a.id === 'climb_fire') {
          // Climb-Up-Fire: frames 1..2 (0-based 0..1), depois loop por ângulo:
          // Horizontal (3..6 -> 0-based 2..5), 45° (7..11 -> 0-based 6..10), 90° (12..15 -> 0-based 11..14)
          // Todos os tiros saem exatamente da boca da arma (buster) no frame de disparo do ângulo!
          const pickBand = () => {
            const aimX = p.x - v.x;
            const aimY = Math.max(0, (p.y - 15) - (BOSS_CEILING + 42));
            const deg = (Math.atan2(aimY, Math.max(1, Math.abs(aimX))) * 180) / Math.PI;
            return deg < 26 ? 0 : deg < 64 ? 1 : 2;
          };
          if (typeof a.bandIdx !== 'number') a.bandIdx = pickBand();
          let band = CLIMB_FIRE_BANDS[a.bandIdx] || CLIMB_FIRE_BANDS[0];
          const isBreath = a.shotsLeft === 1 || (v.rage && a.shotsLeft % 3 === 1);

          a.tick++;
          if (a.tick >= 4) {
            a.tick = 0;
            if (a.phase === 'enter') {
              if (a.frame < 1) a.frame++;
              else {
                a.phase = 'fire';
                a.bandIdx = pickBand();
                band = CLIMB_FIRE_BANDS[a.bandIdx];
                a.frame = band.start;
                a.triggeredFrame = -1;
              }
            } else if (a.phase === 'fire') {
              if (a.frame < band.start || a.frame > band.end) a.frame = band.start;
              if (a.frame === band.fire && a.triggeredFrame !== a.shotsLeft) {
                a.triggeredFrame = a.shotsLeft;
                v.tl = 6;
                const mz = getClimbFireMuzzle(v);
                eshot(
                  isBreath ? 'fireball' : 'bullet',
                  mz.x,
                  mz.y,
                  p.x,
                  p.y - 15,
                  (v.rage ? 2.9 : 2.3) * DF.sp,
                  isBreath ? 3 : 2
                );
              }
              if (a.frame < band.end) {
                a.frame++;
              } else {
                a.shotsLeft--;
                if (a.shotsLeft > 0) {
                  a.bandIdx = pickBand();
                  band = CLIMB_FIRE_BANDS[a.bandIdx];
                  a.frame = band.start;
                  a.triggeredFrame = -1;
                } else {
                  a.phase = 'exit';
                  a.frame = 15; // frames 16..17 (0-based 15..16)
                }
              }
            } else {
              if (a.frame < 16) a.frame++;
              else {
                v.att = 0; v.vy = 0;
                setBossThrusterStage(0);
                go('fl');
              }
            }
          }
        }
      }
      break;
    }

    case 'fl': {
      // Queda aérea limpa (f8) -> ao tocar o piso, toca pouso com poeira (f17..f21)
      const a = ensureAnim('ignition');
      if (v.y < FY) {
        v.vy += 0.28; v.y += v.vy;
        a.frame = 8;
        if (v.y >= FY) {
          v.y = FY; v.vy = 0;
          dust(v.x - 6, v.y); dust(v.x + 6, v.y);
          a.frame = 17; a.tick = 0;
        }
      } else {
        a.tick++;
        if (a.tick >= 4) {
          a.tick = 0;
          if (a.frame < ANIMS.ignition.frames - 1) a.frame++;
          else {
            if (v.rage && rnd() < 0.55) { go('dh'); v.f = dx > 0 ? 1 : -1; }
            else { go('idle'); v.t = 20; }
          }
        }
      }
      break;
    }

    case 'sp': {
      // Tri-Shoot (Eletro_Plasma_Esphere):
      // Roda normal 1..12; no frame 13 dispara Eletro_Plasma_Esphere;
      // continua até o frame 15, volta ao frame 10 para 2º e 3º disparos;
      // no 3º disparo continua até o final (frame 16).
      const a = ensureAnim('tri_shoot');
      if (v.t === 1) {
        a.shotsLeft = 3;
        a.triggeredFrame = -1;
      }
      v.f = dx > 0 ? 1 : -1;
      a.tick++;
      const tpf = v.rage ? 2 : 3;
      if (a.tick >= tpf) {
        a.tick = 0;
        const f1 = a.frame + 1;
        if (f1 === 11) v.tl = 8;
        if (f1 === 13 && a.triggeredFrame !== a.shotsLeft) {
          a.triggeredFrame = a.shotsLeft;
          const idx = 3 - a.shotsLeft; // 0, 1, 2
          const o = [-0.45, 0, 0.45][idx] || 0;
          const sv = (v.rage ? 2.9 : 2.4) * DF.sp;
          const ang = Math.atan2(p.y - 15 - (v.y - 30), dx) + o;
          sfx('spark');
          G.eb.push({
            k: 'spark',
            x: v.x + v.f * 14,
            y: v.y - 32,
            vx: Math.cos(ang) * sv,
            vy: Math.sin(ang) * sv,
            t: 0,
          });
        }
        if (f1 === 15 && a.shotsLeft > 1) {
          a.shotsLeft--;
          a.frame = 9; // volta para o frame 10 (0-based 9)
        } else if (a.frame < ANIMS.tri_shoot.frames - 1) {
          a.frame++;
        } else {
          if (p.stun > 0) go('ch');
          else go('idle');
        }
      }
      break;
    }

    case 'ch': {
      // Perseguição rápida com Slash Dash (loop frames 9..11)
      const a = ensureAnim('slash_dash');
      if (a.frame < 8) a.frame = 8;
      a.tick++;
      if (a.tick >= 3) { a.tick = 0; a.frame = a.frame >= 10 ? 8 : a.frame + 1; }
      v.f = dx > 0 ? 1 : -1;
      v.x = Math.max(
        BOSS_WALL_INSET + BOSS_HALF_W,
        Math.min(W - BOSS_WALL_INSET - BOSS_HALF_W, v.x + v.f * (v.rage ? 5.4 : 4.5) * DF.sp),
      );
      if (T % 3 == 0) dust(v.x - v.f * 8, v.y - 1);
      const sameLane = (p.targetLane || 0) === (v.targetLane || 0) && !(p.laneTimer > 0) && !(v.laneTimer > 0);
      if (sameLane && Math.abs(p.x - v.x) < 14) {
        sfx('grab'); go('gr'); p.stun = 999;
        p.x = Math.max(
          BOSS_WALL_INSET + PLAYER_HALF_W,
          Math.min(W - BOSS_WALL_INSET - PLAYER_HALF_W, v.x + v.f * 13),
        );
        p.f = -v.f;
        hurtP(4, v.x, 1); p.stun = 999; p.hurt = 0;
      } else if (v.t > 70) go('idle');
      break;
    }

    case 'gr': {
      const a = ensureAnim('idle');
      a.tick++;
      if (a.tick >= ANIMS.idle.tpf) { a.tick = 0; a.frame = (a.frame + 1) % ANIMS.idle.frames; }
      if (v.t == 30) { sfx('grab', 0.8); hurtP(8, v.x, 1); p.stun = 0; }
      if (v.t > 44) { p.stun = 0; go('idle'); }
      break;
    }

    case 'dh': {
      // Slash Dash (Fire_Blade_Dash):
      // Roda 1..8 (frame 6 inicia Fire_Blade_Dash na mão à frente);
      // frame 9 surge lâmina de fogo e entra em loop 9..11 enquanto em percurso;
      // se atingir alvo ou acabar deslocamento, continua 12..23 até o final!
      const a = ensureAnim('slash_dash');
      const f1 = a.frame + 1;
      a.tick++;
      if (a.phase === 'enter') {
        v.f = dx > 0 ? 1 : -1;
        if (v.t === 2 || v.t === 10) dust(v.x - v.f * 10, v.y - 1);
        if (a.tick >= 2) {
          a.tick = 0;
          a.frame++;
          if (a.frame >= 8) {
            // Entrou no frame 9 (0-based 8): inicia deslocamento!
            a.phase = 'loop';
            v.vx = v.f * (v.rage ? 5.6 : 4.6) * DF.sp;
            v.dashTicks = 0;
            sfx('vdash');
          }
        }
      } else if (a.phase === 'loop') {
        v.dashTicks = (v.dashTicks || 0) + 1;
        v.x += v.vx;
        if (T % 3 == 0) dust(v.x - v.f * 8, v.y - 1);
        if (a.tick >= 3) {
          a.tick = 0;
          a.frame = a.frame >= 10 ? 8 : a.frame + 1; // loop 9..11 (0-based 8..10)
        }
        const hitWall = v.x <= BOSS_WALL_INSET + BOSS_HALF_W + 1 || v.x >= W - BOSS_WALL_INSET - BOSS_HALF_W - 1;
        const passedPlayer = v.dashTicks > 18 && (p.x - v.x) * v.f < -42;
        const sameLaneDash = (p.targetLane || 0) === (v.targetLane || 0) && !(p.laneTimer > 0) && !(v.laneTimer > 0);
        const hitPlayer = sameLaneDash && !p.dead && !G.win && hit(vb(), pb());
        if (hitWall || passedPlayer || hitPlayer || v.dashTicks > 40) {
          v.vx = 0;
          a.phase = 'exit';
          a.frame = 11; // frame 12 (0-based 11)
          a.tick = 0;
        }
      } else {
        // Exit: frames 12..23 até o final
        if (a.tick >= 2) {
          a.tick = 0;
          if (a.frame < ANIMS.slash_dash.frames - 1) a.frame++;
          else {
            if (v.rage && !v.pn && rnd() < 0.45) startJn();
            else go('rec');
          }
        }
      }
      if (f1 >= 6 && f1 <= 8) v.fl = v.t % 4 < 2 ? 2 : 0;
      break;
    }

    case 'aa': {
      // Fire Shoot (Fire_Shoot):
      // Roda 1..8 (frame 8 dispara Fire_Shoot);
      // enquanto estiver disparando roda 7..10 em loop;
      // ao acabar disparos continua 11..18 até o final!
      const a = ensureAnim('fire_shoot');
      if (v.t === 1) {
        a.shotsLeft = v.rage ? 4 : 3;
        a.triggeredFrame = -1;
      }
      v.f = dx > 0 ? 1 : -1;
      a.tick++;
      if (a.tick >= 3) {
        a.tick = 0;
        const f1 = a.frame + 1;
        if (f1 === 7) v.tl = 6;
        if (f1 === 8 && a.triggeredFrame !== a.shotsLeft) {
          a.triggeredFrame = a.shotsLeft;
          sfx('vshot', 0.85);
          const tx = p.x + p.vx * 14;
          const ty = p.y - 15 + Math.min(0, p.vy * 6);
          const offsets = v.shotsLeft === 1 ? [-0.35, 0, 0.35] : [0];
          const mx = v.x + v.f * 24;
          const my = v.y - 26;
          for (const o of offsets) {
            const ang = Math.atan2(ty - my, tx - mx) + o;
            const proj = {
              k: 'bullet',
              x: mx,
              y: my,
              vx: Math.cos(ang) * 3.3 * DF.sp,
              vy: Math.sin(ang) * 3.3 * DF.sp,
              t: 0,
              dmg: 2,
            };
            G.eb.push(proj);
            onBossProjectileSpawn(proj);
          }
        }
        if (f1 === 10 && a.shotsLeft > 1) {
          a.shotsLeft--;
          a.frame = 6; // volta ao frame 7 (0-based 6) para o loop 7..10
        } else if (a.frame < ANIMS.fire_shoot.frames - 1) {
          a.frame++;
        } else {
          if (v.rage && !G.lab) go('dh'); else go('rec');
        }
      }
      break;
    }

    case 'rs': {
      const a = ensureAnim('ignition');
      a.tick++;
      if (a.tick >= 4 && a.frame < 9) { a.tick = 0; a.frame++; }
      v.vy += 0.2; v.x += v.vx; v.y += v.vy; v.f = dx > 0 ? 1 : -1;
      if (v.t > 10 && v.y >= FY) {
        v.y = FY; v.vx = 0; dust(v.x, v.y);
        go('dh'); v.f = dx > 0 ? 1 : -1;
      }
      break;
    }

    case 'rg': {
      const a = ensureAnim('idle');
      a.tick++;
      if (a.tick >= 4) { a.tick = 0; a.frame = (a.frame + 1) % ANIMS.idle.frames; }
      v.f = dx > 0 ? 1 : -1; v.fl = v.t % 6 < 3 ? 2 : 0;
      if (v.y < FY || v.vy < 0) { v.vy += 0.25; v.y += v.vy; if (v.y >= FY) { v.y = FY; v.vy = 0; } }
      if (v.t > 50) { v.fl = 0; go('idle'); v.t = 20; }
      break;
    }

    case 'rec': {
      const a = ensureAnim('idle');
      a.tick++;
      if (a.tick >= ANIMS.idle.tpf) { a.tick = 0; a.frame = (a.frame + 1) % ANIMS.idle.frames; }
      if (v.pend) { v.pend = 0; v.rfc = 0; go('bar'); break; }
      if (v.t > 24) go('idle');
      break;
    }

    case 'bar': {
      // Defence-Position (Barreira_de_Lava_em_Arco):
      // Roda 1..8; no frame 9 surge a Barreira de Lava em Arco e mantém loop 9..14 durante defesa;
      // ao sair do modo defesa continua a partir do frame 15 (onde desfaz a barreira) até o final (frame 19)!
      const a = ensureAnim('defence');
      v.f = dx > 0 ? 1 : -1;
      v.x += (v.vx *= 0.85);
      if (v.y < FY || v.vy < 0) { v.vy += 0.25; v.y += v.vy; if (v.y >= FY) { v.y = FY; v.vy = 0; } }
      a.tick++;
      if (a.phase === 'enter') {
        if (a.tick >= 3) {
          a.tick = 0;
          a.frame++;
          if (a.frame >= 8) {
            // Frame 9 (0-based 8): ergue Barreira de Lava em Arco!
            a.phase = 'loop';
            v.bar = 1;
            v.barHold = 0;
            sfx('shield');
            onBossLavaBarrierRaise(v.x, FY, v.f);
          }
        }
      } else if (a.phase === 'loop') {
        v.bar = 1;
        v.barHold = (v.barHold || 0) + 1;
        if (a.tick >= 4) {
          a.tick = 0;
          a.frame = a.frame >= 13 ? 8 : a.frame + 1; // loop 9..14 (0-based 8..13)
        }
        if (v.barHold >= 64) {
          // Sai do modo defesa -> frame 15 (0-based 14) desfaz barreira de lava!
          v.bar = 0;
          a.phase = 'exit';
          a.frame = 14;
          a.tick = 0;
          onBossLavaBarrierShatter();
        }
      } else {
        v.bar = 0;
        if (a.tick >= 3) {
          a.tick = 0;
          if (a.frame < ANIMS.defence.frames - 1) a.frame++;
          else {
            if (!G.lab && (v.rfc >= 1 || K.S || v.rage)) {
              v.pn = 1;
              if (Math.abs(dx) < 110) go('dh'); else rush();
              v.f = dx > 0 ? 1 : -1;
            } else {
              go('rec');
            }
          }
        }
      }
      break;
    }

    case 'vul': {
      const a = ensureAnim('idle');
      a.tick++;
      if (a.tick >= 5) { a.tick = 0; a.frame = (a.frame + 1) % ANIMS.idle.frames; }
      v.vx *= 0.9; v.x += v.vx;
      if (v.y < FY || v.vy < 0) { v.vy += 0.25; v.y += v.vy; if (v.y >= FY) { v.y = FY; v.vy = 0; } }
      v.fl = v.t % 6 < 3 ? 2 : 0;
      if (v.t > 120) { v.fl = 0; go('idle'); }
      break;
    }
  }

  v.x = Math.max(BOSS_WALL_INSET + BOSS_HALF_W, Math.min(W - BOSS_WALL_INSET - BOSS_HALF_W, v.x));
  if (v.y - BOSS_HEAD_H < BOSS_CEILING) {
    v.y = BOSS_CEILING + BOSS_HEAD_H;
    if (v.vy < 0) v.vy = 0;
  }
  if (v.y > FY) {
    v.y = FY;
    if (v.vy > 0) v.vy = 0;
  }
  const sameLaneContact = (p.targetLane || 0) === (v.targetLane || 0) && !(p.laneTimer > 0) && !(v.laneTimer > 0);
  if (sameLaneContact && !p.dead && !G.win && v.s != 'intro' && v.s != 'dummy' && hit(vb(), pb())) {
    if (v.s === 'dh' || v.s === 'ch') onBossDashImpact(p.x, p.y - 18);
    hurtP(4, v.x);
  }
}

export function drawV() {
  const { v, T, dth, g } = G;
  if (v.vis === 0) return;

  const anim = v.anim || { id: 'idle', frame: 0 };
  const def = ANIMS[anim.id] || ANIMS.idle;
  const sheet = AssetLoader.getImage(def.asset);
  const fallback = AssetLoader.getImage('bossRedScar');

  const f = v.f || -1;
  const x = v.x | 0;
  const y = v.y | 0;
  const fl = v.fl > 0 && T % 2;
  const ln = bossLeanX();
  const X = x + ln;

  if (sheet && sheet.complete && sheet.naturalWidth) {
    const fi = Math.max(0, Math.min(def.frames - 1, anim.frame | 0));
    // Ancoragem exata quadro-a-quadro (elimina saltos verticais/horizontais entre voo, teto e pouso)
    let drawCx = def.cx;
    let drawY = y - def.footY;
    if (anim.id === 'climb_fire') {
      drawCx = 39;
      drawY = BOSS_CEILING;
    } else if (anim.id === 'ignition') {
      const isHangFrame = (v.s === 'cr' && v.att) || (fi >= 11 && fi <= 16);
      if (isHangFrame) {
        drawCx = 56; // alinha o gancho (x=44) exatamente com climb_fire (x=27, cx=39 -> -12)
        drawY = BOSS_CEILING - 10; // topY=11 em ignition -> encosta em BOSS_CEILING+1 igual a climb_fire
      } else if (fi >= 6 && fi <= 10) {
        drawCx = 58;
        drawY = y - 86; // pés em botY=85 nos frames aéreos f6..f10
      } else if (fi === 5) {
        drawCx = 54;
        drawY = y - 104; // decolagem com propulsor
      } else {
        drawCx = 52;
        drawY = y - 112; // pés no chão em botY=111 (f0..f4 e f17..f21)
      }
    }
    const shakeX = v.s === 'rg' ? (T & 1 ? 1 : -1) : 0;
    const sc = v.scale || 1;
    const isCeilAnchor = anim.id === 'climb_fire' || (anim.id === 'ignition' && ((v.s === 'cr' && v.att) || (fi >= 11 && fi <= 16)));
    const anchorY = isCeilAnchor ? BOSS_CEILING : y;
    const offsetY = drawY - anchorY;

    g.save();
    g.translate(X + shakeX, anchorY);
    // Todos os spritesheets oficiais do RedScar olham para a ESQUERDA (f = -1); espelha quando f > 0 e aplica escala do Greatboss (+20% / +50%)
    g.scale(f > 0 ? -sc : sc, sc);
    g.drawImage(sheet, fi * def.fw, 0, def.fw, def.fh, -drawCx, offsetY, def.fw, def.fh);
    if (fl) {
      g.globalAlpha = 0.48;
      g.globalCompositeOperation = 'lighter';
      g.drawImage(sheet, fi * def.fw, 0, def.fw, def.fh, -drawCx, offsetY, def.fw, def.fh);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    g.restore();
  } else if (fallback && fallback.complete && fallback.naturalWidth) {
    const sc = v.scale || 1;
    g.save();
    g.translate(X + (v.s == 'rg' ? (T & 1 ? 1 : -1) : 0), y);
    g.scale(f > 0 ? -sc : sc, sc);
    g.drawImage(fallback, -36, -63, 72, 72);
    if (fl) {
      g.globalAlpha = 0.48;
      g.globalCompositeOperation = 'lighter';
      g.drawImage(fallback, -36, -63, 72, 72);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    g.restore();
  }

  // Raios de sobrecarga durante a sequência de derrota (dth)
  if (dth && dth.w == 'v' && dth.ph == 0) {
    const t = dth.t, cx = X, cy = y - 24;
    const n = 4 + ((t / 9) | 0), Ln = 8 + t * 0.7;
    for (let k = 0; k < n; k++) {
      const a = k * 2.399 + t * 0.015;
      const ln2 = Ln * (0.4 + 0.6 * (((k * 37) % 10) / 10));
      g.fillStyle = k % 3 ? '#ffffff' : k % 2 ? '#ffe9a0' : '#d9a0ff';
      for (let r = 6; r < ln2; r += 2) {
        const w = r < ln2 * 0.6 ? 2 : 1;
        g.fillRect((cx + Math.cos(a) * r) | 0, (cy + Math.sin(a) * r) | 0, w, w);
      }
    }
  }

  // Telegraphing limpo (alinhado exatamente à boca do buster)
  if (v.tl > 0) {
    g.fillStyle = '#fff';
    if (anim.id === 'climb_fire') {
      const mz = getClimbFireMuzzle(v);
      dot(mz.x, mz.y, 2 + (T % 3));
    } else if (anim.id === 'fire_shoot') {
      dot(X + f * 24, y - 26, 2 + (T % 3));
    } else {
      dot(X + f * 16, y - 31, 2 + (T % 3));
    }
  }
  if (v.s == 'dh' && anim.phase === 'enter') {
    const col = v.t % 4 < 2 ? '#ff5e5e' : '#ffe066';
    for (let k = 0; k < 2; k++) {
      const cx = (X + f * (24 + k * 7)) | 0;
      const cy = (y - 28) | 0;
      R(col, cx, cy - 3, 2, 2);
      R(col, cx + f * 2, cy - 1, 2, 2);
      R(col, cx, cy + 1, 2, 2);
    }
  }
  if (v.s == 'cr' && !v.att && anim.frame < 7) {
    const col = v.t % 4 < 2 ? '#7fe8ff' : '#ffffff';
    for (let k = 0; k < 2; k++) {
      const cy = (y - 62 - k * 6) | 0;
      R(col, X - 1, cy, 2, 2);
      R(col, X - 3, cy + 2, 2, 2);
      R(col, X + 1, cy + 2, 2, 2);
    }
  }
  if (v.s == 'vul') {
    for (let i = 0; i < 3; i++) {
      const a = T * 0.16 + i * 2.094;
      const sx = (X + Math.cos(a) * 14) | 0;
      const sy = (y - BOSS_HEAD_H - 4 + Math.sin(a) * 3) | 0;
      R(i % 2 ? '#ffe066' : '#ffffff', sx, sy, 2, 2);
    }
  }
}
