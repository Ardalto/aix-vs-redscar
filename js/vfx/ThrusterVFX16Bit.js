/**
 * ThrusterVFX16Bit — Propulsor procedural 16-bit do RedScar (ignição, feixe ao chão,
 * jato de subida com apagamento na origem, 3 falhas ao perder altitude, chamas no chão e fumaça).
 * Extraído de efeito_chamas_Jato_de_Costas-Cod.html e Chamas_Turbinas_JetBack.html.
 */

const THRUSTER_HARD_BANDS = [
  { min: 0.22, color: [242, 20, 0] },
  { min: 0.46, color: [255, 214, 10] },
  { min: 0.68, color: [255, 250, 155] },
  { min: 0.84, color: [255, 255, 255] },
];

function thrusterQuantizeHeat(val) {
  let chosen = null;
  for (let i = 0; i < THRUSTER_HARD_BANDS.length; i++) {
    if (val >= THRUSTER_HARD_BANDS[i].min) {
      chosen = THRUSTER_HARD_BANDS[i].color;
    } else {
      break;
    }
  }
  return chosen;
}

function thrusterHash1D(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export class ThrusterVFX16Bit {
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
    this.particles = [];
    this.groundBurns = [];
    this.groundSparks = [];
    this.groundEndEmbers = [];
    this.smokeParticles = [];
    this.smokeSpawnAccum = 0;
  }

  isIdle(boss) {
    return (
      (!boss || boss.state === 'IDLE') &&
      this.particles.length === 0 &&
      this.groundBurns.length === 0 &&
      this.groundSparks.length === 0 &&
      this.groundEndEmbers.length === 0 &&
      this.smokeParticles.length === 0
    );
  }

  getMovementVectorAngle(boss) {
    const speedSq = boss.vx * boss.vx + boss.vy * boss.vy;
    if (speedSq > 9) return Math.atan2(boss.vy, boss.vx);
    return boss.lockedThrustAngle ?? Math.PI * 0.5;
  }

  spawnFlamePiece(opts) {
    this.particles.push({
      x: opts.x,
      y: opts.y,
      originX: opts.originX ?? opts.x,
      originY: opts.originY ?? opts.y,
      vx: opts.vx,
      vy: opts.vy,
      w: opts.w,
      h: opts.h,
      angle: opts.angle,
      life: 0,
      maxLife: opts.maxLife,
      heat: opts.heat,
      stage3OriginErase: Boolean(opts.stage3OriginErase),
      isStallFlame: Boolean(opts.isStallFlame),
    });
  }

  spawnTrailSmoke(x, y, fromStall = false) {
    if (this.smokeParticles.length >= 38) return;
    this.smokeParticles.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: 16 + Math.random() * 14,
      vy: -6 - Math.random() * 10,
      size: fromStall ? (6 + Math.random() * 4) : (5 + Math.random() * 4),
      baseAlpha: fromStall ? (0.075 + Math.random() * 0.045) : (0.065 + Math.random() * 0.045),
      alpha: 0.08,
      age: 0,
      maxAge: 1.4,
      driftPhase: Math.random() * Math.PI * 2,
      fromStall: Boolean(fromStall),
    });
  }

  getActiveFlameSources(boss) {
    const sources = [];
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.life < p.maxLife) {
        sources.push({ x: p.x, y: p.y, fromStall: p.isStallFlame });
      }
    }
    if (boss.state === 'THRUST_TO_GROUND' && Array.isArray(boss.nozzles)) {
      const ang = boss.lockedThrustAngle ?? Math.PI * 0.5;
      const dirX = Math.cos(ang);
      const dirY = Math.sin(ang);
      for (const n of boss.nozzles) {
        sources.push({ x: n.x + dirX * 14, y: n.y + dirY * 14, fromStall: false });
      }
    }
    return sources;
  }

  updateSmokeTrail(dt, boss) {
    const isLosingAltitude = Boolean(boss.hasClimbed && boss.vy > 0 && boss.y < this.GROUND_Y - boss.h);
    const activeFlameSources = this.getActiveFlameSources(boss);

    if (activeFlameSources.length > 0) {
      this.smokeSpawnAccum += dt;
      const interval = boss.state === 'FALL_STALL' ? 0.016 : 0.022;
      while (this.smokeSpawnAccum >= interval) {
        this.smokeSpawnAccum -= interval;
        const sampleCount = Math.min(4, activeFlameSources.length);
        for (let sIdx = 0; sIdx < sampleCount; sIdx++) {
          const src = activeFlameSources[Math.floor(Math.random() * activeFlameSources.length)];
          this.spawnTrailSmoke(src.x, src.y, src.fromStall);
        }
      }
    } else {
      this.smokeSpawnAccum = 0;
    }

    const hasFreshStallFire = boss.state === 'FALL_STALL' && this.particles.some((p) => p.isStallFlame);
    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const s = this.smokeParticles[i];
      s.age += dt;
      s.driftPhase += 2.2 * dt;

      s.x += (s.vx + Math.sin(s.driftPhase) * 3.5) * dt;
      s.y += s.vy * dt;
      s.size += 5.5 * dt;

      if (s.y >= this.GROUND_Y - 1) {
        s.y = this.GROUND_Y - 1;
        s.vy = 0;
      }

      if (isLosingAltitude && !hasFreshStallFire) {
        s.alpha = Math.max(0, s.alpha - s.baseAlpha * 2.2 * dt);
        s.size += 8.0 * dt;
        if (s.alpha <= 0.002) this.smokeParticles.splice(i, 1);
      } else {
        const lifeRatio = Math.min(1, s.age / s.maxAge);
        const fadeIn = Math.min(1, s.age / 0.12);
        s.alpha = s.baseAlpha * fadeIn * (1 - lifeRatio);
        if (s.age >= s.maxAge || s.alpha <= 0.002) this.smokeParticles.splice(i, 1);
      }
    }
  }

  emitAggressiveBaseFlare(nozzles, baseAngle, intensity = 1, lengthScale = 1, stage3OriginErase = false) {
    const perpX = -Math.sin(baseAngle);
    const perpY = Math.cos(baseAngle);
    const dirX = Math.cos(baseAngle);
    const dirY = Math.sin(baseAngle);

    for (const n of nozzles) {
      for (const latSign of [-1, 1]) {
        const latSpeed = (55 + Math.random() * 75) * intensity;
        const fwdSpeed = (65 + Math.random() * 85) * intensity * lengthScale;
        const fvx = perpX * latSign * latSpeed + dirX * fwdSpeed;
        const fvy = perpY * latSign * latSpeed + dirY * fwdSpeed;
        const ox = n.x + perpX * latSign * 2;
        const oy = n.y + perpY * latSign * 2;
        this.spawnFlamePiece({
          x: ox,
          y: oy,
          originX: ox,
          originY: oy,
          vx: fvx,
          vy: fvy,
          w: 7 + Math.random() * 5,
          h: (7 + Math.random() * 5) * lengthScale,
          angle: Math.atan2(fvy, fvx) - Math.PI * 0.5,
          maxLife: (0.055 + Math.random() * 0.035) * (0.55 + 0.45 * lengthScale),
          heat: 1.0,
          stage3OriginErase,
        });
      }
    }
  }

  spawnGroundSparks(hitX, spreadSign) {
    const count = Math.random() < 0.6 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const dirSign = i === 0 ? spreadSign : -spreadSign;
      const sz = 2 + Math.floor(Math.random() * 3);
      this.groundSparks.push({
        x: hitX + (Math.random() - 0.5) * 10,
        y: this.GROUND_Y - 1 - Math.random() * 2,
        vx: dirSign * (65 + Math.random() * 95),
        vy: -(26 + Math.random() * 38),
        size: sz,
        life: 0,
        maxLife: 0.16 + Math.random() * 0.1,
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
        y: this.GROUND_Y,
        vx: dirSign * (42 + Math.random() * 48),
        w: 3 + Math.floor(Math.random() * 3),
        h: 3 + Math.floor(Math.random() * 3),
        life: 0,
        maxLife: 0.16 + Math.random() * 0.08,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  addGroundBurn(hitX, dirX) {
    const clampedX = Math.max(this.minX + 4, Math.min(this.maxX - 4, hitX));
    const spreadSign = Math.abs(dirX) > 0.1 ? Math.sign(dirX) : (Math.random() < 0.5 ? -1 : 1);

    for (let i = 0; i < this.groundBurns.length; i++) {
      const b = this.groundBurns[i];
      if (Math.abs(b.impactX - clampedX) < 12) {
        b.impactPulse = 1.0;
        b.timer = Math.min(b.timer, 0.06);
        return;
      }
    }

    this.groundBurns.push({
      impactX: clampedX,
      biasDir: spreadSign,
      shockRadius: 6,
      maxShockRadius: 44 + Math.random() * 14,
      impactPulse: 1.0,
      baseHeight: 5.5 + Math.random() * 2.0,
      timer: 0,
      maxDuration: 0.38,
      seed: Math.random() * 100,
      endParticlesSpawned: false,
    });

    this.spawnGroundSparks(clampedX, spreadSign);
  }

  emitStageParticles(boss, timeSec) {
    const nozzles = boss.nozzles || [];
    const baseAngle = boss.lockedThrustAngle ?? Math.PI * 0.5;

    if (boss.state === 'IGNITION') {
      const countPerOrigin = 7;
      this.emitAggressiveBaseFlare(nozzles, baseAngle, 1.15, 1.0, false);

      for (const n of nozzles) {
        for (let i = 0; i < countPerOrigin; i++) {
          const side = (i % 2 === 0 ? 1 : -1) * (0.45 + Math.random() * 1.0);
          const ang = baseAngle + side;
          const speed = 90 + Math.random() * 95;
          this.spawnFlamePiece({
            x: n.x + (Math.random() - 0.5) * 3,
            y: n.y + (Math.random() - 0.5) * 3,
            originX: n.x,
            originY: n.y,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            w: 9 + Math.random() * 6,
            h: 11 + Math.random() * 8,
            angle: ang - Math.PI * 0.5,
            maxLife: 0.10 + Math.random() * 0.04,
            heat: 1.0,
            stage3OriginErase: false,
          });
        }
      }
    } else if (boss.state === 'THRUST_TO_GROUND') {
      this.emitAggressiveBaseFlare(nozzles, baseAngle, 0.95, 1.0, false);
    } else if (boss.state === 'CLIMB_JET') {
      const t = timeSec;
      this.emitAggressiveBaseFlare(nozzles, baseAngle, 0.65, 0.25, true);

      for (const n of nozzles) {
        const jetAngle = baseAngle + (n.side || 0) * 0.09;
        const rapidPulse = 0.62 + 0.38 * Math.abs(Math.sin(t * 95 + (n.side || 0) * 3.1)) * (0.75 + 0.25 * Math.cos(t * 147));
        const flameLen = (15 + Math.random() * 9) * rapidPulse;
        const countPerOrigin = 4;

        for (let i = 0; i < countPerOrigin; i++) {
          const spread = (Math.random() - 0.5) * 0.14;
          const ang = jetAngle + spread;
          const speed = (150 + Math.random() * 95) * rapidPulse;
          this.spawnFlamePiece({
            x: n.x + (Math.random() - 0.5) * 3,
            y: n.y + (Math.random() - 0.5) * 3,
            originX: n.x,
            originY: n.y,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            w: 4 + Math.random() * 3,
            h: flameLen,
            angle: ang - Math.PI * 0.5,
            maxLife: 0.055 + Math.random() * 0.035,
            heat: 0.98,
            stage3OriginErase: true,
          });
        }
      }
    } else if (boss.state === 'FALL_STALL') {
      if ((boss.stallPulseIndex ?? 0) < 3 && (boss.stateTimer ?? 0) >= (boss.nextStallTime ?? 0)) {
        const burstCount = 8;
        for (const n of nozzles) {
          for (let i = 0; i < burstCount; i++) {
            const outSpread = (Math.random() - 0.5) * 1.9;
            const ang = baseAngle + outSpread + (n.side || 0) * 0.15;
            const speed = 75 + Math.random() * 90;
            this.spawnFlamePiece({
              x: n.x + (Math.random() - 0.5) * 5,
              y: n.y + (Math.random() - 0.5) * 5,
              originX: n.x,
              originY: n.y,
              vx: Math.cos(ang) * speed,
              vy: Math.sin(ang) * speed,
              w: 7 + Math.random() * 6,
              h: 11 + Math.random() * 8,
              angle: ang - Math.PI * 0.5,
              maxLife: 0.11 + Math.random() * 0.04,
              heat: 0.94,
              stage3OriginErase: false,
              isStallFlame: true,
            });
          }
          for (let sm = 0; sm < 3; sm++) {
            this.spawnTrailSmoke(n.x, n.y, true);
          }
        }
        boss.stallPulseIndex = (boss.stallPulseIndex ?? 0) + 1;
        boss.nextStallTime = (boss.nextStallTime ?? 0) + 0.11;
      } else if ((boss.stallPulseIndex ?? 0) >= 3 && (boss.stateTimer ?? 0) >= (boss.nextStallTime ?? 0) + 0.06) {
        boss.state = 'IDLE';
      }
    }
  }

  update(dt, boss, timeSec = 0) {
    if (this.isIdle(boss)) return;

    this.emitStageParticles(boss, timeSec);

    const moveAngle = this.getMovementVectorAngle(boss);
    const moveDirX = Math.cos(moveAngle);
    const moveDirY = Math.sin(moveAngle);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.stage3OriginErase) {
        const progress = p.life / p.maxLife;
        const eraseAdvance = progress * 14;
        p.originX += moveDirX * (p.vx * 0.35 + moveDirX * 70) * dt + moveDirX * eraseAdvance * 0.15;
        p.originY += moveDirY * (p.vy * 0.35 + moveDirY * 70) * dt + moveDirY * eraseAdvance * 0.15;

        const projDist = (p.x - p.originX) * moveDirX + (p.y - p.originY) * moveDirY;
        if (projDist <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
      }

      if (p.y >= this.GROUND_Y - 1) {
        p.y = this.GROUND_Y - 1;
        p.vy = 0;
      }
    }

    for (let i = this.groundBurns.length - 1; i >= 0; i--) {
      const b = this.groundBurns[i];
      b.timer += dt;
      if (b.timer >= b.maxDuration) {
        this.groundBurns.splice(i, 1);
        continue;
      }
      const prog = b.timer / b.maxDuration;
      const expandSpeed = 185 * (1 - prog * 0.65);
      b.shockRadius = Math.min(b.maxShockRadius, b.shockRadius + expandSpeed * dt);
      b.impactPulse = Math.max(0, b.impactPulse - 4.2 * dt);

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

    this.updateSmokeTrail(dt, boss);
  }

  renderAnchoredStage2Beams(timeSec, boss) {
    if (boss.state !== 'THRUST_TO_GROUND' || !Array.isArray(boss.nozzles)) return;

    const stageProgress = Math.min(1, (boss.stateTimer ?? 0) / 0.2);
    const reachFactor = stageProgress < 0.30 ? stageProgress / 0.30 : 1;

    const fastJitter = 0.80 + 0.20 * Math.abs(Math.sin(timeSec * 105)) * (0.7 + 0.3 * Math.cos(timeSec * 163));
    const maxBeamLen = 168 * reachFactor * fastJitter;

    const extinguishFrontFrac = stageProgress > 0.45
      ? Math.min(1, (stageProgress - 0.45) / 0.55)
      : -1;

    const baseAngle = boss.lockedThrustAngle ?? Math.PI * 0.5;
    const perpX = -Math.sin(baseAngle);
    const perpY = Math.cos(baseAngle);

    for (const n of boss.nozzles) {
      const beamAngle = baseAngle + (n.side || 0) * 0.11;
      const dirX = Math.cos(beamAngle);
      const dirY = Math.sin(beamAngle);

      let hitDist = maxBeamLen;
      let hitGround = false;
      if (dirY > 0.05) {
        const distToFloor = (this.GROUND_Y - 1 - n.y) / dirY;
        if (distToFloor > 0 && distToFloor <= maxBeamLen) {
          hitDist = distToFloor;
          hitGround = true;
        }
      }

      if (hitGround && stageProgress <= 0.85) {
        const hitX = n.x + dirX * hitDist;
        this.addGroundBurn(hitX, dirX);
      }

      const step = 4;
      const steps = Math.max(2, Math.floor(hitDist / step));

      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;

        let originFade = 1;
        if (extinguishFrontFrac >= 0) {
          const distBehindFront = extinguishFrontFrac - frac;
          if (distBehindFront >= 0.16) continue;
          if (distBehindFront > -0.14) {
            originFade = Math.max(0, 1 - (distBehindFront + 0.14) / 0.30);
          }
        }
        if (originFade <= 0.05) continue;

        const dist = frac * hitDist;
        const flutter = Math.sin(timeSec * 85 + s * 0.85 + (n.side || 0) * 2) * (1.5 + frac * 2.2);
        const baseFlare = (1 - frac) * 3.5;
        const inwardSign = -(n.side || 0);
        const innerGrowth = frac * 6.3 * originFade;

        const px = Math.round(n.x + dirX * dist + perpX * (flutter + inwardSign * innerGrowth * 0.55));
        const py = Math.round(n.y + dirY * dist + perpY * (flutter + inwardSign * innerGrowth * 0.55));

        if (py >= this.GROUND_Y) break;

        const beamWidth = Math.max(2, Math.round((5 + baseFlare + frac * 5 + innerGrowth) * originFade));
        const baseHeat = Math.max(0.86, 0.98 - frac * 0.12) * originFade;

        this.heatCtx.save();
        this.heatCtx.translate(px, py);
        this.heatCtx.rotate(beamAngle - Math.PI * 0.5);

        const coreRatio = Math.max(0.24, 0.72 - frac * 0.44);
        const coreW = Math.max(1, Math.round(beamWidth * coreRatio));
        this.heatCtx.fillStyle = `rgba(255,255,255,${Math.min(1, baseHeat)})`;
        this.heatCtx.fillRect(-Math.floor(coreW * 0.5), -3, coreW, 7);

        this.heatCtx.fillStyle = `rgba(255,255,255,${Math.min(1, baseHeat * 0.58)})`;
        this.heatCtx.fillRect(-Math.floor(beamWidth * 0.5), -4, beamWidth, 8);

        this.heatCtx.restore();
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
        const n1 = thrusterHash1D(colId * 13.7 + tickA * 1.9 + b.seed);
        const n2 = thrusterHash1D(colId * 29.3 + tickB * 2.3 + b.seed * 0.7);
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

  render(ctx, timeSec, boss) {
    if (this.isIdle(boss)) return;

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
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.smokeCanvas, 0, 0);
    }

    const hasFire =
      boss.state === 'THRUST_TO_GROUND' ||
      this.particles.length > 0 ||
      this.groundBurns.length > 0 ||
      this.groundSparks.length > 0 ||
      this.groundEndEmbers.length > 0;

    if (!hasFire) return;

    this.heatCtx.clearRect(0, 0, this.W, this.H);
    this.heatCtx.imageSmoothingEnabled = false;
    this.renderAnchoredStage2Beams(timeSec, boss);
    this.renderOrganicGroundFlames(timeSec);

    for (const sp of this.groundSparks) {
      const prog = sp.life / sp.maxLife;
      const hVal = 0.95 * (1 - prog * 0.82);
      if (hVal <= 0.05) continue;
      this.heatCtx.fillStyle = `rgba(255,255,255,${Math.min(1, hVal)})`;
      this.heatCtx.fillRect(Math.round(sp.x), Math.round(sp.y - sp.size * 0.5), sp.size, sp.size);
    }

    const moveAngle = this.getMovementVectorAngle(boss);
    const moveDirX = Math.cos(moveAngle);
    const moveDirY = Math.sin(moveAngle);

    for (const p of this.particles) {
      const progress = p.life / p.maxLife;
      let currentHeat = p.heat * (1 - progress * 0.78);
      let ph = Math.max(2, Math.round(p.h * (1 - progress * 0.25)));

      if (p.stage3OriginErase) {
        const projDist = Math.max(0, (p.x - p.originX) * moveDirX + (p.y - p.originY) * moveDirY);
        const eraseFactor = Math.min(1, projDist / 12);
        ph = Math.max(1, Math.round(ph * eraseFactor));
        currentHeat = p.heat * eraseFactor;
        if (eraseFactor <= 0.05) continue;
      }

      if (currentHeat <= 0.05) continue;

      const pw = Math.max(2, Math.round(p.w * (1 - progress * 0.35)));
      const coreScale = Math.max(0.22, 0.74 - progress * 0.48);
      const coreW = Math.max(1, Math.round(pw * coreScale));
      const coreH = Math.max(1, Math.round(ph * coreScale));

      this.heatCtx.save();
      this.heatCtx.translate(Math.round(p.x), Math.round(p.y));
      this.heatCtx.rotate(p.angle);

      this.heatCtx.fillStyle = `rgba(255,255,255,${Math.min(1, currentHeat)})`;
      this.heatCtx.fillRect(-Math.floor(coreW * 0.5), -Math.floor(coreH * 0.25), coreW, coreH);

      this.heatCtx.fillStyle = `rgba(255,255,255,${Math.min(1, currentHeat * 0.62)})`;
      this.heatCtx.fillRect(-Math.floor(pw * 0.5), -Math.floor(ph * 0.35), pw, ph);

      this.heatCtx.restore();
    }

    // Recorta abaixo do piso e fora das paredes da arena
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
      const bandColor = thrusterQuantizeHeat(a / 255);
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
