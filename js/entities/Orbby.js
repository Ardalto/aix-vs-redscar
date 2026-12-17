/**
 * Orbby — companheiro de abertura de portas na Leaderboard Room.
 * Preserva integralmente a sequência de aparição, voo, conector e dissipação aprovada.
 */

import { G, LB_FLOOR, LB_RIGHT } from '../core/GameState.js';
import { AU, sfx } from '../core/AudioEngine.js';

export function doorStart() {
  if (G.ph != 'corr' || G.lbBoss.mode != 'closed') return;
  G.ph = 'open';
  G.lbOrbSequenceDone = 0;
  G.hallCamX = 0;
  G.hallTransitionPanTick = 0;
  G.hallArenaReveal = 0;
  G.orb = { s: 'in', t: 0, x: G.p.x + 14, y: G.FY - 40, fi: 0 };
  G.p.vx = 0;
  G.p.f = 1;
  G.p.dash = 0;
  G.p.charge = 0;
  AU.stop('charge');
}

export function updateLBDoors() {
  const { lbEntry, lbBoss, door } = G;
  if (lbEntry.active) {
    lbEntry.tick++;
    if (lbEntry.mode == 'open') {
      lbEntry.frame = Math.min(29, lbEntry.tick);
      if (lbEntry.frame >= 29) { lbEntry.mode = 'hold'; lbEntry.tick = 0; }
    } else if (lbEntry.mode == 'hold') {
      if (lbEntry.tick >= 12) { lbEntry.mode = 'close'; lbEntry.tick = 0; }
    } else if (lbEntry.mode == 'close') {
      lbEntry.frame = Math.max(0, 29 - lbEntry.tick);
      if (lbEntry.frame <= 0) { lbEntry.active = 0; lbEntry.mode = 'closed'; }
    }
  }

  if (lbBoss.mode == 'opening') {
    lbBoss.tick++;
    lbBoss.frame = Math.min(16, 10 + Math.floor(lbBoss.tick / 3));
    if (lbBoss.frame >= 16) { lbBoss.mode = 'hold'; lbBoss.tick = 0; door.o = 1; }
  } else if (lbBoss.mode == 'hold') {
    lbBoss.tick++;
    if (lbBoss.tick >= 120) { lbBoss.mode = 'closing'; lbBoss.tick = 0; }
  } else if (lbBoss.mode == 'closing') {
    lbBoss.tick++;
    lbBoss.frame = Math.max(0, 16 - Math.floor(lbBoss.tick / 3));
    if (lbBoss.frame <= 0) { lbBoss.mode = 'closed'; lbBoss.tick = 0; door.o = 0; }
  }
}

export function cutStep() {
  if (G.ph != 'open' || !G.orb) return;
  const o = G.orb;
  o.t++;
  if (o.s == 'in') {
    o.fi = Math.min(11, o.t >> 2);
    if ((o.t - 1) % 4 == 0 && (o.t - 1) < 48) sfx('tp' + ((o.t - 1) >> 2));
    if (o.t >= 52) { o.s = 'fly'; o.t = 0; }
  } else if (o.s == 'fly') {
    const tx = LB_RIGHT - 38;
    const ty = LB_FLOOR - 84;
    const dx = tx - o.x;
    const dy = ty - o.y;
    const d = Math.hypot(dx, dy);
    o.fi = 11;
    if (d < 2) {
      o.x = tx; o.y = ty; o.s = 'cab'; o.t = 0;
    } else {
      const sp = Math.min(2.4, d);
      o.x += (dx / d) * sp;
      o.y += (dy / d) * sp;
    }
  } else if (o.s == 'cab') {
    o.fi = Math.min(34, 12 + (o.t >> 2));
    // A câmera permanece na Leaderboard durante a animação de Orbby e a abertura da porta.
    if (o.t == 24) sfx('ozip');
    if (o.t >= 28 && o.t <= 44 && o.t % 8 == 0) sfx('odata');
    if (o.t == 52) sfx('oconn');
    if (o.t == 60) {
      G.lbBoss.mode = 'opening';
      G.lbBoss.tick = 0;
      sfx('door');
      G.shake = 3;
    }
    // Frames 33-34 são a dissipação final do sprite; não interrompe a animação ao abrir a porta.
    if (o.t >= 92) {
      G.orb = null;
      G.lbOrbSequenceDone = 1;
    }
  }
}
