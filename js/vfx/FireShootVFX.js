/**
 * FireShootVFX — Disparo de fogo 8px oval limpo giratório + impacto exato de 10 quadros 40×40.
 * Extraído de Fire_Shoot.html.
 */

import { FIRE_BURST_PALETTE, FIRE_IMPACT_FRAME_COUNT, getFireImpactFrame } from './FireImpactCache.js';

export class FireShootVFX {
  constructor() {
    this.ovalCanvas = document.createElement('canvas');
    this.ovalCanvas.width = 8;
    this.ovalCanvas.height = 8;
    this.ovalCtx = this.ovalCanvas.getContext('2d');

    this.rotCanvas = document.createElement('canvas');
    this.rotCanvas.width = 12;
    this.rotCanvas.height = 12;
    this.rotCtx = this.rotCanvas.getContext('2d');

    this.reset();
  }

  reset() {
    this.impacts = [];
  }

  spawnImpact(x, y, scale = 0.85, frameDuration = 0.036) {
    this.impacts.push({
      x,
      y,
      scale,
      age: 0,
      frameDuration,
      totalFrames: FIRE_IMPACT_FRAME_COUNT,
    });
  }

  update(dt, bullets = []) {
    for (const b of bullets) {
      if (b.k !== 'bullet') continue;
      if (b.spinAngle == null) b.spinAngle = Math.atan2(b.vy, b.vx);
      b.spinAngle += 15.0 * dt;
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.age += dt;
      if (imp.age >= imp.frameDuration * imp.totalFrames) {
        this.impacts.splice(i, 1);
      }
    }
  }

  renderOval8Sprite(flickerPhase) {
    this.ovalCtx.clearRect(0, 0, 8, 8);
    this.ovalCtx.imageSmoothingEnabled = false;

    const cx = 3.5;
    const cy = 3.5;
    const rx = 3.55;
    const ry = 2.25;
    const pulse = 0.5 + 0.5 * Math.sin(flickerPhase);

    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const d = Math.hypot(nx, ny);
        if (d > 1.04) continue;

        let col = FIRE_BURST_PALETTE.red;
        if (d < 0.36 + pulse * 0.08) col = FIRE_BURST_PALETTE.white;
        else if (d < 0.62 + pulse * 0.06) col = FIRE_BURST_PALETTE.yellow;
        else if (d < 0.92) col = FIRE_BURST_PALETTE.orange;

        this.ovalCtx.fillStyle = col;
        this.ovalCtx.fillRect(x, y, 1, 1);
      }
    }
  }

  renderRotatedOval(angleRad) {
    this.rotCtx.clearRect(0, 0, 12, 12);
    this.rotCtx.imageSmoothingEnabled = false;
    this.rotCtx.save();
    this.rotCtx.translate(6, 6);
    this.rotCtx.rotate(angleRad);
    this.rotCtx.drawImage(this.ovalCanvas, -4, -4, 8, 8);
    this.rotCtx.restore();
  }

  render(ctx, timeSec, bullets = []) {
    let hasBullets = false;
    for (let i = 0; i < bullets.length; i++) {
      if (bullets[i].k === 'bullet') { hasBullets = true; break; }
    }

    ctx.imageSmoothingEnabled = false;

    if (hasBullets) {
      this.renderOval8Sprite(timeSec * 28);
      for (const b of bullets) {
        if (b.k !== 'bullet') continue;
        const ang = b.spinAngle != null ? b.spinAngle : Math.atan2(b.vy, b.vx);
        this.renderRotatedOval(ang);
        ctx.drawImage(this.rotCanvas, Math.round(b.x - 6), Math.round(b.y - 6));
      }
    }

    for (const imp of this.impacts) {
      const frameIdx = Math.min(imp.totalFrames - 1, Math.floor(imp.age / imp.frameDuration));
      const sprite = getFireImpactFrame(frameIdx);
      const drawW = Math.round(40 * imp.scale);
      const drawH = Math.round(40 * imp.scale);
      ctx.drawImage(sprite, Math.round(imp.x - drawW * 0.5), Math.round(imp.y - drawH * 0.5), drawW, drawH);
    }
  }
}
