/**
 * ElectroPlasmaVFX — Esfera de energia 12×12 ciano com anel inteiro pulsante
 * (expande e retrai continuamente) e raios elétricos amarelos puxando o anel de volta.
 * Extraído de Eletro_Plasma_Esphere.html.
 */

const CYCLE_DURATION = 1.05;
const PEAK_EXPAND_T = 0.52;
const RING_MIN_R = 6.2;
const RING_MAX_R = 23.0;

function createPullBolt(fromX, fromY, toX, toY, steps = 6, spread = 2.1, maxAge = 0.075) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;

  const pts = [{ x: fromX, y: fromY }];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const env = Math.sin(t * Math.PI);
    const offset = (Math.random() - 0.5) * 2 * spread * env;
    pts.push({
      x: fromX + dx * t + nx * offset,
      y: fromY + dy * t + ny * offset,
    });
  }
  pts.push({ x: toX, y: toY });

  return { pts, age: 0, maxAge, bright: Math.random() > 0.3 };
}

function drawPixelLine(targetCtx, x0, y0, x1, y1, color) {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);

  targetCtx.fillStyle = color;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    targetCtx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
}

function getRingExtensionFactor(cycleTime) {
  if (cycleTime <= PEAK_EXPAND_T) {
    const p = cycleTime / PEAK_EXPAND_T;
    return 1 - Math.pow(1 - p, 1.5);
  }
  const retP = Math.min(1, (cycleTime - PEAK_EXPAND_T) / (CYCLE_DURATION - PEAK_EXPAND_T));
  return Math.pow(1 - retP, 1.45);
}

export class ElectroPlasmaVFX {
  constructor() {
    this.orbSpriteCanvas = document.createElement('canvas');
    this.orbSpriteCanvas.width = 12;
    this.orbSpriteCanvas.height = 12;
    this.orbSpriteCtx = this.orbSpriteCanvas.getContext('2d');
    this.reset();
  }

  reset() {
    this.orbs = new Map();
  }

  getOrbState(proj) {
    let st = this.orbs.get(proj);
    if (!st) {
      st = {
        cycleTime: Math.random() * 0.25,
        ringRadius: RING_MIN_R,
        bolts: [],
        boltTimer: 0,
      };
      this.orbs.set(proj, st);
    }
    return st;
  }

  update(dt, projectiles = []) {
    if (this.orbs.size > 0) {
      const alive = new Set(projectiles);
      for (const key of this.orbs.keys()) {
        if (!alive.has(key)) this.orbs.delete(key);
      }
    }

    for (const proj of projectiles) {
      if (proj.k !== 'spark') continue;
      const st = this.getOrbState(proj);

      st.cycleTime += dt;
      if (st.cycleTime >= CYCLE_DURATION) st.cycleTime %= CYCLE_DURATION;

      const ext = getRingExtensionFactor(st.cycleTime);
      st.ringRadius = RING_MIN_R + (RING_MAX_R - RING_MIN_R) * ext;

      st.boltTimer += dt;
      while (st.boltTimer >= 0.024) {
        st.boltTimer -= 0.024;
        if (st.ringRadius > RING_MIN_R + 1.5) {
          const ang = Math.random() * Math.PI * 2;
          const startR = Math.max(2.0, st.ringRadius - 0.5);
          const endR = 4.2;
          st.bolts.push(
            createPullBolt(
              Math.cos(ang) * startR,
              Math.sin(ang) * startR,
              Math.cos(ang) * endR,
              Math.sin(ang) * endR,
              6,
              2.1,
              0.075
            )
          );
        }
      }

      for (let i = st.bolts.length - 1; i >= 0; i--) {
        st.bolts[i].age += dt;
        if (st.bolts[i].age >= st.bolts[i].maxAge) st.bolts.splice(i, 1);
      }
    }
  }

  renderOrbSprite12x12(returningFactor) {
    this.orbSpriteCtx.clearRect(0, 0, 12, 12);
    this.orbSpriteCtx.imageSmoothingEnabled = false;

    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        const dx = x - 5.5;
        const dy = y - 5.5;
        const dist = Math.hypot(dx, dy);
        if (dist > 5.75) continue;

        let color;
        if (returningFactor > 0.65 && dist < 2.8) color = '#ffffff';
        else if (dist > 4.35) color = returningFactor > 0.5 ? '#1cf7f2' : '#0ec4bf';
        else if (dist > 2.15) color = returningFactor > 0.5 ? '#8cfef9' : '#2be5df';
        else color = '#ffffff';

        this.orbSpriteCtx.fillStyle = color;
        this.orbSpriteCtx.fillRect(x, y, 1, 1);
      }
    }
  }

  drawPulsingRing(ctx, ox, oy, radius, timeSec) {
    if (radius <= RING_MIN_R + 0.4) return;

    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 18);
    const alpha = 0.28 + pulse * 0.72;
    const isBrightPeak = pulse > 0.65;

    const steps = Math.max(40, Math.round(radius * 8));
    const visited = new Set();

    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = Math.round(ox + Math.cos(a) * radius);
      const py = Math.round(oy + Math.sin(a) * radius);
      const key = `${px},${py}`;

      if (!visited.has(key)) {
        visited.add(key);
        ctx.fillStyle = isBrightPeak
          ? `rgba(170, 255, 252, ${alpha.toFixed(3)})`
          : `rgba(22, 245, 240, ${alpha.toFixed(3)})`;
        ctx.fillRect(px, py, 1, 1);
      }

      if (isBrightPeak) {
        const rx = Math.round(ox + Math.cos(a) * (radius + 0.85));
        const ry = Math.round(oy + Math.sin(a) * (radius + 0.85));
        ctx.fillStyle = `rgba(22, 245, 240, ${(alpha * 0.65).toFixed(3)})`;
        ctx.fillRect(rx, ry, 1, 1);
      }
    }
  }

  render(ctx, timeSec, projectiles = []) {
    ctx.imageSmoothingEnabled = false;

    for (const proj of projectiles) {
      if (proj.k !== 'spark') continue;
      const st = this.getOrbState(proj);

      this.drawPulsingRing(ctx, proj.x, proj.y, st.ringRadius, timeSec);

      for (const b of st.bolts) {
        if (b.age >= b.maxAge) continue;
        const col = b.bright ? '#fff570' : '#ffd000';
        for (let i = 0; i < b.pts.length - 1; i++) {
          drawPixelLine(
            ctx,
            proj.x + b.pts[i].x,
            proj.y + b.pts[i].y,
            proj.x + b.pts[i + 1].x,
            proj.y + b.pts[i + 1].y,
            col
          );
        }
      }

      const t = st.cycleTime;
      const isOutgoing = t <= PEAK_EXPAND_T;
      let scale = 1.0;
      let returningFactor = 0;
      if (isOutgoing) {
        const outP = t / PEAK_EXPAND_T;
        scale = 1.0 - 0.24 * outP;
      } else {
        const retP = (t - PEAK_EXPAND_T) / (CYCLE_DURATION - PEAK_EXPAND_T);
        scale = 0.76 + 0.44 * retP;
        returningFactor = retP;
      }

      this.renderOrbSprite12x12(returningFactor);
      const drawSize = Math.max(8, Math.round(12 * scale));
      ctx.drawImage(
        this.orbSpriteCanvas,
        Math.round(proj.x - drawSize * 0.5),
        Math.round(proj.y - drawSize * 0.5),
        drawSize,
        drawSize
      );
    }
  }
}
