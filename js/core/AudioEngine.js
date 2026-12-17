/**
 * AudioEngine — síntese própria estilo SNES + música externa carregada progressivamente
 * (assets/audio/boss_theme.mp3) com fallback para a composição procedural buildMusic().
 */

import { AssetLoader } from './AssetLoader.js';

export const AU = (() => {
  const SR = 22050;
  const SD = {};
  const B = {};
  const C = { master: 0.09, tone: 1, music: 0.12 };
  const LP = {};
  let ctx;
  let bus;
  let nv = 0;
  let seed = 7;
  let mut = 0;
  let adMut = 0;
  let ed;

  const rn = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
  const L = (w, f0, f1, v, d, o) => Object.assign({ w, f0, f1, v, d }, o);

  function render(dur, Ls, cr) {
    const n = Math.max(1, (dur * SR) | 0);
    const o = new Float32Array(n);
    for (const l of Ls) {
      const w = l.w;
      const f0 = l.f0 || 1;
      const f1 = l.f1 || f0;
      const v = l.v;
      const d = l.d || 0;
      const s0 = ((l.at || 0) * SR) | 0;
      const len = Math.min(n - s0, ((l.dur || dur) * SR) | 0);
      const du = l.duty || 0.5;
      const vr = l.vib;
      const a0 = l.lp == null ? 0.5 : l.lp;
      const a1 = l.lp1 == null ? a0 : l.lp1;
      let ph = 0, y = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / SR;
        const u = i / len;
        const f = f0 * Math.pow(f1 / f0, u) * (vr ? 1 + vr[1] * Math.sin(t * 6.2832 * vr[0]) : 1);
        ph += f / SR;
        let x;
        if (w == 'q') x = (ph % 1) < du ? 1 : -1;
        else if (w == 't') x = Math.abs((ph % 1) * 4 - 2) - 1;
        else if (w == 's') x = Math.sin(ph * 6.2832);
        else if (w == 'v') {
          const sw = (ph % 1) * 2 - 1;
          const F1 = l.fa[0] + (l.fb[0] - l.fa[0]) * u;
          const F2 = l.fa[1] + (l.fb[1] - l.fa[1]) * u;
          const R0 = 0.96;
          const c1 = 2 * Math.cos((6.2832 * F1) / SR) * R0;
          const c2 = 2 * Math.cos((6.2832 * F2) / SR) * R0;
          const A = sw * (1 - R0) + c1 * y1 - R0 * R0 * y2;
          y2 = y1; y1 = A;
          const Bq = sw * (1 - R0) + c2 * z1 - R0 * R0 * z2;
          z2 = z1; z1 = Bq;
          x = (A + Bq * 0.8) * 6;
        } else {
          y += (rn() - y) * (a0 + (a1 - a0) * u);
          x = y * 2.2;
        }
        let e = v * Math.exp(-d * t);
        if (!l.loop) {
          e *= Math.min(1, t / 0.003);
          const r = len - i;
          if (r < 110) e *= r / 110;
        }
        o[s0 + i] += x * e;
      }
    }
    let pk = 0;
    for (let i = 0; i < n; i++) {
      let x = Math.tanh(o[i] * 1.1);
      if (cr) x = Math.round(x * cr) / cr;
      o[i] = x;
      pk = Math.max(pk, Math.abs(x));
    }
    if (pk > 0.01) for (let i = 0; i < n; i++) o[i] *= 0.9 / pk;
    return o;
  }

  const add = (id, g, lb, dur, vol, Ls, cr) => {
    SD[id] = { g, lb, dur, vol, data: render(dur, Ls, cr) };
  };

  // ---- Aix
  add('jump', 'Aix', 'Pulo', 0.22, 0.6, [L('q', 300, 720, 0.5, 6, { duty: 0.25 }), L('t', 150, 360, 0.3, 8)]);
  add('djump', 'Aix', 'Pulo duplo', 0.24, 0.6, [L('q', 520, 1200, 0.45, 7, { duty: 0.125 }), L('s', 780, 1800, 0.3, 9)]);
  add('land', 'Aix', 'Pouso', 0.12, 0.5, [L('n', 0, 0, 0.5, 35, { lp: 0.25 }), L('t', 130, 60, 0.5, 25)]);
  add('dash', 'Aix', 'Dash', 0.28, 0.55, [L('n', 0, 0, 0.55, 9, { lp: 0.7, lp1: 0.12 }), L('q', 220, 110, 0.2, 10)]);
  add('wgrab', 'Aix', 'Grudar parede', 0.1, 0.5, [L('q', 900, 650, 0.4, 22), L('n', 0, 0, 0.25, 45, { lp: 0.6 })]);
  add('wslide', 'Aix', 'Deslizar', 0.07, 0.3, [L('n', 0, 0, 0.25, 30, { lp: 0.6 })]);
  add('shot0', 'Aix', 'Tiro 1', 0.1, 0.55, [L('q', 1500, 500, 0.5, 28, { duty: 0.25 }), L('n', 0, 0, 0.2, 50, { lp: 0.8 })]);
  add('shot1', 'Aix', 'Tiro 2', 0.2, 0.6, [L('q', 900, 300, 0.5, 12, { duty: 0.125 }), L('s', 1800, 600, 0.3, 14), L('n', 0, 0, 0.2, 30, { lp: 0.7 })]);
  add('shot2', 'Aix', 'Tiro 3', 0.42, 0.7, [L('q', 500, 120, 0.5, 5, { duty: 0.5 }), L('s', 1000, 240, 0.4, 6), L('n', 0, 0, 0.35, 7, { lp: 0.35 }), L('q', 2400, 1200, 0.25, 12, { duty: 0.125 })]);
  add('charge', 'Aix', 'Carga (loop)', 0.5, 0.3, [L('t', 200, 200, 0.5, 0, { loop: 1 }), L('s', 400, 400, 0.3, 0, { loop: 1, vib: [8, 0.02] })]);
  add('ch1', 'Aix', 'Carga nível 2', 0.14, 0.5, [L('q', 1047, 1568, 0.4, 14, { duty: 0.25 }), L('q', 1568, 2093, 0.3, 14, { at: 0.04, duty: 0.25 })]);
  add('ch2', 'Aix', 'Carga nível 3', 0.24, 0.55, [L('q', 784, 784, 0.4, 10, { dur: 0.07, duty: 0.25 }), L('q', 988, 988, 0.4, 10, { at: 0.06, dur: 0.07, duty: 0.25 }), L('q', 1319, 1319, 0.45, 8, { at: 0.12, dur: 0.1, duty: 0.25 }), L('s', 2637, 2637, 0.3, 12, { at: 0.12 })]);
  add('hurt', 'Aix', 'Dano', 0.32, 0.7, [L('q', 700, 180, 0.55, 6), L('n', 0, 0, 0.4, 12, { lp: 0.5 }), L('q', 520, 130, 0.35, 6, { at: 0.05, duty: 0.25 })]);
  add('stun', 'Aix', 'Paralisia', 0.45, 0.55, [L('n', 0, 0, 0.4, 5, { lp: 0.9 }), L('q', 90, 90, 0.35, 3, { duty: 0.125, vib: [40, 0.5] }), L('s', 1800, 900, 0.25, 5, { vib: [60, 0.3] })]);
  add('xdie', 'Aix', 'Morte (explosão)', 1.1, 0.85, [L('n', 0, 0, 0.6, 2.2, { lp: 0.3, lp1: 0.05 }), L('t', 160, 35, 0.7, 3), L('q', 900, 100, 0.3, 3.5), L('n', 0, 0, 0.35, 9, { at: 0.1, lp: 0.9, lp1: 0.2 })], 24);

  // ---- Chefe (RedScar)
  add('tell', 'RedScar', 'Aviso de ataque', 0.1, 0.45, [L('s', 1900, 1900, 0.35, 14), L('s', 1900, 1900, 0.35, 14, { at: 0.05 })]);
  add('vshot', 'RedScar', 'Disparo', 0.16, 0.55, [L('q', 420, 160, 0.5, 12, { duty: 0.25 }), L('n', 0, 0, 0.25, 25, { lp: 0.6 })]);
  add('spark', 'RedScar', 'Esfera de energia', 0.3, 0.55, [L('q', 1300, 260, 0.4, 8, { duty: 0.125, vib: [50, 0.25] }), L('s', 2000, 500, 0.2, 9)]);
  add('bomb', 'RedScar', 'Lançar napalm', 0.35, 0.55, [L('n', 0, 0, 0.4, 6, { lp: 0.4, lp1: 0.1 }), L('t', 300, 520, 0.35, 6)]);
  add('fire', 'RedScar', 'Pilar de chamas', 0.55, 0.7, [L('n', 0, 0, 0.55, 3.5, { lp: 0.5, lp1: 0.15 }), L('t', 90, 55, 0.5, 4), L('n', 0, 0, 0.3, 8, { at: 0.05, lp: 0.9 })], 32);
  add('ceil', 'RedScar', 'Impacto no teto', 0.3, 0.75, [L('t', 110, 40, 0.7, 12), L('n', 0, 0, 0.5, 15, { lp: 0.35 }), L('q', 2600, 1200, 0.25, 25, { duty: 0.125 })]);
  add('shield', 'RedScar', 'Escudo sobe', 0.3, 0.55, [L('q', 500, 1500, 0.4, 7), L('s', 1000, 3000, 0.3, 8), L('n', 0, 0, 0.15, 12, { lp: 0.8 })]);
  add('reflect', 'RedScar', 'Escudo reflete', 0.22, 0.6, [L('q', 2400, 1900, 0.45, 18, { duty: 0.125 }), L('s', 3200, 2600, 0.3, 20), L('n', 0, 0, 0.25, 30, { lp: 0.9 })]);
  add('rage', 'RedScar', 'Rugido (fase 2)', 0.9, 0.8, [L('q', 90, 70, 0.5, 2, { duty: 0.25, vib: [18, 0.08] }), L('t', 60, 45, 0.6, 2.2), L('n', 0, 0, 0.4, 2.5, { lp: 0.25, lp1: 0.12 }), L('q', 180, 140, 0.3, 2.5, { vib: [22, 0.1] })], 40);
  add('vdash', 'RedScar', 'Dash', 0.3, 0.55, [L('n', 0, 0, 0.55, 8, { lp: 0.7, lp1: 0.12 }), L('q', 200, 420, 0.25, 9)]);
  add('grab', 'RedScar', 'Agarrão', 0.16, 0.7, [L('t', 200, 90, 0.6, 20), L('n', 0, 0, 0.4, 30, { lp: 0.5 })]);
  add('vdie', 'RedScar', 'Morte (explosão)', 1.2, 0.9, [L('n', 0, 0, 0.6, 1.8, { lp: 0.3, lp1: 0.05 }), L('t', 120, 30, 0.8, 2), L('q', 700, 60, 0.35, 2.5), L('n', 0, 0, 0.35, 8, { at: 0.15, lp: 0.9, lp1: 0.2 })], 24);

  // ---- impactos e interface
  add('hitv', 'Impacto', 'Acerto no chefe', 0.12, 0.6, [L('q', 1100, 400, 0.5, 25), L('n', 0, 0, 0.35, 40, { lp: 0.7 })]);
  add('hitw', 'Impacto', 'Acerto na parede', 0.08, 0.4, [L('q', 800, 300, 0.35, 40)]);
  add('bar', 'Interface', 'Barra enchendo', 0.035, 0.3, [L('q', 1500, 1500, 0.3, 40)]);
  add('menu', 'Interface', 'Menu', 0.08, 0.4, [L('q', 1175, 1175, 0.3, 18), L('q', 1568, 1568, 0.3, 18, { at: 0.04 })]);
  add('start', 'Interface', 'Iniciar', 0.6, 0.5, [L('q', 523, 523, 0.4, 8, { dur: 0.1, duty: 0.25 }), L('q', 659, 659, 0.4, 8, { at: 0.09, dur: 0.1, duty: 0.25 }), L('q', 784, 784, 0.4, 8, { at: 0.18, dur: 0.1, duty: 0.25 }), L('q', 1047, 1047, 0.5, 6, { at: 0.27, duty: 0.25 })]);
  add('pause', 'Interface', 'Pausa', 0.15, 0.4, [L('q', 880, 660, 0.35, 12), L('q', 660, 880, 0.3, 12, { at: 0.07 })]);
  add('win', 'Interface', 'Vitória', 1.2, 0.55, [L('q', 784, 784, 0.4, 5, { dur: 0.14, duty: 0.25 }), L('q', 1047, 1047, 0.4, 5, { at: 0.14, dur: 0.14, duty: 0.25 }), L('q', 1319, 1319, 0.4, 5, { at: 0.28, dur: 0.14, duty: 0.25 }), L('q', 1568, 1568, 0.45, 3.5, { at: 0.42, duty: 0.25 }), L('t', 392, 392, 0.4, 3.5, { at: 0.42 })]);
  add('comboUp', 'Interface', 'Subida de Combo', 0.36, 0.65, [L('q', 587, 587, 0.45, 12, { dur: 0.08, duty: 0.25 }), L('q', 880, 880, 0.48, 11, { at: 0.07, dur: 0.09, duty: 0.25 }), L('q', 1175, 1319, 0.52, 8, { at: 0.14, dur: 0.18, duty: 0.25 }), L('s', 2349, 2637, 0.28, 12, { at: 0.14, dur: 0.16 })]);
  add('lose', 'Interface', 'Derrota', 1, 0.5, [L('t', 392, 392, 0.5, 3, { dur: 0.25 }), L('t', 330, 330, 0.5, 3, { at: 0.25, dur: 0.25 }), L('t', 262, 262, 0.5, 2.5, { at: 0.5, dur: 0.2 }), L('t', 196, 130, 0.5, 2, { at: 0.7 })]);
  add('alarm', 'Interface', 'Alarme de perigo', 0.8, 0.75, [L('q', 520, 1040, 0.5, 1.1, { duty: 0.5 }), L('q', 523, 1046, 0.35, 1.1, { duty: 0.25, vib: [9, 0.02] }), L('t', 70, 45, 0.6, 9, { dur: 0.25 }), L('n', 0, 0, 0.12, 10, { lp: 0.3, dur: 0.2 })]);
  add('vglow', 'RedScar', 'Brilho crescente', 2.6, 0.6, [L('s', 200, 1800, 0.5, -0.9), L('q', 400, 3200, 0.25, -0.9, { duty: 0.125, vib: [12, 0.03] }), L('n', 0, 0, 0.2, -0.9, { lp: 0.9, lp1: 0.95 })]);
  add('vcrack', 'RedScar', 'Rachadura', 0.18, 0.6, [L('n', 0, 0, 0.6, 35, { lp: 0.95 }), L('q', 3000, 900, 0.35, 30, { duty: 0.125 }), L('t', 140, 70, 0.3, 25)]);
  add('ozip', 'Orbby', 'Cabo sai (zip)', 0.3, 0.55, [L('s', 500, 1900, 0.8, 7), L('n', 0, 0, 0.25, 12, { lp: 0.2 })]);
  add('oconn', 'Orbby', 'Cabo conecta', 0.4, 0.65, [L('q', 1319, 1319, 0.5, 40, { dur: 0.03 }), L('s', 1568, 1568, 0.8, 10, { at: 0.04 }), L('s', 2093, 2093, 0.7, 9, { at: 0.1 })]);
  add('odata', 'Orbby', 'Transferindo dados', 0.16, 0.4, [L('s', 1760, 1760, 0.8, 30, { dur: 0.04 }), L('s', 2349, 2349, 0.8, 30, { at: 0.05, dur: 0.04 }), L('s', 2093, 2093, 0.8, 30, { at: 0.1, dur: 0.04 })]);
  add('door', 'Porta', 'Porta abre', 1.2, 0.8, [L('n', 0, 0, 0.45, 3.5, { lp: 0.45, lp1: 0.12 }), L('t', 70, 95, 0.6, 2), L('q', 140, 260, 0.25, 1.2, { duty: 0.5, vib: [14, 0.03] }), L('t', 60, 45, 0.9, 14, { at: 0.95, dur: 0.2 }), L('n', 0, 0, 0.3, 20, { at: 0.95, lp: 0.3, dur: 0.2 })]);
  add('dclose', 'Porta', 'Porta fecha', 0.55, 0.75, [L('t', 110, 55, 0.8, 10), L('n', 0, 0, 0.5, 14, { lp: 0.3 })]);
  add('scream', 'Aix', 'Grito (morte)', 1, 0.9, [L('n', 0, 0, 0.3, 25, { lp: 0.7, dur: 0.05 }), L('v', 650, 1400, 0.9, 3, { fa: [420, 2300], fb: [900, 1700], vib: [7, 0.025], dur: 0.5 }), L('v', 1400, 1050, 0.8, 3, { at: 0.45, fa: [900, 1600], fb: [700, 1500], vib: [8, 0.04], dur: 0.5 }), L('n', 0, 0, 0.12, 6, { at: 0.45, lp: 0.5, dur: 0.4 })]);
  add('scream2', 'Aiz', 'Grito (morte)', 1, 0.9, [L('n', 0, 0, 0.35, 22, { lp: 0.6, dur: 0.06 }), L('v', 230, 430, 0.9, 2.4, { fa: [550, 1500], fb: [780, 1150], vib: [6, 0.03], dur: 0.42 }), L('v', 430, 290, 0.8, 2.6, { at: 0.38, fa: [780, 1150], fb: [620, 1000], vib: [7, 0.06], dur: 0.55 }), L('n', 0, 0, 0.14, 6, { at: 0.4, lp: 0.45, dur: 0.45 })]);
  add('mnav', 'Menu', 'Mover seletor', 0.07, 0.5, [L('q', 1319, 1319, 0.5, 45, { dur: 0.045, duty: 0.5 }), L('s', 2637, 2637, 0.2, 50, { dur: 0.04 })]);
  add('mok', 'Menu', 'Confirmar', 0.2, 0.6, [L('q', 988, 988, 0.45, 14, { dur: 0.07, duty: 0.25 }), L('q', 1319, 1319, 0.45, 12, { at: 0.07, duty: 0.25 }), L('s', 2637, 2637, 0.25, 16, { at: 0.07 })]);
  add('mback', 'Menu', 'Voltar', 0.2, 0.55, [L('q', 1319, 1319, 0.4, 14, { dur: 0.07, duty: 0.25 }), L('q', 988, 988, 0.4, 14, { at: 0.07, duty: 0.25 })]);
  add('r2a', 'Menu', 'Orbby (pulinho A)', 0.5, 0.65, [L('s', 1500, 2500, 0.7, 6, { dur: 0.07, vib: [26, 0.12] }), L('s', 900, 700, 0.7, 6, { at: 0.07, dur: 0.06 }), L('s', 2800, 3300, 0.7, 6, { at: 0.14, dur: 0.06, vib: [34, 0.08] }), L('s', 1200, 1900, 0.7, 5, { at: 0.22, dur: 0.08 }), L('s', 2200, 2300, 0.7, 4, { at: 0.32, dur: 0.16, vib: [22, 0.18] }), L('q', 700, 1100, 0.18, 12, { at: 0.07, dur: 0.06, duty: 0.25 })]);
  add('r2b', 'Menu', 'Orbby (pulinho B)', 0.5, 0.65, [L('s', 2100, 1100, 0.7, 6, { dur: 0.06 }), L('s', 1000, 2600, 0.7, 6, { at: 0.06, dur: 0.09, vib: [30, 0.1] }), L('s', 3000, 2400, 0.7, 6, { at: 0.17, dur: 0.05 }), L('s', 1500, 1500, 0.7, 5, { at: 0.23, dur: 0.06, vib: [40, 0.2] }), L('s', 2500, 3200, 0.7, 4, { at: 0.31, dur: 0.17, vib: [24, 0.15] }), L('q', 1200, 800, 0.18, 12, { at: 0.17, dur: 0.05, duty: 0.25 })]);
  add('r2c', 'Menu', 'Orbby (pulinho C)', 0.5, 0.65, [L('s', 1800, 2200, 0.7, 6, { dur: 0.05, vib: [28, 0.1] }), L('s', 2600, 1500, 0.7, 6, { at: 0.05, dur: 0.08 }), L('s', 1000, 1400, 0.7, 6, { at: 0.14, dur: 0.06 }), L('s', 2900, 3400, 0.7, 5, { at: 0.21, dur: 0.07, vib: [36, 0.12] }), L('s', 1700, 2900, 0.7, 4, { at: 0.3, dur: 0.18, vib: [20, 0.16] }), L('q', 900, 1500, 0.18, 12, { at: 0.05, dur: 0.06, duty: 0.25 })]);
  add('cardsw', 'Menu', 'Trocar carta', 0.28, 0.55, [L('n', 0, 0, 0.35, 9, { lp: 0.5, lp1: 0.1 }), L('s', 500, 1400, 0.5, 8), L('s', 1000, 2800, 0.3, 10, { at: 0.04 })]);
  add('csel', 'Menu', 'Personagem escolhido', 0.5, 0.65, [L('q', 523, 523, 0.4, 8, { dur: 0.09, duty: 0.25 }), L('q', 659, 659, 0.4, 8, { at: 0.08, dur: 0.09, duty: 0.25 }), L('q', 784, 784, 0.4, 8, { at: 0.16, dur: 0.09, duty: 0.25 }), L('q', 1047, 1047, 0.45, 6, { at: 0.24, duty: 0.25 }), L('s', 3136, 3136, 0.2, 10, { at: 0.24 })]);
  add('holeb', 'Menu', 'Buraco na tela', 1.1, 0.9, [L('n', 0, 0, 0.7, 3, { lp: 0.4, lp1: 0.05 }), L('t', 120, 35, 0.9, 4), L('q', 2800, 500, 0.3, 9, { duty: 0.125 }), L('n', 0, 0, 0.3, 12, { at: 0.05, lp: 0.95, lp1: 0.4 })], 32);
  add('lighth', 'Menu', 'Luz do buraco', 1.6, 0.55, [L('s', 180, 520, 0.5, -0.5), L('s', 360, 1040, 0.3, -0.5, { vib: [7, 0.02] }), L('n', 0, 0, 0.12, -0.4, { lp: 0.8, lp1: 0.9 })]);
  add('whoosh', 'Menu', 'Entrar na luz', 0.6, 0.7, [L('n', 0, 0, 0.55, 4, { lp: 0.2, lp1: 0.9 }), L('s', 300, 1800, 0.5, 5)]);
  add('wbreak', 'Menu', 'Parede quebrando', 1.4, 0.95, [L('n', 0, 0, 0.9, 3, { lp: 0.5, lp1: 0.06 }), L('t', 90, 28, 0.9, 3), L('n', 0, 0, 0.5, 6, { at: 0.05, lp: 0.95, lp1: 0.3 }), L('n', 0, 0, 0.25, 10, { at: 0.25, dur: 0.05, lp: 0.9 }), L('n', 0, 0, 0.22, 10, { at: 0.4, dur: 0.05, lp: 0.9 }), L('n', 0, 0, 0.2, 10, { at: 0.55, dur: 0.05, lp: 0.9 }), L('n', 0, 0, 0.18, 10, { at: 0.7, dur: 0.06, lp: 0.9 }), L('q', 1800, 300, 0.2, 8, { dur: 0.12, duty: 0.125 })], 32);

  // ---- Teleporte: 38 quadros
  const mal = (f, v, d) => [L('s', f, f, v, d || 15), L('s', f * 2, f * 2, v * 0.3, (d || 15) * 2)];
  const T = [
    [0.07, 0.45, [L('s', 1568, 1760, 0.8, 26)]],
    [0.1, 0.5, [L('s', 880, 1568, 0.8, 20), L('s', 3136, 3136, 0.2, 28, { at: 0.02 })]],
    [0.16, 0.6, [L('s', 400, 1200, 0.8, 11), L('s', 2400, 2400, 0.25, 16, { at: 0.04 })]],
    [0.14, 0.35, [L('s', 2093, 2093, 0.6, 26), L('s', 2637, 2637, 0.5, 26, { at: 0.04 }), L('s', 3136, 3136, 0.4, 26, { at: 0.08 })]],
    [0.14, 0.5, mal(523, 0.8)], [0.14, 0.5, mal(659, 0.8)], [0.14, 0.5, mal(784, 0.8)], [0.16, 0.55, mal(1047, 0.8)],
    [0.09, 0.35, [L('s', 2349, 2349, 0.7, 22), L('s', 3136, 3136, 0.3, 26, { at: 0.03 })]],
    [0.1, 0.3, [L('s', 659, 740, 0.8, 10, { vib: [10, 0.03] })]], [0.1, 0.3, [L('s', 784, 880, 0.8, 10, { vib: [10, 0.03] })]], [0.1, 0.3, [L('s', 659, 740, 0.8, 10, { vib: [10, 0.03] })]],
    [0.26, 0.55, [L('t', 1200, 500, 0.45, 5), L('s', 150, 210, 0.6, 6), L('s', 900, 1300, 0.2, 8, { at: 0.05 })]],
    [0.16, 0.5, [L('t', 700, 900, 0.4, 10), L('s', 300, 150, 0.6, 26, { dur: 0.07 })]],
    [0.16, 0.5, [L('t', 800, 1000, 0.4, 10), L('s', 320, 160, 0.6, 26, { dur: 0.07 })]],
    [0.16, 0.5, [L('t', 900, 1100, 0.4, 10), L('s', 2093, 2093, 0.3, 20, { at: 0.05 })]],
    [0.18, 0.55, [L('s', 600, 1500, 0.6, 7), L('s', 340, 170, 0.5, 26, { dur: 0.07 })]],
    [0.34, 0.65, [L('s', 1047, 1047, 0.7, 8, { dur: 0.1 }), L('s', 1319, 1319, 0.7, 8, { at: 0.07, dur: 0.1 }), L('s', 1568, 1568, 0.7, 7, { at: 0.14 }), L('s', 3136, 3136, 0.2, 14, { at: 0.14 })]],
    [0.1, 0.3, [L('s', 600, 820, 0.8, 18)]], [0.1, 0.3, [L('s', 660, 900, 0.8, 18)]], [0.1, 0.3, [L('s', 700, 960, 0.8, 18)]], [0.1, 0.3, [L('s', 740, 1000, 0.8, 18)]], [0.1, 0.3, [L('s', 784, 1050, 0.8, 18)]],
    [0.14, 0.32, [L('s', 700, 1000, 0.8, 9, { vib: [9, 0.03] })]], [0.14, 0.32, [L('s', 800, 1100, 0.8, 9, { vib: [9, 0.03] })]], [0.14, 0.32, [L('s', 900, 1200, 0.8, 9, { vib: [9, 0.03] })]],
    [0.14, 0.4, [L('s', 1568, 1568, 0.8, 14), L('s', 600, 1500, 0.4, 40, { dur: 0.05 })]],
    [0.16, 0.42, [L('s', 1760, 1760, 0.8, 12), L('s', 2093, 2093, 0.6, 12, { at: 0.04 }), L('s', 600, 1500, 0.4, 40, { dur: 0.05 })]],
    [0.16, 0.45, [L('s', 1976, 1976, 0.8, 11), L('s', 2349, 2349, 0.6, 11, { at: 0.04 }), L('s', 600, 1500, 0.4, 40, { dur: 0.05 })]],
    [0.18, 0.45, [L('s', 2093, 2093, 0.8, 10), L('s', 2637, 2637, 0.6, 10, { at: 0.04 }), L('s', 600, 1500, 0.4, 40, { dur: 0.05 })]],
    [0.07, 0.25, [L('s', 3136, 3136, 0.8, 30)]], [0.07, 0.22, [L('s', 3520, 3520, 0.8, 32)]],
    [0.12, 0.28, [L('s', 784, 784, 0.8, 9, { vib: [7, 0.03] })]],
    [0.16, 0.4, [L('s', 700, 2200, 0.8, 9)]], [0.12, 0.3, [L('s', 1400, 2600, 0.8, 12)]], [0.05, 0.22, [L('s', 3520, 3520, 0.8, 40)]],
    [0.34, 0.6, [L('n', 0, 0, 0.35, 10, { lp: 0.15 }), L('s', 2093, 2093, 0.6, 9, { at: 0.02, dur: 0.12 }), L('s', 2637, 2637, 0.6, 9, { at: 0.09, dur: 0.12 }), L('s', 3136, 3136, 0.6, 8, { at: 0.16 })]],
    [0.3, 0.32, [L('s', 3136, 2093, 0.7, 14), L('s', 2093, 1568, 0.4, 12, { at: 0.03 })]],
  ];
  T.forEach((t, k) => add('tp' + k, 'Teleporte', 'T' + (k + 1), t[0], t[1], t[2]));

  // ---- Fallback procedural de música (64 compassos a 160 BPM)
  const BPM = 160;
  const SS = (SR * 60) / BPM / 4;
  const NM = Math.round(64 * 16 * SS);
  let mus = null;
  let bld = 0;
  let mWant = 0;
  let mFrom = 0;
  let mSrc = null;
  let mG = null;
  let mDuck = 0;
  const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function buildMusic(done) {
    const out = new Float32Array(NM);
    const ld = new Float32Array(NM);
    let sd = 11;
    const rm = () => ((sd = (sd * 16807) % 2147483647) / 1073741823.5) - 1;
    const SP = SS / SR;
    function gtr(s0, fr, dur, pm, vel) {
      const n = Math.min(dur * SR, SR * 1.5) | 0;
      const ph = fr.map(() => 0);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        let x = 0;
        for (let k = 0; k < fr.length; k++) {
          ph[k] += fr[k] / SR;
          x += ((ph[k] % 1) * 2 - 1) + ((((ph[k] * 1.006) % 1) * 2 - 1) * 0.7);
        }
        x = Math.tanh((x / fr.length) * 3.2);
        lp += (x - lp) * (pm ? 0.3 : 0.4);
        let e = pm ? Math.exp(-t * 30) : Math.exp(-t * 1.4);
        e *= Math.min(1, t / 0.002);
        const r = n - i;
        if (r < 200) e *= r / 200;
        out[(s0 + i) % NM] += lp * e * vel * 0.42;
      }
    }
    function bas(s0, m, dur, vel) {
      const f = mf(m);
      const n = (dur * SR) | 0;
      let ph = 0, lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        ph += f / SR;
        const a = ph % 1;
        const x = (a * 2 - 1) * 0.55 + (a < 0.5 ? 1 : -1) * 0.45;
        lp += (x - lp) * 0.1;
        let e = Math.exp(-t * (dur > 0.3 ? 2 : 9)) * 0.7 + 0.3;
        e *= Math.min(1, t / 0.003);
        const r = n - i;
        if (r < 150) e *= r / 150;
        out[(s0 + i) % NM] += lp * e * vel * 0.5;
      }
    }
    function led(s0, m, dur, vel) {
      const f0 = mf(m);
      const n = (dur * SR) | 0;
      let ph = 0, lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const vb = 1 + (t > 0.1 ? 0.011 * Math.sin(t * 34.5) * Math.min(1, (t - 0.1) * 5) : 0);
        ph += (f0 * vb) / SR;
        const a = ph % 1;
        const du = 0.3 + 0.08 * Math.sin(t * 3);
        const x = (a < du ? 1 : -1) * 0.8 + ((ph * 2.004) % 1 < 0.5 ? 1 : -1) * 0.2;
        lp += (x - lp) * 0.45;
        let e = Math.min(1, t / 0.006) * (0.55 + 0.45 * Math.exp(-t * 1.2));
        const r = n - i;
        if (r < 400) e *= r / 400;
        ld[(s0 + i) % NM] += lp * e * vel * 0.3;
      }
    }
    function kick(s0, v) {
      let ph = 0;
      const n = (0.18 * SR) | 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        ph += (42 + 120 * Math.exp(-t * 40)) / SR;
        out[(s0 + i) % NM] += (Math.sin(ph * 6.2832) * Math.exp(-t * 14) + (i < 60 ? rm() * 0.4 * (1 - i / 60) : 0)) * v * 0.9;
      }
    }
    function snr(s0, v) {
      let ph = 0, lp = 0;
      const n = (0.2 * SR) | 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        lp += (rm() - lp) * 0.7;
        ph += (185 + 60 * Math.exp(-t * 30)) / SR;
        out[(s0 + i) % NM] += (lp * 1.6 * Math.exp(-t * 20) + Math.sin(ph * 6.2832) * Math.exp(-t * 28) * 0.55) * v * 0.6;
      }
    }
    function hat(s0, v, op) {
      const n = ((op ? 0.16 : 0.04) * SR) | 0;
      let p = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR, x = rm(), h = x - p;
        p = x;
        out[(s0 + i) % NM] += h * Math.exp(-t * (op ? 14 : 110)) * v * 0.22;
      }
    }
    function cra(s0, v) {
      const n = (1.1 * SR) | 0;
      let p = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR, x = rm(), h = x - p;
        p = x;
        out[(s0 + i) % NM] += h * Math.exp(-t * 3.2) * v * 0.28;
      }
    }
    function tom(s0, f, v) {
      let ph = 0;
      const n = (0.22 * SR) | 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        ph += (f * (1 + 0.5 * Math.exp(-t * 18))) / SR;
        out[(s0 + i) % NM] += Math.sin(ph * 6.2832) * Math.exp(-t * 12) * v * 0.7;
      }
    }
    const E = 40, C0 = 36, D = 38, G0 = 43, B0 = 35;
    const SC = [64, 66, 67, 69, 71, 72, 74, 76, 78, 79, 81, 83, 84, 86];
    const RI = { 40: 0, 36: 5, 38: 6, 43: 2, 35: 4 };
    const HK = {
      a: [[0, 0, 2], [2, 2, 2], [4, 4, 4], [8, 2, 2], [10, 4, 2], [12, 5, 4]],
      b: [[0, 4, 3], [3, 2, 1], [4, 0, 4], [8, 2, 2], [10, 1, 2], [12, 0, 4]],
      c: [[0, 0, 1], [1, 1, 1], [2, 2, 1], [3, 4, 1], [4, 2, 1], [5, 4, 1], [6, 5, 2], [8, 4, 2], [10, 2, 2], [12, 0, 4]],
      d: [[0, 4, 8], [8, 5, 2], [10, 4, 2], [12, 2, 4]],
      e: [[0, 7, 6], [6, 9, 2], [8, 11, 4], [12, 9, 2], [14, 7, 2]],
      f: [[0, 9, 4], [4, 11, 4], [8, 12, 6], [14, 11, 2]],
      g: [[0, 7, 2], [2, 9, 2], [4, 11, 2], [6, 9, 2], [8, 7, 4], [12, 5, 4]],
      h: [[0, 11, 8], [8, 9, 4], [12, 7, 4]],
    };
    const GP = { g1: 'x.xx.xx.x.xx.xx.', g2: 'xxxxxxxxxxxxxxxx', g3: 'o...x.xxo...x.xx', g4: 'o...o...o...o...', g5: 'o.......o.......' };
    const KT = {
      I: { K: 'x...............', S: '................', H: 'x.x.x.x.x.x.x.x.' },
      A: { K: 'x.x...x.x.x...x.', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
      B: { K: 'x...x...x...x...', S: '....x.......x...', H: 'xxxxxxxxxxxxxxxx' },
      C: { K: 'x.x.x.x.x.x.x.x.', S: '....x.......x...', H: 'x.o.x.o.x.o.x.o.' },
      H: { K: 'x.......x....x..', S: '........x.......', H: 'x.x.x.x.x.x.x.x.' },
    };
    const P = [];
    const addB = (n, ch, o) => {
      for (let i = 0; i < n; i++) P.push(Object.assign({ r: ch[i % ch.length], i, n, sec: o.s }, o, { l: o.L ? o.L[i] : 0 }));
    };
    addB(4, [E], { s: 'I', g: 'g1', k: 'I', L: [] });
    addB(16, [E, E, C0, D], { s: 'A', g: 'g1', k: 'A', L: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'd', 'd', 'd', 'a'] });
    addB(16, [E, C0, D, E, E, C0, D, B0], { s: 'B', g: 'g3', k: 'B', L: ['a', 'b', 'a', 'd', 'a', 'b', 'c', 'd', 'a', 'b', 'a', 'd', 'a', 'b', 'c', 'c'] });
    addB(16, [C0, G0, D, E, C0, G0, D, B0], { s: 'C', g: 'g4', k: 'C', L: ['e', 'f', 'e', 'f', 'g', 'h', 'g', 'h', 'e', 'f', 'e', 'f', 'g', 'h', 'c', 'c'] });
    addB(8, [E, E, E, E, C0, C0, D, D], { s: 'P', g: 'g5', k: 'H', L: ['h', 0, 'h', 0, 'd', 'd', 'h', 'h'] });
    addB(4, [E, E, C0, D], { s: 'O', g: 'g1', k: 'A', L: [] });
    let b = 0;
    function bar(bi) {
      const o = P[bi], bs = bi * 16, gp = GP[o.g], kt = KT[o.k];
      const pw = [mf(o.r + 12), mf(o.r + 19), mf(o.r + 24)];
      for (let st = 0; st < 16; st++) {
        const s0 = Math.round((bs + st) * SS), c = gp[st];
        if (c != '.') {
          let len = 1;
          if (c == 'o') while (st + len < 16 && gp[st + len] == '.') len++;
          gtr(s0, pw, len * SP * (c == 'o' ? 0.95 : 1), c == 'x', st % 4 == 0 ? 1 : 0.8);
        }
        if (o.sec == 'P') { if (st == 0 || st == 8) bas(s0, o.r, SP * 7, 1); }
        else if (st % 2 == 0) bas(s0, o.r, SP * 1.8, st % 4 == 0 ? 1 : 0.85);
        const fill = (o.i % 4 == 3 && o.sec != 'P' && st >= 12) || (bi == 63 && st >= 8);
        if (fill) {
          if (st >= 12) { snr(s0, 0.9); if (st < 14) tom(s0, st == 12 ? 210 : 170, 0.8); }
          else snr(s0, 0.7);
        } else {
          if (kt.K[st] == 'x') kick(s0, 1);
          if (kt.S[st] == 'x') snr(s0, 1);
          if (kt.H[st] == 'x') hat(s0, st % 4 == 0 ? 1 : 0.7, 0);
          else if (kt.H[st] == 'o') hat(s0, 0.9, 1);
        }
        if (st == 0 && ((o.sec != 'C' && o.i % 8 == 0) || (o.sec == 'C' && o.i % 4 == 0) || bi == 0)) cra(s0, 1);
      }
      if (o.l) {
        let ix;
        for (const [st, dg, ln] of HK[o.l]) {
          ix = dg + RI[o.r];
          while (ix > 13) ix -= 7;
          led(Math.round((bs + st) * SS), SC[ix], ln * SP * 0.92, st == 0 ? 1 : 0.9);
        }
      }
    }
    function fin() {
      const dl = Math.round(3 * SS);
      let pk = 0;
      for (let i = 0; i < NM; i++) {
        const x = out[i] + ld[i] * 0.9 + ld[(i - dl + NM) % NM] * 0.3 + ld[(i - 2 * dl + NM) % NM] * 0.15;
        const y = Math.tanh(x * 1.1);
        out[i] = y;
        pk = Math.max(pk, Math.abs(y));
      }
      for (let i = 0; i < NM; i++) out[i] *= 0.88 / pk;
      done(out);
    }
    (function go() {
      for (let k = 0; k < 8 && b < 64; k++, b++) bar(b);
      if (b < 64) setTimeout(go, 0);
      else fin();
    })();
  }

  function effectiveMute() {
    return !!(mut || adMut);
  }

  function startM() {
    if (!ctx || !mus || !mWant || mSrc) return;
    mG = ctx.createGain();
    mG.gain.value = effectiveMute() ? 0 : C.music * (mDuck ? 0.3 : 1);
    mG.connect(bus);
    const s = ctx.createBufferSource();
    s.buffer = mus;
    s.loop = true;
    s.connect(mG);
    s.start(0, (mFrom || 0) % mus.duration);
    mSrc = s;
  }

  function init() {
    if (ctx) {
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => {});
      return;
    }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    ctx = new A();
    if (ctx.resume) ctx.resume().catch(() => {});
    bus = ctx.createGain();
    const cp = ctx.createDynamicsCompressor();
    bus.connect(cp);
    cp.connect(ctx.destination);
    ed = ctx.createDelay(1.5);
    ed.delayTime.value = 0.3;
    {
      const fb = ctx.createGain();
      const lf = ctx.createBiquadFilter();
      const wt = ctx.createGain();
      fb.gain.value = 0.55;
      lf.type = 'lowpass';
      lf.frequency.value = 2600;
      wt.gain.value = 0.85;
      ed.connect(lf);
      lf.connect(fb);
      fb.connect(ed);
      lf.connect(wt);
      wt.connect(bus);
    }
    for (const id in SD) {
      const f = SD[id].data;
      const b = ctx.createBuffer(1, f.length, SR);
      b.copyToChannel(f, 0);
      B[id] = b;
    }
    if (!bld) {
      bld = 1;
      const ok = (b) => { mus = b; startM(); };
      const fb = () => buildMusic((o) => {
        const b = ctx.createBuffer(1, NM, SR);
        b.copyToChannel(o, 0);
        ok(b);
      });
      AssetLoader.loadAudioArrayBuffer('bossThemeMusic').then((buf) => {
        if (!buf) { fb(); return; }
        try {
          const pr = ctx.decodeAudioData(buf, ok, fb);
          if (pr && pr.catch) pr.catch(() => fb());
        } catch {
          fb();
        }
      });
    }
  }

  function play(id, rate, vol, ec) {
    if (!ctx || effectiveMute() || !B[id] || nv > 16) return;
    const d = SD[id];
    const c = C[id] || {};
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    s.buffer = B[id];
    s.playbackRate.value = (rate || 1) * (c.tone || 1) * C.tone;
    g.gain.value = d.vol * (c.vol == null ? 1 : c.vol) * C.master * (vol || 1);
    s.connect(g);
    g.connect(bus);
    if (ec && ed) {
      const e = ctx.createGain();
      e.gain.value = ec;
      g.connect(e);
      e.connect(ed);
    }
    nv++;
    s.onended = () => nv--;
    s.start();
  }

  function loop(id, rate) {
    if (!ctx || effectiveMute() || !B[id]) return;
    let l = LP[id];
    const c = C[id] || {};
    if (!l) {
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = B[id];
      s.loop = true;
      g.gain.value = SD[id].vol * (c.vol == null ? 1 : c.vol) * C.master;
      s.connect(g);
      g.connect(bus);
      s.start();
      l = LP[id] = { s, g };
    }
    l.s.playbackRate.value = (rate || 1) * (c.tone || 1) * C.tone;
  }

  function stop(id) {
    const l = LP[id];
    if (l) {
      try { l.s.stop(); } catch {}
      LP[id] = null;
    }
  }

  function seq() {
    for (let k = 0; k < 38; k++) setTimeout(() => play('tp' + k), k * 66.7);
  }

  function music(on, fade, from) {
    if (on) {
      mWant = 1;
      mFrom = from || 0;
      startM();
      return;
    }
    mWant = 0;
    if (mSrc) {
      const s = mSrc, g = mG, f = fade || 0;
      mSrc = null;
      if (f > 0 && ctx) {
        g.gain.setTargetAtTime(0, ctx.currentTime, f / 4);
        try { s.stop(ctx.currentTime + f + 0.2); } catch {}
      } else {
        try { s.stop(); } catch {}
      }
    }
  }

  function duck(b) {
    mDuck = b;
    if (mG && ctx) mG.gain.setTargetAtTime(effectiveMute() ? 0 : C.music * (b ? 0.3 : 1), ctx.currentTime, 0.05);
  }

  function musVol() {
    if (mG && ctx) mG.gain.setTargetAtTime(effectiveMute() ? 0 : C.music * (mDuck ? 0.3 : 1), ctx.currentTime, 0.05);
  }

  function mute() {
    mut = !mut;
    if (effectiveMute()) for (const id in LP) stop(id);
    musVol();
    return mut;
  }

  function setAdMute(flag) {
    adMut = flag ? 1 : 0;
    if (effectiveMute()) for (const id in LP) stop(id);
    musVol();
  }

  return { SD, C, init, play, loop, stop, seq, mute, isMuted: effectiveMute, setAdMute, music, duck, musVol, SR };
})();

export const sfx = (i, r, v, e) => AU.play(i, r, v, e);
