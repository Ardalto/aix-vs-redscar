/**
 * RushStage3D — Motor de Cenário em Caixa 3D + 2 Ruas + Câmera 3D + Paralaxe 2D
 * trazido de Project_RUSH_Integrado e adaptado para renderizar todos os cenários
 * oficiais do AIX vs REDSCAR (Tutorial, Leaderboard Room, Corredor e Arena RedScar).
 */

import {
  G, LB_FLOOR, LB_CEILING, LB_LEFT, LB_RIGHT, TUT_FLOOR, TUT_CEILING, TUT_WALL_INSET,
  HALL_FLOOR, BOSS_WALL_INSET, BOSS_CEILING, PLAYER_HALF_W, bossFloorY,
} from './GameState.js';
import { AssetLoader } from './AssetLoader.js';
import { lpt } from './ViewportManager.js';

export const LANE_DEFS = Object.freeze([
  { id: 0, nome: 'RUA 1 • FRENTE', curto: 'RUA 1', z: -35, zMin: -80, zMax: 10, cor: '#22d3ee', corRgb: '34, 211, 238' },
  { id: 1, nome: 'RUA 2 • FUNDO',  curto: 'RUA 2', z: 155, zMin: 110, zMax: 200, cor: '#e879f9', corRgb: '232, 121, 249' },
]);

export const MID_LANE_Z = 60;
export const BOX_HALF_W = 780;
export const BOSS_BOX_HALF_W = 480; // Arena do chefe em proporção 16:9 compacta para manter o Boss sempre visível
export const BOX_HEIGHT = 500;
export const BOX_Z_FRONT = -180;
export const BOX_Z_BACK = 320;

export function getStageBoxHalfW(ph = G.ph) {
  return ph === 'boss' ? BOSS_BOX_HALF_W : BOX_HALF_W;
}

export function getLaneZ(laneId) {
  return LANE_DEFS[laneId] ? LANE_DEFS[laneId].z : LANE_DEFS[0].z;
}

class RushCamadaParallax {
  constructor(nome, velocidadeMovimentacao) {
    this.nome = nome;
    this.velocidadeMovimentacao = velocidadeMovimentacao;
    this.controlador = null;
    this.posicaoAnteriorCameraX = 0;
    this.posicaoAnteriorCameraY = 0;
    this.inicializado = false;
    this.offsetX = 0;
    this.offsetY = 0;
  }
  configurar(ctrl) { this.controlador = ctrl; }
  atualizar(cameraX, cameraY, yawRad, pitchRad, dt) {
    const refX = cameraX + Math.sin(yawRad) * 520;
    const refY = cameraY + Math.sin(pitchRad) * 260;
    if (!this.inicializado) {
      this.posicaoAnteriorCameraX = refX;
      this.posicaoAnteriorCameraY = refY;
      this.inicializado = true;
      return;
    }
    const escala = this.controlador ? this.controlador.escalaMovimentacao : 0.0;
    const dx = this.posicaoAnteriorCameraX - refX;
    const dy = this.posicaoAnteriorCameraY - refY;
    const fatorFrame = Math.min(dt * 60, 2.5);
    this.offsetX += dx * 0.085 * this.velocidadeMovimentacao * escala * fatorFrame;
    this.offsetY += dy * 0.045 * this.velocidadeMovimentacao * escala * fatorFrame;
    this.posicaoAnteriorCameraX = refX;
    this.posicaoAnteriorCameraY = refY;
  }
  resetar() {
    this.inicializado = false;
    this.offsetX = 0;
    this.offsetY = 0;
  }
}

export class RushControladorParallax {
  constructor() {
    this.escalaMovimentacao = 0.0;
    this.camadaEstrelas = new RushCamadaParallax('Estrelas', 1);
    this.camadaLua = new RushCamadaParallax('Lua', 2);
    this.camadaMontanhas = new RushCamadaParallax('Montanhas e Nevoa', 3);
    this.camadas = [this.camadaEstrelas, this.camadaLua, this.camadaMontanhas];
    this.camadas.forEach((c) => c.configurar(this));
    this.estrelas = this._gerarEstrelas(95);
    this.tempo = 0;
  }
  _gerarEstrelas(qtd) {
    const lista = [];
    let seed = 4219;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < qtd; i++) {
      lista.push({ x: rand() * 1400, y: rand() * 340, r: 0.8 + rand() * 1.8, fase: rand() * Math.PI * 2, brilho: 0.45 + rand() * 0.55 });
    }
    return lista;
  }
  atualizar(cameraX, cameraY, yawRad, pitchRad, dt) {
    this.tempo += dt;
    for (const c of this.camadas) c.atualizar(cameraX, cameraY, yawRad, pitchRad, dt);
  }
  resetar() { for (const c of this.camadas) c.resetar(); }
  desenhar(gctx, bounds) {
    const { minX, minY, width: bw, height: bh } = bounds;
    const skyGrad = gctx.createLinearGradient(0, minY, 0, minY + bh);
    skyGrad.addColorStop(0, '#040919');
    skyGrad.addColorStop(0.55, '#0b1838');
    skyGrad.addColorStop(1, '#162a56');
    gctx.fillStyle = skyGrad;
    gctx.fillRect(minX, minY, bw, bh);

    const starWrap = 1400;
    for (const s of this.estrelas) {
      let sx = ((s.x + this.camadaEstrelas.offsetX) % starWrap + starWrap) % starWrap;
      sx = minX + (sx / starWrap) * (bw + 120) - 60;
      const sy = minY + (s.y / 340) * (bh * 0.72) + this.camadaEstrelas.offsetY * 0.4;
      const tw = 0.65 + 0.35 * Math.sin(this.tempo * 2.2 + s.fase);
      gctx.fillStyle = `rgba(220, 238, 255, ${(s.brilho * tw).toFixed(2)})`;
      gctx.beginPath();
      gctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      gctx.fill();
    }

    const moonX = minX + bw * 0.72 + this.camadaLua.offsetX * 0.9;
    const moonY = minY + bh * 0.28 + this.camadaLua.offsetY * 0.65;
    const moonR = Math.max(20, Math.min(44, bw * 0.046));
    const halo = gctx.createRadialGradient(moonX, moonY, moonR * 0.5, moonX, moonY, moonR * 3.2);
    halo.addColorStop(0, 'rgba(186, 230, 253, 0.34)');
    halo.addColorStop(0.5, 'rgba(56, 189, 248, 0.11)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    gctx.fillStyle = halo;
    gctx.beginPath(); gctx.arc(moonX, moonY, moonR * 3.2, 0, Math.PI * 2); gctx.fill();

    gctx.fillStyle = '#e0f2fe';
    gctx.beginPath(); gctx.arc(moonX, moonY, moonR, 0, Math.PI * 2); gctx.fill();
    gctx.fillStyle = 'rgba(125, 165, 205, 0.28)';
    gctx.beginPath();
    gctx.arc(moonX - moonR * 0.28, moonY - moonR * 0.12, moonR * 0.22, 0, Math.PI * 2);
    gctx.arc(moonX + moonR * 0.22, moonY + moonR * 0.24, moonR * 0.15, 0, Math.PI * 2);
    gctx.fill();

    const mShiftX = this.camadaMontanhas.offsetX * 1.1;
    const mShiftY = this.camadaMontanhas.offsetY * 0.9;
    const baseLineY = minY + bh;
    this._cordilheira(gctx, minX, baseLineY, bw, bh * 0.52, mShiftX * 0.72, mShiftY * 0.65, '#132347', 240, 1.3);
    this._cordilheira(gctx, minX, baseLineY, bw, bh * 0.38, mShiftX, mShiftY, '#0b1630', 180, 2.1);

    const mistGrad = gctx.createLinearGradient(0, baseLineY - bh * 0.34, 0, baseLineY);
    mistGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    mistGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.12)');
    mistGrad.addColorStop(1, 'rgba(14, 165, 233, 0.26)');
    gctx.fillStyle = mistGrad;
    gctx.fillRect(minX, baseLineY - bh * 0.36, bw, bh * 0.38);
  }
  _cordilheira(gctx, minX, baseY, bw, maxPeakH, shiftX, shiftY, cor, period, phase) {
    gctx.fillStyle = cor;
    gctx.beginPath();
    gctx.moveTo(minX - 20, baseY + 20);
    for (let x = minX - 20; x <= minX + bw + 40; x += 28) {
      const wx = x - shiftX;
      const h1 = Math.sin(wx / period + phase) * 0.5 + 0.5;
      const h2 = Math.sin(wx / (period * 0.47) + phase * 2.1) * 0.5 + 0.5;
      const h3 = Math.abs(Math.sin(wx / (period * 0.23) + phase)) * 0.25;
      gctx.lineTo(x, baseY - (h1 * 0.52 + h2 * 0.34 + h3) * maxPeakH + shiftY);
    }
    gctx.lineTo(minX + bw + 40, baseY + 20);
    gctx.closePath();
    gctx.fill();
  }
}

