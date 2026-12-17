/**
 * LimboBackground — Fundo Limbo Virtual 3D com grade em profundidade,
 * colunas de códigos caindo em perspectiva, partículas luminosas e vinheta.
 * Extraído de Project_RUSH_Integrado (BG_Limbo).
 */

const GLYPHS = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789ABCDEF$#+-*/=<>{}[]';
const GRID_PLANES = 5;
const H_LINES_PER_PLANE = 3;
const V_LINES_PER_PLANE = 4;
const WORLD_SPAN_X = 2400;
const WORLD_SPAN_Y = 1400;
const MIN_Z = 140;
const MAX_Z = 1900;
const FOCAL_LENGTH = 760;
const OPACITY_SCALE = 0.68;

const BOOT_TIMING = {
  linesStart: 0.0,
  linesEnd: 0.9,
  gradientStart: 0.25,
  gradientEnd: 1.4,
  codesStart: 0.45,
  codesEnd: 1.85,
};

function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / Math.max(0.0001, e1 - e0));
  return t * t * (3 - 2 * t);
}
function randomGlyph() { return GLYPHS[(Math.random() * GLYPHS.length) | 0]; }
function wrapModulo(val, span) {
  const half = span * 0.5;
  return ((((val + half) % span) + span) % span) - half;
}

export class LimboBackground {
  constructor() {
    this.config = {
      cameraSpeed: 0.55,
      gridSpeed: 0.42,
      codeSpeed: 0.85,
      codeDensity: 1.0,
      glowIntensity: 1.05,
    };
    this.bootTime = 0;
    this.elapsed = 0;
    this.worldDriftX = 0;
    this.worldDriftY = 0;
    this.gridPlanes = [];
    this.codeColumns = [];
    this.ambientParticles = [];
    this.reset();
  }

  reset() {
    this.bootTime = 0;
    this.elapsed = 0;
    this.buildGridPlanes();
    this.rebuildCodeColumns();
    this.rebuildParticles();
  }

  getBootFactors() {
    const t = this.bootTime;
    return {
      lines: smoothstep(BOOT_TIMING.linesStart, BOOT_TIMING.linesEnd, t),
      gradient: smoothstep(BOOT_TIMING.gradientStart, BOOT_TIMING.gradientEnd, t),
      codes: smoothstep(BOOT_TIMING.codesStart, BOOT_TIMING.codesEnd, t),
      bgComplete: t >= BOOT_TIMING.codesEnd,
    };
  }

  buildGridPlanes() {
    this.gridPlanes = [];
    for (let p = 0; p < GRID_PLANES; p++) {
      const z = MIN_Z + (p / GRID_PLANES) * (MAX_Z - MIN_Z);
      const hLines = [];
      const vLines = [];
      const thickHIndex = p % H_LINES_PER_PLANE;
      for (let h = 0; h < H_LINES_PER_PLANE; h++) {
        const isThick = h === thickHIndex;
        hLines.push({
          wyBase: ((h + 0.5) / H_LINES_PER_PLANE - 0.5) * WORLD_SPAN_Y,
          bright: isThick ? 1.45 : 0.85,
          thick: isThick,
        });
      }
      const thickVIndex = (p * 2 + 1) % V_LINES_PER_PLANE;
      for (let v = 0; v < V_LINES_PER_PLANE; v++) {
        const isThick = v === thickVIndex;
        vLines.push({
          wxBase: ((v + 0.5) / V_LINES_PER_PLANE - 0.5) * WORLD_SPAN_X,
          bright: isThick ? 1.45 : 0.85,
          thick: isThick,
        });
      }
      this.gridPlanes.push({ z, hLines, vLines });
    }
  }

  createCodeColumn(randomZ = true, randomFallOffset = true) {
    const z = randomZ
      ? MIN_Z + 90 + Math.random() * (MAX_Z - MIN_Z - 90)
      : MAX_Z - Math.random() * 140;
    const wx = (Math.random() - 0.5) * WORLD_SPAN_X * 0.92;
    const length = 10 + ((Math.random() * 18) | 0);
    const worldSpacingY = 22 + Math.random() * 10;
    const fallSpeedWorld = 65 + Math.random() * 95;
    const wyHead = randomFallOffset
      ? (Math.random() - 0.5) * WORLD_SPAN_Y
      : -WORLD_SPAN_Y * 0.55 - Math.random() * 180;
    const chars = Array.from({ length }, () => ({
      ch: randomGlyph(),
      flicker: 0.06 + Math.random() * 0.32,
    }));
    return {
      wx, wyHead, z, length, worldSpacingY, fallSpeedWorld, chars,
      pulsePhase: Math.random() * Math.PI * 2,
      pulseSpeed: 0.5 + Math.random() * 0.85,
      baseAlpha: 0.22 + Math.random() * 0.42,
    };
  }

