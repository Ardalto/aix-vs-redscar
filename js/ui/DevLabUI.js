/**
 * DevLabUI — Sala de Testes e Sound Lab isolados em módulo próprio.
 * Pode ser desabilitado no build de publicação Poki (Seção 11 do Plano Técnico).
 */

import {
  G, BOSS_WALL_INSET, PLAYER_HALF_W, BOSS_HALF_W, bossFloorY,
} from '../core/GameState.js';
import { CFG, saveCFG, $$ } from '../core/ConfigManager.js';
import { AU, sfx } from '../core/AudioEngine.js';
import { eshot, go, startFlameTower, raiseShield } from '../bosses/RedScar.js';
import { reset, startDeath } from '../scenes/GameplayScene.js';
import { syncActiveCharProg, getPlayerMaxHp } from '../systems/ProgressionSystem.js';

let _hooks = {
  showScene: () => {},
  toMenu: () => {},
};

export function setDevLabHooks(hooks) {
  _hooks = Object.assign(_hooks, hooks);
}

export function labShow() {
  const el = $$('lab');
  if (el) el.style.display = G.devMode && G.scene == 'play' && G.lab ? 'flex' : 'none';
}

export function startLab() {
  if (!G.devMode) return;
  G.lab = 1;
  G.labAnim = '';
  if ($$('la')) $$('la').value = '';
  if ($$('lc')) $$('lc').value = G.CUR.id;
  reset();
  G.AL = -1;
  G.ph = 'boss';
  G.FY = bossFloorY();
  G.p.x = Math.max(BOSS_WALL_INSET + PLAYER_HALF_W, Math.min(G.W - BOSS_WALL_INSET - PLAYER_HALF_W, 88));
  G.p.y = G.FY;
  G.v.x = G.W - BOSS_WALL_INSET - BOSS_HALF_W;
  G.v.y = G.FY;
  G.v.s = 'dummy';
  G.v.dh = 32;
  G.v.f = -1;
  G.plats = [
    { x: (G.W * 0.33) | 0, y: G.FY - 38, w: 56 },
    { x: (G.W * 0.66) | 0, y: G.FY - 72, w: 56 },
  ];
  G.paused = false;
  G.scene = 'play';
  _hooks.showScene();
}