export class RushCamera3D {
  constructor(viewW = 1280, viewH = 720) {
    this.fovDeg = 46;
    this.dist = 820;
    this.basePitchDeg = 2;
    this.jumpPitchDeg = 8;
    this.pitchMinHeight = 150;
    this.maxVerticalFollowPx = 8;
    this.maxYawDeg = 0;
    this.horizontalDeadzone = 180;
    this.smoothSpeed = 5.0;
    this.pure2D = false;

    this.baseTargetY = 236;
    this.targetX = 0;
    this.targetY = this.baseTargetY;
    this.pitchDeg = this.basePitchDeg;
    this.yawDeg = 0;
    this.currentFollowYPx = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.resize(viewW, viewH);
  }
  resize(viewW, viewH) {
    this.width = Math.max(320, viewW || 1280);
    this.height = Math.max(240, viewH || 720);
    // Proporção exata 16:9 (9/16 = 0.5625)
    const refH = Math.min(this.height, this.width * (9 / 16));
    this.focalLength = (refH * 0.5) / Math.tan(((this.fovDeg * Math.PI) / 180) * 0.5);
    this._recalcularMatriz();
  }
  tremer(intensidade, duracao = 0.14) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensidade);
    this.shakeTime = Math.max(this.shakeTime, duracao);
  }
  atualizar(wx, wy, arenaHalfW, dt, opts = {}) {
    const isBoss = !!opts.isBoss;
    const victoryZoom = !!opts.victoryZoom;
    const isPortrait = this.height > this.width;

    if (victoryZoom) {
      // Câmera inclinada 15° mais para baixo (19° total) e enquadrada para mostrar 100% do personagem à esquerda
      const desiredDist = isPortrait ? 580 : 470;
      const desiredBaseY = isPortrait ? 96 : 62;
      const desiredPitchDeg = isPortrait ? 19 : 19;
      const desiredTargetX = wx + (isPortrait ? 40 : 195);
      const desiredTargetY = desiredBaseY;
      const desiredYawDeg = 0;
      const aZoom = 1 - Math.exp(-5.0 * dt);
      this.dist += (desiredDist - this.dist) * aZoom;
      this.baseTargetY += (desiredBaseY - this.baseTargetY) * aZoom;
      this.targetX += (desiredTargetX - this.targetX) * aZoom;
      this.targetY += (desiredTargetY - this.targetY) * aZoom;
      this.pitchDeg += (desiredPitchDeg - this.pitchDeg) * aZoom;
      this.yawDeg += (desiredYawDeg - this.yawDeg) * aZoom;
      this.currentFollowYPx += (0 - this.currentFollowYPx) * aZoom;
      this._recalcularMatriz(0, 0);
      return;
    }

    const desiredDist = isBoss ? 740 : 820;
    const desiredBaseY = isBoss ? 242 : 236;
    const aDist = 1 - Math.exp(-6 * dt);
    this.dist += (desiredDist - this.dist) * aDist;
    this.baseTargetY += (desiredBaseY - this.baseTargetY) * aDist;

    const rawPitch = Math.max(0, Math.min(1, (wy - this.pitchMinHeight) / 180));
    const pitchFactor = rawPitch * rawPitch * (3 - 2 * rawPitch);
    const desiredPitchDeg = this.pure2D
      ? 0
      : this.jumpPitchDeg <= 0
        ? this.basePitchDeg
        : this.basePitchDeg + Math.max(0, this.jumpPitchDeg - this.basePitchDeg) * pitchFactor;

    const scaleAtGameplay = this.focalLength / this.dist;
    const followFactor = Math.max(0, Math.min(1, (wy - 40) / 260));
    const desiredFollowYPx = this.maxVerticalFollowPx * followFactor;
    const desiredTargetY = this.baseTargetY + desiredFollowYPx / Math.max(0.1, scaleAtGameplay);

    // Na Arena do Chefe, enquadra o ponto médio entre Player e Boss com limite justo para manter ambos e as paredes 100% visíveis
    const focusWx = isBoss && opts.bossWx != null ? (wx * 0.52 + opts.bossWx * 0.48) : wx;
    const maxTargetX = isBoss ? 48 : Math.max(80, arenaHalfW - 490);
    const desiredTargetX = Math.max(-maxTargetX, Math.min(maxTargetX, focusWx * (isBoss ? 0.25 : 0.40)));

    let desiredYawDeg = 0;
    if (!this.pure2D && this.maxYawDeg > 0) {
      const absX = Math.abs(wx);
      const limExt = Math.max(this.horizontalDeadzone + 60, arenaHalfW - 60);
      if (absX > this.horizontalDeadzone) {
        const ex = Math.max(0, Math.min(1, (absX - this.horizontalDeadzone) / (limExt - this.horizontalDeadzone)));
        desiredYawDeg = Math.sign(wx) * (ex * ex * (3 - 2 * ex)) * this.maxYawDeg;
      }
    }

    const aP = 1 - Math.exp(-(this.smoothSpeed * 0.85) * dt);
    const aY = 1 - Math.exp(-this.smoothSpeed * dt);
    const aX = 1 - Math.exp(-(this.smoothSpeed * 0.7) * dt);

    this.targetX += (desiredTargetX - this.targetX) * aX;
    this.targetY += (desiredTargetY - this.targetY) * aY;
    this.pitchDeg += (desiredPitchDeg - this.pitchDeg) * aP;
    this.yawDeg += (desiredYawDeg - this.yawDeg) * aX;
    this.currentFollowYPx += (desiredFollowYPx - this.currentFollowYPx) * aY;

    let sx = 0, sy = 0;
    if (this.shakeTime > 0 || G.shake > 0) {
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      const mag = Math.max(this.shakeIntensity * Math.max(0, this.shakeTime / 0.14), (G.shake || 0) * 1.1);
      sx = (Math.random() - 0.5) * mag * 2;
      sy = (Math.random() - 0.5) * mag * 2;
      if (this.shakeTime <= 0) this.shakeIntensity = 0;
    }
    this._recalcularMatriz(sx, sy);
  }
  _recalcularMatriz(sx = 0, sy = 0) {
    this.pitchRad = (this.pitchDeg * Math.PI) / 180;
    this.yawRad = (this.yawDeg * Math.PI) / 180;
    this.cosP = Math.cos(this.pitchRad);
    this.sinP = Math.sin(this.pitchRad);
    this.cosY = Math.cos(this.yawRad);
    this.sinY = Math.sin(this.yawRad);
    this.x = this.targetX - this.sinY * this.cosP * this.dist + sx;
    this.y = this.targetY + this.sinP * this.dist + sy;
    this.z = -this.cosY * this.cosP * this.dist;
  }
  project(wx, wy, wz) {
    const dx = wx - this.x;
    const dy = wy - this.y;
    const dz = wz - this.z;
    const x1 = dx * this.cosY - dz * this.sinY;
    const z1 = dx * this.sinY + dz * this.cosY;
    const y2 = dy * this.cosP + z1 * this.sinP;
    const z2 = -dy * this.sinP + z1 * this.cosP;
    const safeZ = Math.max(20, z2);
    const scale = this.focalLength / safeZ;
    return { x: this.width * 0.5 + x1 * scale, y: this.height * 0.5 - y2 * scale, z: z2, scale };
  }
}

export const RushStage = {
  cam: new RushCamera3D(1280, 720),
  cam2: new RushCamera3D(1280, 720),
  parallax: new RushControladorParallax(),
  showGuides: false,
  useParallaxSkyInBoss: false,
  arenaPlatformsEnabled: true,
  calibBound: false,
};

/**
 * Troca temporariamente a câmera 3D ativa para a câmera do Jogador 2 (usado na Tela Dividida 2P).
 */
export function withCamera2(fn) {
  const prev = RushStage.cam;
  RushStage.cam = RushStage.cam2;
  try {
    return fn();
  } finally {
    RushStage.cam = prev;
  }
}