  rebuildCodeColumns() {
    const count = Math.max(12, Math.round(24 * this.config.codeDensity));
    this.codeColumns = Array.from({ length: count }, () => this.createCodeColumn(true, true));
  }

  rebuildParticles() {
    this.ambientParticles = Array.from({ length: 28 }, () => ({
      wx: (Math.random() - 0.5) * WORLD_SPAN_X,
      wy: (Math.random() - 0.5) * WORLD_SPAN_Y,
      z: MIN_Z + Math.random() * (MAX_Z - MIN_Z),
      size: 1.2 + Math.random() * 1.6,
      twinkle: Math.random() * Math.PI * 2,
    }));
  }

  project(wx, wy, z, width, height) {
    const scale = FOCAL_LENGTH / Math.max(MIN_Z, z);
    return { x: width * 0.5 + wx * scale, y: height * 0.5 + wy * scale, scale };
  }

  updateAndDraw(ctx, width, height, dt) {
    this.bootTime += dt;
    this.elapsed += dt;
    const boot = this.getBootFactors();

    // 1. Fundo radial mais escuro e profundo
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    if (boot.gradient > 0.001) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const maxRadius = Math.hypot(cx, cy) * 1.08;
      const g = this.config.glowIntensity * OPACITY_SCALE * boot.gradient;
      const grad = ctx.createRadialGradient(cx, cy, Math.min(width, height) * 0.03, cx, cy, maxRadius);
      grad.addColorStop(0.0, `rgb(${Math.min(255, Math.round(14 * g + 2 * boot.gradient))}, ${Math.min(255, Math.round(34 * g + 4 * boot.gradient))}, ${Math.min(255, Math.round(82 * g + 8 * boot.gradient))})`);
      grad.addColorStop(0.28, `rgb(${Math.round(7 * g + 1 * boot.gradient)}, ${Math.round(18 * g + 3 * boot.gradient)}, ${Math.round(48 * g + 6 * boot.gradient)})`);
      grad.addColorStop(0.58, `rgb(${Math.round(2 * boot.gradient)}, ${Math.round(6 * boot.gradient)}, ${Math.round(16 * boot.gradient)})`);
      grad.addColorStop(0.82, `rgb(${Math.round(1 * boot.gradient)}, ${Math.round(2 * boot.gradient)}, ${Math.round(6 * boot.gradient)})`);
      grad.addColorStop(1.0, 'rgb(0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Grade 3D em profundidade
    const camVel = dt * this.config.cameraSpeed * 260;
    this.worldDriftX += dt * 42 * this.config.gridSpeed;
    this.worldDriftY += dt * 42 * this.config.gridSpeed;

    if (boot.lines > 0.001) {
      const g = this.config.glowIntensity * OPACITY_SCALE * boot.lines;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const plane of this.gridPlanes) {
        plane.z -= camVel;
        if (plane.z < MIN_Z) plane.z += MAX_Z - MIN_Z;
        const depthNorm = 1 - (plane.z - MIN_Z) / (MAX_Z - MIN_Z);
        const fadeNear = Math.min(1, (plane.z - MIN_Z) / 140);
        const fadeFar = Math.min(1, (MAX_Z - plane.z) / 260);
        const planeAlpha = Math.max(0, fadeNear * fadeFar) * (0.05 + depthNorm * 0.14) * g;
        if (planeAlpha <= 0.0015) continue;

        const scale = FOCAL_LENGTH / plane.z;
        const baseWidth = Math.max(0.55, Math.min(2.2, 0.55 + depthNorm * 1.1));
        const thickWidth = Math.max(1.8, Math.min(5.5, 1.8 + depthNorm * 3.2));

        for (const h of plane.hLines) {
          const wy = wrapModulo(h.wyBase + this.worldDriftY, WORLD_SPAN_Y);
          const screenY = height * 0.5 + wy * scale;
          if (screenY < -20 || screenY > height + 20) continue;
          ctx.lineWidth = h.thick ? thickWidth : baseWidth;
          const alpha = Math.min(0.5 * OPACITY_SCALE * boot.lines, planeAlpha * h.bright);
          ctx.strokeStyle = `rgba(78, 188, 255, ${alpha.toFixed(4)})`;
          ctx.beginPath(); ctx.moveTo(0, screenY); ctx.lineTo(width, screenY); ctx.stroke();
        }
        for (const v of plane.vLines) {
          const wx = wrapModulo(v.wxBase + this.worldDriftX, WORLD_SPAN_X);
          const screenX = width * 0.5 + wx * scale;
          if (screenX < -20 || screenX > width + 20) continue;
          ctx.lineWidth = v.thick ? thickWidth : baseWidth;
          const alpha = Math.min(0.5 * OPACITY_SCALE * boot.lines, planeAlpha * v.bright);
          ctx.strokeStyle = `rgba(78, 188, 255, ${alpha.toFixed(4)})`;
          ctx.beginPath(); ctx.moveTo(screenX, 0); ctx.lineTo(screenX, height); ctx.stroke();
        }
      }
      ctx.restore();
    } else {
      for (const plane of this.gridPlanes) {
        plane.z -= camVel;
        if (plane.z < MIN_Z) plane.z += MAX_Z - MIN_Z;
      }
    }

    // 3. Códigos caindo em profundidade
    if (boot.codes > 0.001) {
      const g = this.config.glowIntensity * OPACITY_SCALE * boot.codes;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.codeColumns.length; i++) {
        const col = this.codeColumns[i];
        col.z -= camVel;
        col.wyHead += col.fallSpeedWorld * this.config.codeSpeed * dt * (0.35 + 0.65 * boot.codes);
        if (col.z < MIN_Z + 12) { this.codeColumns[i] = this.createCodeColumn(false, true); continue; }
        const totalH = col.length * col.worldSpacingY;
        if (col.wyHead - totalH > WORLD_SPAN_Y * 0.55) col.wyHead = -WORLD_SPAN_Y * 0.55 - Math.random() * 140;

        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * col.pulseSpeed + col.pulsePhase);
        const colHi = pulse > 0.66 ? 1 + (pulse - 0.66) * 2.5 : 1;
        const depthFade = Math.max(0, Math.min(1, (col.z - MIN_Z - 12) / 150) * Math.min(1, (MAX_Z - col.z) / 280));
        if (depthFade <= 0.01) continue;

        const headProj = this.project(col.wx, col.wyHead, col.z, width, height);
        const fontPx = Math.max(8, Math.min(34, Math.round(13 * headProj.scale)));
        ctx.font = `${fontPx}px "Consolas", "Courier New", monospace`;

        for (let j = 0; j < col.length; j++) {
          const cell = col.chars[j];
          cell.flicker -= dt;
          if (cell.flicker <= 0) {
            cell.flicker = 0.06 + Math.random() * 0.34;
            if (Math.random() < 0.35) cell.ch = randomGlyph();
          }
          const wy = col.wyHead - j * col.worldSpacingY;
          const proj = this.project(col.wx, wy, col.z, width, height);
          if (proj.x < -40 || proj.x > width + 40 || proj.y < -40 || proj.y > height + 40) continue;
          const trail = 1 - (j / col.length) * 0.75;
          const headBoost = j === 0 ? 1.35 : 1.0;
          const alpha = Math.min(0.92 * OPACITY_SCALE * boot.codes, col.baseAlpha * trail * headBoost * colHi * depthFade * g);
          if (j === 0 && pulse > 0.66) ctx.fillStyle = `rgba(215, 250, 255, ${Math.min(1, alpha * 1.15).toFixed(4)})`;
          else if (pulse > 0.66) ctx.fillStyle = `rgba(92, 224, 255, ${alpha.toFixed(4)})`;
          else ctx.fillStyle = `rgba(64, 168, 242, ${(alpha * 0.82).toFixed(4)})`;
          ctx.fillText(cell.ch, proj.x, proj.y);
        }
      }
      ctx.restore();

