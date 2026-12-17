/**
 * LavaArchBarrierVFX — Barreira de Lava em Arco 16-Bit (port fiel de Barreira_de_lava_em_arco_.html).
 * Sincronizada com Defence-Position do RedScar:
 *  - Frame 9 (1-based): trigger() ergue o arco vulcânico ('extruding' -> 'hold') e mantém durante o loop 9-14.
 *  - Frame 15 (1-based): shatter() dispara a dispersão violenta da barreira ao sair do modo defesa.
 * Respeita estritamente os limites internos da arena (minX..maxX, teto e piso groundY).
 */

const FIRE_BANDS = [
  { min: 0.20, color: [195, 22, 0] },
  { min: 0.38, color: [248, 62, 0] },
  { min: 0.58, color: [255, 148, 12] },
  { min: 0.77, color: [255, 228, 56] },
  { min: 0.91, color: [255, 252, 210] },
];

const ARENA_GROUND = {
  shadow: '#1a2232',
  mid: '#3a4962',
  highlight: '#7c92b0',
  grainB: '#526582',
};

function quantizeFire(v) {
  let c = null;
  for (let i = 0; i < FIRE_BANDS.length; i++) {
    if (v >= FIRE_BANDS[i].min) c = FIRE_BANDS[i].color;
    else break;
  }
  return c;
}