export const PLAYER_WALL_MARGIN_3D = 30;

/**
 * Retorna os limites lógicos jogáveis exatos da sala atual (onde o jogador encosta nas
 * paredes esquerda/direita, teto e chão) para alinhar 1:1 com a Caixa 3D.
 */
export function getRoomPlayBounds(ph = G.ph) {
  const W = G.W || 512;
  if (ph === 'boss') {
    return {
      wallLeft: BOSS_WALL_INSET,
      wallRight: W - BOSS_WALL_INSET,
      minX: BOSS_WALL_INSET + PLAYER_HALF_W,
      maxX: W - BOSS_WALL_INSET - PLAYER_HALF_W,
      ceilY: BOSS_CEILING,
      floorY: bossFloorY(),
    };
  }
  if (ph === 'tutorial') {
    return {
      wallLeft: TUT_WALL_INSET,
      wallRight: W - TUT_WALL_INSET,
      minX: TUT_WALL_INSET + PLAYER_HALF_W,
      maxX: W - TUT_WALL_INSET - PLAYER_HALF_W,
      ceilY: TUT_CEILING,
      floorY: TUT_FLOOR,
    };
  }
  if (ph === 'hall') {
    // Enquanto o personagem ainda está saindo pela porta direita da Leaderboard (hallCamX < W/2),
    // mantém exatamente os mesmos limites da Leaderboard para ZERO salto de posição ao iniciar a passagem!
    if ((G.hallCamX || 0) < W * 0.5) {
      return {
        wallLeft: LB_LEFT,
        wallRight: LB_RIGHT,
        minX: LB_LEFT + PLAYER_HALF_W,
        maxX: LB_RIGHT - PLAYER_HALF_W,
        ceilY: LB_CEILING,
        floorY: LB_FLOOR,
      };
    }
    return {
      wallLeft: 0,
      wallRight: W,
      minX: PLAYER_HALF_W,
      maxX: W - PLAYER_HALF_W,
      ceilY: LB_CEILING,
      floorY: HALL_FLOOR,
    };
  }
  // Leaderboard ('corr' / 'open'), Laboratório ('lab_room') e Sala do Jogador ('player_room')
  return {
    wallLeft: LB_LEFT,
    wallRight: LB_RIGHT,
    minX: LB_LEFT + PLAYER_HALF_W,
    maxX: LB_RIGHT - PLAYER_HALF_W,
    ceilY: LB_CEILING,
    floorY: LB_FLOOR,
  };
}

/**
 * Converte coordenadas lógicas do jogo para coordenadas 3D da Caixa, alinhando
 * exatamente [minX .. maxX] com [-BOX_HALF_W + margem .. +BOX_HALF_W - margem]
 * e [floorY .. ceilY] com [0 .. BOX_HEIGHT].
 */
export function logicalToWorld(lx, ly, laneZ = LANE_DEFS[0].z, floorY = null, ceilingY = null) {
  const b = getRoomPlayBounds(G.ph);
  const FY = floorY != null ? floorY : b.floorY;
  const CY = ceilingY != null ? ceilingY : b.ceilY;
  const spanX = Math.max(80, b.maxX - b.minX);
  const spanY = Math.max(140, FY - CY);
  const innerHalfW = getStageBoxHalfW(G.ph) - PLAYER_WALL_MARGIN_3D;
  const u = (lx - b.minX) / spanX; // 0 na parede esquerda jogável, 1 na parede direita jogável
  const wx = (u * 2 - 1) * innerHalfW;
  const wy = ((FY - ly) / spanY) * BOX_HEIGHT;
  return { wx, wy, wz: laneZ };
}

export function projectLogical(lx, ly, laneZ = LANE_DEFS[0].z, floorY = null) {
  const { wx, wy, wz } = logicalToWorld(lx, ly, laneZ, floorY);
  return RushStage.cam.project(wx, wy, wz);
}

/**
 * Calcula o retângulo projetado exato da parede traseira da Caixa 3D (z = BOX_Z_BACK)
 * em coordenadas do canvas HD (G.HD_W x G.HD_H).
 */
export function getBackWallScreenRect() {
  const cam = RushStage.cam;
  const W = getStageBoxHalfW(G.ph), H = BOX_HEIGHT, z = BOX_Z_BACK;
  const c = [cam.project(-W, H, z), cam.project(W, H, z), cam.project(W, 0, z), cam.project(-W, 0, z)];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pt of c) {
    if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y;
  }
  return {
    c, minX, maxX, minY, maxY,
    width: Math.max(10, maxX - minX),
    height: Math.max(10, maxY - minY),
  };
}

/**
 * Fixa qualquer desenho lógico (ex.: painéis do Leaderboard, Terminal da Oficina, Painel de Acesso)
 * diretamente sobre a parede traseira 3D da sala (z = BOX_Z_BACK), alinhando [ceilY..floorY]
 * exatamente entre o teto e o piso da Caixa 3D sem flutuar na tela!
 */
export function withBackWallPlaneIn3D(gctx, fn) {
  const { c, minX, minY, width, height } = getBackWallScreenRect();
  const b = getRoomPlayBounds(G.ph);
  const W = G.W || 512;
  const spanY = Math.max(1, b.floorY - b.ceilY);
  const sx = width / W;
  const sy = height / spanY;
  const tx = minX;
  const ty = minY - b.ceilY * sy;

  gctx.save();
  gctx.beginPath();
  gctx.moveTo(c[0].x, c[0].y); gctx.lineTo(c[1].x, c[1].y);
  gctx.lineTo(c[2].x, c[2].y); gctx.lineTo(c[3].x, c[3].y);
  gctx.closePath();
  gctx.clip();
  gctx.setTransform(sx, 0, 0, sy, tx, ty);
  gctx.imageSmoothingEnabled = false;
  fn();
  gctx.restore();
}

/**
 * Converte um evento de mouse/toque para coordenadas lógicas (0..G.W, ceilY..floorY)
 * exatamente sobre a parede traseira 3D da sala (inverso exato de withBackWallPlaneIn3D).
 */
export function clientEventToBackWallLogical(e) {
  const lp = lpt(e);
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const hdX = ((lp.x - G.CVR.x) * hdW) / Math.max(1, G.CVR.w);
  const hdY = ((lp.y - G.CVR.y) * hdH) / Math.max(1, G.CVR.h);
  const { minX, minY, width, height } = getBackWallScreenRect();
  const b = getRoomPlayBounds(G.ph);
  const W = G.W || 512;
  return {
    x: ((hdX - minX) / width) * W,
    y: b.ceilY + ((hdY - minY) / height) * (b.floorY - b.ceilY),
  };
}

/**
 * Converte uma coordenada X lógica na parede traseira (0..G.W) para o X lógico do jogador
 * alinhado visualmente à frente daquele ponto na Caixa 3D.
 */
export function backWallXToPlayerX(bx, ph = G.ph) {
  const b = getRoomPlayBounds(ph);
  const W = G.W || 512;
  const halfW = getStageBoxHalfW(ph);
  const wx = ((bx / W) * 2 - 1) * halfW;
  const innerHalfW = halfW - PLAYER_WALL_MARGIN_3D;
  const u = (wx / innerHalfW + 1) * 0.5;
  return Math.max(b.minX, Math.min(b.maxX, b.minX + u * (b.maxX - b.minX)));
}

/**
 * Escala vertical exata de sprite pixel art na Caixa 3D:
 * garante que 1px lógico de altura (cabeça, pés, plataformas, teto) bata 1:1 com BOX_HEIGHT.
 */
export function logicalSpriteScale(projScale) {
  const b = getRoomPlayBounds(G.ph);
  const spanY = Math.max(140, b.floorY - b.ceilY);
  return projScale * (BOX_HEIGHT / spanY);
}

/**
 * Mapeia o retângulo lógico completo da sala (wallLeft..wallRight, ceilY..floorY) diretamente
 * sobre o plano 3D da rua especificada — usado para BossVFXManager 16-bit (chamas, torres, raios,
 * barreira de lava) coincidirem pixel-a-pixel com as hitboxes e paredes da Caixa 3D!
 */
