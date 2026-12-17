/**
 * FlameTowerVFX — Torres de fogo 16-bit subindo do chão (Estágio 2) com queimadura orgânica,
 * partículas traseiras variadas, fumaça, explosões de calor e impacto frontal 10 quadros em colisões.
 * Extraído de Flame_tower.html.
 */

import { FIRE_IMPACT_FRAME_COUNT, getFireImpactFrame } from './FireImpactCache.js';

const TOWER_HARD_BANDS = [
  { min: 0.20, color: [242, 20, 0] },
  { min: 0.46, color: [255, 214, 10] },
  { min: 0.72, color: [255, 250, 155] },
  { min: 0.88, color: [255, 255, 255] },
];

export const FLAME_TOWER_BASE_W = 12;
export const FLAME_TOWER_HEIGHT = 44;

function quantizeHeat(val) {
  let chosen = null;
  for (let i = 0; i < TOWER_HARD_BANDS.length; i++) {
    if (val >= TOWER_HARD_BANDS[i].min) chosen = TOWER_HARD_BANDS[i].color;
    else break;
  }
  return chosen;
}

function hash1D(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export class FlameTowerVFX {
  constructor({ width = 512, height = 288, groundY = 268, minX = 0, maxX = 512 } = {}) {
    this.W = width;
    this.H = height;
    this.GROUND_Y = groundY;
    this.minX = minX;
    this.maxX = maxX;

    this.heatCanvas = document.createElement('canvas');
    this.fireCanvas = document.createElement('canvas');
    this.smokeCanvas = document.createElement('canvas');

    this.heatCtx = this.heatCanvas.getContext('2d', { willReadFrequently: true });
    this.fireCtx = this.fireCanvas.getContext('2d');
    this.smokeCtx = this.smokeCanvas.getContext('2d');
    this.outData = null;

    this.resize(width, height, groundY, minX, maxX);
    this.reset();
  }

  resize(width, height, groundY, minX = 0, maxX = width) {
    this.GROUND_Y = groundY;
    this.minX = minX;
    this.maxX = maxX;
    if (this.W === width && this.H === height && this.outData) return;
    this.W = width;
    this.H = height;
    this.heatCanvas.width = width;
    this.heatCanvas.height = height;
    this.fireCanvas.width = width;
    this.fireCanvas.height = height;
    this.smokeCanvas.width = width;
    this.smokeCanvas.height = height;
    this.outData = this.fireCtx.createImageData(width, height);
  }

  reset() {
    this.towerMeta = new Map();
    this.groundBurns = [];
    this.groundSparks = [];
    this.groundEndEmbers = [];
    this.rearGroundParticles = [];
    this.smokeParticles = [];
    this.explosions = [];
    this.frontImpactBursts = [];
    this.smokeSpawnAccum = 0;
  }

  isIdle(fires = []) {
    return (
      fires.length === 0 &&
      this.groundBurns.length === 0 &&
      this.groundSparks.length === 0 &&
      this.groundEndEmbers.length === 0 &&
      this.rearGroundParticles.length === 0 &&
      this.smokeParticles.length === 0 &&
      this.explosions.length === 0 &&
      this.frontImpactBursts.length === 0
    );
  }

  addGroundBurn(hitX, dirX) {
    const clampedX = Math.max(this.minX + 4, Math.min(this.maxX - 4, hitX));
    const spreadSign = Math.abs(dirX) > 0.05 ? Math.sign(dirX) : (Math.random() < 0.5 ? -1 : 1);

    for (let i = 0; i < this.groundBurns.length; i++) {
      const b = this.groundBurns[i];
      if (Math.abs(b.impactX - clampedX) < 12) {
        b.impactPulse = 1.0;
        b.timer = Math.min(b.timer, 0.08);
        return;
      }
    }

    if (this.groundBurns.length >= 8) this.groundBurns.shift();
    this.groundBurns.push({
      impactX: clampedX,
      biasDir: spreadSign,
      shockRadius: 6,
      maxShockRadius: 34 + Math.random() * 12,
      impactPulse: 1.0,
      baseHeight: 5.5 + Math.random() * 2.0,
      timer: 0,
      maxDuration: 0.45,
      seed: Math.random() * 100,
      endParticlesSpawned: false,
    });

    if (this.groundSparks.length >= 24) return;
    const count = Math.random() < 0.6 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const dirSign = i === 0 ? spreadSign : -spreadSign;
      const sz = 1 + Math.floor(Math.random() * 2);
      this.groundSparks.push({
        x: clampedX + (Math.random() - 0.5) * 10,
        y: this.GROUND_Y - 2 - Math.random() * 2,
        vx: dirSign * (45 + Math.random() * 70),
        vy: -(24 + Math.random() * 34),
        size: sz,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.12,
      });
    }
  }

  spawnShockwaveEndParticles(leftTipX, rightTipX, biasDir) {
    const count = Math.random() < 0.5 ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const goRight = i === 0 ? true : i === 1 ? false : biasDir >= 0;
      const dirSign = goRight ? 1 : -1;
      const startX = Math.max(this.minX + 2, Math.min(this.maxX - 2, goRight ? rightTipX : leftTipX));
      this.groundEndEmbers.push({
        x: startX + (Math.random() - 0.5) * 3,
        y: this.GROUND_Y - 1,
        vx: dirSign * (32 + Math.random() * 36),
        w: 2 + Math.floor(Math.random() * 2),
        h: 2 + Math.floor(Math.random() * 2),
        life: 0,
        maxLife: 0.18 + Math.random() * 0.10,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  spawnRearGroundParticle(towerX, towerDir) {
    if (this.rearGroundParticles.length > 36) return;
    const shapes = ['pixel', 'bar', 'shard', 'diamond'];
    const shape = shapes[Math.floor(Math.random() * shapes.length)];
    const behindDir = -towerDir;
    const offsetBehind = 6 + Math.random() * 24;
    const startX = towerX + behindDir * offsetBehind;
    const startY = this.GROUND_Y - 5 - Math.random() * 6;

    this.rearGroundParticles.push({
      x: startX,
      y: startY,
      vx: behindDir * (12 + Math.random() * 24) + (Math.random() - 0.5) * 10,
      vy: -(16 + Math.random() * 22),
      shape,
      w: 1 + Math.floor(Math.random() * 2),
      h: 1 + Math.floor(Math.random() * 3),
      life: 0,
      maxLife: 0.16 + Math.random() * 0.12,
      heat: 0.52 + Math.random() * 0.22,
    });
  }

  spawnSmoke(x, y) {
    this.smokeParticles.push({
      x: x + (Math.random() - 0.5) * 14,
      y: Math.min(this.GROUND_Y - 6, y + (Math.random() - 0.5) * 12),
      vx: (Math.random() - 0.5) * 14,
      vy: -10 - Math.random() * 14,
      size: 5 + Math.random() * 5,
      baseAlpha: 0.08 + Math.random() * 0.05,
      alpha: 0.09,
      age: 0,
      maxAge: 1.15,
      driftPhase: Math.random() * Math.PI * 2,
    });
  }

  spawnFrontImpactBurst(x, y, dir = 0, scale = 0.95, frameDuration = 0.028) {
    const clampedX = Math.max(this.minX + 6, Math.min(this.maxX - 6, x + dir * 3));
    const clampedY = Math.min(this.GROUND_Y - 11, Math.max(12, y - 10));
    this.frontImpactBursts.push({
      x: clampedX,
      y: clampedY,
      dir,
      scale,
      age: 0,
      frameDuration,
      totalFrames: FIRE_IMPACT_FRAME_COUNT,
    });
  }

  onTwinSpawn(impactX) {
    this.addGroundBurn(impactX, 0);
  }

  spawnTowerExplosion(x, y, normalDir, hitPlayer = false) {
    const clampedX = Math.max(this.minX + 4, Math.min(this.maxX - 4, x));
    this.explosions.push({
      x: clampedX,
      y: Math.min(this.GROUND_Y - 1, y),
      age: 0,
      maxAge: 0.28,
    });

    this.spawnFrontImpactBurst(clampedX, y, normalDir, hitPlayer ? 1.05 : 0.95, 0.028);
    this.addGroundBurn(clampedX, normalDir);

    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.2 + normalDir * 0.25;
      const spd = 45 + Math.random() * 85;
      this.groundSparks.push({
        x: clampedX,
        y: Math.min(this.GROUND_Y - 2, y - 4 - Math.random() * 14),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        size: 1 + Math.floor(Math.random() * 2),
        life: 0,
        maxLife: 0.20 + Math.random() * 0.14,
      });
    }

    for (let sm = 0; sm < 6; sm++) {
      this.spawnSmoke(clampedX, y - 12);
    }
  }

  getTowerMeta(fireObj) {
    let meta = this.towerMeta.get(fireObj);
    if (!meta) {
      meta = {
        age: 0,
        riseDuration: 0.14,
        width: FLAME_TOWER_BASE_W,
        height: FLAME_TOWER_HEIGHT,
        rearAccum: 0,
        burnAccum: 0,
        phase: Math.random() * Math.PI * 2,
      };
      this.towerMeta.set(fireObj, meta);
    }
    return meta;
  }

  update(dt, fires = []) {
    // Limpa metadados de torres removidas
    if (this.towerMeta.size > 0) {
      const alive = new Set(fires);
      for (const key of this.towerMeta.keys()) {
        if (!alive.has(key)) this.towerMeta.delete(key);
      }
    }

    if (this.isIdle(fires)) return;

    let hasActiveFire = false;

    for (const f of fires) {
      const meta = this.getTowerMeta(f);
      meta.age += dt;
      hasActiveFire = true;

      meta.rearAccum += dt;
      while (meta.rearAccum >= 0.035) {
        meta.rearAccum -= 0.035;
        this.spawnRearGroundParticle(f.x, f.d);
      }

      meta.burnAccum += dt;
      while (meta.burnAccum >= 0.045) {
        meta.burnAccum -= 0.045;
        this.addGroundBurn(f.x, f.d);
      }
    }

    for (let i = this.frontImpactBursts.length - 1; i >= 0; i--) {
      const imp = this.frontImpactBursts[i];
      imp.age += dt;
      if (imp.age >= imp.frameDuration * imp.totalFrames) {
        this.frontImpactBursts.splice(i, 1);
      }
    }

    for (let i = this.rearGroundParticles.length - 1; i >= 0; i--) {
      const p = this.rearGroundParticles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.rearGroundParticles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 40 * dt;
      if (p.y >= this.GROUND_Y - 1) p.y = this.GROUND_Y - 1;
      hasActiveFire = true;
    }

    for (let i = this.groundBurns.length - 1; i >= 0; i--) {
      const b = this.groundBurns[i];
      b.timer += dt;
      if (b.timer >= b.maxDuration) {
        this.groundBurns.splice(i, 1);
        continue;
      }
      hasActiveFire = true;
      const prog = b.timer / b.maxDuration;
      const expandSpeed = 165 * (1 - prog * 0.65);
      b.shockRadius = Math.min(b.maxShockRadius, b.shockRadius + expandSpeed * dt);
      b.impactPulse = Math.max(0, b.impactPulse - 4.0 * dt);

      if (!b.endParticlesSpawned && prog >= 0.72) {
        b.endParticlesSpawned = true;
        const leftSpan = b.shockRadius * (b.biasDir < 0 ? 1.18 : 0.85);
        const rightSpan = b.shockRadius * (b.biasDir > 0 ? 1.18 : 0.85);
        this.spawnShockwaveEndParticles(b.impactX - leftSpan, b.impactX + rightSpan, b.biasDir);
      }
    }

    for (let i = this.groundEndEmbers.length - 1; i >= 0; i--) {
      const em = this.groundEndEmbers[i];
      em.life += dt;
      if (em.life >= em.maxLife) {
        this.groundEndEmbers.splice(i, 1);
        continue;
      }
      em.x = Math.max(this.minX, Math.min(this.maxX, em.x + em.vx * dt));
      em.vx *= 0.92;
    }

    for (let i = this.groundSparks.length - 1; i >= 0; i--) {
      const sp = this.groundSparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.groundSparks.splice(i, 1);
        continue;
      }
      sp.vy += 170 * dt;
      sp.x = Math.max(this.minX, Math.min(this.maxX, sp.x + sp.vx * dt));
      sp.y += sp.vy * dt;
      if (sp.y >= this.GROUND_Y - 1) {
        sp.y = this.GROUND_Y - 1;
        sp.vy = -Math.abs(sp.vy) * 0.25;
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].age += dt;
      if (this.explosions[i].age >= this.explosions[i].maxAge) {
        this.explosions.splice(i, 1);
      }
    }

    if (hasActiveFire) {
      this.smokeSpawnAccum += dt;
      while (this.smokeSpawnAccum >= 0.025) {
        this.smokeSpawnAccum -= 0.025;
        if (fires.length > 0) {
          const src = fires[Math.floor(Math.random() * fires.length)];
          this.spawnSmoke(src.x, this.GROUND_Y - 16);
        } else if (this.groundBurns.length > 0) {
          const b = this.groundBurns[Math.floor(Math.random() * this.groundBurns.length)];
          this.spawnSmoke(b.impactX + (Math.random() - 0.5) * b.shockRadius, this.GROUND_Y - 8);
        }
      }
    } else {
      this.smokeSpawnAccum = 0;
    }

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const s = this.smokeParticles[i];
      s.age += dt;
      s.driftPhase += 2.2 * dt;
      s.x += (s.vx + Math.sin(s.driftPhase) * 3.5) * dt;
      s.y += s.vy * dt;
      s.size += 5.5 * dt;

      const lifeRatio = Math.min(1, s.age / s.maxAge);
      const fadeIn = Math.min(1, s.age / 0.12);
      s.alpha = s.baseAlpha * fadeIn * (1 - lifeRatio);
      if (s.age >= s.maxAge || s.alpha <= 0.002) this.smokeParticles.splice(i, 1);
    }
  }

  drawSmallRandomParticle(p, alpha) {
    const px = Math.round(p.x);
    const py = Math.min(this.GROUND_Y - 1, Math.max(0, Math.round(p.y)));
    this.heatCtx.fillStyle = `rgba(255,255,255,${Math.min(1, alpha).toFixed(3)})`;

    if (p.shape === 'bar') {
      this.heatCtx.fillRect(px, py, p.w + 1, 1);
    } else if (p.shape === 'shard') {
      this.heatCtx.fillRect(px, py, 1, p.h);
      if (p.w > 1) {
        this.heatCtx.fillRect(px + (p.vx >= 0 ? 1 : -1), Math.max(0, py - 1), 1, 1);
      }
    } else if (p.shape === 'diamond') {
      this.heatCtx.fillRect(px, Math.max(0, py - 1), 1, 1);
      this.heatCtx.fillRect(px - 1, py, 3, 1);
      this.heatCtx.fillRect(px, Math.min(this.GROUND_Y - 1, py + 1), 1, 1);
    } else {
      this.heatCtx.fillRect(px, py, p.w, p.h);
    }
  }

  renderUpwardStage2Tower(fireObj, meta, timeSec) {
    const stageProgress = Math.min(1, meta.age / meta.riseDuration);
    const reachFactor = stageProgress < 0.30 ? stageProgress / 0.30 : 1;

    const fastJitter = 0.80 + 0.20 * Math.abs(Math.sin(timeSec * 105 + meta.phase)) * (0.7 + 0.3 * Math.cos(timeSec * 163));
    const maxBeamLen = meta.height * reachFactor * fastJitter;

    const baseAngle = -Math.PI * 0.5;
    const perpX = -Math.sin(baseAngle);
    const perpY = Math.cos(baseAngle);

    const centerX = Math.round(fireObj.x);
    const baseY = Math.min(this.GROUND_Y - 1, Math.round(this.GROUND_Y));
    const sideShift = 3;
    const innerPairGap = 3;

    const nozzles = [
      { x: centerX - sideShift - innerPairGap * 0.5, y: baseY, side: -1 },
      { x: centerX + sideShift + innerPairGap * 0.5, y: baseY, side: 1 },
    ];

    const step = 3;
    const steps = Math.max(2, Math.floor(maxBeamLen / step));

    for (const n of nozzles) {
      const beamAngle = baseAngle + fireObj.d * 0.03;
      const dirX = Math.cos(beamAngle);
      const dirY = Math.sin(beamAngle);

      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const dist = frac * maxBeamLen;

        const upwardFlow = s * 1.15 - timeSec * 58 + meta.phase + (n.side < 0 ? 0 : 1.7);
        const waveA = 0.5 + 0.5 * Math.sin(upwardFlow);
        const waveB = 0.5 + 0.5 * Math.cos(upwardFlow * 1.65 - frac * 4.5);
        const lick = hash1D(s * 7.3 + Math.floor(timeSec * 42) * 3.1 + n.side * 19 + meta.phase);

        const topMerge = Math.pow(frac, 1.45);
        const topCap = frac > 0.78 ? Math.pow((frac - 0.78) / 0.22, 1.25) : 0;

        const flutter = Math.sin(timeSec * 85 + s * 0.85 + n.side * 2) * (1.1 + frac * 1.3) * (1 - topCap * 0.65);
        const inwardSign = -n.side;
        const innerGrowth = frac * 3.2 * (1 - topCap * 0.5);

        const startOffsetFromCenter = n.x - centerX;
        const mergedOffset = startOffsetFromCenter * (1 - topMerge);

        const px = Math.round(
          centerX + mergedOffset + dirX * dist + perpX * (flutter + inwardSign * innerGrowth * 0.35)
        );
        const py = Math.round(n.y + dirY * dist + perpY * (flutter + inwardSign * innerGrowth * 0.35));

        if (py >= this.GROUND_Y || py < 0) continue;

        const maxWidthAtStep = Math.max(4, Math.round(meta.width * (1 - frac * 0.36) * (1 - topCap * 0.42)));
        const beamWidth = Math.min(meta.width, maxWidthAtStep);
        const segH = Math.min(this.GROUND_Y - (py - 2), topCap > 0.2 ? 5 : 7);
        if (segH <= 0) continue;

        const topY = Math.min(this.GROUND_Y - segH, py - 2);
        const coreW = Math.max(1, Math.min(3, Math.round(3 * (1 - frac * 0.20) * (1 - topCap * 0.45))));
        const outerLeft = Math.round(px - beamWidth * 0.5);
        const coreLeft = n.side > 0
          ? outerLeft + 1
          : Math.max(outerLeft, outerLeft + beamWidth - coreW - 1);

        const redAlpha = (0.24 + waveA * 0.14 + lick * 0.06).toFixed(3);
        this.heatCtx.fillStyle = `rgba(255,255,255,${redAlpha})`;
        this.heatCtx.fillRect(outerLeft, topY, beamWidth, segH);

        const orangeWaveW = Math.max(2, Math.min(beamWidth, coreW + 2 + Math.round(waveB * 3)));
        const orangeShift = Math.round((waveA - 0.5) * 3) + (n.side > 0 ? 0 : beamWidth - orangeWaveW);
        const orangeLeft = Math.max(outerLeft, Math.min(outerLeft + beamWidth - orangeWaveW, outerLeft + orangeShift));
        const orangeAlpha = (0.46 + waveB * 0.14).toFixed(3);
        this.heatCtx.fillStyle = `rgba(255,255,255,${orangeAlpha})`;
        this.heatCtx.fillRect(orangeLeft, topY, orangeWaveW, Math.max(1, Math.min(this.GROUND_Y - topY, segH - Math.round(lick * 2))));

        const coreHeat = Math.max(0.76, 0.94 - frac * 0.14);
        const coreTop = Math.min(this.GROUND_Y - 1, topY + 1);
        const coreH = Math.max(1, Math.min(this.GROUND_Y - coreTop, segH - 1));
        this.heatCtx.fillStyle = `rgba(255,255,255,${coreHeat.toFixed(3)})`;
        this.heatCtx.fillRect(coreLeft, coreTop, coreW, coreH);
      }
    }
  }

  renderOrganicGroundFlames(timeSec) {
    const tickA = Math.floor(timeSec * 34);
    const tickB = Math.floor(timeSec * 51);

    for (const b of this.groundBurns) {
      const prog = Math.min(1, b.timer / b.maxDuration);
      const fade = 1 - Math.pow(prog, 1.35);
      if (fade <= 0.04) continue;

      const leftSpan = Math.round(b.shockRadius * (b.biasDir < 0 ? 1.18 : 0.85));
      const rightSpan = Math.round(b.shockRadius * (b.biasDir > 0 ? 1.18 : 0.85));
      const centerX = Math.round(b.impactX);
      const shockFrontFrac = Math.min(0.88, 0.22 + prog * 0.72);

      for (let dx = -leftSpan; dx <= rightSpan; dx += 2) {
        const px = centerX + dx;
        if (px < this.minX || px >= this.maxX) continue;

        const spanForSide = dx < 0 ? leftSpan : rightSpan;
        const distFrac = spanForSide > 0 ? Math.abs(dx) / spanForSide : 0;

        const waveTravel = 0.72 + 0.28 * Math.sin(Math.abs(dx) * 0.32 - timeSec * 28 + b.seed);
        const centerImpact = Math.exp(-distFrac * 3.8) * (1 - prog * 0.85) * (0.65 + 0.35 * b.impactPulse);
        const shockWave = Math.exp(-Math.pow((distFrac - shockFrontFrac) / 0.28, 2)) * (1 - prog * 0.55);
        const energy = Math.max(centerImpact, shockWave * 0.92) * waveTravel * fade;
        if (energy <= 0.08) continue;

        const colId = Math.floor(px * 0.5);
        const n1 = hash1D(colId * 13.7 + tickA * 1.9 + b.seed);
        const n2 = hash1D(colId * 29.3 + tickB * 2.3 + b.seed * 0.7);
        const spike = Math.pow(n1, 1.55) * 0.8 + n2 * 0.45;
        if (prog > 0.38 && n2 < prog * 0.58) continue;

        const flameH = Math.max(1, Math.round((b.baseHeight * (0.35 + spike * 1.15)) * (0.45 + energy * 0.85)));

        const baseCoreH = Math.max(1, Math.min(2, Math.round(flameH * 0.25)));
        const coreHeat = Math.min(0.95, (0.68 + energy * 0.28) * fade);
        this.heatCtx.fillStyle = `rgba(255,255,255,${coreHeat.toFixed(3)})`;
        this.heatCtx.fillRect(px, this.GROUND_Y - baseCoreH, 2, baseCoreH);

        const midH = Math.max(1, Math.round(flameH * 0.45));
        const midHeat = Math.min(0.76, (0.42 + n1 * 0.26) * fade);
        this.heatCtx.fillStyle = `rgba(255,255,255,${midHeat.toFixed(3)})`;
        this.heatCtx.fillRect(px, this.GROUND_Y - baseCoreH - midH, 2, midH);

        const tipH = Math.max(1, flameH - baseCoreH - midH);
        const tipHeat = Math.min(0.58, (0.24 + n2 * 0.30) * fade);
        const tipOffsetX = n1 > 0.5 ? 1 : 0;
        this.heatCtx.fillStyle = `rgba(255,255,255,${tipHeat.toFixed(3)})`;
        this.heatCtx.fillRect(px + tipOffsetX, this.GROUND_Y - flameH, 1, tipH);
      }
    }

    for (const em of this.groundEndEmbers) {
      const prog = em.life / em.maxLife;
      const fade = 1 - prog;
      if (fade <= 0.08) continue;

      const flickH = Math.max(1, Math.round((em.h + Math.sin(timeSec * 65 + em.phase) * 1.2) * fade));
      const flickW = Math.max(1, Math.round(em.w * (1 - prog * 0.4)));
      const ex = Math.round(em.x - flickW * 0.5);

      const coreH = Math.max(1, Math.round(flickH * 0.45));
      this.heatCtx.fillStyle = `rgba(255,255,255,${(0.72 * fade).toFixed(3)})`;
      this.heatCtx.fillRect(ex, this.GROUND_Y - coreH, flickW, coreH);

      this.heatCtx.fillStyle = `rgba(255,255,255,${(0.45 * fade).toFixed(3)})`;
      this.heatCtx.fillRect(ex, this.GROUND_Y - flickH, Math.max(1, flickW - 1), flickH);
    }
  }

  render(ctx, timeSec, fires = []) {
    if (this.isIdle(fires)) return;

    ctx.imageSmoothingEnabled = false;

    if (this.smokeParticles.length > 0) {
      this.smokeCtx.clearRect(0, 0, this.W, this.H);
      this.smokeCtx.imageSmoothingEnabled = false;
      for (const s of this.smokeParticles) {
        if (s.alpha <= 0.002) continue;
        const sz = Math.max(2, Math.round(s.size));
        const sx = Math.round(s.x - sz * 0.5);
        const sy = Math.min(this.GROUND_Y - sz, Math.round(s.y - sz * 0.5));
        this.smokeCtx.fillStyle = `rgba(215, 224, 238, ${s.alpha.toFixed(4)})`;
        this.smokeCtx.fillRect(sx, sy, sz, sz);
        const innerSz = Math.max(1, Math.round(sz * 0.55));
        this.smokeCtx.fillStyle = `rgba(235, 240, 248, ${(s.alpha * 0.65).toFixed(4)})`;
        this.smokeCtx.fillRect(
          sx + Math.floor((sz - innerSz) * 0.5),
          sy + Math.floor((sz - innerSz) * 0.5),
          innerSz,
          innerSz
        );
      }
      ctx.drawImage(this.smokeCanvas, 0, 0);
    }

    const hasFire =
      fires.length > 0 ||
      this.groundBurns.length > 0 ||
      this.groundSparks.length > 0 ||
      this.groundEndEmbers.length > 0 ||
      this.rearGroundParticles.length > 0 ||
      this.explosions.length > 0;

    if (hasFire) {
      this.heatCtx.clearRect(0, 0, this.W, this.H);
      this.heatCtx.imageSmoothingEnabled = false;

      this.renderOrganicGroundFlames(timeSec);

      for (const p of this.rearGroundParticles) {
        const prog = p.life / p.maxLife;
        const fade = 1 - prog;
        if (fade <= 0.06) continue;
        this.drawSmallRandomParticle(p, p.heat * fade);
      }

      for (const f of fires) {
        this.renderUpwardStage2Tower(f, this.getTowerMeta(f), timeSec);
      }

      for (const ex of this.explosions) {
        const p = ex.age / ex.maxAge;
        const r = Math.max(3, Math.round(5 + p * 18));
        const alpha = Math.max(0, (1 - p) * 0.92);
        if (alpha > 0.05) {
          this.heatCtx.fillStyle = `rgba(255,255,255,${(alpha * 0.55).toFixed(3)})`;
          this.heatCtx.beginPath();
          this.heatCtx.arc(Math.round(ex.x), Math.min(this.GROUND_Y - 1, Math.round(ex.y - r * 0.5)), r, 0, Math.PI * 2);
          this.heatCtx.fill();

          this.heatCtx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
          this.heatCtx.beginPath();
          this.heatCtx.arc(Math.round(ex.x), Math.min(this.GROUND_Y - 1, Math.round(ex.y - r * 0.5)), Math.max(2, Math.round(r * 0.55)), 0, Math.PI * 2);
          this.heatCtx.fill();
        }
      }

      for (const sp of this.groundSparks) {
        const prog = sp.life / sp.maxLife;
        const hVal = 0.95 * (1 - prog * 0.82);
        if (hVal <= 0.05) continue;
        this.heatCtx.fillStyle = `rgba(255,255,255,${Math.min(1, hVal)})`;
        this.heatCtx.fillRect(Math.round(sp.x), Math.min(this.GROUND_Y - sp.size, Math.round(sp.y - sp.size * 0.5)), sp.size, sp.size);
      }

      this.heatCtx.clearRect(0, this.GROUND_Y, this.W, this.H - this.GROUND_Y);
      if (this.minX > 0) this.heatCtx.clearRect(0, 0, this.minX, this.H);
      if (this.maxX < this.W) this.heatCtx.clearRect(this.maxX, 0, this.W - this.maxX, this.H);

      const imgData = this.heatCtx.getImageData(0, 0, this.W, this.H);
      const data = imgData.data;
      const out = this.outData.data;

      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a === 0) {
          out[i + 3] = 0;
          continue;
        }
        const bandColor = quantizeHeat(a / 255);
        if (bandColor) {
          out[i] = bandColor[0];
          out[i + 1] = bandColor[1];
          out[i + 2] = bandColor[2];
          out[i + 3] = 255;
        } else {
          out[i + 3] = 0;
        }
      }

      this.fireCtx.putImageData(this.outData, 0, 0);
      ctx.drawImage(this.fireCanvas, 0, 0);
    }

    if (this.frontImpactBursts.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.minX, 0, this.maxX - this.minX, this.GROUND_Y);
      ctx.clip();
      for (const imp of this.frontImpactBursts) {
        const frameIdx = Math.min(imp.totalFrames - 1, Math.floor(imp.age / imp.frameDuration));
        const sprite = getFireImpactFrame(frameIdx);
        const drawW = Math.round(40 * imp.scale);
        const drawH = Math.round(40 * imp.scale);
        ctx.drawImage(sprite, Math.round(imp.x - drawW * 0.5), Math.round(imp.y - drawH * 0.5), drawW, drawH);
      }
      ctx.restore();
    }
  }
}
