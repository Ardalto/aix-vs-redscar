/**
 * BossVFXManager — orquestrador unificado dos 7 efeitos procedurais 16-bit do RedScar:
 *  1. ThrusterVFX16Bit   — propulsor duplo traseiro (Ignition Breath of Fire / jn / rs / cr / fl)
 *  2. FireballVFX16Bit   — bola de fogo 16-bit em gota (Climb-Up-Fire / Climb-Up-Breath / Flame Tower)
 *  3. FireShootVFX       — disparo de fogo 8px oval giratório + impacto 10 quadros (Fire Shoot)
 *  4. FlameTowerVFX      — torres gêmeas de fogo no chão + impacto frontal (Flame Tower)
 *  5. FireDashVFX        — estocada com lâmina de fogo + rastro dissolvente (Slash Dash)
 *  6. ElectroPlasmaVFX   — esfera eletro-plasma 12×12 com anel pulsante e raios (Tri-Shoot)
 *  7. LavaArchBarrierVFX — barreira vulcânica de lava em arco (Defence-Position)
 */

import {
  G, BOSS_WALL_INSET, BOSS_CEILING, BOSS_HEAD_H, bossLeanX,
} from '../core/GameState.js';
import { ThrusterVFX16Bit } from './ThrusterVFX16Bit.js';
import { FireballVFX16Bit } from './FireballVFX16Bit.js';
import { FireShootVFX } from './FireShootVFX.js';
import { FlameTowerVFX } from './FlameTowerVFX.js';
import { FireDashVFX } from './FireDashVFX.js';
import { ElectroPlasmaVFX } from './ElectroPlasmaVFX.js';
import { LavaArchBarrierVFX } from './LavaArchBarrierVFX.js';

const thrusterVfx = new ThrusterVFX16Bit();
const fireballVfx = new FireballVFX16Bit();
const fireShootVfx = new FireShootVFX();
const flameTowerVfx = new FlameTowerVFX();
const fireDashVfx = new FireDashVFX();
const electroPlasmaVfx = new ElectroPlasmaVFX();
const lavaBarrierVfx = new LavaArchBarrierVFX();

// Contexto do propulsor sincronizado com o RedScar
const thrusterCtx = {
  x: 0,
  y: 0,
  w: 58,
  h: 59,
  vx: 0,
  vy: 0,
  facing: -1,
  state: 'IDLE',
  stateTimer: 0,
  angleTrackTimer: 0,
  lockedThrustAngle: Math.PI * 0.5,
  hasClimbed: false,
  stallPulseIndex: 0,
  nextStallTime: 0,
  nozzles: [],
  prevBossState: '',
  manualStage: false,
};

let _vfxTime = 0;

function computeOppositeAngle(vx, vy) {
  const speedSq = vx * vx + vy * vy;
  if (speedSq > 25) return Math.atan2(-vy, -vx);
  return Math.PI * 0.5;
}

function buildDualNozzles(x, topY, facing, angle, spacing = 10) {
  const bx = Math.round(x - facing * 18);
  const by = Math.round(topY + 28);
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);
  const halfGap = spacing * 0.5;
  return [
    { x: bx + perpX * halfGap, y: by + perpY * halfGap, side: -1 },
    { x: bx - perpX * halfGap, y: by - perpY * halfGap, side: 1 },
  ];
}

function startThrusterCycle(vxPxSec, vyPxSec) {
  thrusterCtx.state = 'IGNITION';
  thrusterCtx.stateTimer = 0;
  thrusterCtx.angleTrackTimer = 0;
  thrusterCtx.lockedThrustAngle = computeOppositeAngle(vxPxSec, vyPxSec);
  thrusterCtx.hasClimbed = vyPxSec < 0;
  thrusterCtx.stallPulseIndex = 0;
  thrusterCtx.nextStallTime = 0;
  thrusterCtx.manualStage = false;
}

function enterFallStall() {
  if (thrusterCtx.state === 'FALL_STALL' && thrusterCtx.stallPulseIndex < 3) return;
  thrusterCtx.state = 'FALL_STALL';
  thrusterCtx.stateTimer = 0;
  thrusterCtx.stallPulseIndex = 0;
  thrusterCtx.nextStallTime = 0;
}