export function withLogicalArenaPlaneIn3D(gctx, laneZ, fn) {
  const b = getRoomPlayBounds(G.ph);
  const pTL = projectLogical(b.minX, b.ceilY, laneZ, b.floorY);
  const pBR = projectLogical(b.maxX, b.floorY, laneZ, b.floorY);
  const spanX = Math.max(1, b.maxX - b.minX);
  const spanY = Math.max(1, b.floorY - b.ceilY);
  const sx = (pBR.x - pTL.x) / spanX;
  const sy = (pBR.y - pTL.y) / spanY;
  const tx = pTL.x - b.minX * sx;
  const ty = pTL.y - b.ceilY * sy;
  gctx.save();
  gctx.setTransform(sx, 0, 0, sy, tx, ty);
  gctx.imageSmoothingEnabled = false;
  fn();
  gctx.restore();
}

/**
 * Desenha uma caixa de colisão lógica { x, y, w, h } projetada na rua especificada (modo Guias 3D).
 */
export function drawColliderBoxIn3D(gctx, box, laneZ, color = '#58f09c', label = '') {
  if (!box || box.w <= 0 || box.h <= 0) return;
  const p1 = projectLogical(box.x, box.y, laneZ);
  const p2 = projectLogical(box.x + box.w, box.y + box.h, laneZ);
  const rx = Math.min(p1.x, p2.x);
  const ry = Math.min(p1.y, p2.y);
  const rw = Math.abs(p2.x - p1.x);
  const rh = Math.abs(p2.y - p1.y);
  gctx.save();
  gctx.strokeStyle = color;
  gctx.lineWidth = 1.6;
  gctx.strokeRect(rx, ry, rw, rh);
  if (label) {
    gctx.fillStyle = color;
    gctx.font = '700 10px monospace';
    gctx.fillText(label, rx + 2, ry - 3);
  }
  gctx.restore();
}

/**
 * Projeta cada projétil (G.S e G.eb refletidos) individualmente na sua coordenada 3D exata,
 * garantindo sincronia 1:1 com a hitbox lógica e as paredes da Caixa 3D.
 */
export function drawIndividualShotsIn3D(gctx, sprFn, dotFn, laneFilter = null, xOffset = 0) {
  const { T, FR } = G;
  const AT = AssetLoader.getImage('charAixAtlas');
  for (const e of G.eb) {
    if (e.k !== 'ref') continue;
    const eLane = e.lane != null ? e.lane : 0;
    if (laneFilter !== null && eLane !== laneFilter) continue;
    const ex = e.x - xOffset;
    withLogicalPlaneIn3D(gctx, ex, e.y, getLaneZ(eLane), () => {
      gctx.fillStyle = e.c || '#7fe8ff';
      dotFn(ex, e.y, e.r || 4);
    });
  }
  for (const s of G.S) {
    const sLane = s.lane != null ? s.lane : 0;
    if (laneFilter !== null && sLane !== laneFilter) continue;
    const sx = s.x - xOffset;
    const sz = s.z != null ? s.z : getLaneZ(sLane);
    withLogicalPlaneIn3D(gctx, sx, s.y, sz, () => {
      if (s.lv == 2) {
        gctx.save();
        gctx.globalAlpha = s.perfect ? 0.55 : 0.38;
        gctx.fillStyle = s.perfect && (T % 4 < 2) ? '#ffffff' : '#ff2a2a';
        dotFn(sx, s.y, s.perfect ? 11 : 9);
        gctx.restore();
      }
      if (AT && AT.naturalWidth && FR) {
        const L = [FR.s0, FR.s1, FR.s2][s.lv], a = s.age | 0;
        const i = s.lv ? (a < 8 ? a >> 1 : 4 + ((a >> 1) & 3)) : (a >> 2) % 3;
        sprFn(L[Math.min(i, L.length - 1)], sx, s.y, s.vx < 0);
      } else {
        const r = [3, 5, 7][s.lv];
        gctx.fillStyle = ['#fff8b0', '#6ad0ff', '#ff2a2a'][s.lv];
        dotFn(sx, s.y, r);
        gctx.fillStyle = '#fff';
        dotFn(sx, s.y, r * 0.55);
      }
    });
  }
}

/**
 * Projeta cada efeito de impacto (G.fxs) e partícula (G.parts) individualmente no ponto 3D exato.
 */
export function drawIndividualFxAndPartsIn3D(gctx, sprFn, dotFn, defaultZ = LANE_DEFS[0].z, xOffset = 0) {
  const { FR } = G;
  const AT = AssetLoader.getImage('charAixAtlas');
  if (AT && AT.naturalWidth && FR) {
    for (const q of G.fxs) {
      const qx = q.x - xOffset;
      const qz = q.z != null ? q.z : defaultZ;
      withLogicalPlaneIn3D(gctx, qx, q.y, qz, () => {
        sprFn(FR[q.k || 'h2'][Math.min(2, q.t >> 2)], qx, q.y, 0);
      });
    }
  }
  const lowPerf = !!G.lowPerf;
  const ringStep = lowPerf ? 0.52 : 0.30;
  for (let i = 0; i < G.parts.length; i++) {
    const q = G.parts[i];
    if (lowPerf && q.l <= 2) continue;
    const qx = q.x - xOffset;
    const qz = q.z != null ? q.z : defaultZ;
    withLogicalPlaneIn3D(gctx, qx, q.y, qz, () => {
      gctx.globalAlpha = Math.min(1, (q.l / q.m) * 1.5);
      if (q.ring) {
        gctx.fillStyle = q.c;
        for (let a = 0; a < 6.28; a += ringStep) {
          gctx.fillRect((qx + Math.cos(a) * q.r) | 0, (q.y + Math.sin(a) * q.r) | 0, 2, 2);
        }
      } else {
        gctx.fillStyle = q.c;
        dotFn(qx, q.y, Math.max(1, (q.r * q.l) / q.m));
      }
      gctx.globalAlpha = 1;
    });
  }
}

export function updateRushStage3D(dt = 1 / 60) {
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  if (RushStage.cam.width !== hdW || RushStage.cam.height !== hdH) {
    RushStage.cam.resize(hdW, hdH);
  }
  if (RushStage.cam2.width !== hdW || RushStage.cam2.height !== hdH) {
    RushStage.cam2.resize(hdW, hdH);
  }
  const p = G.p;
  const p2 = G.mp && G.mp.active ? G.p2 : null;
  if (p) {
    const halfW = getStageBoxHalfW(G.ph);
    let bossWx = null;
    if (G.ph === 'boss' && G.v && G.v.vis !== 0) {
      bossWx = logicalToWorld(G.v.x, G.v.y, G.v.z != null ? G.v.z : LANE_DEFS[0].z).wx;
    }

    const isSplit = !!(p2 && G.mp.mode === 'local' && (G.mp.viewMode === 'split_h' || G.mp.viewMode === 'split_v'));
    let lx1 = G.ph === 'hall' ? (p.x - G.hallCamX) : p.x;
    let ly1 = p.y;
    let lz1 = p.z != null ? p.z : LANE_DEFS[0].z;

    // No Co-op Mesma Tela, enquadra o ponto médio entre P1 e P2 vivos
    if (p2 && !isSplit && !p2.dead && !G.victoryCamera) {
      const lx2 = G.ph === 'hall' ? (p2.x - G.hallCamX) : p2.x;
      if (p.dead) {
        lx1 = lx2; ly1 = p2.y; lz1 = p2.z != null ? p2.z : LANE_DEFS[0].z;
      } else {
        lx1 = (lx1 + lx2) * 0.5;
        ly1 = (ly1 + p2.y) * 0.5;
      }
    }

    const w1 = logicalToWorld(lx1, ly1, lz1);
    RushStage.cam.atualizar(w1.wx, Math.max(0, w1.wy), halfW, dt, {
      isBoss: G.ph === 'boss',
      bossWx,
      victoryZoom: !!G.victoryCamera && G.ph === 'boss',
    });

    if (p2) {
      const lx2 = G.ph === 'hall' ? (p2.x - G.hallCamX) : p2.x;
      const w2 = logicalToWorld(lx2, p2.y, p2.z != null ? p2.z : LANE_DEFS[0].z);
      RushStage.cam2.atualizar(w2.wx, Math.max(0, w2.wy), halfW, dt, {
        isBoss: G.ph === 'boss',
        bossWx,
        victoryZoom: !!G.victoryCamera && G.ph === 'boss',
      });
    }

    RushStage.parallax.atualizar(RushStage.cam.x, RushStage.cam.y, RushStage.cam.yawRad, RushStage.cam.pitchRad, dt);
  }
}

