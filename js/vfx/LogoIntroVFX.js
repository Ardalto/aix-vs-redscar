/**
 * LogoIntroVFX — Montagem direta por fragmentos da silhueta de Logo_principal.png,
 * condensação, detonação com ondas de choque/faíscas e brilho polido (sheen).
 * Extraído de Project_RUSH_Integrado em módulo ES isolado.
 */

export class LogoIntroVFX {
  constructor(targetCtx, viewW = 1280, viewH = 720) {
    this.ctx = targetCtx;
    this.viewW = viewW;
    this.viewH = viewH;

    this.MAX_SPARKS = 100;

    this.logoBuffer = document.createElement('canvas');
    this.logoCtx = this.logoBuffer.getContext('2d');

    this.silhouetteBuffer = document.createElement('canvas');
    this.silCtx = this.silhouetteBuffer.getContext('2d');

    this.sheenBuffer = document.createElement('canvas');
    this.sheenCtx = this.sheenBuffer.getContext('2d');

    this.whiteGlowSprite = this.createGlowSprite(64, '255, 255, 255');
    this.cyanGlowSprite = this.createGlowSprite(64, '56, 189, 248');

    this.fragments = [];
    this.ambientParticles = [];
    this.snapFlashes = [];
    this.sparks = [];
    this.shockwaves = [];

    this.state = 'IDLE';
    this.timer = 0;
    this.elapsedTime = 0;
    this.hasStarted = false;

    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.logoScale = 1;
    this.logoAlpha = 0;
    this.fullSilhouetteAlpha = 0;
    this.sheenProgress = -0.5;
    this.sheenTriggered = false;
    this.rawImage = null;
    this.fragmentTemplates = [];
  }

