/*
  OwnGIF – lib/presets.js: gotowe zestawy efektów (jednym kliknięciem) i „Losuj” – powtarzalne dla seeda.
*/
import { EFFECTS, makeEffect, rng, EASE_NAMES } from './engine.js';

// efekty listy: dolny działa na obrazek pierwszy (np. obrót wokół własnego środka, a potem podskok)
export const PRESETS = [
  { id: 'emote-bounce', name: ['Emotka – podskok', 'Emote – bounce'], fx: [['bounce', { n: 2, s: 55, squash: 60 }]] },
  { id: 'spin', name: ['Wirujący', 'Spinning'], fx: [['rotate', { n: 1 }]] },
  { id: 'rage', name: ['Rage', 'Rage'], fx: [['rage', { s: 75, n: 4 }]] },
  { id: 'soft-pulse', name: ['Delikatne pulsowanie', 'Gentle pulse'], fx: [['pulse', { mode: 'soft', s: 30, n: 1, ease: 'smooth' }]] },
  { id: 'rainbow', name: ['Tęczowy', 'Rainbow'], fx: [['rainbow', { n: 1, s: 60 }], ['pulse', { mode: 'soft', s: 15, n: 2 }]] },
  { id: 'heartbeat', name: ['Bicie serca', 'Heartbeat'], fx: [['pulse', { mode: 'beat', s: 60, n: 2 }]] },
  { id: 'pendulum', name: ['Wahadło', 'Pendulum'], fx: [['sway', { s: 45, n: 1, ease: 'smooth' }]] },
  { id: 'spin2win', name: ['Spin to win', 'Spin to win'], fx: [['spin2win', { n: 4, s: 70 }]] },
  { id: 'dramatic', name: ['Dramatyczny zoom', 'Dramatic zoom'], fx: [['dramatic', { s: 60 }]] },
  { id: 'coin', name: ['Moneta 3D', '3D coin'], fx: [['spin3d', { n: 1, s: 30 }]] },
  { id: 'float', name: ['Unoszenie', 'Floating'], fx: [['float', { s: 50, n: 1 }]] },
  { id: 'jelly', name: ['Galareta', 'Jelly'], fx: [['jelly', { s: 55, n: 2 }]] },
  { id: 'party', name: ['Impreza', 'Party'], fx: [['bounce', { n: 4, s: 30, squash: 40 }], ['rainbow', { n: 2, s: 70 }]] },
  { id: 'nervous', name: ['Nerwowy', 'Nervous'], fx: [['shake', { s: 30, n: 5 }], ['squash', { s: 20, n: 4 }]] }
];

/** Warstwy efektów zestawu (każde wywołanie – nowe identyfikatory i seedy). */
export function presetEffects(id, seed) {
  const p = PRESETS.find(x => x.id === id);
  if (!p) return null;
  const r = rng(seed == null ? Math.floor(Math.random() * 1e9) : seed);
  return p.fx.map(([type, params]) => makeEffect(type, params, Math.floor(r() * 1e9)));
}

// efekty, które dobrze się łączą przy losowaniu (bez wjazdu/wyjazdu i Ken Burns – psują zabawę)
const POOL = ['rotate', 'bounce', 'shake', 'zoom', 'pulse', 'sway', 'float', 'spin3d', 'rainbow', 'squash', 'jelly', 'rage', 'spin2win', 'dramatic', 'mirror', 'slide', 'fade'];
const NO_PAIR = { rotate: ['spin2win', 'spin3d'], spin2win: ['rotate', 'spin3d'], spin3d: ['rotate', 'spin2win', 'mirror'], rage: ['shake'], shake: ['rage'], mirror: ['spin3d'], dramatic: ['zoom'], zoom: ['dramatic'] };

/** „Losuj”: 1–3 różne efekty z losowymi (ale rozsądnymi) parametrami. Ten sam seed = ten sam wynik. */
export function randomEffects(seed) {
  const r = rng(seed >>> 0);
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const count = 1 + Math.floor(r() * 3);
  const chosen = [];
  let guard = 0;
  while (chosen.length < count && guard++ < 50) {
    const t = pick(POOL);
    if (chosen.includes(t) || chosen.some(c => (NO_PAIR[c] || []).includes(t))) continue;
    chosen.push(t);
  }
  return chosen.map(type => {
    const params = {};
    for (const [k, d] of Object.entries(EFFECTS[type].params)) {
      if (d.type === 'range' && k === 'n') params[k] = 1 + Math.floor(r() * Math.min(3, d.max));
      else if (d.type === 'range') params[k] = Math.round(20 + r() * 65);
      else if (d.type === 'select' && k === 'ease') params[k] = r() < 0.75 ? pick(['linear', 'smooth']) : pick(EASE_NAMES);
      else if (d.type === 'select') params[k] = pick(d.opts);
    }
    if (type === 'mirror') params.mode = 'flip';
    if (type === 'fade') params.s = Math.min(params.s, 55); // bez migania
    return makeEffect(type, params, Math.floor(r() * 1e9));
  });
}