      // 4. Partículas passando
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of this.ambientParticles) {
        p.z -= camVel * 0.85;
        p.wy += dt * 18 * this.config.codeSpeed;
        p.twinkle += dt * 2.2;
        if (p.z < MIN_Z) {
          p.z = MAX_Z;
          p.wx = (Math.random() - 0.5) * WORLD_SPAN_X;
          p.wy = (Math.random() - 0.5) * WORLD_SPAN_Y;
        }
        const proj = this.project(p.wx, p.wy, p.z, width, height);
        if (proj.x < 0 || proj.x > width || proj.y < 0 || proj.y > height) continue;
        const fade = Math.min(1, (p.z - MIN_Z) / 140) * Math.min(1, (MAX_Z - p.z) / 240);
        const twinkle = 0.5 + 0.5 * Math.sin(p.twinkle);
        const alpha = fade * twinkle * 0.24 * g;
        ctx.fillStyle = `rgba(155, 232, 255, ${alpha.toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(proj.x, proj.y, Math.max(0.8, p.size * proj.scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Vinheta nas bordas
    if (boot.gradient > 0.001) {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const outerR = Math.hypot(cx, cy);
      const vig = ctx.createRadialGradient(cx, cy, outerR * 0.32, cx, cy, outerR);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(0.75, `rgba(1, 3, 9, ${(0.35 * boot.gradient).toFixed(4)})`);
      vig.addColorStop(1, `rgba(0, 0, 0, ${(0.84 * boot.gradient).toFixed(4)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    }

    return boot;
  }
}
