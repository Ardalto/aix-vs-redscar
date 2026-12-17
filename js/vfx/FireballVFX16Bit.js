/**
 * FireballVFX16Bit — Bola de fogo procedural 16-bit em gota com formação convergente,
 * chamas arrastadas, ondas de energia, fumaça orgânica em lóbulos e impacto com ondas laterais 5px + faíscas variadas.
 * Extraído de Fire-Ball-Cod.html e Fire-Ball.html (Fire_ball.html).
 */

const DEFAULT_HARD_BANDS = [
  { min: 0.22, color: [242, 20, 0] },
  { min: 0.45, color: [255, 214, 10] },
  { min: 0.69, color: [255, 250, 155] },
  { min: 0.87, color: [255, 255, 255] },
];

const PARTICLE_SHAPES = ['diamond', 'flame', 'shard', 'drop'];

function quantizeHeatBand(val, bands) {
  let chosen = null;
  for (let i = 0; i < bands.length; i++) {
    if (val >= bands[i].min) chosen = bands[i].color;
    else break;
  }
  return chosen;
}

function hash1D(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export class FireballVFX16Bit {
  constructor(width = 512, height = 288, options = {}) {
    this.width = width;
    this.height = height;
    this.minX = options.minX ?? 0;
    this.maxX = options.maxX ?? width;
    this.minY = options.minY ?? 0;
    this.maxY = options.maxY ?? height;
    this.hardBands = options.hardBands || DEFAULT_HARD_BANDS;
    this.createDuration = options.createDuration ?? 0.1;
    this.speed = options.speed ?? 550;
    this.radius = options.radius ?? 8;

    this.heatCanvas = document.createElement('canvas');
    this.fireCanvas = document.createElement('canvas');
    this.smokeCanvas = document.createElement('canvas');

    this.heatCtx = this.heatCanvas.getContext('2d', { willReadFrequently: true });
    this.fireCtx = this.fireCanvas.getContext('2d');
    this.smokeCtx = this.smokeCanvas.getContext('2d');
    this.outData = null;

    this.resize(width, height, this.minX, this.maxX, this.minY, this.maxY);
    this.reset();
  }

  resize(width, height, minX = 0, maxX = width, minY = 0, maxY = height) {
    this.minX = minX;
    this.maxX = maxX;
    this.minY = minY;
    this.maxY = maxY;
    if (this.width === width && this.height === height && this.outData) return;
    this.width = width;
    this.height = height;
    this.heatCanvas.width = width;
    this.heatCanvas.height = height;
    this.fireCanvas.width = width;
    this.fireCanvas.height = height;
    this.smokeCanvas.width = width;
    this.smokeCanvas.height = height;
    this.outData = this.fireCtx.createImageData(width, height);
  }

  reset() {
    this.fireballs = [];
    this.syncedMap = new Map();
    this.convergingParticles = [];
    this.scorchFlames = [];
    this.energyWaves = [];
    this.lateralWaves = [];
    this.impactSparks = [];
    this.smokeParticles = [];
    this.smokeAccum = 0;
    this.nextFbId = 1;
  }

  isIdle() {
    return (
      this.fireballs.length === 0 &&
      this.convergingParticles.length === 0 &&
      this.scorchFlames.length === 0 &&
      this.energyWaves.length === 0 &&
      this.lateralWaves.length === 0 &&
      this.impactSparks.length === 0 &&
      this.smokeParticles.length === 0
    );
  }

  pickRandomShape(excludeShape = null) {
    const pool = excludeShape
      ? PARTICLE_SHAPES.filter((s) => s !== excludeShape)
      : PARTICLE_SHAPES;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /**
   * Registra um projétil do motor de jogo (G.eb) para renderização sincronizada com FireballVFX16Bit.
   */
  registerGameProjectile(proj, radius = 7) {
    if (this.syncedMap.has(proj)) return this.syncedMap.get(proj);
    const angle = Math.atan2(proj.vy || 0, proj.vx || 1);
    const fb = {
      id: this.nextFbId++,
      ref: proj,
      synced: true,
      x: proj.x,
      y: proj.y,
      angle,
      age: 0,
      createDuration: 0.08,
      launched: true,
      speed: Math.max(180, Math.hypot(proj.vx || 0, proj.vy || 0) * 60),
      radius,
      stretchBack: 6,
      spawnAccum: 0,
      scorchAccum: 0,
      waveAccum: 0.02,
      phase: Math.random() * Math.PI * 2,
    };
    this.fireballs.push(fb);
    this.syncedMap.set(proj, fb);

    for (let i = 0; i < 8; i++) this.spawnConvergingParticle(fb);
    return fb;
  }

  removeGameProjectile(proj) {
    const fb = this.syncedMap.get(proj);
    if (!fb) return;
    this.syncedMap.delete(proj);
    const idx = this.fireballs.indexOf(fb);
    if (idx >= 0) this.fireballs.splice(idx, 1);
  }

  triggerAttack(x, y, angleRad) {
    const fb = {
      id: this.nextFbId++,
      synced: false,
      x,
      y,
      angle: angleRad,
      age: 0,
      createDuration: this.createDuration,
      launched: false,
      speed: this.speed,
      radius: this.radius,
      stretchBack: 7,
      spawnAccum: 0,
      scorchAccum: 0,
      waveAccum: 0.02,
      phase: Math.random() * Math.PI * 2,
    };
    this.fireballs.push(fb);
    for (let i = 0; i < 8; i++) this.spawnConvergingParticle(fb);
  }

  triggerImpact(hitX, hitY, normalAngle) {
    const clampedX = Math.max(this.minX + 1, Math.min(this.maxX - 1, hitX));
    const clampedY = Math.max(this.minY + 1, Math.min(this.maxY - 1, hitY));

    const tangent1 = normalAngle + Math.PI * 0.5;
    const tangent2 = normalAngle - Math.PI * 0.5;
    const inwardAngle = normalAngle + Math.PI;

    for (const moveAngle of [tangent1, tangent2]) {
      this.lateralWaves.push({
        x: clampedX,
        y: clampedY,
        moveAngle,
        speed: 145,
        traveled: 0,
        maxRunDist: 28 + Math.random() * 10,
        initialHeight: 5,
      });
    }

    const sparkCount = 5 + Math.floor(Math.random() * 3);
    let lastShape = null;

    for (let i = 0; i < sparkCount; i++) {
      const shape = this.pickRandomShape(lastShape);
      lastShape = shape;

      const randOffset = (Math.random() - 0.5) * Math.PI * 1.25;
      const sparkAng = inwardAngle + randOffset;
      const startDist = 1 + Math.random() * 6;
      const spd = 65 + Math.random() * 125;
      const sizeScale = 0.55 + Math.random() * 1.1;

      this.impactSparks.push({
        x: clampedX + Math.cos(sparkAng) * startDist,
        y: clampedY + Math.sin(sparkAng) * startDist,
        vx: Math.cos(sparkAng) * spd,
        vy: Math.sin(sparkAng) * spd,
        w: (2.2 + Math.random() * 2.8) * sizeScale,
        h: (4.0 + Math.random() * 5.0) * sizeScale,
        angle: sparkAng - Math.PI * 0.5,
        shape,
        delay: 0.008 + Math.random() * 0.032,
        age: 0,
        maxAge: 0.11 + Math.random() * 0.08,
        heat: 0.74 + Math.random() * 0.2,
      });
    }
  }

  spawnConvergingParticle(fb) {
    const spawnAngle = Math.random() * Math.PI * 2;
    const dist = 14 + Math.random() * 14;
    const startX = fb.x + Math.cos(spawnAngle) * dist;
    const startY = fb.y + Math.sin(spawnAngle) * dist;

    this.convergingParticles.push({
      fbId: fb.id,
      x: startX,
      y: startY,
      startX,
      startY,
      w: 3 + Math.random() * 4,
      h: 4 + Math.random() * 5,
      angle: spawnAngle + Math.PI * 0.5,
      shape: this.pickRandomShape(),
      age: 0,
      maxAge: 0.08 + Math.random() * 0.03,
      heat: 0.82,
    });
  }

  spawnScorchFlameAroundBall(fb) {
    const backAngle = fb.angle + Math.PI;
    const relAngle = (Math.random() - 0.5) * Math.PI * 1.65;
    const ringAngle = backAngle + relAngle;

    const r = fb.radius * (0.76 + Math.random() * 0.35);
    const anchorX = fb.x + Math.cos(ringAngle) * r;
    const anchorY = fb.y + Math.sin(ringAngle) * r;

    const dragFactor = 0.25 + Math.random() * 0.15;
    const vx = -Math.cos(fb.angle) * fb.speed * dragFactor + Math.cos(ringAngle) * (24 + Math.random() * 32);
    const vy = -Math.sin(fb.angle) * fb.speed * dragFactor + Math.sin(ringAngle) * (24 + Math.random() * 32);

    this.scorchFlames.push({
      x: anchorX,
      y: anchorY,
      vx,
      vy,
      w: 3 + Math.random() * 4,
      h: 5 + Math.random() * 7,
      angle: Math.atan2(vy, vx) - Math.PI * 0.5,
      shape: this.pickRandomShape(),
      life: 0,
      maxLife: 0.075 + Math.random() * 0.055,
      heat: 0.74,
      phase: Math.random() * Math.PI * 2,
    });
  }

  spawnEnergyWave(fb) {
    this.energyWaves.push({
      fbId: fb.id,
      age: 0,
      maxAge: 0.095,
      phase: Math.random() * Math.PI * 2,
    });
  }

  spawnSmoke(x, y) {
    const lobeCount = 4 + Math.floor(Math.random() * 3);
    const lobes = [];
    for (let i = 0; i < lobeCount; i++) {
      const a = (i / lobeCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
      const d = 1.5 + Math.random() * 4.2;
      lobes.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        r: 1.8 + Math.random() * 2.6,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.smokeParticles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: 14 + Math.random() * 10 - 5,
      vy: -5 - Math.random() * 8,
      scale: 0.85 + Math.random() * 0.55,
      baseAlpha: 0.065 + Math.random() * 0.04,
      alpha: 0.08,
      age: 0,
      maxAge: 1.0,
      driftPhase: Math.random() * Math.PI * 2,
      lobes,
    });
  }

  update(dt, activeGameProjectiles = null) {
    // Sincroniza projéteis do motor de jogo (remove mortos, atualiza vivos)
    if (activeGameProjectiles) {
      const aliveSet = new Set(activeGameProjectiles);
      for (let i = this.fireballs.length - 1; i >= 0; i--) {
        const fb = this.fireballs[i];
        if (fb.synced && (!aliveSet.has(fb.ref) || fb.ref.dead)) {
          this.syncedMap.delete(fb.ref);
          this.fireballs.splice(i, 1);
        }
      }
      for (const proj of activeGameProjectiles) {
        if (!proj.dead && (proj.k === 'fireball' || proj.k === 'bomb')) {
          const fb = this.registerGameProjectile(proj, proj.k === 'fireball' ? 7 : 5.5);
          fb.x = proj.x;
          fb.y = proj.y;
          fb.angle = Math.atan2(proj.vy, proj.vx);
          fb.speed = Math.max(160, Math.hypot(proj.vx, proj.vy) * 60);
        }
      }
    }

    if (this.isIdle()) return;

    let activeFireSources = 0;

    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const fb = this.fireballs[i];
      fb.age += dt;

      if (!fb.synced && fb.age < fb.createDuration) {
        fb.spawnAccum += dt;
        while (fb.spawnAccum >= 0.015) {
          fb.spawnAccum -= 0.015;
          this.spawnConvergingParticle(fb);
        }
        activeFireSources++;
      } else {
        fb.launched = true;
        if (!fb.synced) {
          fb.x += Math.cos(fb.angle) * fb.speed * dt;
          fb.y += Math.sin(fb.angle) * fb.speed * dt;
        }
        activeFireSources++;

        fb.scorchAccum += dt;
        while (fb.scorchAccum >= 0.014) {
          fb.scorchAccum -= 0.014;
          this.spawnScorchFlameAroundBall(fb);
        }

        fb.waveAccum += dt;
        while (fb.waveAccum >= 0.042) {
          fb.waveAccum -= 0.042;
          this.spawnEnergyWave(fb);
        }

        if (!fb.synced) {
          let normalAngle = null;
          if (fb.x >= this.maxX - fb.radius) normalAngle = 0;
          else if (fb.x <= this.minX + fb.radius) normalAngle = Math.PI;
          else if (fb.y <= this.minY + fb.radius) normalAngle = -Math.PI * 0.5;
          else if (fb.y >= this.maxY - fb.radius) normalAngle = Math.PI * 0.5;

          if (normalAngle !== null) {
            this.triggerImpact(fb.x, fb.y, normalAngle);
            this.fireballs.splice(i, 1);
            continue;
          }
        }
      }
    }

    for (let i = this.convergingParticles.length - 1; i >= 0; i--) {
      const cp = this.convergingParticles[i];
      cp.age += dt;
      const fb = this.fireballs.find((f) => f.id === cp.fbId);
      if (!fb || cp.age >= cp.maxAge) {
        this.convergingParticles.splice(i, 1);
        continue;
      }
      const t = Math.min(1, cp.age / cp.maxAge);
      const easeIn = t * t;
      cp.x = cp.startX + (fb.x - cp.startX) * easeIn;
      cp.y = cp.startY + (fb.y - cp.startY) * easeIn;
      activeFireSources++;
    }

    for (let i = this.scorchFlames.length - 1; i >= 0; i--) {
      const sf = this.scorchFlames[i];
      sf.life += dt;
      if (sf.life >= sf.maxLife) {
        this.scorchFlames.splice(i, 1);
        continue;
      }
      sf.x += sf.vx * dt;
      sf.y += sf.vy * dt;
      sf.vx *= Math.pow(0.08, dt);
      sf.vy *= Math.pow(0.08, dt);
      activeFireSources++;
    }

    for (let i = this.energyWaves.length - 1; i >= 0; i--) {
      const wv = this.energyWaves[i];
      wv.age += dt;
      const fb = this.fireballs.find((f) => f.id === wv.fbId);
      if (!fb || wv.age >= wv.maxAge) {
        this.energyWaves.splice(i, 1);
        continue;
      }
      activeFireSources++;
    }

    for (let i = this.lateralWaves.length - 1; i >= 0; i--) {
      const w = this.lateralWaves[i];
      const stepDist = w.speed * dt;
      w.x = Math.max(this.minX + 1, Math.min(this.maxX - 1, w.x + Math.cos(w.moveAngle) * stepDist));
      w.y = Math.max(this.minY + 1, Math.min(this.maxY - 1, w.y + Math.sin(w.moveAngle) * stepDist));
      w.traveled += stepDist;
      if (w.traveled >= w.maxRunDist) {
        this.lateralWaves.splice(i, 1);
        continue;
      }
      activeFireSources++;
    }

    for (let i = this.impactSparks.length - 1; i >= 0; i--) {
      const sp = this.impactSparks[i];
      sp.age += dt;
      if (sp.age < sp.delay) {
        activeFireSources++;
        continue;
      }
      const activeAge = sp.age - sp.delay;
      if (activeAge >= sp.maxAge) {
        this.impactSparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= Math.pow(0.06, dt);
      sp.vy *= Math.pow(0.06, dt);
      activeFireSources++;
    }

    if (activeFireSources > 0 && this.fireballs.length > 0) {
      this.smokeAccum += dt;
      while (this.smokeAccum >= 0.03) {
        this.smokeAccum -= 0.03;
        const sourceFb = this.fireballs[this.fireballs.length - 1];
        if (sourceFb) this.spawnSmoke(sourceFb.x, sourceFb.y);
      }
    } else {
      this.smokeAccum = 0;
    }

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const s = this.smokeParticles[i];
      s.age += dt;
      s.driftPhase += 2.2 * dt;
      s.x += (s.vx + Math.sin(s.driftPhase) * 3) * dt;
      s.y += s.vy * dt;
      s.scale += 0.95 * dt;

      const lifeRatio = Math.min(1, s.age / s.maxAge);
      const fadeIn = Math.min(1, s.age / 0.1);
      s.alpha = s.baseAlpha * fadeIn * (1 - lifeRatio);
      if (s.age >= s.maxAge || s.alpha <= 0.002) this.smokeParticles.splice(i, 1);
    }
  }

  drawVariedShape(targetCtx, shape, cx, cy, w, h, angle, alpha) {
    targetCtx.save();
    targetCtx.translate(Math.round(cx), Math.round(cy));
    targetCtx.rotate(angle);
    targetCtx.fillStyle = `rgba(255,255,255,${Math.min(1, Math.max(0, alpha)).toFixed(3)})`;

    const hw = Math.max(1, Math.round(w * 0.5));
    const hh = Math.max(1, Math.round(h * 0.5));

    if (shape === 'diamond') {
      targetCtx.beginPath();
      targetCtx.moveTo(0, -hh);
      targetCtx.lineTo(hw, 0);
      targetCtx.lineTo(0, hh);
      targetCtx.lineTo(-hw, 0);
      targetCtx.closePath();
      targetCtx.fill();
    } else if (shape === 'flame') {
      targetCtx.beginPath();
      targetCtx.moveTo(0, -hh - 1);
      targetCtx.quadraticCurveTo(hw + 1, -hh * 0.2, hw, hh * 0.55);
      targetCtx.quadraticCurveTo(0, hh + 1, -hw, hh * 0.55);
      targetCtx.quadraticCurveTo(-hw - 1, -hh * 0.2, 0, -hh - 1);
      targetCtx.closePath();
      targetCtx.fill();
    } else if (shape === 'shard') {
      targetCtx.beginPath();
      targetCtx.moveTo(0, -hh - 1);
      targetCtx.lineTo(hw, hh * 0.35);
      targetCtx.lineTo(Math.round(hw * 0.25), hh);
      targetCtx.lineTo(-hw, hh * 0.5);
      targetCtx.closePath();
      targetCtx.fill();
    } else {
      const r = Math.min(hw, hh);
      targetCtx.beginPath();
      targetCtx.arc(0, -Math.max(0, hh - r), r, Math.PI, 0);
      targetCtx.lineTo(r, Math.max(0, hh - r));
      targetCtx.arc(0, Math.max(0, hh - r), r, 0, Math.PI);
      targetCtx.closePath();
      targetCtx.fill();
    }

    targetCtx.restore();
  }

  drawRoundedTeardropFireball(targetCtx, x, y, radius, angle, stretchBack, alpha) {
    targetCtx.save();
    targetCtx.translate(Math.round(x), Math.round(y));
    targetCtx.rotate(angle);
    targetCtx.fillStyle = `rgba(255,255,255,${Math.min(1, Math.max(0, alpha)).toFixed(3)})`;

    const r = Math.max(2, radius);
    const tailLen = r + stretchBack;

    targetCtx.beginPath();
    targetCtx.moveTo(r, 0);
    targetCtx.bezierCurveTo(r, -r * 0.92, -r * 0.2, -r * 1.05, -tailLen, -Math.max(1, r * 0.22));
    targetCtx.lineTo(-tailLen, Math.max(1, r * 0.22));
    targetCtx.bezierCurveTo(-r * 0.2, r * 1.05, r, r * 0.92, r, 0);
    targetCtx.closePath();
    targetCtx.fill();

    targetCtx.restore();
  }

  drawFireEnergyWave(targetCtx, fb, wave, timeSec) {
    const prog = wave.age / wave.maxAge;
    const arcSpan = fb.radius * (1.05 - prog * 0.35);
    const localX = fb.radius + 2 - prog * (fb.radius + fb.stretchBack + 3);
    const waveThickness = Math.max(1.5, 3.2 * (1 - prog * 0.45));
    const waveAlpha = (1 - prog * 0.65) * 0.78;
    if (waveAlpha <= 0.05) return;

    targetCtx.save();
    targetCtx.translate(Math.round(fb.x), Math.round(fb.y));
    targetCtx.rotate(fb.angle);

    const steps = 7;
    for (let i = 0; i < steps; i++) {
      const tNorm = (i / (steps - 1)) * 2 - 1;
      const wy = tNorm * arcSpan;
      const curveBack = Math.abs(tNorm) * (3.5 + prog * 2.5) + Math.sin(timeSec * 70 + i + wave.phase) * 0.8;
      const wx = localX - curveBack;

      const centerBoost = 1 - Math.abs(tNorm) * 0.35;
      const segH = Math.max(1.5, (arcSpan / steps) * 1.35);
      const segW = Math.max(1.5, waveThickness * centerBoost);

      targetCtx.fillStyle = `rgba(255,255,255,${Math.min(1, waveAlpha * centerBoost).toFixed(3)})`;
      targetCtx.fillRect(Math.round(wx - segW * 0.5), Math.round(wy - segH * 0.5), Math.round(segW), Math.round(segH));
    }

    targetCtx.restore();
  }

  drawLateralFireWave(targetCtx, w) {
    const runProgress = Math.min(1, w.traveled / w.maxRunDist);
    const heightNow = Math.max(1, w.initialHeight * (1 - runProgress * 0.82));
    const alpha = 0.78 * (1 - runProgress * 0.75);
    if (alpha <= 0.05) return;

    const lengthNow = Math.max(3, 7 * (1 - runProgress * 0.45));

    targetCtx.save();
    targetCtx.translate(Math.round(w.x), Math.round(w.y));
    targetCtx.rotate(w.moveAngle);

    targetCtx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    targetCtx.beginPath();
    targetCtx.moveTo(lengthNow * 0.6, 0);
    targetCtx.quadraticCurveTo(0, -heightNow * 0.55, -lengthNow * 0.65, -heightNow * 0.25);
    targetCtx.lineTo(-lengthNow * 0.65, heightNow * 0.25);
    targetCtx.quadraticCurveTo(0, heightNow * 0.55, lengthNow * 0.6, 0);
    targetCtx.closePath();
    targetCtx.fill();

    const innerH = Math.max(1, heightNow * 0.45);
    const innerL = Math.max(2, lengthNow * 0.45);
    targetCtx.fillStyle = `rgba(255,255,255,${Math.min(1, alpha * 1.18).toFixed(3)})`;
    targetCtx.fillRect(Math.round(-innerL * 0.5), Math.round(-innerH * 0.5), Math.round(innerL), Math.round(innerH));

    targetCtx.restore();
  }

  render(ctx, timeSec) {
    if (this.isIdle()) return;

    if (this.smokeParticles.length > 0) {
      this.smokeCtx.clearRect(0, 0, this.width, this.height);
      this.smokeCtx.imageSmoothingEnabled = false;
      for (const s of this.smokeParticles) {
        if (s.alpha <= 0.002) continue;
        for (const lobe of s.lobes) {
          const swayX = Math.cos(timeSec * 4.5 + lobe.phase) * 1.4;
          const swayY = Math.sin(timeSec * 5.2 + lobe.phase) * 1.4;
          const lx = Math.round(s.x + (lobe.ox + swayX) * s.scale);
          const ly = Math.round(s.y + (lobe.oy + swayY) * s.scale);
          const lr = Math.max(1, Math.round(lobe.r * s.scale));
          this.smokeCtx.fillStyle = `rgba(215, 224, 238, ${s.alpha.toFixed(4)})`;
          this.smokeCtx.beginPath();
          this.smokeCtx.arc(lx, ly, lr, 0, Math.PI * 2);
          this.smokeCtx.fill();
        }
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.smokeCanvas, 0, 0);
    }

    const hasFire =
      this.fireballs.length > 0 ||
      this.convergingParticles.length > 0 ||
      this.scorchFlames.length > 0 ||
      this.energyWaves.length > 0 ||
      this.lateralWaves.length > 0 ||
      this.impactSparks.length > 0;

    if (!hasFire) return;

    this.heatCtx.clearRect(0, 0, this.width, this.height);
    this.heatCtx.imageSmoothingEnabled = false;
    const tick = Math.floor(timeSec * 45);

    for (const cp of this.convergingParticles) {
      const prog = cp.age / cp.maxAge;
      const hVal = cp.heat * (0.45 + 0.4 * prog);
      const pw = Math.max(2, Math.round(cp.w * (1 - prog * 0.25)));
      const ph = Math.max(2, Math.round(cp.h * (1 - prog * 0.2)));
      this.drawVariedShape(this.heatCtx, cp.shape, cp.x, cp.y, pw, ph, cp.angle, hVal * 0.58);
      this.drawVariedShape(this.heatCtx, cp.shape, cp.x, cp.y, Math.max(1, pw * 0.45), Math.max(1, ph * 0.45), cp.angle, hVal * 0.85);
    }

    for (const sf of this.scorchFlames) {
      const prog = sf.life / sf.maxLife;
      const fade = 1 - prog;
      if (fade <= 0.06) continue;
      const jitter = 0.65 + 0.65 * hash1D(Math.round(sf.x) * 7 + tick * 3 + sf.phase * 10);
      const ph = Math.max(2, Math.round(sf.h * jitter * fade));
      const pw = Math.max(2, Math.round(sf.w * (1 - prog * 0.45)));
      this.drawVariedShape(this.heatCtx, sf.shape, sf.x, sf.y, pw, ph, sf.angle, sf.heat * 0.52 * fade);
      const coreScale = Math.max(0.2, 0.5 * (1 - prog * 0.4));
      this.drawVariedShape(
        this.heatCtx, sf.shape, sf.x, sf.y,
        Math.max(1, Math.round(pw * coreScale)),
        Math.max(1, Math.round(ph * coreScale)),
        sf.angle, sf.heat * 0.78 * fade
      );
    }

    for (const fb of this.fireballs) {
      const formScale = fb.launched ? 1 : Math.max(0.45, fb.age / fb.createDuration);
      const pulse = 1 + Math.sin(timeSec * 64 + fb.phase) * 0.1;
      const r = Math.max(3, Math.round(fb.radius * formScale * pulse));
      const stretchBack = fb.launched
        ? Math.round((5 + Math.sin(timeSec * 52 + fb.phase) * 2.0) * Math.min(1.4, fb.speed / 300))
        : 1;
      fb.stretchBack = stretchBack;

      this.drawRoundedTeardropFireball(this.heatCtx, fb.x, fb.y, r + 2, fb.angle, stretchBack + 3, 0.36);
      this.drawRoundedTeardropFireball(this.heatCtx, fb.x, fb.y, r, fb.angle, stretchBack, 0.56);
      this.drawRoundedTeardropFireball(
        this.heatCtx,
        fb.x + Math.cos(fb.angle) * 0.5,
        fb.y + Math.sin(fb.angle) * 0.5,
        Math.max(2, Math.round(r * 0.64)),
        fb.angle,
        Math.max(1, Math.round(stretchBack * 0.55)),
        0.76
      );
      this.drawRoundedTeardropFireball(
        this.heatCtx,
        fb.x + Math.cos(fb.angle) * 1.2,
        fb.y + Math.sin(fb.angle) * 1.2,
        Math.max(1, Math.round(r * 0.28)),
        fb.angle,
        Math.max(1, Math.round(stretchBack * 0.2)),
        0.90
      );
    }

    for (const wv of this.energyWaves) {
      const fb = this.fireballs.find((f) => f.id === wv.fbId);
      if (fb) this.drawFireEnergyWave(this.heatCtx, fb, wv, timeSec);
    }

    for (const w of this.lateralWaves) {
      this.drawLateralFireWave(this.heatCtx, w);
    }

    for (const sp of this.impactSparks) {
      if (sp.age < sp.delay) continue;
      const prog = (sp.age - sp.delay) / sp.maxAge;
      const fade = 1 - prog;
      if (fade <= 0.06) continue;
      const pw = Math.max(1.5, Math.round(sp.w * (1 - prog * 0.3)));
      const ph = Math.max(2, Math.round(sp.h * (1 - prog * 0.2)));
      this.drawVariedShape(this.heatCtx, sp.shape, sp.x, sp.y, pw, ph, sp.angle, sp.heat * fade);
    }

    // Recorta fora dos limites da arena
    if (this.minX > 0) this.heatCtx.clearRect(0, 0, this.minX, this.height);
    if (this.maxX < this.width) this.heatCtx.clearRect(this.maxX, 0, this.width - this.maxX, this.height);
    if (this.minY > 0) this.heatCtx.clearRect(0, 0, this.width, this.minY);
    if (this.maxY < this.height) this.heatCtx.clearRect(0, this.maxY, this.width, this.height - this.maxY);

    const imgData = this.heatCtx.getImageData(0, 0, this.width, this.height);
    const data = imgData.data;
    const out = this.outData.data;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) {
        out[i + 3] = 0;
        continue;
      }
      const bandColor = quantizeHeatBand(a / 255, this.hardBands);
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
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.fireCanvas, 0, 0);
  }
}