/**
 * Controle explícito dos estágios do Propulsão_JetPack sincronizado pelos frames de Ignition Breath of Fire:
 *  - stage 1 (frame 4): IGNITION
 *  - stage 2 (frame 6): THRUST_TO_GROUND (chamas longas)
 *  - stage 3 (frame 8): CLIMB_JET (chamas curtas até o teto)
 *  - stage 4 (frame 9 ao chegar no teto): FALL_STALL (falha de motor com 3 falhas)
 *  - stage 0: IDLE
 */
export function setBossThrusterStage(stage, vxPx = 0, vyPx = -360) {
  thrusterCtx.manualStage = stage > 0;
  if (stage === 0) {
    thrusterCtx.state = 'IDLE';
    thrusterCtx.manualStage = false;
  } else if (stage === 1) {
    thrusterCtx.state = 'IGNITION';
    thrusterCtx.stateTimer = 0;
    thrusterCtx.lockedThrustAngle = Math.PI * 0.5;
    thrusterCtx.hasClimbed = false;
    thrusterCtx.stallPulseIndex = 0;
  } else if (stage === 2) {
    thrusterCtx.state = 'THRUST_TO_GROUND';
    thrusterCtx.stateTimer = 0;
    thrusterCtx.lockedThrustAngle = Math.PI * 0.5;
    thrusterCtx.hasClimbed = true;
  } else if (stage === 3) {
    thrusterCtx.state = 'CLIMB_JET';
    thrusterCtx.stateTimer = 0;
    thrusterCtx.lockedThrustAngle = computeOppositeAngle(vxPx, Math.min(-240, vyPx));
    thrusterCtx.hasClimbed = true;
  } else if (stage === 4) {
    thrusterCtx.hasClimbed = true;
    thrusterCtx.lockedThrustAngle = Math.PI * 0.5;
    thrusterCtx.stallPulseIndex = 0;
    thrusterCtx.state = 'FALL_STALL';
    thrusterCtx.stateTimer = 0;
    thrusterCtx.nextStallTime = 0;
  }
}

export function onBossLavaBarrierRaise(bossX, groundY, facing) {
  lavaBarrierVfx.trigger(bossX, groundY, facing);
}

export function onBossLavaBarrierShatter() {
  lavaBarrierVfx.shatter();
}

function syncThrusterWithBoss(dt) {
  const { v, FY } = G;
  if (!v || v.dead || v.vis === 0) {
    thrusterCtx.state = 'IDLE';
    thrusterCtx.manualStage = false;
    return;
  }

  const vxPx = (v.vx || 0) * 60;
  const vyPx = (v.vy || 0) * 60;
  const topY = v.y - BOSS_HEAD_H;

  thrusterCtx.x = v.x + bossLeanX();
  thrusterCtx.y = topY;
  thrusterCtx.vx = vxPx;
  thrusterCtx.vy = vyPx;
  thrusterCtx.facing = v.f || -1;

  // Estados gerenciados explicitamente por frame (cr / Ignition Breath of Fire)
  if (v.s !== 'cr') {
    thrusterCtx.manualStage = false;
    const enteredJump = (v.s === 'jn' || v.s === 'rs') && thrusterCtx.prevBossState !== v.s;
    const enteredFall = (v.s === 'fl' || v.s === 'drop') && thrusterCtx.prevBossState !== v.s;

    if (enteredJump) {
      startThrusterCycle(vxPx, Math.min(-240, vyPx));
    } else if (enteredFall) {
      thrusterCtx.hasClimbed = true;
      thrusterCtx.lockedThrustAngle = Math.PI * 0.5;
      thrusterCtx.stallPulseIndex = 0;
      thrusterCtx.state = 'IDLE';
      enterFallStall();
    }
  }

  thrusterCtx.prevBossState = v.s;

  if (thrusterCtx.state !== 'IDLE') {
    thrusterCtx.stateTimer += dt;
    thrusterCtx.angleTrackTimer += dt;
    if (!thrusterCtx.manualStage) {
      if (thrusterCtx.angleTrackTimer <= 0.1) {
        thrusterCtx.lockedThrustAngle = computeOppositeAngle(vxPx, vyPx);
      }
      if (vyPx < 0) thrusterCtx.hasClimbed = true;
      const inAir = v.y < FY - 1;
      if (thrusterCtx.state === 'IGNITION' && thrusterCtx.stateTimer >= 0.1) {
        thrusterCtx.state = 'THRUST_TO_GROUND';
        thrusterCtx.stateTimer = 0;
      } else if (thrusterCtx.state === 'THRUST_TO_GROUND' && thrusterCtx.stateTimer >= 0.2) {
        if (vyPx < 0 && inAir) {
          thrusterCtx.state = 'CLIMB_JET';
          thrusterCtx.stateTimer = 0;
        } else if (inAir) {
          enterFallStall();
        } else {
          thrusterCtx.state = 'IDLE';
        }
      } else if (thrusterCtx.state === 'CLIMB_JET') {
        if (vyPx >= 0 || !inAir) enterFallStall();
      }
    }
  }

  thrusterCtx.nozzles = buildDualNozzles(
    thrusterCtx.x,
    thrusterCtx.y,
    thrusterCtx.facing,
    thrusterCtx.lockedThrustAngle,
    10
  );
}