export function initDevLabUI() {
  const GR = {};
  for (const id in AU.SD) {
    const d = AU.SD[id];
    (GR[d.g] = GR[d.g] || []).push(id);
  }
  const mkB = (t, f) => {
    const b = document.createElement('button');
    b.className = 'lb';
    b.textContent = t;
    b.onclick = f;
    return b;
  };

  let cur = '';
  const jsn = () => {
    const o = {};
    for (const k in AU.C) if (typeof AU.C[k] == 'object') o[k] = AU.C[k];
    if ($$('sj')) $$('sj').value = JSON.stringify(Object.assign({ master: AU.C.master, tone: AU.C.tone, music: AU.C.music }, o));
  };
  const selS = (id) => {
    cur = id;
    $$('sn').textContent = AU.SD[id].g + ' · ' + AU.SD[id].lb;
    const c = AU.C[id] || {};
    $$('sv').value = c.vol == null ? 1 : c.vol;
    $$('st').value = c.tone || 1;
    jsn();
  };

  const sb = $$('sb');
  if (sb) {
    sb.innerHTML = '';
    for (const g in GR) {
      const r = document.createElement('div');
      r.className = 'sg';
      const t = document.createElement('b');
      t.textContent = g;
      r.appendChild(t);
      if (g == 'Teleporte') r.appendChild(mkB('▶ sequência', () => { AU.init(); AU.seq(); }));
      for (const id of GR[g]) r.appendChild(mkB(AU.SD[id].lb, () => { AU.init(); selS(id); AU.play(id); }));
      sb.appendChild(r);
    }
    const r = document.createElement('div');
    r.className = 'sg';
    const t = document.createElement('b');
    t.textContent = 'Música';
    r.appendChild(t);
    r.appendChild(mkB('■ parar', () => AU.music(0)));
    r.appendChild(mkB('▶ tocar', () => { AU.init(); AU.music(0); AU.music(1); }));
    sb.appendChild(r);
  }

  const setC = (k, v) => { if (cur) { (AU.C[cur] = AU.C[cur] || {})[k] = +v; jsn(); } };
  if ($$('sv')) $$('sv').oninput = (e) => setC('vol', e.target.value);
  if ($$('st')) $$('st').oninput = (e) => setC('tone', e.target.value);
  if ($$('sm')) $$('sm').oninput = (e) => { AU.C.master = +e.target.value; jsn(); };
  if ($$('sM')) $$('sM').oninput = (e) => { AU.C.music = +e.target.value; AU.musVol(); jsn(); };
  if ($$('sa')) $$('sa').oninput = (e) => { AU.C.tone = +e.target.value; jsn(); };

  if ($$('l11')) $$('l11').onclick = () => {
    startLab(); G.ph = 'corr'; G.cam = 0; G.door = { o: 0, st: 0 }; G.orb = null; G.AL = -1; G.p.x = 40; G.p.tpt = 0; G.v.dh = 40;
  };
  if ($$('lc')) $$('lc').onchange = (e) => {
    G.CUR = G.CH[e.target.value];
    CFG.ch = e.target.value;
    syncActiveCharProg();
    if (G.p) { const mhp = getPlayerMaxHp(); G.p.hp = mhp; G.p.dh = mhp; }
    saveCFG();
  };
  if ($$('l8')) $$('l8').onclick = () => { G.AL = 0; };
  if ($$('l9')) $$('l9').onclick = () => startDeath('p');
  if ($$('l10')) $$('l10').onclick = () => startDeath('v');
  if ($$('l7')) $$('l7').onclick = () => { const d = $$('snd').style.display; $$('snd').style.display = d == 'block' ? 'none' : 'block'; jsn(); };
  if ($$('sx')) $$('sx').onclick = () => { $$('snd').style.display = 'none'; };
  if ($$('gt')) $$('gt').onclick = () => { sfx('menu'); startLab(); };
  if ($$('l5')) $$('l5').onclick = () => { $$('snd').style.display = 'none'; G.lab = 0; G.labAnim = ''; G.plats = []; _hooks.toMenu(); };
  if ($$('l1')) $$('l1').onclick = () => {
    G.v.f = G.p.x >= G.v.x ? 1 : -1;
    G.v.labOnce = 1;
    go('aa');
  };
  if ($$('l12')) $$('l12').onclick = () => {
    G.v.f = G.p.x >= G.v.x ? 1 : -1; G.v.tl = 10;
    eshot('fireball', G.v.x + G.v.f * 14, G.v.y - 31, G.p.x, G.p.y - 15, 3.6, 3);
  };
  if ($$('l2')) $$('l2').onclick = () => {
    G.v.f = G.p.x >= G.v.x ? 1 : -1;
    G.v.labOnce = 1;
    go('sp');
  };
  if ($$('l3')) $$('l3').onclick = () => {
    G.v.labOnce = 1;
    startFlameTower();
  };
  if ($$('l13')) $$('l13').onclick = () => {
    G.v.f = G.p.x >= G.v.x ? 1 : -1;
    G.v.labOnce = 1;
    go('dh');
  };
  if ($$('l14')) $$('l14').onclick = () => {
    G.v.f = G.p.x >= G.v.x ? 1 : -1;
    G.v.labOnce = 1;
    go('cr');
  };
  if ($$('l15')) $$('l15').onclick = () => {
    G.v.f = G.p.x >= G.v.x ? 1 : -1;
    G.v.labOnce = 1;
    raiseShield();
  };
  if ($$('l4')) $$('l4').onclick = () => { const mhp = getPlayerMaxHp(); G.p.hp = G.p.hp > 9 ? 9 : G.p.hp > 3 ? 3 : mhp; G.p.dh = G.p.hp; };
  if ($$('l6')) $$('l6').onclick = () => { G.p.tpt = 0; G.labAnim = ''; $$('la').value = ''; };
  if ($$('la')) $$('la').onchange = (e) => { G.labAnim = e.target.value; };
}