function drawQuad(gctx, cam, pts, fill, stroke = null, lw = 1) {
  const p = pts.map(([x, y, z]) => cam.project(x, y, z));
  gctx.beginPath();
  gctx.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < p.length; i++) gctx.lineTo(p[i].x, p[i].y);
  gctx.closePath();
  if (fill) { gctx.fillStyle = fill; gctx.fill(); }
  if (stroke) { gctx.strokeStyle = stroke; gctx.lineWidth = lw; gctx.stroke(); }
  return p;
}

function drawBackWall(gctx, cam, theme, bgImage, scrollU = 0) {
  const W = getStageBoxHalfW(G.ph), H = BOX_HEIGHT, z = BOX_Z_BACK;
  const { c, minX, maxX, minY, maxY, width: bw, height: bh } = getBackWallScreenRect();

  gctx.save();
  gctx.beginPath();
  gctx.moveTo(c[0].x, c[0].y); gctx.lineTo(c[1].x, c[1].y);
  gctx.lineTo(c[2].x, c[2].y); gctx.lineTo(c[3].x, c[3].y);
  gctx.closePath();
  gctx.clip();

  const useSky = (theme === 'boss' && RushStage.useParallaxSkyInBoss) || !bgImage || !bgImage.complete || !bgImage.naturalWidth;
  if (useSky) {
    RushStage.parallax.desenhar(gctx, {
      minX: Math.max(-40, minX - 20),
      minY: Math.max(-40, minY - 20),
      width: Math.min(cam.width + 80, bw + 40),
      height: Math.min(cam.height + 80, bh + 40),
    });
  } else {
    gctx.imageSmoothingEnabled = false;
    // Recorta a parede útil [ceilY .. floorY] da imagem oficial para que o rodapé da parede
    // encoste exatamente no piso 3D (wy = 0) e o topo encoste no teto 3D (wy = BOX_HEIGHT).
    const b = getRoomPlayBounds(G.ph);
    const logH = G.H || 288;
    const topFrac = Math.max(0, Math.min(0.4, b.ceilY / logH));
    const botFrac = Math.max(topFrac + 0.2, Math.min(1, b.floorY / logH));
    const srcW = bgImage.naturalWidth;
    const srcY = Math.round(bgImage.naturalHeight * topFrac);
    const srcH = Math.max(1, Math.round(bgImage.naturalHeight * (botFrac - topFrac)));
    if (scrollU !== 0) {
      const shift = ((scrollU % 1) + 1) % 1;
      const sx = minX - shift * bw;
      gctx.drawImage(bgImage, 0, srcY, srcW, srcH, sx, minY, bw, bh);
      gctx.drawImage(bgImage, 0, srcY, srcW, srcH, sx + bw, minY, bw, bh);
    } else {
      gctx.drawImage(bgImage, 0, srcY, srcW, srcH, minX, minY, bw, bh);
    }
    // Vinheta atmosférica sutil integrando a arte pixel art à profundidade 3D
    const shade = gctx.createLinearGradient(0, minY, 0, maxY);
    shade.addColorStop(0, 'rgba(4, 10, 24, 0.22)');
    shade.addColorStop(0.5, 'rgba(4, 10, 24, 0.04)');
    shade.addColorStop(1, 'rgba(4, 10, 24, 0.24)');
    gctx.fillStyle = shade;
    gctx.fillRect(minX, minY, bw, bh);
  }
  gctx.restore();

  // Moldura arquitetônica da parede traseira (pilares sutis nas bordas, deixando o centro limpo para os cenários oficiais)
  const accent = theme === 'boss' ? 'rgba(255, 92, 68, 0.42)' : 'rgba(56, 189, 248, 0.45)';
  if (useSky) {
    drawQuad(gctx, cam, [[-W, 70, z], [W, 70, z], [W, 0, z], [-W, 0, z]], 'rgba(10, 20, 42, 0.90)', accent, 1.2);
    drawQuad(gctx, cam, [[-W, H, z], [W, H, z], [W, H - 52, z], [-W, H - 52, z]], 'rgba(9, 17, 36, 0.90)', accent, 1.2);
    for (const cx of [-W, -Math.round(W * 0.54), 0, Math.round(W * 0.54), W]) {
      const hw = Math.abs(cx) === W ? 26 : 14;
      const xL = Math.max(-W, cx - hw), xR = Math.min(W, cx + hw);
      drawQuad(gctx, cam, [[xL, H - 52, z], [xR, H - 52, z], [xR, 70, z], [xL, 70, z]], 'rgba(14, 26, 50, 0.92)', 'rgba(56, 189, 248, 0.26)', 1);
    }
  }
  drawQuad(gctx, cam, [[-W, H, z], [W, H, z], [W, 0, z], [-W, 0, z]], null, accent, 2);
}

function drawTwoLaneFloor(gctx, cam, activeLane, theme, showLanes = true, customTheme = null) {
  const W = getStageBoxHalfW(G.ph), zF = BOX_Z_FRONT, zB = BOX_Z_BACK;
  const pB = cam.project(0, 0, zB), pF = cam.project(0, 0, zF);
  const grad = gctx.createLinearGradient(0, pB.y, 0, pF.y);
  if (customTheme) {
    grad.addColorStop(0, customTheme.floorTop || '#091024');
    grad.addColorStop(1, customTheme.floorBot || '#142447');
  } else if (theme === 'boss') {
    grad.addColorStop(0, '#140b18');
    grad.addColorStop(0.5, '#1d1226');
    grad.addColorStop(1, '#261834');
  } else {
    grad.addColorStop(0, '#091024');
    grad.addColorStop(0.5, '#101b36');
    grad.addColorStop(1, '#142447');
  }
  drawQuad(gctx, cam, [[-W, 0, zB], [W, 0, zB], [W, 0, zF], [-W, 0, zF]], grad);

  if (showLanes) {
    for (const lane of [LANE_DEFS[1], LANE_DEFS[0]]) {
      const act = lane.id === activeLane;
      drawQuad(
        gctx, cam,
        [[-W, 0, lane.zMax], [W, 0, lane.zMax], [W, 0, lane.zMin], [-W, 0, lane.zMin]],
        `rgba(${lane.corRgb}, ${act ? 0.19 : 0.06})`,
        `rgba(${lane.corRgb}, ${act ? 0.74 : 0.26})`,
        act ? 1.8 : 1.1
      );
      const cL = cam.project(-W, 0, lane.z), cR = cam.project(W, 0, lane.z);
      gctx.save();
      gctx.setLineDash([14, 12]);
      gctx.strokeStyle = `rgba(${lane.corRgb}, ${act ? 0.75 : 0.24})`;
      gctx.lineWidth = act ? 2 : 1.2;
      gctx.beginPath(); gctx.moveTo(cL.x, cL.y); gctx.lineTo(cR.x, cR.y); gctx.stroke();
      gctx.restore();
    }

    const dL = cam.project(-W, 0, MID_LANE_Z), dR = cam.project(W, 0, MID_LANE_Z);
    gctx.save();
    gctx.setLineDash([22, 18]);
    gctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
    gctx.lineWidth = 2;
    gctx.beginPath(); gctx.moveTo(dL.x, dL.y); gctx.lineTo(dR.x, dR.y); gctx.stroke();
    gctx.restore();
  }

  for (let i = 0; i <= 12; i++) {
    const gx = -W + (i / 12) * (W * 2);
    const a = cam.project(gx, 0, zB), b = cam.project(gx, 0, zF);
    gctx.strokeStyle = i === 6 ? 'rgba(148, 163, 184, 0.32)' : 'rgba(96, 165, 250, 0.14)';
    gctx.lineWidth = 1;
    gctx.beginPath(); gctx.moveTo(a.x, a.y); gctx.lineTo(b.x, b.y); gctx.stroke();
  }

  if (showLanes) {
    const labelOffset = Math.round(W * 0.66);
    for (const lane of LANE_DEFS) {
      const act = lane.id === activeLane;
      for (const lx of [-labelOffset, labelOffset]) {
        const pt = cam.project(lx, 0, lane.z);
        gctx.save();
        gctx.fillStyle = `rgba(${lane.corRgb}, ${act ? 0.85 : 0.36})`;
        gctx.font = `700 ${Math.max(9, Math.round(11 * pt.scale))}px "Segoe UI", sans-serif`;
        gctx.textAlign = 'center';
        gctx.fillText(lane.nome, pt.x, pt.y + 4);
        gctx.restore();
      }
    }
  }
}