export function resetBossVFX() {
  _vfxTime = 0;
  thrusterVfx.reset();
  fireballVfx.reset();
  fireShootVfx.reset();
  flameTowerVfx.reset();
  fireDashVfx.reset();
  electroPlasmaVfx.reset();
  lavaBarrierVfx.reset();
  thrusterCtx.state = 'IDLE';
  thrusterCtx.prevBossState = '';
  thrusterCtx.hasClimbed = false;
  thrusterCtx.stallPulseIndex = 0;
  thrusterCtx.manualStage = false;
}

export function triggerManualThruster(vx = 0, vy = -360) {
  startThrusterCycle(vx, vy);
}

export function onBossProjectileSpawn(proj) {
  if (!proj) return;
  if (proj.k === 'fireball' || proj.k === 'bomb') {
    fireballVfx.registerGameProjectile(proj, proj.k === 'fireball' ? 7 : 5.5);
  }
}

export function onBossProjectileImpact(proj, hitX, hitY, normalAngle) {
  if (!proj) return;
  if (proj.k === 'fireball' || proj.k === 'bomb') {
    fireballVfx.removeGameProjectile(proj);
    fireballVfx.triggerImpact(hitX, hitY, normalAngle);
  } else if (proj.k === 'bullet') {
    fireShootVfx.spawnImpact(hitX, hitY, 0.85, 0.036);
  }
}

export function onFlameTowerTwinSpawn(impactX) {
  flameTowerVfx.onTwinSpawn(impactX);
}

export function onFlameTowerCollision(x, y, normalDir, hitPlayer = false) {
  flameTowerVfx.spawnTowerExplosion(x, y, normalDir, hitPlayer);
}

export function onBossDashImpact(x, y) {
  fireDashVfx.spawnHitBurst(x, y);
}

export function updateBossVFX(dt = 1 / 60) {
  if (G.ph !== 'boss') return;
  _vfxTime += dt;

  const { W, H, FY, v, eb, fires } = G;
  const minX = BOSS_WALL_INSET;
  const maxX = W - BOSS_WALL_INSET;

  thrusterVfx.resize(W, H, FY, minX, maxX);
  fireballVfx.resize(W, H, minX, maxX, BOSS_CEILING, FY);
  flameTowerVfx.resize(W, H, FY, minX, maxX);
  lavaBarrierVfx.resize(W, H, FY, minX, maxX);

  syncThrusterWithBoss(dt);
  thrusterVfx.update(dt, thrusterCtx, _vfxTime);
  fireballVfx.update(dt, eb);
  fireShootVfx.update(dt, eb);
  flameTowerVfx.update(dt, fires);
  fireDashVfx.syncWithBoss(dt, v, bossLeanX());
  electroPlasmaVfx.update(dt, eb);
  lavaBarrierVfx.update(dt, _vfxTime);
}

export function drawBossVFXBehind(ctx) {
  if (G.ph !== 'boss') return;
  thrusterVfx.render(ctx, _vfxTime, thrusterCtx);
  fireDashVfx.renderTrail(ctx);
}

export function drawBossVFXFront(ctx) {
  if (G.ph !== 'boss') return;
  lavaBarrierVfx.render(ctx, _vfxTime);
  flameTowerVfx.render(ctx, _vfxTime, G.fires);
  fireballVfx.render(ctx, _vfxTime);
  fireShootVfx.render(ctx, _vfxTime, G.eb);
  electroPlasmaVfx.render(ctx, _vfxTime, G.eb);
  fireDashVfx.renderFront(ctx);
}
