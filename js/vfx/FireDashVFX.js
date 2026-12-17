/**
 * FireDashVFX — Estocada com Lâmina de Fogo 16-bit (canalização com orbe 12×12 + 11 chamas espirais,
 * lâmina de fogo viva de 39px, partículas de recuo, rastro vermelho dissolvente e explosão de impacto).
 * Extraído de Fire_Dash.html.
 */

const PALETTE = {
  white: '#fffbe8',
  yellow: '#ffe238',
  orange: '#ff7800',
  red: '#d81b00',
  darkRed: '#6e0800',
};

const BLADE_MAX_LEN = 39;
const BLADE_STRAIGHT_LEN = 8;
const BLADE_BASE_W = 12;

const TRAIL_BASE_ALPHA = 0.18;
const TRAIL_HOLD_SECONDS = 0.50;
const TRAIL_DISSOLVE_SECONDS = 0.60;
const FX_NOISE_STEP = 0.05;
const EMERGE_DURATION = 0.18;

function fastAngle(y, x) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const a = ax > ay ? ay / (ax || 1e-5) : ax / (ay || 1e-5);
  const s = a * a;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = 1.57079637 - r;
  if (x < 0) r = 3.14159265 - r;
  if (y < 0) r = -r;
  return r;
}

function seedFromAngle(ang) {
  return Math.abs(Math.sin(ang * 13.7)) * 40;
}

function getBladeBandColor(absY, halfW, taperProgress, noiseTick, lx, py, seed) {
  const normY = absY / Math.max(0.5, halfW);
  const vividCore = 1 - taperProgress * 0.68;

  if (normY < 0.36 * vividCore && taperProgress < 0.9) return PALETTE.white;
  if (normY < 0.66 * vividCore + 0.1 && taperProgress < 0.97) return PALETTE.yellow;
  if (normY < 0.9) return PALETTE.orange;
  return (lx + py + noiseTick + seed) % 5 === 0 ? PALETTE.darkRed : PALETTE.red;
}