function drawCeiling(gctx, cam, theme, customTheme = null) {
  const W = getStageBoxHalfW(G.ph), H = BOX_HEIGHT, zF = BOX_Z_FRONT, zB = BOX_Z_BACK;
  const ceilCol = customTheme ? (customTheme.ceil || '#0b162d') : (theme === 'boss' ? '#130a18' : '#0b162d');
  drawQuad(gctx, cam, [[-W, H, zF], [W, H, zF], [W, H, zB], [-W, H, zB]], ceilCol);
  for (let i = 0; i <= 8; i++) {
    const gx = -W + (i / 8) * (W * 2);
    const a = cam.project(gx, H, zB), b = cam.project(gx, H, zF);
    gctx.strokeStyle = theme === 'boss' ? 'rgba(255, 90, 70, 0.16)' : 'rgba(96, 165, 250, 0.16)';
    gctx.lineWidth = 1.2;
    gctx.beginPath(); gctx.moveTo(a.x, a.y); gctx.lineTo(b.x, b.y); gctx.stroke();
  }
  const stripX = Math.round(W * 0.62);
  const stripHalf = Math.round(W * 0.12);
  for (const lx of [-stripX, 0, stripX]) {
    drawQuad(gctx, cam, [[lx - stripHalf, H, 180], [lx + stripHalf, H, 180], [lx + stripHalf, H, 130], [lx - stripHalf, H, 130]], 'rgba(232, 121, 249, 0.14)', 'rgba(240, 171, 252, 0.40)', 1.1);
    drawQuad(gctx, cam, [[lx - stripHalf, H, -10], [lx + stripHalf, H, -10], [lx + stripHalf, H, -60], [lx - stripHalf, H, -60]], 'rgba(34, 211, 238, 0.14)', 'rgba(186, 230, 253, 0.40)', 1.1);
  }
}

function drawSideWall(gctx, cam, xW, activeLane, theme, showLanes = true) {
  const H = BOX_HEIGHT, zF = BOX_Z_FRONT, zB = BOX_Z_BACK;
  const pF = cam.project(xW, H * 0.5, zF), pB = cam.project(xW, H * 0.5, zB);
  const grad = gctx.createLinearGradient(pF.x, 0, pB.x, 0);
  if (theme === 'boss') {
    grad.addColorStop(0, '#2a1632'); grad.addColorStop(0.55, '#1d1026'); grad.addColorStop(1, '#120918');
  } else {
    grad.addColorStop(0, '#14274f'); grad.addColorStop(0.55, '#0e1d3c'); grad.addColorStop(1, '#091227');
  }
  drawQuad(gctx, cam, [[xW, H, zF], [xW, H, zB], [xW, 0, zB], [xW, 0, zF]], grad, 'rgba(56, 189, 248, 0.30)', 1.3);

  if (showLanes) {
    for (const lane of LANE_DEFS) {
      const act = lane.id === activeLane;
      drawQuad(
        gctx, cam,
        [[xW, H - 30, lane.zMin + 6], [xW, H - 30, lane.zMax - 6], [xW, 20, lane.zMax - 6], [xW, 20, lane.zMin + 6]],
        `rgba(${lane.corRgb}, ${act ? 0.14 : 0.04})`,
        `rgba(${lane.corRgb}, ${act ? 0.62 : 0.22})`,
        act ? 1.5 : 1
      );
    }
  }
  const lane = LANE_DEFS[activeLane] || LANE_DEFS[0];
  for (let r = 1; r < 6; r++) {
    const gy = (r / 6) * H;
    const a = cam.project(xW, gy, zF), b = cam.project(xW, gy, zB);
    gctx.strokeStyle = 'rgba(96, 165, 250, 0.16)';
    gctx.lineWidth = 1;
    gctx.beginPath(); gctx.moveTo(a.x, a.y); gctx.lineTo(b.x, b.y); gctx.stroke();
    const g1 = cam.project(xW, gy, lane.zMin + 12), g2 = cam.project(xW, gy, lane.zMax - 12);
    gctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    gctx.lineWidth = 2;
    gctx.beginPath(); gctx.moveTo(g1.x, g1.y); gctx.lineTo(g2.x, g2.y); gctx.stroke();
  }
}

export function drawRushBoxBase(gctx, { theme = 'boss', customTheme = null, bgImage = null, activeLane = 0, showLanes = true, scrollU = 0 } = {}) {
  const cam = RushStage.cam;
  const W = getStageBoxHalfW(G.ph);
  gctx.fillStyle = '#03060f';
  gctx.fillRect(0, 0, cam.width, cam.height);
  drawBackWall(gctx, cam, theme, bgImage, scrollU);
  drawTwoLaneFloor(gctx, cam, activeLane, theme, showLanes, customTheme);
  drawCeiling(gctx, cam, theme, customTheme);
  drawSideWall(gctx, cam, -W, activeLane, theme, showLanes);
  drawSideWall(gctx, cam, W, activeLane, theme, showLanes);
}

/**
 * Renderiza plataformas lógicas (G.plats) como blocos 3D volumétricos na rua correspondente!
 */
export function drawRushPlatformsForLane(gctx, plats, laneId, activeLane) {
  if (!plats || !plats.length) return;
  const cam = RushStage.cam;
  const isAct = laneId === activeLane;
  const lane = LANE_DEFS[laneId] || LANE_DEFS[0];
  const isL1 = laneId === 1;
  const colTop = isL1 ? '#3d2268' : '#1e4b7a';
  const colBot = isL1 ? '#140b24' : '#0a1429';
  const colSide = isL1 ? '#2b1648' : '#13294d';
  const colFront = isL1 ? '#24133d' : '#15325c';
  const edge = isL1 ? `rgba(232, 121, 249, ${isAct ? 0.85 : 0.35})` : `rgba(56, 189, 248, ${isAct ? 0.85 : 0.35})`;

  for (const q of plats) {
    const qLane = q.lane != null ? q.lane : 0;
    if (qLane !== laneId) continue;
    const p0 = logicalToWorld(q.x, q.y, lane.z);
    const p1 = logicalToWorld(q.x + q.w, q.y + 10, lane.z);
    const x0 = p0.wx, x1 = p1.wx;
    const y1 = p0.wy, y0 = Math.max(4, p0.wy - 24);
    const z0 = lane.zMin + 8, z1 = lane.zMax - 8;

    gctx.save();
    gctx.globalAlpha = isAct ? 1.0 : 0.54;
    if (cam.z > z1) drawQuad(gctx, cam, [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]], colBot, edge, 1);
    if (cam.y < y0) drawQuad(gctx, cam, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], colBot, edge, 0.9);
    if (cam.y > y1) drawQuad(gctx, cam, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], colTop, edge, 1.3);
    if (cam.x < x0) drawQuad(gctx, cam, [[x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1]], colSide, edge, 1.1);
    if (cam.x > x1) drawQuad(gctx, cam, [[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]], colSide, edge, 1.1);
    drawQuad(gctx, cam, [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]], colFront, edge, 1.4);

    const a = cam.project(x0 + 6, y1 - 5, z0), b = cam.project(x1 - 6, y1 - 5, z0);
    gctx.strokeStyle = isL1 ? '#e879f9' : '#22d3ee';
    gctx.lineWidth = isAct ? 2.4 : 1.3;
    gctx.beginPath(); gctx.moveTo(a.x, a.y); gctx.lineTo(b.x, b.y); gctx.stroke();
    gctx.restore();
  }
}

export function drawRushContactShadow(gctx, lx, ly, laneZ, laneId, radius = 24) {
  const cam = RushStage.cam;
  const b = getRoomPlayBounds(G.ph);
  let surfY = b.floorY;
  const footHalf = 9;
  if (G.plats && G.plats.length) {
    for (const q of G.plats) {
      const qLane = q.lane != null ? q.lane : 0;
      if (qLane !== laneId) continue;
      if (lx + footHalf > q.x && lx - footHalf < q.x + q.w && q.y >= ly - 2 && q.y < surfY) surfY = q.y;
    }
  }
  const { wx, wy } = logicalToWorld(lx, surfY, laneZ);
  const distAbove = Math.max(0, surfY - ly);
  const fator = Math.max(0.25, 1 - distAbove / 160);
  const proj = cam.project(wx, wy, laneZ);
  const lane = LANE_DEFS[laneId] || LANE_DEFS[0];
  gctx.save();
  gctx.fillStyle = `rgba(3, 8, 20, ${(0.62 * fator).toFixed(2)})`;
  gctx.beginPath();
  gctx.ellipse(proj.x, proj.y, radius * proj.scale * fator, 7 * proj.scale * fator, 0, 0, Math.PI * 2);
  gctx.fill();
  gctx.strokeStyle = `rgba(${lane.corRgb}, ${(0.72 * fator).toFixed(2)})`;
  gctx.lineWidth = 1.5;
  gctx.beginPath();
  gctx.ellipse(proj.x, proj.y, (radius + 2) * proj.scale * fator, 8 * proj.scale * fator, 0, 0, Math.PI * 2);
  gctx.stroke();
  gctx.restore();
}

