/*
  OwnGIF – lib/presets.js: gotowe zestawy efektów (jednym kliknięciem) i „Losuj” – powtarzalne dla seeda.
*/
import { EFFECTS, makeEffect, rng, EASE_NAMES } from './engine.js';

// efekty listy: dolny działa na obrazek pierwszy (np. obrót wokół własnego środka, a potem podskok)
export const PRESET_GROUPS = [
  ['emote', ['Emotki', 'Emotes']],
  ['motion', ['Ruch', 'Motion']],
  ['color', ['Kolor i światło', 'Colour & light']],
  ['meme', ['Memy', 'Memes']],
  ['photo', ['Do zdjęć', 'For photos']]
];
export const PRESETS = [
  // emotki
  { id: 'emote-bounce', g: 'emote', name: ['Emotka – podskok', 'Emote – bounce'], fx: [['bounce', { n: 2, s: 55, squash: 60 }]] },
  { id: 'happy-jump', g: 'emote', name: ['Radosny skok', 'Happy jump'], fx: [['bounce', { n: 1, s: 85, squash: 80, ease: 'bounce' }]] },
  { id: 'heartbeat', g: 'emote', name: ['Bicie serca', 'Heartbeat'], fx: [['pulse', { mode: 'beat', s: 60, n: 2 }]] },
  { id: 'wave', g: 'emote', name: ['Machanie', 'Waving'], fx: [['sway', { s: 55, n: 2, ease: 'smooth' }]] },
  { id: 'nod', g: 'emote', name: ['Kiwanie głową', 'Nodding'], fx: [['slide', { dir: 'v', s: 15, n: 2, ease: 'smooth' }], ['squash', { s: 15, n: 2, ease: 'smooth' }]] },
  { id: 'jelly', g: 'emote', name: ['Galareta', 'Jelly'], fx: [['jelly', { s: 55, n: 2 }]] },
  { id: 'nervous', g: 'emote', name: ['Nerwowy', 'Nervous'], fx: [['shake', { s: 30, n: 5 }], ['squash', { s: 20, n: 4 }]] },
  { id: 'dizzy', g: 'emote', name: ['Zawrót głowy', 'Dizzy'], fx: [['float', { s: 30, n: 2, ease: 'smooth' }], ['rotate', { mode: 'pendulum', s: 35, n: 2, ease: 'smooth' }]] },
  { id: 'shy', g: 'emote', name: ['Nieśmiały', 'Shy'], fx: [['float', { s: 25, n: 1, ease: 'smooth' }], ['pulse', { mode: 'soft', s: 12, n: 1, ease: 'smooth' }]] },
  { id: 'vibe', g: 'emote', name: ['Na luzie', 'Vibing'], fx: [['bounce', { n: 4, s: 15, squash: 35 }], ['sway', { s: 30, n: 2, ease: 'smooth' }]] },
  // ruch
  { id: 'spin', g: 'motion', name: ['Wirujący', 'Spinning'], fx: [['rotate', { n: 1 }]] },
  { id: 'spin-ccw', g: 'motion', name: ['Obrót w lewo', 'Spin left'], fx: [['rotate', { n: 1, dir: 'ccw', ease: 'smooth' }]] },
  { id: 'pendulum', g: 'motion', name: ['Wahadło', 'Pendulum'], fx: [['sway', { s: 45, n: 1, ease: 'smooth' }]] },
  { id: 'coin', g: 'motion', name: ['Moneta 3D', '3D coin'], fx: [['spin3d', { n: 1, s: 30 }]] },
  { id: 'flip', g: 'motion', name: ['Salto', 'Flip'], fx: [['spin3d', { dir: 'x', n: 1, s: 30, ease: 'smooth' }]] },
  { id: 'float', g: 'motion', name: ['Unoszenie', 'Floating'], fx: [['float', { s: 50, n: 1 }]] },
  { id: 'zoom', g: 'motion', name: ['Przybliżanie', 'Zoom in & out'], fx: [['zoom', { dir: 'in', s: 40, n: 1, ease: 'smooth' }]] },
  { id: 'glide', g: 'motion', name: ['Ślizg na boki', 'Side glide'], fx: [['slide', { dir: 'h', s: 45, n: 1, ease: 'smooth' }]] },
  { id: 'drift', g: 'motion', name: ['Dryf', 'Drift'], fx: [['slide', { dir: 'diag', s: 25, n: 1, ease: 'smooth' }], ['float', { s: 25, n: 2, ease: 'smooth' }]] },
  { id: 'enter', g: 'motion', name: ['Wjazd z boku', 'Slide in'], fx: [['enterExit', { dir: 'lr', s: 50, n: 1, ease: 'smooth' }]] },
  // kolor i światło
  { id: 'soft-pulse', g: 'color', name: ['Delikatne pulsowanie', 'Gentle pulse'], fx: [['pulse', { mode: 'soft', s: 30, n: 1, ease: 'smooth' }]] },
  { id: 'rainbow', g: 'color', name: ['Tęczowy', 'Rainbow'], fx: [['rainbow', { n: 1, s: 60 }], ['pulse', { mode: 'soft', s: 15, n: 2 }]] },
  { id: 'glow', g: 'color', name: ['Błysk', 'Glow'], fx: [['brightness', { s: 55, n: 2, ease: 'smooth' }]] },
  { id: 'ghost', g: 'color', name: ['Duch', 'Ghost'], fx: [['fade', { s: 60, n: 1, ease: 'smooth' }], ['float', { s: 40, n: 1, ease: 'smooth' }]] },
  { id: 'blink', g: 'color', name: ['Mruganie', 'Blinking'], fx: [['blink', { s: 70, n: 2, duty: 70 }]] },
  { id: 'mirror', g: 'color', name: ['Lustro', 'Mirror'], fx: [['mirror', { mode: 'flip', dir: 'h', n: 2 }]] },
  { id: 'disco', g: 'color', name: ['Disco', 'Disco'], fx: [['rainbow', { n: 2, s: 80 }], ['brightness', { s: 35, n: 4 }], ['pulse', { mode: 'beat', s: 25, n: 4 }]] },
  // memy
  { id: 'rage', g: 'meme', name: ['Rage', 'Rage'], fx: [['rage', { s: 75, n: 4 }]] },
  { id: 'spin2win', g: 'meme', name: ['Spin to win', 'Spin to win'], fx: [['spin2win', { n: 4, s: 70 }]] },
  { id: 'dramatic', g: 'meme', name: ['Dramatyczny zoom', 'Dramatic zoom'], fx: [['dramatic', { s: 60 }]] },
  { id: 'shocked', g: 'meme', name: ['Szok', 'Shocked'], fx: [['shake', { s: 20, n: 6 }], ['dramatic', { s: 80 }]] },
  { id: 'party', g: 'meme', name: ['Impreza', 'Party'], fx: [['bounce', { n: 4, s: 30, squash: 40 }], ['rainbow', { n: 2, s: 70 }]] },
  { id: 'rainbow-spin', g: 'meme', name: ['Tęczowy wir', 'Rainbow spin'], fx: [['rotate', { n: 2 }], ['rainbow', { n: 2, s: 75 }]] },
  { id: 'boing', g: 'meme', name: ['Boing', 'Boing'], fx: [['jelly', { s: 45, n: 2 }], ['bounce', { n: 2, s: 60, squash: 70, ease: 'elastic' }]] },
  { id: 'tornado', g: 'meme', name: ['Tornado', 'Tornado'], fx: [['shake', { s: 10, n: 6 }], ['zoom', { dir: 'out', s: 30, n: 1, ease: 'smooth' }], ['rotate', { n: 3 }]] },
  // do zdjęć
  { id: 'kenburns', g: 'photo', name: ['Najazd kamery', 'Ken Burns'], fx: [['kenburns', { dir: 'in', s: 40, n: 1, ease: 'smooth' }]] },
  { id: 'kenburns-out', g: 'photo', name: ['Odjazd kamery', 'Camera pull-back'], fx: [['kenburns', { dir: 'out', s: 40, n: 1, ease: 'smooth' }]] },
  { id: 'breathe', g: 'photo', name: ['Oddech', 'Breathing'], fx: [['zoom', { dir: 'in', s: 15, n: 1, ease: 'smooth' }], ['brightness', { s: 15, n: 1, ease: 'smooth' }]] },
  { id: 'polaroid', g: 'photo', name: ['Pocztówka', 'Postcard'], fx: [['sway', { s: 20, n: 1, ease: 'smooth' }], ['float', { s: 20, n: 1, ease: 'smooth' }]] }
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