  createGlowSprite(size, rgb) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const gctx = c.getContext('2d');
    const half = size / 2;
    const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, `rgba(${rgb}, 0.95)`);
    grad.addColorStop(0.35, `rgba(${rgb}, 0.45)`);
    grad.addColorStop(1.0, `rgba(${rgb}, 0)`);
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, size, size);
    return c;
  }

  resize(viewW, viewH) {
    if (this.viewW === viewW && this.viewH === viewH && this.fragmentTemplates.length) return;
    this.viewW = Math.max(320, viewW);
    this.viewH = Math.max(240, viewH);
    if (this.rawImage) {
      const wasDone = this.state === 'DETONATION';
      this.prepareLogoAssets(this.rawImage);
      if (wasDone) {
        this.logoAlpha = 1;
        this.logoScale = 1;
        this.fullSilhouetteAlpha = 0;
        this.flashAlpha = 0;
        this.shakeIntensity = 0;
      } else if (this.hasStarted) {
        this.start();
      }
    }
  }

  setImage(img) {
    if (!img || !img.complete || !(img.naturalWidth || img.width)) return false;
    this.rawImage = img;
    this.prepareLogoAssets(img);
    return this.fragmentTemplates.length > 0;
  }

  reset() {
    this.state = 'IDLE';
    this.timer = 0;
    this.elapsedTime = 0;
    this.hasStarted = false;
    this.fragments.length = 0;
    this.ambientParticles.length = 0;
    this.snapFlashes.length = 0;
    this.sparks.length = 0;
    this.shockwaves.length = 0;
    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.logoScale = 1;
    this.logoAlpha = 0;
    this.fullSilhouetteAlpha = 0;
    this.sheenProgress = -0.5;
    this.sheenTriggered = false;
  }

  skipToRevealed() {
    if (!this.rawImage) return;
    if (!this.fragmentTemplates.length) this.prepareLogoAssets(this.rawImage);
    this.hasStarted = true;
    this.state = 'DETONATION';
    this.elapsedTime = 3.5;
    this.timer = 1.5;
    this.logoAlpha = 1;
    this.logoScale = 1;
    this.fullSilhouetteAlpha = 0;
    this.flashAlpha = 0;
    this.shakeIntensity = 0;
  }

  prepareLogoAssets(img) {
    const natW = img.naturalWidth || img.width || 1024;
    const natH = img.naturalHeight || img.height || 462;
    const targetW = Math.min(this.viewW * (this.viewW < this.viewH ? 0.92 : 0.69), 810);
    const scale = targetW / natW;

    this.logoW = Math.max(1, Math.floor(natW * scale));
    this.logoH = Math.max(1, Math.floor(natH * scale));
    this.logoX = Math.floor((this.viewW - this.logoW) * 0.5);
    this.logoY = Math.floor(this.viewH * 0.36 - this.logoH * 0.5);

    [this.logoBuffer, this.silhouetteBuffer, this.sheenBuffer].forEach((c) => {
      c.width = this.logoW;
      c.height = this.logoH;
    });

    this.logoCtx.clearRect(0, 0, this.logoW, this.logoH);
    this.logoCtx.globalCompositeOperation = 'source-over';
    this.logoCtx.drawImage(img, 0, 0, this.logoW, this.logoH);

    this.silCtx.clearRect(0, 0, this.logoW, this.logoH);
    this.silCtx.globalCompositeOperation = 'source-over';
    this.silCtx.drawImage(img, 0, 0, this.logoW, this.logoH);
    this.silCtx.globalCompositeOperation = 'source-in';
    this.silCtx.fillStyle = '#ffffff';
    this.silCtx.fillRect(0, 0, this.logoW, this.logoH);
    this.silCtx.globalCompositeOperation = 'source-over';

    this.buildSilhouetteFragments();
  }

  buildSilhouetteFragments() {
    this.fragmentTemplates = [];
    const columns = 20;
    const rows = 13;

    for (let row = 0; row < rows; row++) {
      const sy = Math.floor((row * this.logoH) / rows);
      const ey = Math.floor(((row + 1) * this.logoH) / rows);
      const sh = Math.max(1, ey - sy);

      for (let col = 0; col < columns; col++) {
        const sx = Math.floor((col * this.logoW) / columns);
        const ex = Math.floor(((col + 1) * this.logoW) / columns);
        const sw = Math.max(1, ex - sx);

        const fragmentCanvas = document.createElement('canvas');
        fragmentCanvas.width = sw;
        fragmentCanvas.height = sh;
        const fragmentCtx = fragmentCanvas.getContext('2d');
        if (!fragmentCtx) continue;
        fragmentCtx.drawImage(this.silhouetteBuffer, sx, sy, sw, sh, 0, 0, sw, sh);

        this.fragmentTemplates.push({
          canvas: fragmentCanvas,
          targetX: this.logoX + sx,
          targetY: this.logoY + sy,
          w: sw,
          h: sh,
          pivotX: this.logoX + sx + sw * 0.5,
          pivotY: this.logoY + sy + sh * 0.5,
          sizeCategory: Math.max(sw, sh),
        });
      }
    }
  }

  start() {
    if (!this.fragmentTemplates || !this.fragmentTemplates.length) return;
    this.state = 'ASSEMBLE';
    this.timer = 0;
    this.elapsedTime = 0;
    this.hasStarted = true;
    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.logoScale = 1;
    this.logoAlpha = 0;
    this.fullSilhouetteAlpha = 0;
    this.sheenProgress = -0.4;
    this.sheenTriggered = false;
    this.shockwaves.length = 0;
    this.sparks.length = 0;
    this.snapFlashes.length = 0;
    this.fragments.length = 0;
    this.ambientParticles.length = 0;

    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;
    const maxRadius = Math.hypot(this.viewW, this.viewH) * 0.62;
    const total = this.fragmentTemplates.length;

    for (let i = 0; i < total; i++) {
      const tpl = this.fragmentTemplates[i];
      const angle = Math.random() * Math.PI * 2;
      const dist = (0.35 + Math.random() * 0.65) * maxRadius;
      const startPivotX = cx + Math.cos(angle) * dist;
      const startPivotY = cy + Math.sin(angle) * dist;
      const orderRatio = i / total;

      this.fragments.push({
        tpl,
        x: startPivotX,
        y: startPivotY,
        startX: startPivotX,
        startY: startPivotY,
        angle: (Math.random() - 0.5) * 1.4,
        startAngle: (Math.random() - 0.5) * 1.5,
        scale: 0.75 + Math.random() * 0.55,
        startScale: 0.75 + Math.random() * 0.55,
        alpha: 0,
        maxAlpha: 0.95,
        assembleStart: orderRatio * 0.10,
        assembleDur: 0.34 + Math.random() * 0.14,
        swirlSign: Math.random() > 0.5 ? 1 : -1,
        snapped: false,
        snapPulse: 0,
      });
    }
  }

  triggerDetonation() {
    this.state = 'DETONATION';
    this.timer = 0;
    this.logoScale = 1.36;
    this.logoAlpha = 1;
    this.fullSilhouetteAlpha = 1;
    this.flashAlpha = 0.85;
    this.shakeIntensity = 22;

    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;
    const maxR = Math.max(this.viewW, this.viewH) * 0.82;

    this.shockwaves.push(
      { x: cx, y: cy, radius: 18, maxRadius: maxR, alpha: 1, lineWidth: 14, color: '#ffffff', speed: 2400 },
      { x: cx, y: cy, radius: 10, maxRadius: maxR * 0.78, alpha: 0.85, lineWidth: 5, color: '#38bdf8', speed: 1750 }
    );

    const colors = ['#ffffff', '#38bdf8', '#fb923c', '#facc15'];
    for (let i = 0; i < this.MAX_SPARKS; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 380 + Math.random() * 1400;
      this.sparks.push({
        x: cx + (Math.random() - 0.5) * (this.logoW * 0.45),
        y: cy + (Math.random() - 0.5) * (this.logoH * 0.25),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.5 + Math.random() * 2.8,
        alpha: 1,
        decay: 1.3 + Math.random() * 1.5,
        color: colors[i % colors.length],
      });
    }
  }

  easeViolentSnap(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.pow(1 - t, 3.6);
  }

  update(dt) {
    if (this.state === 'IDLE') return;
    this.timer += dt;
    this.elapsedTime += dt;

    if (this.state === 'ASSEMBLE') {
      const totalDur = 1.25;
      let snappedCount = 0;

      for (let i = 0; i < this.fragments.length; i++) {
        const f = this.fragments[i];
        f.alpha = f.maxAlpha;

        if (f.snapped) {
          snappedCount++;
          if (f.snapPulse > 0) f.snapPulse = Math.max(0, f.snapPulse - dt * 4.5);
          continue;
        }

        const localT = (this.timer - f.assembleStart) / f.assembleDur;
        if (localT <= 0) {
          f.angle += f.swirlSign * 1.1 * dt;
        } else if (localT < 1) {
          const eased = this.easeViolentSnap(localT);
          const arc = Math.sin(localT * Math.PI) * (1 - localT) * 45 * f.swirlSign;
          const dirX = f.tpl.pivotX - f.startX;
          const dirY = f.tpl.pivotY - f.startY;
          const len = Math.hypot(dirX, dirY) || 1;
          const perpX = -dirY / len;
          const perpY = dirX / len;

          f.x = f.startX + dirX * eased + perpX * arc;
          f.y = f.startY + dirY * eased + perpY * arc;
          f.angle = f.startAngle * (1 - eased);
          f.scale = f.startScale + (1 - f.startScale) * eased;
        } else {
          f.x = f.tpl.pivotX;
          f.y = f.tpl.pivotY;
          f.angle = 0;
          f.scale = 1;
          f.snapped = true;
          f.snapPulse = 1;
          snappedCount++;
          if (i % 4 === 0) {
            this.snapFlashes.push({
              x: f.tpl.pivotX,
              y: f.tpl.pivotY,
              radius: 4 + f.tpl.sizeCategory * 0.25,
              alpha: 0.75,
            });
          }
        }
      }

      const completionRatio = snappedCount / Math.max(1, this.fragments.length);
      this.shakeIntensity = completionRatio * 4.5;

      if (this.timer >= totalDur || snappedCount === this.fragments.length) {
        for (const f of this.fragments) {
          f.x = f.tpl.pivotX; f.y = f.tpl.pivotY; f.angle = 0; f.scale = 1; f.snapped = true;
        }
        this.state = 'CONDENSE';
        this.timer = 0;
        this.fullSilhouetteAlpha = 1;
      }
    } else if (this.state === 'CONDENSE') {
      const t = this.timer / 0.15;
      this.logoScale = 1 - Math.sin(t * Math.PI * 0.5) * 0.08;
      this.shakeIntensity = 6;
      if (this.timer >= 0.15) this.triggerDetonation();
    } else if (this.state === 'DETONATION') {
      this.logoScale += (1.0 - this.logoScale) * Math.min(1, dt * 16);
      this.fullSilhouetteAlpha = Math.max(0, this.fullSilhouetteAlpha - dt * 4.8);
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 4.0);
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 55);

      if (this.timer >= 1.0 && !this.sheenTriggered) {
        this.sheenTriggered = true;
        this.sheenProgress = -0.35;
      }
      if (this.sheenTriggered && this.sheenProgress < 1.5) {
        this.sheenProgress += dt * 1.5;
      }
    }

    for (let i = this.snapFlashes.length - 1; i >= 0; i--) {
      const sf = this.snapFlashes[i];
      sf.radius += 55 * dt;
      sf.alpha -= 4.2 * dt;
      if (sf.alpha <= 0) this.snapFlashes.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += sw.speed * dt;
      sw.alpha = Math.max(0, 1 - sw.radius / sw.maxRadius);
      sw.lineWidth *= 0.94;
      if (sw.alpha <= 0.01) this.shockwaves.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.93;
      sp.vy *= 0.93;
      sp.alpha -= sp.decay * dt;
      if (sp.alpha <= 0) this.sparks.splice(i, 1);
    }
  }

  render(targetCtx) {
    const ctx = targetCtx;
    ctx.save();
    if (this.shakeIntensity > 0.1) {
      ctx.translate(
        (Math.random() - 0.5) * this.shakeIntensity * 2,
        (Math.random() - 0.5) * this.shakeIntensity * 2
      );
    }

    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;

    if (this.shockwaves.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const sw of this.shockwaves) {
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = sw.alpha;
        ctx.lineWidth = sw.lineWidth;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.logoAlpha > 0) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(this.logoScale, this.logoScale);
      ctx.translate(-cx, -cy);
      ctx.globalAlpha = this.logoAlpha;
      ctx.drawImage(this.logoBuffer, this.logoX, this.logoY);
      if (this.sheenTriggered && this.sheenProgress > -0.35 && this.sheenProgress < 1.5) {
        this.renderSheenPass(ctx);
      }
      ctx.restore();
    }

    if (this.state === 'ASSEMBLE') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const f of this.fragments) {
        if (f.alpha <= 0.02) continue;
        const tpl = f.tpl;
        const localCx = tpl.pivotX - tpl.targetX;
        const localCy = tpl.pivotY - tpl.targetY;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        const ps = f.scale + f.snapPulse * 0.14;
        ctx.scale(ps, ps);
        ctx.globalAlpha = Math.min(1, f.alpha + f.snapPulse * 0.25);
        ctx.drawImage(tpl.canvas, -localCx, -localCy);
        ctx.restore();
      }
      for (const sf of this.snapFlashes) {
        const d = sf.radius * 2;
        ctx.globalAlpha = Math.max(0, sf.alpha);
        ctx.drawImage(this.cyanGlowSprite, sf.x - sf.radius, sf.y - sf.radius, d, d);
      }
      ctx.restore();
    }

    if (this.fullSilhouetteAlpha > 0.01) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(this.logoScale, this.logoScale);
      ctx.translate(-cx, -cy);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.fullSilhouetteAlpha * 0.35;
      const glowW = this.logoW * 1.12;
      const glowH = this.logoH * 1.12;
      ctx.drawImage(
        this.whiteGlowSprite,
        this.logoX - (glowW - this.logoW) * 0.5,
        this.logoY - (glowH - this.logoH) * 0.5,
        glowW,
        glowH
      );
      ctx.globalAlpha = this.fullSilhouetteAlpha;
      ctx.drawImage(this.silhouetteBuffer, this.logoX, this.logoY);
      ctx.restore();
    }

    if (this.sparks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const sp of this.sparks) {
        ctx.strokeStyle = sp.color;
        ctx.globalAlpha = Math.max(0, sp.alpha);
        ctx.lineWidth = sp.size;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - sp.vx * 0.025, sp.y - sp.vy * 0.025);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
    ctx.restore();
  }

  renderSheenPass(targetCtx) {
    const sCtx = this.sheenCtx;
    const w = this.logoW;
    const h = this.logoH;
    sCtx.save();
    sCtx.globalCompositeOperation = 'copy';
    sCtx.clearRect(0, 0, w, h);
    sCtx.drawImage(this.logoBuffer, 0, 0);
    sCtx.globalCompositeOperation = 'source-in';
    const beamX = this.sheenProgress * (w + h * 0.6) - h * 0.3;
    const beamWidth = w * 0.22;
    const grad = sCtx.createLinearGradient(beamX - beamWidth, 0, beamX + beamWidth, h * 0.45);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.35, 'rgba(224, 242, 254, 0.25)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.65, 'rgba(224, 242, 254, 0.25)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, w, h);
    sCtx.restore();

    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.drawImage(this.sheenBuffer, this.logoX, this.logoY);
    targetCtx.restore();
  }
}
