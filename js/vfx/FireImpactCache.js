/**
 * FireImpactCache — cache pré-renderizado dos 10 quadros 40×40 do impacto frontal 16-bit.
 * Extraído de Fire_Shoot.html e Flame_tower.html (mesma tabela REF_FRAMES / SPARK_DEFS).
 */

export const FIRE_BURST_PALETTE = {
  white: '#fffbe8',
  yellow: '#ffe238',
  orange: '#ff7800',
  red: '#d81b00',
  coreVoid: '#240300',
};

const REF_FRAMES = [
  { outerR: 4.5,  innerR: 0.0,  whiteR: 2.2, yellowR: 3.3, orangeR: 4.3,  debris: 0.0,  voidCore: false, ringMode: false },
  { outerR: 6.8,  innerR: 0.0,  whiteR: 3.1, yellowR: 4.6, orangeR: 6.4,  debris: 0.2,  voidCore: false, ringMode: false },
  { outerR: 9.2,  innerR: 0.0,  whiteR: 3.8, yellowR: 6.0, orangeR: 8.6,  debris: 0.5,  voidCore: false, ringMode: false },
  { outerR: 11.4, innerR: 0.0,  whiteR: 4.4, yellowR: 7.4, orangeR: 10.6, debris: 0.8,  voidCore: false, ringMode: false },
  { outerR: 12.2, innerR: 2.3,  whiteR: 4.6, yellowR: 7.9, orangeR: 11.4, debris: 1.0,  voidCore: true,  ringMode: false },
  { outerR: 12.5, innerR: 5.8,  whiteR: 0.0, yellowR: 2.1, orangeR: 3.8,  debris: 1.0,  voidCore: false, ringMode: true  },
  { outerR: 13.0, innerR: 8.2,  whiteR: 0.0, yellowR: 1.8, orangeR: 3.2,  debris: 0.8,  voidCore: false, ringMode: true  },
  { outerR: 13.4, innerR: 9.8,  whiteR: 0.0, yellowR: 1.4, orangeR: 2.6,  debris: 0.5,  voidCore: false, ringMode: true  },
  { outerR: 13.6, innerR: 10.7, whiteR: 0.0, yellowR: 0.7, orangeR: 2.0,  debris: 0.25, voidCore: false, ringMode: true  },
  { outerR: 13.8, innerR: 11.4, whiteR: 0.0, yellowR: 0.0, orangeR: 1.3,  debris: 0.1,  voidCore: false, ringMode: true  },
];

const SPARK_DEFS = [
  { ang: -0.42, spark: 1.25 },
  { ang: -1.18, spark: 1.18 },
  { ang: -1.62, spark: 1.32 },
  { ang: -2.35, spark: 1.15 },
  { ang: -2.95, spark: 1.10 },
  { ang:  3.05, spark: 1.22 },
  { ang:  2.42, spark: 1.28 },
  { ang:  1.88, spark: 1.16 },
  { ang:  1.24, spark: 1.20 },
  { ang:  0.62, spark: 1.12 },
  { ang:  0.12, spark: 1.18 },
  { ang: -0.82, spark: 1.08 },
];

export const FIRE_IMPACT_FRAME_COUNT = REF_FRAMES.length;
const _frameCache = new Array(REF_FRAMES.length).fill(null);

function buildImpactFrame(frameIdx) {
  const f = REF_FRAMES[frameIdx];
  const size = 40;
  const cx = 20;
  const cy = 20;

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const ringMid = f.ringMode ? (f.innerR + f.outerR) * 0.5 : 0;
  const ringHalfThick = f.ringMode ? Math.max(0.9, (f.outerR - f.innerR) * 0.5) : 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      const serration =
        Math.sin(ang * 9 + frameIdx * 1.4) * 0.55 +
        Math.cos(ang * 15 - frameIdx * 0.9) * 0.35;

      if (!f.ringMode) {
        const maxR = f.outerR + serration * (0.35 + frameIdx * 0.1);
        if (dist > maxR + 0.35) continue;

        if (f.voidCore && dist < f.innerR) {
          const voidShape = f.innerR + Math.sin(ang * 4 + 0.6) * 0.55;
          if (dist < voidShape) {
            ctx.fillStyle = FIRE_BURST_PALETTE.coreVoid;
            ctx.fillRect(x, y, 1, 1);
            continue;
          }
        }

        let col = FIRE_BURST_PALETTE.red;
        if (dist <= f.whiteR) col = FIRE_BURST_PALETTE.white;
        else if (dist <= f.yellowR) col = FIRE_BURST_PALETTE.yellow;
        else if (dist <= f.orangeR) col = FIRE_BURST_PALETTE.orange;

        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      } else {
        const localMid = ringMid + serration * 0.45;
        const distFromRing = Math.abs(dist - localMid);
        if (distFromRing > ringHalfThick + 0.45) continue;

        const dissolveThreshold = frameIdx >= 7 ? (frameIdx - 6) * 0.24 : 0;
        const breakVal = 0.5 + 0.5 * Math.sin(ang * 13 + x * 1.7 + y * 2.3 + frameIdx * 2.1);
        if (dissolveThreshold > 0 && breakVal < dissolveThreshold) continue;

        let col = FIRE_BURST_PALETTE.red;
        if (distFromRing <= f.yellowR) {
          col = frameIdx <= 6 && distFromRing <= f.yellowR * 0.55
            ? FIRE_BURST_PALETTE.white
            : FIRE_BURST_PALETTE.yellow;
        } else if (distFromRing <= f.orangeR) {
          col = FIRE_BURST_PALETTE.orange;
        }

        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  if (f.debris > 0.15) {
    const baseDist = f.ringMode ? ringMid + ringHalfThick : f.outerR;
    for (let i = 0; i < SPARK_DEFS.length; i++) {
      if (i % 2 !== 0) continue;
      const sp = SPARK_DEFS[i];
      const sparkR = baseDist + 1.8 + sp.spark * f.debris * 2.2;
      const sx = Math.round(cx + Math.cos(sp.ang) * sparkR);
      const sy = Math.round(cy + Math.sin(sp.ang) * sparkR);
      ctx.fillStyle = frameIdx >= 7 ? FIRE_BURST_PALETTE.red : FIRE_BURST_PALETTE.yellow;
      ctx.fillRect(sx, sy, 1, 1);
    }
  }

  return c;
}

export function getFireImpactFrame(frameIdx) {
  const idx = Math.max(0, Math.min(REF_FRAMES.length - 1, frameIdx | 0));
  if (!_frameCache[idx]) {
    _frameCache[idx] = buildImpactFrame(idx);
  }
  return _frameCache[idx];
}