function hash2D(x, y, seed = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export class LavaArchBarrierVFX {
  constructor() {
    this.w = 512;
    this.h = 288;
    this.groundY = 268;
    this.minX = 64;
    this.maxX = 448;

    this.scCanvas = document.createElement('canvas');
    this.scCtx = this.scCanvas.getContext('2d');
    this.heatCanvas = document.createElement('canvas');
    this.heatCtx = this.heatCanvas.getContext('2d', { willReadFrequently: true });
    this.fireCanvas = document.createElement('canvas');
    this.fireCtx = this.fireCanvas.getContext('2d');
    this.smokeCanvas = document.createElement('canvas');
    this.smokeCtx = this.smokeCanvas.getContext('2d');

    this._ensureBuffers(this.w, this.h);
    this.reset();
  }

  _ensureBuffers(w, h) {
    if (this.scCanvas.width === w && this.scCanvas.height === h) return;
    for (const c of [this.scCanvas, this.heatCanvas, this.fireCanvas, this.smokeCanvas]) {
      c.width = w;
      c.height = h;
    }
  }

  resize(w, h, groundY, minX, maxX) {
    this.w = Math.max(1, w | 0);
    this.h = Math.max(1, h | 0);
    this.groundY = groundY;
    this.minX = minX;
    this.maxX = maxX;
    this._ensureBuffers(this.w, this.h);
  }

  reset() {
    this.shield = {
      state: 'idle', // 'idle' | 'extruding' | 'hold' | 'shatter'
      timer: 0,
      extrudeDuration: 0.22,
      shatterDuration: 0.34,
      growthT: 0,
      archHeight: 62,
      roofReach: 24,
      baseGroundX: 256,
      facing: -1,
      nodes: [],
      fireVents: [],
      seed: 19.3,
      headSparkAccum: 0,
      ventFlameAccum: 0,
      moundFlameAccum: 0,
      dripAccum: 0,
      smokeAccum: 0,
      flashAlpha: 0,
    };
    this.flameTongues = [];
    this.lavaDrips = [];
    this.lavaChunks = [];
    this.groundDebris = [];
    this.piledGroundPieces = [];
    this.fireSparks = [];
    this.smokePuffs = [];
    this.groundCracks = [];
    this._renderSkipTick = 0;
  }

  isActive() {
    return (
      this.shield.state !== 'idle' ||
      this.flameTongues.length > 0 ||
      this.lavaChunks.length > 0 ||
      this.groundDebris.length > 0 ||
      this.fireSparks.length > 0 ||
      this.smokePuffs.length > 0 ||
      this.groundCracks.length > 0
    );
  }

  _sampleArch(t, facing, baseGroundX, baseY, archH) {
    const theta = t * Math.PI * 0.85;
    const rise = Math.sin(Math.min(Math.PI * 0.54, theta * 0.72)) / Math.sin(Math.PI * 0.54);
    const forwardBelly = Math.sin(Math.min(Math.PI, t * Math.PI * 1.45)) * 10;
    const overheadSweep = Math.pow(Math.max(0, (t - 0.26) / 0.74), 1.32) * this.shield.roofReach;
    const x = baseGroundX + facing * (forwardBelly - overheadSweep);
    const y = baseY - rise * archH;

    const t2 = Math.min(1, t + 0.01);
    const theta2 = t2 * Math.PI * 0.85;
    const rise2 = Math.sin(Math.min(Math.PI * 0.54, theta2 * 0.72)) / Math.sin(Math.PI * 0.54);
    const forwardBelly2 = Math.sin(Math.min(Math.PI, t2 * Math.PI * 1.45)) * 10;
    const overheadSweep2 = Math.pow(Math.max(0, (t2 - 0.26) / 0.74), 1.32) * this.shield.roofReach;
    const x2 = baseGroundX + facing * (forwardBelly2 - overheadSweep2);
    const y2 = baseY - rise2 * archH;

    const tx = x2 - x;
    const ty = y2 - y;
    const tLen = Math.max(0.0001, Math.hypot(tx, ty));
    const utx = tx / tLen;
    const uty = ty / tLen;
    const nx = facing === 1 ? -uty : uty;
    const ny = facing === 1 ? utx : -utx;
    const nLen = Math.max(0.0001, Math.hypot(nx, ny));
    return { x, y, tx: utx, ty: uty, nx: nx / nLen, ny: ny / nLen, rise };
  }

  _buildSculpture() {
    const count = 64;
    const nodes = [];
    const runSeed = Math.random() * 100;
    this.shield.seed = runSeed;

    const spikes = [];
    const spikeCount = 7 + Math.floor(Math.random() * 3);
    for (let s = 0; s < spikeCount; s++) {
      spikes.push({
        t: 0.10 + Math.random() * 0.84,
        peakLen: 2 + Math.floor(Math.random() * 5),
        halfSpan: 0.022 + Math.random() * 0.024,
        outward: Math.random() < 0.75,
      });
    }

    const faultZones = [];
    const faultCount = 6;
    for (let f = 0; f < faultCount; f++) {
      const centerT = 0.10 + (f / (faultCount - 1)) * 0.82 + (Math.random() - 0.5) * 0.04;
      faultZones.push({
        t: Math.max(0.07, Math.min(0.95, centerT)),
        halfWidth: 0.022 + Math.random() * 0.020,
        gapRatio: 0.52 + Math.random() * 0.34,
      });
    }

    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const stepCrag = Math.floor(t * 24);
      const cragA = (hash2D(stepCrag, 1, runSeed) - 0.5) * 3.8;
      const cragB = (hash2D(i, 7, runSeed) - 0.5) * 2.2;
      const taper = Math.pow(1 - t, 0.78);
      let thickness = Math.max(3, Math.round(3.5 + 8.5 * taper + cragA * 0.65 + cragB * 0.45));
      if (t < 0.11) thickness += Math.round((1 - t / 0.11) * 3);
      const lateralShift = (hash2D(stepCrag, 3, runSeed) - 0.5) * 3.0 + (hash2D(i, 11, runSeed) - 0.5) * 1.2;

      let spikeOut = 0;
      let spikeIn = 0;
      for (const sp of spikes) {
        const dist = Math.abs(t - sp.t);
        if (dist < sp.halfSpan) {
          const len = Math.max(1, Math.round(sp.peakLen * Math.pow(1 - dist / sp.halfSpan, 0.85)));
          if (sp.outward) spikeOut = Math.max(spikeOut, len);
          else spikeIn = Math.max(spikeIn, len);
        }
      }

      let faultFactor = 0;
      for (const fz of faultZones) {
        const dist = Math.abs(t - fz.t);
        if (dist < fz.halfWidth) {
          faultFactor = Math.max(faultFactor, (1 - dist / fz.halfWidth) * fz.gapRatio);
        }
      }

      nodes.push({ t, index: i, thickness, lateralShift, spikeOut, spikeIn, faultFactor, solidified: 0 });
    }

    this.shield.nodes = nodes;
    this.shield.fireVents = faultZones.map((fz) => fz.t);
  }

  _buildBaseMound(baseGroundX) {
    this.piledGroundPieces.length = 0;
    const shapes = ['wedgeLeft', 'wedgeRight', 'stepL', 'sliver', 'tooth'];
    const layout = [
      { dx: -14, h: 3, tier: 0, burning: true },
      { dx: -10, h: 3, tier: 0, burning: false },
      { dx: -6, h: 2, tier: 0, burning: true },
      { dx: -2, h: 3, tier: 0, burning: false },
      { dx: 2, h: 2, tier: 0, burning: true },
      { dx: 6, h: 3, tier: 0, burning: false },
      { dx: 10, h: 2, tier: 0, burning: true },
      { dx: 14, h: 3, tier: 0, burning: false },
      { dx: -9, h: 2, tier: 1, burning: false },
      { dx: -2, h: 2, tier: 1, burning: true },
      { dx: 6, h: 2, tier: 1, burning: true },
    ];
    for (let i = 0; i < layout.length; i++) {
      const item = layout[i];
      const w = 3 + Math.floor(Math.random() * 2);
      const targetX = Math.max(this.minX + 2, Math.min(this.maxX - w - 2, Math.round(baseGroundX + item.dx)));
      const targetY = this.groundY - (item.tier === 0 ? 0 : 2) - item.h;
      this.piledGroundPieces.push({
        x: targetX,
        y: this.groundY - item.h,
        targetY,
        w,
        h: item.h,
        shape: shapes[(i + Math.floor(Math.random() * shapes.length)) % shapes.length],
        vy: -(50 + Math.random() * 50),
        settled: false,
        burning: item.burning,
        flipX: Math.random() < 0.5,
      });
    }
  }

  trigger(bossX, groundY, facing) {
    this.groundY = groundY;
    const rawBase = bossX + facing * 28;
    const clampedBase = Math.max(this.minX + 14, Math.min(this.maxX - 14, rawBase));
    this.shield.baseGroundX = clampedBase;
    this.shield.facing = facing >= 0 ? 1 : -1;
    this.shield.state = 'extruding';
    this.shield.timer = 0;
    this.shield.growthT = 0.05;
    this.shield.headSparkAccum = 0;
    this.shield.ventFlameAccum = 0;
    this.shield.moundFlameAccum = 0;
    this.shield.dripAccum = 0;
    this.shield.smokeAccum = 0;
    this.shield.flashAlpha = 0.92;
    this.flameTongues.length = 0;
    this.lavaDrips.length = 0;

    this._buildSculpture();
    this._buildBaseMound(clampedBase);

    this.groundCracks.push({ x: clampedBase, w: 34, life: 0, maxLife: 1.5 });
    for (let i = 0; i < 12; i++) {
      const dir = (Math.random() - 0.35 * this.shield.facing) >= 0 ? 1 : -1;
      this.groundDebris.push({
        x: clampedBase + (Math.random() - 0.5) * 18,
        y: groundY - 2 - Math.random() * 3,
        vx: dir * (40 + Math.random() * 85),
        vy: -(110 + Math.random() * 130),
        w: 2 + Math.floor(Math.random() * 2),
        h: 2 + Math.floor(Math.random() * 2),
        life: 0,
        maxLife: 0.38 + Math.random() * 0.22,
        color: i % 2 === 0 ? ARENA_GROUND.mid : ARENA_GROUND.highlight,
      });
    }
    for (let i = 0; i < 20; i++) {
      const spread = (Math.random() - 0.5) * 1.4 + this.shield.facing * 0.22;
      const spd = 80 + Math.random() * 130;
      this.fireSparks.push({
        x: clampedBase + (Math.random() - 0.5) * 16,
        y: groundY - 2 - Math.random() * 4,
        vx: Math.sin(spread) * spd,
        vy: -Math.cos(spread * 0.6) * spd - 30,
        gravity: 190 + Math.random() * 90,
        drag: 0.96,
        w: 1 + Math.floor(Math.random() * 3),
        h: 1 + Math.floor(Math.random() * 3),
        shape: ['pixel', 'streak', 'ember', 'diamond'][Math.floor(Math.random() * 4)],
        life: 0,
        maxLife: 0.34 + Math.random() * 0.28,
        heat: 0.96,
        flickerPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  shatter() {
    if (this.shield.state !== 'extruding' && this.shield.state !== 'hold') return;
    this.shield.state = 'shatter';
    this.shield.timer = 0;
    this.shield.flashAlpha = 0.85;
    this.lavaDrips.length = 0;

    const baseGroundX = this.shield.baseGroundX;
    const facing = this.shield.facing;
    for (const blk of this.piledGroundPieces) {
      const dir = blk.x >= baseGroundX ? 1 : -1;
      this.groundDebris.push({
        x: blk.x,
        y: blk.y,
        vx: dir * (55 + Math.random() * 80),
        vy: -(80 + Math.random() * 90),
        w: blk.w,
        h: blk.h,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.18,
        color: blk.burning ? ARENA_GROUND.highlight : ARENA_GROUND.mid,
      });
    }
    this.piledGroundPieces.length = 0;

    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const pt = this._sampleArch(t, facing, baseGroundX, this.groundY, this.shield.archHeight);
      const sideDir = i % 3 === 0 ? -facing : facing;
      this.lavaChunks.push({
        x: pt.x + (Math.random() - 0.5) * 6,
        y: Math.min(this.groundY - 3, pt.y),
        vx: sideDir * (70 + Math.random() * 145),
        vy: -(50 + Math.random() * 130) * (0.45 + pt.rise * 0.75),
        gravity: 390 + Math.random() * 100,
        w: 3 + Math.floor(Math.random() * 4),
        h: 3 + Math.floor(Math.random() * 4),
        molten: i % 3 === 0 ? (0.75 + Math.random() * 0.25) : (0.15 + Math.random() * 0.35),
        life: 0,
        maxLife: 0.42 + Math.random() * 0.28,
        trailAccum: 0,
      });
    }

    for (let i = 0; i < 32; i++) {
      const pt = this._sampleArch(Math.random(), facing, baseGroundX, this.groundY, this.shield.archHeight);
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.35 + facing * 0.22;
      const spd = 45 + Math.random() * 140;
      this.fireSparks.push({
        x: pt.x + (Math.random() - 0.5) * 8,
        y: Math.min(this.groundY - 2, pt.y),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        gravity: 45 + Math.random() * 75,
        drag: 0.94,
        w: 1 + Math.floor(Math.random() * 3),
        h: 1 + Math.floor(Math.random() * 4),
        shape: ['pixel', 'streak', 'ember', 'diamond', 'cross'][Math.floor(Math.random() * 5)],
        life: 0,
        maxLife: 0.38 + Math.random() * 0.4,
        heat: 0.9,
        flickerPhase: Math.random() * Math.PI * 2,
      });
    }

    for (const vp of this.shield.fireVents) this._spawnFaultFlame(vp, true);
  }

  _spawnFaultFlame(ventT, escaped = false) {
    const pt = this._sampleArch(ventT, this.shield.facing, this.shield.baseGroundX, this.groundY, this.shield.archHeight);
    this.flameTongues.push({
      t: ventT,
      tSpeed: 1.05 + Math.random() * 0.65,
      maxTravelT: Math.min(1, ventT + 0.13 + Math.random() * 0.09),
      escaped,
      x: pt.x + (Math.random() - 0.5) * 3,
      y: pt.y,
      vx: pt.nx * (12 + Math.random() * 15) + (Math.random() - 0.5) * 12,
      vy: -(34 + Math.random() * 30),
      buoyancy: 65 + Math.random() * 40,
      radius: escaped ? (2.6 + Math.random() * 1.4) : (2.8 + Math.random() * 1.4),
      tallFactor: 2.0 + Math.random() * 0.75,
      life: 0,
      maxLife: escaped ? (0.20 + Math.random() * 0.14) : (0.26 + Math.random() * 0.14),
      waveFreq: 22 + Math.random() * 14,
      waveAmp: 1.4 + Math.random() * 1.5,
      phase: Math.random() * Math.PI * 2,
      normalOffset: (Math.random() - 0.5) * 2.8,
    });
  }

  _spawnSmallMoundFlame() {
    const burning = this.piledGroundPieces.filter((b) => b.burning);
    if (!burning.length) return;
    const blk = burning[Math.floor(Math.random() * burning.length)];
    this.flameTongues.push({
      t: 0, tSpeed: 0, maxTravelT: 0, escaped: true,
      x: blk.x + blk.w * 0.5,
      y: Math.min(this.groundY - 1, blk.y),
      vx: (Math.random() - 0.5) * 9,
      vy: -(16 + Math.random() * 14),
      buoyancy: 34 + Math.random() * 18,
      radius: 1.2 + Math.random() * 0.6,
      tallFactor: 1.45 + Math.random() * 0.4,
      life: 0,
      maxLife: 0.16 + Math.random() * 0.1,
      waveFreq: 26 + Math.random() * 12,
      waveAmp: 0.8 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
      normalOffset: 0,
    });
  }

  _spawnFaultDrip() {
    if (!this.shield.fireVents.length) return;
    const ventT = this.shield.fireVents[Math.floor(Math.random() * this.shield.fireVents.length)];
    const pt = this._sampleArch(ventT, this.shield.facing, this.shield.baseGroundX, this.groundY, this.shield.archHeight);
    const side = Math.random() < 0.72 ? 1 : -1;
    this.lavaDrips.push({
      t: ventT,
      x: pt.x + pt.nx * (side * 3),
      y: pt.y,
      vy: 12 + Math.random() * 12,
      len: 3 + Math.floor(Math.random() * 4),
      w: 2,
      side,
      life: 0,
      maxLife: 0.50 + Math.random() * 0.26,
    });
  }

  update(dt, timeSec) {
    if (!this.isActive()) return;
    const sh = this.shield;
    if (sh.flashAlpha > 0) sh.flashAlpha = Math.max(0, sh.flashAlpha - dt * 4.5);

    for (const blk of this.piledGroundPieces) {
      if (!blk.settled) {
        blk.vy += 460 * dt;
        blk.y += blk.vy * dt;
        if (blk.y >= blk.targetY) {
          blk.y = blk.targetY;
          blk.vy = -blk.vy * 0.22;
          if (Math.abs(blk.vy) < 14) { blk.vy = 0; blk.settled = true; }
        }
      }
    }

    if (sh.state !== 'idle') {
      sh.timer += dt;
      if (sh.state === 'extruding') {
        const p = Math.min(1, sh.timer / sh.extrudeDuration);
        sh.growthT = Math.min(1, Math.pow(p, 0.78));
        for (const node of sh.nodes) {
          if (node.t <= sh.growthT) node.solidified = Math.min(1, (sh.growthT - node.t) * 2.6);
        }
        sh.headSparkAccum += dt;
        while (sh.headSparkAccum >= 0.018) {
          sh.headSparkAccum -= 0.018;
          const pt = this._sampleArch(sh.growthT, sh.facing, sh.baseGroundX, this.groundY, sh.archHeight);
          this.fireSparks.push({
            x: pt.x + (Math.random() - 0.5) * 5,
            y: Math.min(this.groundY - 1, pt.y),
            vx: pt.tx * (35 + Math.random() * 50) + pt.nx * (Math.random() - 0.3) * 40,
            vy: pt.ty * (35 + Math.random() * 50) - 20,
            gravity: 150, drag: 0.94,
            w: 1 + Math.floor(Math.random() * 2), h: 1 + Math.floor(Math.random() * 3),
            shape: ['pixel', 'streak', 'ember'][Math.floor(Math.random() * 3)],
            life: 0, maxLife: 0.22 + Math.random() * 0.16, heat: 0.96, flickerPhase: Math.random() * Math.PI * 2,
          });
        }
        if (sh.timer >= sh.extrudeDuration) {
          sh.state = 'hold';
          sh.timer = 0;
          sh.growthT = 1;
          for (const node of sh.nodes) node.solidified = 1;
          for (const vp of sh.fireVents) this._spawnFaultFlame(vp, false);
        }
      } else if (sh.state === 'hold') {
        sh.ventFlameAccum += dt;
        while (sh.ventFlameAccum >= 0.036) {
          sh.ventFlameAccum -= 0.036;
          if (sh.fireVents.length) {
            const vp = sh.fireVents[Math.floor(Math.random() * sh.fireVents.length)];
            this._spawnFaultFlame(vp, false);
          }
        }
        sh.moundFlameAccum += dt;
        while (sh.moundFlameAccum >= 0.06) {
          sh.moundFlameAccum -= 0.06;
          this._spawnSmallMoundFlame();
        }
        sh.dripAccum += dt;
        while (sh.dripAccum >= 0.12) {
          sh.dripAccum -= 0.12;
          this._spawnFaultDrip();
        }
        sh.smokeAccum += dt;
        while (sh.smokeAccum >= 0.08) {
          sh.smokeAccum -= 0.08;
          if (sh.fireVents.length) {
            const vp = sh.fireVents[Math.floor(Math.random() * sh.fireVents.length)];
            const pt = this._sampleArch(vp, sh.facing, sh.baseGroundX, this.groundY, sh.archHeight);
            this.smokePuffs.push({
              x: pt.x + (Math.random() - 0.5) * 5,
              y: pt.y - 4,
              vx: sh.facing * (4 + Math.random() * 8) + (Math.random() - 0.5) * 6,
              vy: -(14 + Math.random() * 14),
              size: 3 + Math.random() * 4,
              alpha: 0.13,
              life: 0,
              maxLife: 0.58 + Math.random() * 0.25,
            });
          }
        }
      } else if (sh.state === 'shatter') {
        if (sh.timer >= sh.shatterDuration) {
          sh.state = 'idle';
          sh.timer = 0;
        }
      }
    }

    for (let i = this.lavaDrips.length - 1; i >= 0; i--) {
      const d = this.lavaDrips[i];
      d.life += dt;
      if (d.life >= d.maxLife || sh.state !== 'hold') { this.lavaDrips.splice(i, 1); continue; }
      d.t = Math.max(0.03, d.t - dt * 0.24);
      const pt = this._sampleArch(d.t, sh.facing, sh.baseGroundX, this.groundY, sh.archHeight);
      d.x = pt.x + pt.nx * (d.side * 3);
      d.y = Math.min(this.groundY - 1, pt.y + d.vy * dt * 0.35);
    }

    for (let i = this.flameTongues.length - 1; i >= 0; i--) {
      const f = this.flameTongues[i];
      f.life += dt;
      if (f.life >= f.maxLife) { this.flameTongues.splice(i, 1); continue; }
      if (!f.escaped && sh.state === 'hold') {
        f.t += f.tSpeed * dt;
        if (f.t >= f.maxTravelT) {
          const pt = this._sampleArch(f.t, sh.facing, sh.baseGroundX, this.groundY, sh.archHeight);
          f.escaped = true;
          f.x = pt.x + pt.nx * f.normalOffset;
          f.y = pt.y;
          f.vx = pt.nx * (12 + Math.random() * 15) + (Math.random() - 0.5) * 12;
          f.vy = -(32 + Math.random() * 26);
          f.life = 0;
          f.maxLife = 0.20 + Math.random() * 0.14;
        } else {
          const pt = this._sampleArch(f.t, sh.facing, sh.baseGroundX, this.groundY, sh.archHeight);
          const tremor = Math.sin(timeSec * f.waveFreq + f.phase + f.t * 9) * f.waveAmp;
          f.x = pt.x + pt.nx * (f.normalOffset + tremor);
          f.y = Math.min(this.groundY - 1, pt.y + pt.ny * (f.normalOffset + tremor * 0.5));
        }
      } else {
        f.escaped = true;
        f.vy -= f.buoyancy * dt;
        f.vx *= 0.93;
        f.x += (f.vx + Math.sin(timeSec * f.waveFreq * 1.3 + f.phase) * 22) * dt;
        f.y += f.vy * dt;
      }
    }

    for (let i = this.lavaChunks.length - 1; i >= 0; i--) {
      const c = this.lavaChunks[i];
      c.life += dt;
      if (c.life >= c.maxLife) { this.lavaChunks.splice(i, 1); continue; }
      c.vy += c.gravity * dt;
      c.x = Math.max(this.minX, Math.min(this.maxX, c.x + c.vx * dt));
      c.y += c.vy * dt;
      c.molten = Math.max(0.10, c.molten - dt * 1.1);
      if (c.y >= this.groundY - c.h) {
        c.y = this.groundY - c.h;
        c.vy = -Math.abs(c.vy) * 0.34;
        c.vx *= 0.68;
      }
    }

    for (let i = this.groundDebris.length - 1; i >= 0; i--) {
      const g = this.groundDebris[i];
      g.life += dt;
      if (g.life >= g.maxLife) { this.groundDebris.splice(i, 1); continue; }
      g.vy += 440 * dt;
      g.x = Math.max(this.minX, Math.min(this.maxX, g.x + g.vx * dt));
      g.y += g.vy * dt;
      if (g.y >= this.groundY - g.h) {
        g.y = this.groundY - g.h;
        g.vy = -Math.abs(g.vy) * 0.28;
        g.vx *= 0.65;
      }
    }

    for (let i = this.fireSparks.length - 1; i >= 0; i--) {
      const s = this.fireSparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) { this.fireSparks.splice(i, 1); continue; }
      s.vx *= s.drag;
      s.vy = s.vy * s.drag + s.gravity * dt;
      s.x += (s.vx + Math.sin(timeSec * 22 + s.flickerPhase) * 12) * dt;
      s.y += s.vy * dt;
      if (s.y >= this.groundY - 1) { s.y = this.groundY - 1; s.vy = -Math.abs(s.vy) * 0.3; }
    }

    for (let i = this.groundCracks.length - 1; i >= 0; i--) {
      this.groundCracks[i].life += dt;
      if (this.groundCracks[i].life >= this.groundCracks[i].maxLife) this.groundCracks.splice(i, 1);
    }

    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const sm = this.smokePuffs[i];
      sm.life += dt;
      if (sm.life >= sm.maxLife) { this.smokePuffs.splice(i, 1); continue; }
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.size += 3.5 * dt;
    }

    // Tetos de segurança para impedir acúmulo de partículas vulcânicas em aparelhos fracos
    if (this.flameTongues.length > 28) this.flameTongues.splice(0, this.flameTongues.length - 28);
    if (this.fireSparks.length > 36) this.fireSparks.splice(0, this.fireSparks.length - 36);
    if (this.smokePuffs.length > 20) this.smokePuffs.splice(0, this.smokePuffs.length - 20);
    if (this.lavaDrips.length > 20) this.lavaDrips.splice(0, this.lavaDrips.length - 20);
    if (this.groundDebris.length > 26) this.groundDebris.splice(0, this.groundDebris.length - 26);
    if (this.piledGroundPieces.length > 22) this.piledGroundPieces.splice(0, this.piledGroundPieces.length - 22);
  }

  _drawPiece(c, piece, px, py) {
    const g = ARENA_GROUND;
    const w = piece.w;
    const h = piece.h;
    c.fillStyle = g.shadow;
    c.fillRect(px - 1, py, w + 2, h);
    if (piece.shape === 'wedgeLeft') {
      for (let col = 0; col < w; col++) {
        const ch = Math.max(1, Math.round(h * (1 - col / w)));
        c.fillStyle = col === 0 ? g.highlight : g.mid;
        c.fillRect(px + col, py + (h - ch), 1, ch);
      }
    } else if (piece.shape === 'wedgeRight') {
      for (let col = 0; col < w; col++) {
        const ch = Math.max(1, Math.round(h * ((col + 1) / w)));
        c.fillStyle = col === w - 1 ? g.highlight : g.mid;
        c.fillRect(px + col, py + (h - ch), 1, ch);
      }
    } else if (piece.shape === 'stepL') {
      const lw = Math.max(1, Math.floor(w * 0.55));
      c.fillStyle = g.mid;
      c.fillRect(px, py, lw, h);
      c.fillRect(px + lw, py + 1, Math.max(1, w - lw), Math.max(1, h - 1));
      c.fillStyle = g.highlight;
      c.fillRect(px, py, lw, 1);
    } else {
      c.fillStyle = g.grainB;
      c.fillRect(px, py + 1, w, Math.max(1, h - 1));
      c.fillStyle = g.highlight;
      c.fillRect(px + (piece.flipX ? 1 : 0), py, Math.max(1, w - 1), 1);
    }
    if (piece.burning) {
      c.fillStyle = '#ff7b00';
      c.fillRect(px + Math.floor(w * 0.5), py, 1, 1);
    }
  }

  render(ctx, timeSec) {
    if (!this.isActive()) return;
    const W = this.w;
    const H = this.h;
    const GY = this.groundY;
    const sh = this.shield;

    // 1. Smoke
    const smCtx = this.smokeCtx;
    smCtx.clearRect(0, 0, W, H);
    smCtx.imageSmoothingEnabled = false;
    for (const sm of this.smokePuffs) {
      const a = sm.alpha * (1 - sm.life / sm.maxLife);
      if (a <= 0.005) continue;
      const sz = Math.max(2, Math.round(sm.size));
      smCtx.fillStyle = `rgba(180,190,210,${a.toFixed(3)})`;
      smCtx.fillRect(Math.round(sm.x - sz * 0.5), Math.min(GY - sz, Math.round(sm.y - sz * 0.5)), sz, sz);
    }

    // 2. Volcanic Sculpture + Debris
    const sc = this.scCtx;
    sc.clearRect(0, 0, W, H);
    sc.imageSmoothingEnabled = false;

    for (const cr of this.groundCracks) {
      const fade = 1 - cr.life / cr.maxLife;
      if (fade <= 0.05) continue;
      const hw = Math.round(cr.w * 0.5);
      const cx = Math.round(cr.x);
      sc.fillStyle = fade > 0.5 ? '#ff6b00' : '#7f1d1d';
      sc.fillRect(cx - hw, GY - 2, hw * 2, 2);
      if (fade > 0.35) {
        sc.fillStyle = '#fde047';
        sc.fillRect(cx - Math.round(hw * 0.5), GY - 2, hw, 1);
      }
    }

    if (sh.state === 'extruding' || sh.state === 'hold') {
      const magmaPulse = 0.5 + 0.5 * Math.sin(timeSec * 14);
      const outDir = sh.facing;
      for (let i = 0; i < sh.nodes.length; i++) {
        const node = sh.nodes[i];
        if (node.t > sh.growthT) break;
        const pt = this._sampleArch(node.t, outDir, sh.baseGroundX, GY, sh.archHeight);
        const isLiquidTip = sh.state === 'extruding' && (sh.growthT - node.t) < 0.16;
        const px = Math.round(pt.x + node.lateralShift);
        const py = Math.round(pt.y);
        if (py >= GY || py < 0 || px < this.minX || px > this.maxX) continue;

        const thick = node.thickness;
        const leftX = px - Math.floor(thick * 0.5);
        const segH = 3;
        const drawY = Math.min(GY - segH, py - 1);

        if (isLiquidTip) {
          sc.fillStyle = '#991b1b';
          sc.fillRect(leftX - 1, drawY, thick + 2, segH);
          sc.fillStyle = '#ff6a00';
          sc.fillRect(leftX, drawY, thick, segH);
          if (thick >= 4) {
            sc.fillStyle = '#ffe642';
            sc.fillRect(leftX + 1, drawY, Math.max(1, thick - 2), segH);
          }
          continue;
        }

        if (node.faultFactor > 0.32) {
          sc.fillStyle = '#140c0e';
          sc.fillRect(leftX - 1, drawY, 2, segH);
          sc.fillRect(leftX + thick - 1, drawY, 2, segH);
          sc.fillStyle = '#4a2e30';
          sc.fillRect(leftX, drawY, 1, segH);
          sc.fillRect(leftX + thick - 1, drawY, 1, segH);
          const gapW = Math.max(1, thick - 2);
          sc.fillStyle = magmaPulse > 0.5 ? '#ff7b00' : '#dc2600';
          sc.fillRect(leftX + 1, drawY, gapW, segH);
          if (magmaPulse > 0.65 && gapW >= 2) {
            sc.fillStyle = '#ffe642';
            sc.fillRect(leftX + 1, drawY, 1, 1);
          }
          continue;
        }

        sc.fillStyle = '#120a0b';
        sc.fillRect(leftX - 1, drawY, thick + 2, segH);
        const outSpikeX = outDir === 1 ? leftX + thick : leftX - node.spikeOut;
        const inSpikeX = outDir === 1 ? leftX - node.spikeIn : leftX + thick;
        if (node.spikeOut > 0) {
          sc.fillStyle = '#120a0b';
          sc.fillRect(outSpikeX - (outDir === 1 ? 0 : 1), drawY, node.spikeOut + 1, 2);
          sc.fillStyle = '#5c3c3e';
          sc.fillRect(outSpikeX, drawY, node.spikeOut, 1);
        }
        if (node.spikeIn > 0) {
          sc.fillStyle = '#120a0b';
          sc.fillRect(inSpikeX - (outDir === 1 ? 1 : 0), drawY, node.spikeIn + 1, 2);
          sc.fillStyle = '#261719';
          sc.fillRect(inSpikeX, drawY, node.spikeIn, 1);
        }

        sc.fillStyle = '#301f21';
        sc.fillRect(leftX, drawY, thick, segH);
        sc.fillStyle = '#5c3c3e';
        sc.fillRect(outDir === 1 ? leftX + thick - 2 : leftX, drawY, Math.min(2, thick), segH);
        sc.fillStyle = '#1e1214';
        sc.fillRect(outDir === 1 ? leftX : leftX + thick - 2, drawY, Math.min(2, thick), segH);

        if (node.faultFactor > 0.02) {
          const crackX = leftX + Math.max(1, Math.floor(thick * 0.5));
          sc.fillStyle = '#ff6a00';
          sc.fillRect(crackX, drawY, 1, segH);
          if (magmaPulse > 0.45) {
            sc.fillStyle = '#ffe642';
            sc.fillRect(crackX, drawY, 1, 1);
          }
        }
      }
      if (sh.flashAlpha > 0.08) {
        sc.fillStyle = sh.flashAlpha > 0.45 ? '#fffbe8' : '#ff9e0d';
        sc.fillRect(Math.round(sh.baseGroundX) - 10, GY - 4, 20, 4);
      }
    }

    for (const piece of this.piledGroundPieces) {
      this._drawPiece(sc, piece, Math.round(piece.x), Math.min(GY - piece.h, Math.max(0, Math.round(piece.y))));
    }
    for (const d of this.lavaDrips) {
      const dx = Math.round(d.x);
      const dy = Math.min(GY - d.len, Math.max(0, Math.round(d.y)));
      sc.fillStyle = '#240c0b';
      sc.fillRect(dx - 1, dy, d.w + 2, d.len + 1);
      sc.fillStyle = '#e12d00';
      sc.fillRect(dx, dy, d.w, d.len);
      sc.fillStyle = '#ff8800';
      sc.fillRect(dx, dy + Math.max(0, d.len - 2), 1, 2);
    }
    for (const c of this.lavaChunks) {
      const cx = Math.round(c.x - c.w * 0.5);
      const cy = Math.min(GY - c.h, Math.max(0, Math.round(c.y - c.h * 0.5)));
      sc.fillStyle = '#120a0b';
      sc.fillRect(cx - 1, cy - 1, c.w + 2, c.h + 2);
      sc.fillStyle = '#362224';
      sc.fillRect(cx, cy, c.w, c.h);
      sc.fillStyle = '#5c3c3e';
      sc.fillRect(cx, cy, c.w, 1);
      if (c.molten > 0.35) {
        sc.fillStyle = c.molten > 0.68 ? '#ff8800' : '#dc2600';
        sc.fillRect(cx + 1, cy + 1, Math.max(1, c.w - 2), Math.max(1, c.h - 2));
      }
    }
    for (const g of this.groundDebris) {
      sc.fillStyle = g.color;
      sc.fillRect(Math.round(g.x), Math.min(GY - g.h, Math.max(0, Math.round(g.y))), g.w, g.h);
    }
    sc.clearRect(0, GY, W, H - GY);

    // 3. Quantized 16-bit Fire & Sparks (scoped to bounding box around arch for high FPS!)
    const hc = this.heatCtx;
    hc.clearRect(0, 0, W, H);
    hc.imageSmoothingEnabled = false;
    let hasHeat = false;

    for (const f of this.flameTongues) {
      const prog = f.life / f.maxLife;
      const fade = f.escaped ? (1 - Math.pow(prog, 1.3)) : Math.sin(Math.min(1, prog * 1.15) * Math.PI * 0.85);
      if (fade <= 0.06) continue;
      hasHeat = true;
      const r = Math.max(1.1, f.radius * (f.escaped ? (1 - prog * 0.55) : (0.85 + 0.25 * Math.sin(prog * Math.PI))));
      const fx = Math.round(f.x);
      const fy = Math.min(GY - 1, Math.round(f.y));
      const outerH = Math.max(2, Math.round(r * f.tallFactor));
      const outerW = Math.max(1, Math.round(r * 1.45));
      hc.fillStyle = `rgba(255,255,255,${(0.45 * fade).toFixed(3)})`;
      hc.fillRect(Math.round(fx - outerW * 0.5), Math.max(0, fy - outerH + 1), outerW, outerH);
      const midH = Math.max(1, Math.round(outerH * 0.65));
      const midW = Math.max(1, Math.round(r));
      hc.fillStyle = `rgba(255,255,255,${(0.74 * fade).toFixed(3)})`;
      hc.fillRect(Math.round(fx - midW * 0.5), Math.max(0, fy - midH + 1), midW, midH);
      if (fade > 0.45 && r >= 2) {
        hc.fillStyle = `rgba(255,255,255,${(0.94 * fade).toFixed(3)})`;
        hc.fillRect(fx, Math.max(0, fy - Math.max(1, Math.round(midH * 0.55))), 1, Math.max(1, Math.round(midH * 0.55)));
      }
    }

    for (const s of this.fireSparks) {
      const prog = s.life / s.maxLife;
      const fade = (1 - Math.pow(prog, 1.4)) * (0.78 + 0.22 * Math.sin(timeSec * 52 + s.flickerPhase));
      if (fade <= 0.08) continue;
      hasHeat = true;
      const sx = Math.round(s.x);
      const sy = Math.min(GY - 1, Math.max(0, Math.round(s.y)));
      hc.fillStyle = `rgba(255,255,255,${Math.min(1, s.heat * fade).toFixed(3)})`;
      if (s.shape === 'streak') {
        const len = Math.max(1, Math.round((s.h + 1) * (1 - prog * 0.5)));
        hc.fillRect(sx, Math.max(0, sy - len + 1), 1, len);
      } else if (s.shape === 'diamond' && fade > 0.35) {
        hc.fillRect(sx, Math.max(0, sy - 1), 1, 1);
        hc.fillRect(sx - 1, sy, 3, 1);
        hc.fillRect(sx, Math.min(GY - 1, sy + 1), 1, 1);
      } else {
        hc.fillRect(sx, sy, Math.max(1, s.w), Math.max(1, s.h));
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.minX, 0, Math.max(0, this.maxX - this.minX), GY);
    ctx.clip();
    ctx.drawImage(this.smokeCanvas, 0, 0);
    ctx.drawImage(this.scCanvas, 0, 0);

    if (hasHeat) {
      hc.clearRect(0, GY, W, H - GY);
      const img = hc.getImageData(this.minX, 0, Math.max(1, this.maxX - this.minX), GY);
      const out = this.fireCtx.createImageData(img.width, img.height);
      const src = img.data;
      const dst = out.data;
      for (let i = 0; i < src.length; i += 4) {
        const col = quantizeFire(src[i + 3] / 255);
        if (col) {
          dst[i] = col[0]; dst[i + 1] = col[1]; dst[i + 2] = col[2]; dst[i + 3] = 255;
        }
      }
      this.fireCtx.clearRect(0, 0, W, H);
      this.fireCtx.putImageData(out, this.minX, 0);
      ctx.drawImage(this.fireCanvas, 0, 0);
    }
    ctx.restore();
  }
}