export function drawRushBoxOverlay(gctx, activeLane) {
  const cam = RushStage.cam;
  const W = getStageBoxHalfW(G.ph), H = BOX_HEIGHT, z = BOX_Z_FRONT;
  drawQuad(gctx, cam, [[-W, H, z], [W, H, z], [W, 0, z], [-W, 0, z]], null, 'rgba(56, 189, 248, 0.28)', 2);
  if (!RushStage.showGuides) return;

  const zP = getLaneZ(activeLane);
  const lane = LANE_DEFS[activeLane] || LANE_DEFS[0];
  if (cam.pitchMinHeight > 0) {
    const l = cam.project(-W, cam.pitchMinHeight, zP), r = cam.project(W, cam.pitchMinHeight, zP);
    gctx.save();
    gctx.setLineDash([8, 6]);
    gctx.strokeStyle = `rgba(${lane.corRgb}, 0.52)`;
    gctx.lineWidth = 1.4;
    gctx.beginPath(); gctx.moveTo(l.x, l.y); gctx.lineTo(r.x, r.y); gctx.stroke();
    gctx.fillStyle = `rgba(${lane.corRgb}, 0.85)`;
    gctx.font = '600 11px monospace';
    gctx.fillText(`PITCH MIN (${cam.pitchMinHeight}u) • ${lane.curto}`, l.x + 14, l.y - 6);
    gctx.restore();
  }
  const tgt = cam.project(cam.targetX, cam.targetY, zP);
  gctx.save();
  gctx.strokeStyle = `rgba(${lane.corRgb}, 0.78)`;
  gctx.lineWidth = 1.5;
  gctx.beginPath();
  gctx.arc(tgt.x, tgt.y, 7, 0, Math.PI * 2);
  gctx.moveTo(tgt.x - 13, tgt.y); gctx.lineTo(tgt.x + 13, tgt.y);
  gctx.moveTo(tgt.x, tgt.y - 13); gctx.lineTo(tgt.x, tgt.y + 13);
  gctx.stroke();
  gctx.restore();
}

/**
 * Executa uma rotina de desenho em coordenadas lógicas (0..G.W, 0..G.H) projetada na
 * profundidade exata da rua especificada dentro da Caixa 3D!
 */
export function withLogicalPlaneIn3D(gctx, anchorLx, anchorLy, laneZ, fn) {
  const proj = projectLogical(anchorLx, anchorLy, laneZ);
  const s = logicalSpriteScale(proj.scale);
  gctx.save();
  gctx.translate(proj.x, proj.y);
  gctx.scale(s, s);
  gctx.translate(-anchorLx, -anchorLy);
  gctx.imageSmoothingEnabled = false;
  fn(proj, s);
  gctx.restore();
}

/**
 * Aplica a transformação exata da tela lógica (G.W x G.H) sobre o canvas HD (G.HD_W x G.HD_H)
 * para desenhar HUD, diálogos, telas de vitória e modais pixel art nítidos sem distorção.
 */
export function withLogicalOverlay(gctx, fn) {
  const hdW = G.HD_W || 1280;
  const hdH = G.HD_H || 720;
  const W = G.W || 512;
  const H = G.H || 288;
  const sx = hdW / W;
  const sy = hdH / H;
  gctx.save();
  gctx.setTransform(sx, 0, 0, sy, 0, 0);
  gctx.imageSmoothingEnabled = false;
  fn();
  gctx.restore();
}

/**
 * Configuração oficial da Porta 2.5D (Porta2-5D.txt):
 * 17 frames (0..16), 8 FPS, proporção 2.2x2.2, extrusão ativa (0.1 / 2px).
 */
export const DOOR_25D_CONFIG = Object.freeze({
  cols: 17,
  rows: 1,
  totalFrames: 17,
  maxFrame: 16,
  fps: 8,
  stepPerTick60Hz: 8 / 60,
  width: 2.2,
  height: 2.2,
  extrudeActive: true,
  extrudeHeight: 0.1,
  edgeAreaPx: 2,
});

/**
 * Projeta a Porta 2.5D (17 quadros com extrusão 3D real) COLADA diretamente no plano
 * da parede lateral 3D (x = ±halfW) em TODAS as entradas e saídas do jogo.
 */
export function drawDoorIn3D(gctx, img, frame, side, laneZ = LANE_DEFS[0].z, floorY = null) {
  const doorImg = AssetLoader.getImage('doorBossPurple') || img;
  if (!doorImg || !doorImg.naturalWidth) return;

  const cam = RushStage.cam;
  const halfW = getStageBoxHalfW(G.ph);
  const wxWall = side === 'right' ? halfW : -halfW;
  const inward = side === 'right' ? -1 : 1;

  const fw = 72, fh = 110;
  const frames = Math.max(1, (doorImg.naturalWidth / fw) | 0);
  const fi = Math.max(0, Math.min(frames - 1, Math.round(frame || 0)));

  // Recorte justo da arte útil da porta 2.5D (17 frames)
  const cropL = 3;
  const cropR = 69;
  const cropT = 2;
  const cropB = 109;
  const srcW = Math.max(1, cropR - cropL);
  const srcH = Math.max(1, cropB - cropT);

  // Proporção 2.5D robusta (Porta2-5D.txt: 2.2 x 2.2 + extrudeHeight: 0.1)
  const doorDepth = 148;
  const doorHeight = 220;
  const extrudeX = 14; // relevo/extrusão 2.5D saliente a partir da parede lateral
  const zFront = Math.max(BOX_Z_FRONT + 8, laneZ - doorDepth * 0.48);
  const zBack = Math.min(BOX_Z_BACK - 14, zFront + doorDepth);
  const wxFace = wxWall + inward * extrudeX;

  // Cantos no plano da parede (base da extrusão) e no plano frontal extrudado
  const wBF = cam.project(wxWall, 0, zFront);
  const wBB = cam.project(wxWall, 0, zBack);
  const wTF = cam.project(wxWall, doorHeight, zFront);
  const wTB = cam.project(wxWall, doorHeight, zBack);

  const fBF = cam.project(wxFace, 0, zFront);
  const fBB = cam.project(wxFace, 0, zBack);
  const fTF = cam.project(wxFace, doorHeight, zFront);
  const fTB = cam.project(wxFace, doorHeight, zBack);

  const openRatio = Math.max(0, Math.min(1, (fi - 5) / 11));

  gctx.save();

  // 1. Fundo do vão do portal na parede (profundidade escura + brilho suave quando abre)
  gctx.beginPath();
  gctx.moveTo(wTF.x, wTF.y);
  gctx.lineTo(wTB.x, wTB.y);
  gctx.lineTo(wBB.x, wBB.y);
  gctx.lineTo(wBF.x, wBF.y);
  gctx.closePath();
  gctx.fillStyle = openRatio > 0.05
    ? `rgba(12, 22, 46, ${(0.88 + openRatio * 0.1).toFixed(2)})`
    : 'rgba(10, 8, 22, 0.92)';
  gctx.fill();

  if (openRatio > 0.08) {
    const portalGrad = gctx.createLinearGradient(wTF.x, wTF.y, fBB.x, fBB.y);
    portalGrad.addColorStop(0, `rgba(125, 211, 252, ${(0.18 * openRatio).toFixed(3)})`);
    portalGrad.addColorStop(0.5, `rgba(192, 132, 252, ${(0.24 * openRatio).toFixed(3)})`);
    portalGrad.addColorStop(1, `rgba(56, 189, 248, ${(0.16 * openRatio).toFixed(3)})`);
    gctx.fillStyle = portalGrad;
    gctx.fill();
  }

  // 2. Faces laterais da extrusão 2.5D (topo, pilar frontal e pilar traseiro metálico)
  const drawQuad2D = (pts, fill, stroke) => {
    gctx.beginPath();
    gctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) gctx.lineTo(pts[k].x, pts[k].y);
    gctx.closePath();
    gctx.fillStyle = fill;
    gctx.fill();
    if (stroke) {
      gctx.strokeStyle = stroke;
      gctx.lineWidth = 1.2;
      gctx.stroke();
    }
  };

  // Pilar do fundo (lado voltado para o fundo da sala)
  drawQuad2D([wTB, fTB, fBB, wBB], '#1c2440', 'rgba(148, 178, 228, 0.45)');
  // Topo da extrusão 2.5D
  drawQuad2D([wTF, wTB, fTB, fTF], '#2d375c', 'rgba(180, 206, 255, 0.55)');
  // Pilar frontal (lado mais próximo da câmera)
  drawQuad2D([wTF, fTF, fBF, wBF], '#232c4c', 'rgba(155, 190, 245, 0.5)');

  // 3. Face principal do spritesheet 2.5D em 8 fatias com perspectiva 3D exata
  const slices = 8;
  const zStart = side === 'left' ? zFront : zBack;
  const zEnd = side === 'left' ? zBack : zFront;
  gctx.imageSmoothingEnabled = false;

  for (let i = 0; i < slices; i++) {
    const u0 = i / slices;
    const u1 = (i + 1) / slices;
    const za = zStart + (zEnd - zStart) * u0;
    const zb = zStart + (zEnd - zStart) * u1;

    const pTA = cam.project(wxFace, doorHeight, za);
    const pTB = cam.project(wxFace, doorHeight, zb);
    const pBA = cam.project(wxFace, 0, za);

    const sx = fi * fw + cropL + u0 * srcW;
    const sw = Math.max(0.5, (u1 - u0) * srcW);

    const dxX = pTB.x - pTA.x;
    const dxY = pTB.y - pTA.y;
    const dyX = pBA.x - pTA.x;
    const dyY = pBA.y - pTA.y;

    gctx.save();
    gctx.transform(
      (dxX * 1.03) / sw, (dxY * 1.03) / sw,
      dyX / srcH, dyY / srcH,
      pTA.x, pTA.y
    );
    gctx.drawImage(doorImg, sx, cropT, sw, srcH, 0, 0, sw, srcH);
    gctx.restore();
  }

  // Contorno fino na junção da porta com a parede/piso
  gctx.beginPath();
  gctx.moveTo(fTF.x, fTF.y);
  gctx.lineTo(fTB.x, fTB.y);
  gctx.lineTo(fBB.x, fBB.y);
  gctx.lineTo(fBF.x, fBF.y);
  gctx.closePath();
  gctx.strokeStyle = fi >= 16 ? 'rgba(110, 255, 180, 0.55)' : 'rgba(148, 178, 228, 0.32)';
  gctx.lineWidth = 1.5;
  gctx.stroke();

  gctx.restore();
}