export class FireDashVFX {
  constructor() {
    this.trailStampCanvas = document.createElement('canvas');
    this.trailStampCanvas.width = 12;
    this.trailStampCanvas.height = 12;
    const tCtx = this.trailStampCanvas.getContext('2d');
    tCtx.imageSmoothingEnabled = false;
    tCtx.fillStyle = '#d81b00';
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        if (Math.hypot(x - 5.5, y - 5.5) <= 5.75) tCtx.fillRect(x, y, 1, 1);
      }
    }

    this.orb12Canvas = document.createElement('canvas');
    this.orb12Canvas.width = 12;
    this.orb12Canvas.height = 12;
    this.orb12Ctx = this.orb12Canvas.getContext('2d');

    this.bladeLocalCanvas = document.createElement('canvas');
    this.bladeLocalCanvas.width = BLADE_MAX_LEN + 8;
    this.bladeLocalCanvas.height = BLADE_BASE_W + 12;
    this.bladeLocalCtx = this.bladeLocalCanvas.getContext('2d');

    this.bladeRotCanvas = document.createElement('canvas');
    this.bladeRotCanvas.width = 108;
    this.bladeRotCanvas.height = 108;
    this.bladeRotCtx = this.bladeRotCanvas.getContext('2d');

    this.reset();
  }

  reset() {
    this.time = 0;
    this.noiseTime = 0;
    this.noiseAccum = 0;
    this.orbX = 0;
    this.orbY = 0;
    this.prevOrbX = 0;
    this.prevOrbY = 0;
    this.orbVisible = false;
    this.orbFormation = 0;
    this.trailSamples = [];
    this.hitBursts = [];
    this.active = null; // estado sincronizado com dh/ch do RedScar
    this._bladeRenderTick = 0;
  }

  appendTrailSamples(x0, y0, x1, y1) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.min(8, Math.ceil(dist / 2.5)));
    const last = this.trailSamples.length > 0 ? this.trailSamples[this.trailSamples.length - 1] : null;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const sx = x0 + (x1 - x0) * t;
      const sy = y0 + (y1 - y0) * t;
      if (last && Math.hypot(sx - last.x, sy - last.y) < 1.8 && i < steps) continue;
      this.trailSamples.push({ x: sx, y: sy, createdAt: this.time });
    }
    if (this.trailSamples.length > 72) {
      this.trailSamples.splice(0, this.trailSamples.length - 72);
    }
  }

  createVariedChannelBlobs(cx, cy, angle) {
    const blobs = [];
    const count = 11;
    const scales = [0.55, 0.72, 0.88, 1.05, 0.62, 0.95, 0.78, 1.1, 0.58, 0.85, 0.68];
    for (let i = 0; i < count; i++) {
      const startAng = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const startDist = 20 + Math.random() * 14;
      const sx = cx + Math.cos(startAng) * startDist + Math.cos(angle) * 3;
      const sy = cy + Math.sin(startAng) * startDist + Math.sin(angle) * 3;
      blobs.push({
        startX: sx,
        startY: sy,
        x: sx,
        y: sy,
        moveAngle: Math.atan2(cy - sy, cx - sx),
        scale: scales[i % scales.length],
        swirlDir: i % 2 === 0 ? 1 : -1,
        swirlAmt: 2.5 + Math.random() * 2.5,
        seed: i * 7.3 + Math.random() * 5,
      });
    }
    return blobs;
  }

  createBacklashParticles(bx, by, angle) {
    const backParticles = [];
    const count = 14;
    const backAngle = angle + Math.PI;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const dirAng = backAngle + spread;
      const speed = 70 + Math.random() * 105;
      backParticles.push({
        x: bx + (Math.random() - 0.5) * 4,
        y: by + (Math.random() - 0.5) * 4,
        vx: Math.cos(dirAng) * speed,
        vy: Math.sin(dirAng) * speed,
        age: 0,
        maxAge: 0.18 + Math.random() * 0.14,
        color: i % 3 === 0 ? PALETTE.yellow : i % 2 === 0 ? PALETTE.orange : PALETTE.red,
      });
    }
    return backParticles;
  }

  spawnHitBurst(x, y) {
    const sparks = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 50 + Math.random() * 95;
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        age: 0,
        maxAge: 0.24 + Math.random() * 0.12,
        color: i % 2 === 0 ? PALETTE.yellow : PALETTE.orange,
      });
    }
    this.hitBursts.push({ x, y, age: 0, maxAge: 0.26, sparks });
  }

  /**
   * Sincroniza o efeito da Estocada com Lâmina de Fogo com os estados `dh` e `ch` do RedScar,
   * respeitando o controle exato de frames da especificação Slash Dash:
   *  - Frames 6..8 (1-based): canalização do orbe exatamente na mão do braço à frente.
   *  - Frames 9..11 (1-based): lâmina de fogo surge e se mantém durante o percurso.
   *  - Frames 12+: finalização da lâmina/dispersão.
   */
  syncWithBoss(dt, v, leanX) {
    this.time += dt;
    this.noiseAccum += dt;
    if (this.noiseAccum >= FX_NOISE_STEP) {
      this.noiseAccum %= FX_NOISE_STEP;
      this.noiseTime = this.time;
    }

    const totalLife = TRAIL_HOLD_SECONDS + TRAIL_DISSOLVE_SECONDS;
    while (this.trailSamples.length > 0 && (this.time - this.trailSamples[0].createdAt) >= totalLife) {
      this.trailSamples.shift();
    }

    const anim = v && v.anim;
    const f1 = anim ? (anim.frame | 0) + 1 : 0; // 1-based Aseprite frame
    const usingSlashAnim = anim && anim.id === 'slash_dash';
    const isDash = v && !v.dead && v.vis !== 0 && (
      usingSlashAnim
        ? (f1 >= 6 && f1 <= 13)
        : (v.s === 'dh' || v.s === 'ch')
    );

    if (isDash) {
      // Mão do braço à frente durante Slash Dash (frame 6..11)
      const handDist = usingSlashAnim ? (f1 >= 9 ? 28 : 22) : 16;
      const ox = v.x + leanX + v.f * handDist;
      const oy = v.y - 29;
      const angle = v.f > 0 ? 0 : Math.PI;
      const isChanneling = usingSlashAnim ? (f1 >= 6 && f1 <= 8) : (v.s === 'dh' && v.t < 14);
      const isEnding = usingSlashAnim && f1 >= 12;

      if (!this.active || this.active.mode !== v.s) {
        this.orbX = ox;
        this.orbY = oy;
        this.prevOrbX = ox;
        this.prevOrbY = oy;
        this.active = {
          mode: v.s,
          angle,
          bladeActive: !isChanneling,
          emergeAge: 0,
          bladeLen: isChanneling ? 4 : 18,
          seed: Math.random() * 50,
          channelBlobs: isChanneling ? this.createVariedChannelBlobs(ox, oy, angle) : [],
          backlashParticles: isChanneling ? [] : this.createBacklashParticles(ox, oy, angle),
        };
      }

      const tr = this.active;
      tr.angle = angle;
      this.prevOrbX = this.orbX;
      this.prevOrbY = this.orbY;
      this.orbX = ox;
      this.orbY = oy;
      this.orbVisible = true;

      if (isChanneling) {
        const p = usingSlashAnim
          ? Math.min(1, Math.max(0.15, (f1 - 5) / 3))
          : Math.min(1, Math.max(0.05, v.t / 14));
        this.orbFormation = Math.pow(p, 1.15);
        tr.bladeActive = false;

        const eased = 1 - Math.pow(1 - p, 2.2);
        const perpX = -Math.sin(tr.angle);
        const perpY = Math.cos(tr.angle);
        for (const b of tr.channelBlobs) {
          const prevX = b.x;
          const prevY = b.y;
          const baseX = b.startX + (this.orbX - b.startX) * eased;
          const baseY = b.startY + (this.orbY - b.startY) * eased;
          const swirl = Math.sin(p * Math.PI) * (1 - eased) * b.swirlAmt * b.swirlDir;
          b.x = baseX + perpX * swirl;
          b.y = baseY + perpY * swirl;
          if (Math.hypot(b.x - prevX, b.y - prevY) > 0.05) {
            b.moveAngle = Math.atan2(b.y - prevY, b.x - prevX);
          }
        }
      } else {
        this.orbFormation = isEnding ? Math.max(0.2, 1 - (f1 - 11) * 0.35) : 1.0;
        if (!tr.bladeActive) {
          tr.bladeActive = true;
          tr.emergeAge = 0;
          tr.backlashParticles = this.createBacklashParticles(this.orbX, this.orbY, tr.angle);
          this.appendTrailSamples(this.orbX, this.orbY, this.orbX, this.orbY);
        }
        tr.emergeAge += dt;
        const eP = Math.min(1, tr.emergeAge / EMERGE_DURATION);
        const emergeEase = 1 - Math.pow(1 - eP, 2.3);
        const targetLen = 4 + (BLADE_MAX_LEN - 4) * emergeEase;
        tr.bladeLen = isEnding ? Math.max(4, targetLen * (1 - (f1 - 11) * 0.4)) : targetLen;

        if (!isEnding) this.appendTrailSamples(this.prevOrbX, this.prevOrbY, this.orbX, this.orbY);

        for (let b = tr.backlashParticles.length - 1; b >= 0; b--) {
          const bp = tr.backlashParticles[b];
          bp.age += dt;
          bp.x += bp.vx * dt;
          bp.y += bp.vy * dt;
          bp.vx *= Math.pow(0.14, dt);
          bp.vy *= Math.pow(0.14, dt);
          if (bp.age >= bp.maxAge) tr.backlashParticles.splice(b, 1);
        }
      }
    } else if (this.active) {
      if (this.active.bladeActive) {
        this.spawnHitBurst(
          this.orbX + Math.cos(this.active.angle) * Math.min(20, this.active.bladeLen * 0.6),
          this.orbY
        );
      }
      this.active = null;
      this.orbVisible = false;
      this.orbFormation = 0;
    }

    for (let i = this.hitBursts.length - 1; i >= 0; i--) {
      const hb = this.hitBursts[i];
      hb.age += dt;
      for (let s = hb.sparks.length - 1; s >= 0; s--) {
        const sp = hb.sparks[s];
        sp.age += dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        if (sp.age >= sp.maxAge) hb.sparks.splice(s, 1);
      }
      if (hb.age >= hb.maxAge && hb.sparks.length === 0) this.hitBursts.splice(i, 1);
    }
  }

  renderOrb12x12(formationRatio, bladeAngle, hasActiveBlade) {
    this.orb12Ctx.clearRect(0, 0, 12, 12);
    this.orb12Ctx.imageSmoothingEnabled = false;
    if (formationRatio <= 0.04) return;

    const noiseTime = this.noiseTime;
    const pulse = 0.5 + 0.5 * Math.sin(noiseTime * 38);
    const maxAllowedRadius = 5.75 * Math.min(1, formationRatio);
    const coreBoost = formationRatio * 0.2 + pulse * 0.12;
    const cx = 5.5;
    const cy = 5.5;
    const noiseTick = Math.floor(noiseTime * 40);

    const cosA = hasActiveBlade && bladeAngle !== null ? Math.cos(bladeAngle) : 1;
    const sinA = hasActiveBlade && bladeAngle !== null ? Math.sin(bladeAngle) : 0;
    const seed = bladeAngle !== null ? seedFromAngle(bladeAngle) : 0;
    const tremor =
      Math.sin(-noiseTime * 68 + seed) * 1.45 +
      Math.cos(-noiseTime * 86 + seed * 1.9) * 0.85;
    const halfW = Math.max(0.5, BLADE_BASE_W * 0.5 + tremor);

    for (let y = 0; y < 12; y++) {
      const dy = y - cy;
      for (let x = 0; x < 12; x++) {
        const dx = x - cx;
        const dist = Math.hypot(dx, dy);
        if (dist > maxAllowedRadius) continue;

        if (hasActiveBlade && bladeAngle !== null) {
          const along = dx * cosA + dy * sinA;
          const perp = -dx * sinA + dy * cosA;
          if (along >= -1.5) {
            const absPerp = Math.abs(perp);
            if (absPerp <= halfW + 1.2) {
              this.orb12Ctx.fillStyle = getBladeBandColor(absPerp, halfW, 0, noiseTick, x, y, seed);
              this.orb12Ctx.fillRect(x, y, 1, 1);
              continue;
            }
          }
        }

        const jag = Math.sin(fastAngle(dy, dx) * 6 + noiseTime * 30) * 0.35;
        const r = dist + jag;
        let col = PALETTE.red;
        if (r <= (1.8 + coreBoost * 2.2) * formationRatio) col = PALETTE.white;
        else if (r <= (3.3 + coreBoost * 1.5) * formationRatio) col = PALETTE.yellow;
        else if (r <= 4.7 * formationRatio) col = PALETTE.orange;

        this.orb12Ctx.fillStyle = col;
        this.orb12Ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  drawSmallVariedFlame(targetCtx, x, y, angleRad, scale, seed) {
    const rx = Math.max(1.5, 2.5 * scale);
    const ry = Math.max(1.1, 1.6 * scale);
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    const bound = Math.ceil(Math.max(rx, ry) + 1);
    const cx = Math.round(x);
    const cy = Math.round(y);

    for (let dy = -bound; dy <= bound; dy++) {
      for (let dx = -bound; dx <= bound; dx++) {
        const lx = dx * cosA + dy * sinA;
        const ly = -dx * sinA + dy * cosA;
        const tailStretch = lx < 0 ? 1.3 : 0.85;
        const wave = Math.sin(lx * 1.1 + this.noiseTime * 48 + seed) * 0.25;
        const d = Math.hypot(lx / (rx * tailStretch), (ly + wave) / ry);
        if (d > 1.0) continue;

        let col = PALETTE.orange;
        if (d < 0.35) col = PALETTE.white;
        else if (d < 0.68) col = PALETTE.yellow;

        targetCtx.fillStyle = col;
        targetCtx.fillRect(cx + dx, cy + dy, 1, 1);
      }
    }
  }

  renderFierceLivingBlade(currentLen, seed) {
    // Atualiza a textura pixel-a-pixel a 30Hz (em vez de 60Hz) mantendo fluidez com metade do custo de CPU
    this._bladeRenderTick = ((this._bladeRenderTick || 0) + 1) & 1;
    if (this._bladeRenderTick === 1 && currentLen > 8) return;
    const w = this.bladeLocalCanvas.width;
    const h = this.bladeLocalCanvas.height;
    this.bladeLocalCtx.clearRect(0, 0, w, h);
    this.bladeLocalCtx.imageSmoothingEnabled = false;

    const noiseTime = this.noiseTime;
    const len = Math.max(2, Math.min(BLADE_MAX_LEN, currentLen));
    const startX = 2;
    const centerY = Math.floor(h * 0.5);
    const baseHalfW = BLADE_BASE_W * 0.5;
    const tipHalfW = 0.5;
    const noiseTick = Math.floor(noiseTime * 40);

    for (let lx = 0; lx < len; lx++) {
      let nominalHalfW = baseHalfW;
      let taperProgress = 0;

      if (lx >= BLADE_STRAIGHT_LEN) {
        const curveSpan = Math.max(1, (BLADE_MAX_LEN - 1) - BLADE_STRAIGHT_LEN);
        taperProgress = Math.min(1, (lx - BLADE_STRAIGHT_LEN) / curveSpan);
        const curveFactor = 1 - Math.pow(taperProgress, 1.35);
        nominalHalfW = tipHalfW + (baseHalfW - tipHalfW) * curveFactor;
      }

      const tremor =
        Math.sin(lx * 0.72 - noiseTime * 68 + seed) * 1.45 * (1 - taperProgress * 0.5) +
        Math.cos(lx * 1.45 - noiseTime * 86 + seed * 1.9) * 0.85 * (1 - taperProgress * 0.55);

      const effectiveHalfW = Math.max(0.5, nominalHalfW + tremor);
      const minY = Math.max(0, Math.floor(centerY - effectiveHalfW - 1));
      const maxY = Math.min(h - 1, Math.ceil(centerY + effectiveHalfW + 1));

      for (let py = minY; py <= maxY; py++) {
        const absY = Math.abs(py - centerY);
        const fierceEdge =
          Math.sin(lx * 1.1 + py * 1.6 - noiseTime * 75 + seed) * 0.75 +
          Math.cos(lx * 2.1 - py * 1.2 + noiseTime * 62) * 0.45;

        if (absY > effectiveHalfW + fierceEdge * (1 - taperProgress * 0.45)) continue;

        this.bladeLocalCtx.fillStyle = getBladeBandColor(absY, effectiveHalfW, taperProgress, noiseTick, lx, py, seed);
        this.bladeLocalCtx.fillRect(startX + lx, py, 1, 1);
      }
    }
  }

  renderRotatedBlade(angleRad) {
    this.bladeRotCtx.clearRect(0, 0, 108, 108);
    this.bladeRotCtx.imageSmoothingEnabled = false;
    this.bladeRotCtx.save();
    this.bladeRotCtx.translate(54, 54);
    this.bladeRotCtx.rotate(angleRad);
    this.bladeRotCtx.drawImage(this.bladeLocalCanvas, -2, -Math.floor(this.bladeLocalCanvas.height * 0.5));
    this.bladeRotCtx.restore();
  }

  renderTrail(ctx) {
    if (this.trailSamples.length === 0) return;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    let lastAlphaBucket = -1;

    for (let i = 0; i < this.trailSamples.length; i++) {
      const s = this.trailSamples[i];
      const age = this.time - s.createdAt;
      if (age < 0) continue;

      let alpha = TRAIL_BASE_ALPHA;
      if (age > TRAIL_HOLD_SECONDS) {
        const dissolveRatio = Math.min(1, (age - TRAIL_HOLD_SECONDS) / TRAIL_DISSOLVE_SECONDS);
        alpha = TRAIL_BASE_ALPHA * (1 - dissolveRatio);
      }
      if (alpha <= 0.004) continue;

      const bucket = Math.round(alpha * 25);
      if (bucket !== lastAlphaBucket) {
        lastAlphaBucket = bucket;
        ctx.globalAlpha = bucket / 25;
      }
      ctx.drawImage(this.trailStampCanvas, Math.round(s.x - 6), Math.round(s.y - 6));
    }

    ctx.restore();
  }

  renderFront(ctx) {
    ctx.imageSmoothingEnabled = false;

    const tr = this.active;
    if (tr) {
      if (!tr.bladeActive) {
        for (const b of tr.channelBlobs) {
          this.drawSmallVariedFlame(ctx, b.x, b.y, b.moveAngle, b.scale, b.seed);
        }
      } else {
        for (const bp of tr.backlashParticles) {
          const bProg = bp.age / bp.maxAge;
          ctx.fillStyle = bProg > 0.65 ? PALETTE.red : bp.color;
          ctx.fillRect(Math.round(bp.x), Math.round(bp.y), 1, 1);
        }

        this.renderFierceLivingBlade(tr.bladeLen, tr.seed);
        this.renderRotatedBlade(tr.angle);
        ctx.drawImage(this.bladeRotCanvas, Math.round(this.orbX - 54), Math.round(this.orbY - 54));
      }
    }

    if (this.orbVisible && this.orbFormation > 0.04) {
      const hasActiveBlade = Boolean(tr && tr.bladeActive);
      const bladeAngle = tr ? tr.angle : null;
      this.renderOrb12x12(this.orbFormation, bladeAngle, hasActiveBlade);
      ctx.drawImage(this.orb12Canvas, Math.round(this.orbX - 6), Math.round(this.orbY - 6), 12, 12);
    }

    for (const hb of this.hitBursts) {
      for (const sp of hb.sparks) {
        ctx.fillStyle = sp.color;
        ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1);
      }
    }
  }
}