/**
 * Conecta os sliders/presets do painel de calibração 3D (Tab / botão Calibrar).
 */
export function initRushCalibUI() {
  if (RushStage.calibBound) return;
  const drawer = document.getElementById('rushCalibDrawer');
  const btnCalib = document.getElementById('rushBtnCalib');
  if (!drawer || !btnCalib) return;
  RushStage.calibBound = true;

  const inpPitch = document.getElementById('rInpPitch');
  const inpMinH = document.getElementById('rInpMinH');
  const inpFollowY = document.getElementById('rInpFollowY');
  const inpYaw = document.getElementById('rInpYaw');
  const inpDz = document.getElementById('rInpDeadzone');
  const inpSmooth = document.getElementById('rInpSmooth');
  const inpPar = document.getElementById('rInpParallax');
  const chkGuides = document.getElementById('rChkGuides');
  const chkSky = document.getElementById('rChkSky');
  const chkPlats = document.getElementById('rChkPlats');

  const vPitch = document.getElementById('rValPitch');
  const vMinH = document.getElementById('rValMinH');
  const vFollowY = document.getElementById('rValFollowY');
  const vYaw = document.getElementById('rValYaw');
  const vDz = document.getElementById('rValDeadzone');
  const vSmooth = document.getElementById('rValSmooth');
  const vPar = document.getElementById('rValParallax');

  const sync = () => {
    const cam = RushStage.cam;
    if (inpPitch) cam.jumpPitchDeg = parseFloat(inpPitch.value);
    if (inpMinH) cam.pitchMinHeight = parseFloat(inpMinH.value);
    if (inpFollowY) cam.maxVerticalFollowPx = parseFloat(inpFollowY.value);
    if (inpYaw) cam.maxYawDeg = parseFloat(inpYaw.value);
    if (inpDz) cam.horizontalDeadzone = parseFloat(inpDz.value);
    if (inpSmooth) cam.smoothSpeed = parseFloat(inpSmooth.value);
    if (inpPar) RushStage.parallax.escalaMovimentacao = parseFloat(inpPar.value);
    if (vPitch) vPitch.textContent = `${cam.jumpPitchDeg}°`;
    if (vMinH) vMinH.textContent = `${cam.pitchMinHeight} u`;
    if (vFollowY) vFollowY.textContent = `${cam.maxVerticalFollowPx} px`;
    if (vYaw) vYaw.textContent = `${cam.maxYawDeg}°`;
    if (vDz) vDz.textContent = `${cam.horizontalDeadzone} px`;
    if (vSmooth) vSmooth.textContent = cam.smoothSpeed.toFixed(1);
    if (vPar) vPar.textContent = `${RushStage.parallax.escalaMovimentacao.toFixed(1)}x`;
  };

  [inpPitch, inpMinH, inpFollowY, inpYaw, inpDz, inpSmooth, inpPar].filter(Boolean).forEach((el) => {
    el.addEventListener('input', () => {
      RushStage.cam.pure2D = false;
      RushStage.cam.basePitchDeg = 2;
      document.querySelectorAll('.rush-preset-btn').forEach((b) => b.classList.remove('active'));
      sync();
    });
  });

  if (chkGuides) chkGuides.addEventListener('change', () => { RushStage.showGuides = chkGuides.checked; chkGuides.blur(); });
  if (chkSky) chkSky.addEventListener('change', () => { RushStage.useParallaxSkyInBoss = chkSky.checked; chkSky.blur(); });
  if (chkPlats) chkPlats.addEventListener('change', () => { RushStage.arenaPlatformsEnabled = chkPlats.checked; chkPlats.blur(); });

  const PRESETS = {
    calibrado:  { p: 8,  m: 150, f: 8,  y: 0,  d: 180, s: 5.0, par: 0.0, bp: 2 },
    semRotacao: { p: 0,  m: 150, f: 8,  y: 0,  d: 180, s: 5.0, par: 0.0, bp: 2 },
    moderado:   { p: 16, m: 110, f: 16, y: 5,  d: 180, s: 4.0, par: 1.0, bp: 3 },
    audio:      { p: 28, m: 0,   f: 20, y: 14, d: 180, s: 5.0, par: 1.0, bp: 4 },
  };
  document.querySelectorAll('.rush-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pr = PRESETS[btn.dataset.rpreset];
      if (!pr) return;
      document.querySelectorAll('.rush-preset-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (inpPitch) inpPitch.value = pr.p;
      if (inpMinH) inpMinH.value = pr.m;
      if (inpFollowY) inpFollowY.value = pr.f;
      if (inpYaw) inpYaw.value = pr.y;
      if (inpDz) inpDz.value = pr.d;
      if (inpSmooth) inpSmooth.value = pr.s;
      if (inpPar) inpPar.value = pr.par;
      RushStage.cam.basePitchDeg = pr.bp;
      sync();
      btn.blur();
    });
  });

  btnCalib.addEventListener('click', () => {
    drawer.classList.toggle('rush-ui-hidden');
    btnCalib.blur();
  });
  sync();
}

export function setRushCalibVisible(visible) {
  const showIt = !!(visible && G.devMode);
  const top = document.getElementById('rushTopActions');
  const drawer = document.getElementById('rushCalibDrawer');
  if (top) top.classList.toggle('rush-ui-hidden', !showIt);
  if (!showIt && drawer) drawer.classList.add('rush-ui-hidden');
}

export function toggleRushCalibDrawer() {
  if (!G.devMode) return;
  const drawer = document.getElementById('rushCalibDrawer');
  if (drawer) drawer.classList.toggle('rush-ui-hidden');
}
