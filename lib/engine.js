/*
  OwnGIF – lib/engine.js: silnik animacji (czysta logika, bez DOM – działa w przeglądarce, w Workerze i w Node).

  Animacja to funkcja czasu t ∈ [0, 1) (ułamek długości pętli). Każdy efekt to czysta funkcja
  (t, parametry, wymiary) → częściowa transformacja (przesunięcie, skala, obrót, pochylenie, przezroczystość, kolor).
  Efekty składamy jak warstwy w programie graficznym: górny efekt na liście działa na wszystko pod nim
  (macierz = E₁ · E₂ · … · Eₖ, więc dolny efekt działa na obrazek jako pierwszy).

  Pętla jest zawsze bezszwowa: każdy efekt jest okresowy względem t (całkowita liczba cykli, obroty o 360° × n,
  krzywe ruchu z ease(0) = 0 i ease(1) = 1, szum na okresowej siatce), więc klatka „po ostatniej” (t = 1)
  jest identyczna z pierwszą (t = 0).

  frameState(projekt, t, env) zwraca opis jednej klatki (tło, warstwy obrazków z macierzami, napisy, maska koła).
  Ten sam opis rysuje lib/render.js (canvas: podgląd i eksport) i lib/raster.js (programowo: testy w Node).
*/

export const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
export const frac = x => x - Math.floor(x);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, f) => a + (b - a) * f;
const wave01 = u => 0.5 - 0.5 * Math.cos(TAU * u); // 0 → 1 → 0 w jednym cyklu

// ============================================================ Krzywe ruchu (easing)
function bounceOut(u) {
  const n = 7.5625, d = 2.75;
  if (u < 1 / d) return n * u * u;
  if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
  if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
  return n * (u -= 2.625 / d) * u + 0.984375;
}
export const EASE = {
  linear: u => u,
  smooth: u => 0.5 - 0.5 * Math.cos(Math.PI * u),
  elastic: u => (u <= 0 ? 0 : u >= 1 ? 1 : Math.pow(2, -10 * u) * Math.sin((u * 10 - 0.75) * TAU / 3) + 1),
  bounce: u => (u <= 0 ? 0 : u >= 1 ? 1 : bounceOut(u))
};
export const EASE_NAMES = Object.keys(EASE);
/** Faza cyklu po krzywej ruchu: n całkowitych cykli na pętlę. */
export const phase = (t, n, ease) => (EASE[ease] || EASE.linear)(frac(t * n));

// ============================================================ Losowość powtarzalna (seed)
/** Liczba pseudolosowa [0, 1) z (seed, i) – ta sama dla tych samych argumentów. */
export function hash01(seed, i) {
  let x = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i | 0, 0xc2b2ae35)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
/** Generator liczb (mulberry32) – do „Losuj”. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/**
  Szum okresowy w [-1, 1]: k punktów siatki na pętlę, punkt k to znowu punkt 0 – więc noise(t = 1) = noise(t = 0).
  Losowy, ale powtarzalny (seed) – drżenie wygląda tak samo w podglądzie i w pliku, a pętla jest bezszwowa.
*/
export function noise(seed, t, k, smooth) {
  k = Math.max(1, Math.round(k));
  const x = frac(t) * k, j = Math.floor(x), f = x - j;
  const a = hash01(seed, j % k) * 2 - 1, b = hash01(seed, (j + 1) % k) * 2 - 1;
  return lerp(a, b, smooth ? EASE.smooth(f) : f);
}

// ============================================================ Macierze 2D (konwencja canvas: [a, b, c, d, e, f])
export const I = [1, 0, 0, 1, 0, 0];
/** A · B – najpierw B, potem A. */
export function mul(A, B) {
  return [
    A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
    A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
    A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]
  ];
}
export const translate = (x, y) => [1, 0, 0, 1, x, y];
export const scale = (sx, sy) => [sx, 0, 0, sy == null ? sx : sy, 0, 0];
export const rotate = r => { const c = Math.cos(r), s = Math.sin(r); return [c, s, -s, c, 0, 0]; };
export const skewX = k => [1, 0, k, 1, 0, 0];
export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return null;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

// ============================================================ Efekty
/*
  Parametry wspólne: s – siła 0–100 (%), n – liczba cykli na pętlę (całkowita), ease – krzywa ruchu.
  apply(t, p, box, frame) → częściowa transformacja; box = {w, h} obrazka, frame = {W, H} kadru, wszystko w pikselach.
  Pola transformacji (wszystkie opcjonalne): tx, ty, rot (rad), sx, sy, skx, px, py (punkt obrotu względem środka),
  alpha (mnożnik), hue (°), bright, sat (mnożniki), tint [r, g, b, siła 0–1].
*/
const S = (def = 50) => ({ type: 'range', min: 0, max: 100, step: 1, def });
const N = (def = 1, max = 8) => ({ type: 'range', min: 1, max, step: 1, def });
const SEL = (opts, def) => ({ type: 'select', opts, def: def || opts[0] });
const EASEP = (def = 'linear') => SEL(EASE_NAMES, def);
const SEED = { type: 'seed' };

export const GROUPS = { motion: ['Ruch', 'Motion'], look: ['Wygląd', 'Look'], meme: ['Memowe', 'Meme'] };

export const EFFECTS = {
  rotate: {
    group: 'motion', name: ['Obrót', 'Rotate'], word: ['obrot', 'spin'],
    params: { dir: SEL(['cw', 'ccw']), mode: SEL(['full', 'pendulum']), n: N(1), s: S(40), ease: EASEP('linear') },
    apply(t, p) {
      const sign = p.dir === 'ccw' ? -1 : 1;
      const u = phase(t, p.n, p.ease);
      if (p.mode === 'pendulum') return { rot: sign * (p.s / 100) * 90 * DEG * Math.sin(TAU * u) };
      return { rot: sign * TAU * u };
    }
  },
  bounce: {
    group: 'motion', name: ['Podskakiwanie', 'Bounce'], word: ['podskok', 'bounce'],
    params: { s: S(50), n: N(2), squash: S(50), ease: EASEP('linear') },
    apply(t, p, box) {
      const u = phase(t, p.n, p.ease);
      const up = Math.sin(Math.PI * u); // 0 na ziemi, 1 w najwyższym punkcie
      const contact = Math.max(0, 1 - up / 0.22); // spłaszczenie tylko tuż przy lądowaniu
      const q = (p.squash / 100) * 0.28 * contact * contact;
      return { ty: -(p.s / 100) * 0.42 * box.h * up, sx: 1 + q, sy: 1 - q, py: box.h / 2 };
    }
  },
  shake: {
    group: 'motion', name: ['Drżenie', 'Shake'], word: ['drzenie', 'shake'],
    params: { s: S(40), n: N(3, 10), seed: SEED },
    apply(t, p, box) {
      const k = 8 * p.n, a = p.s / 100, sd = p.seed | 0;
      return {
        tx: a * 0.07 * box.w * noise(sd, t, k), ty: a * 0.07 * box.h * noise(sd + 101, t, k),
        rot: a * 5 * DEG * noise(sd + 202, t, k)
      };
    }
  },
  zoom: {
    group: 'motion', name: ['Powiększanie i pomniejszanie', 'Zoom in & out'], word: ['zoom', 'zoom'],
    params: { dir: SEL(['in', 'out']), s: S(50), n: N(1), ease: EASEP('smooth') },
    apply(t, p) {
      const w = Math.sin(Math.PI * phase(t, p.n, p.ease)), a = p.s / 100;
      const k = p.dir === 'out' ? 1 - a * 0.7 * w : 1 + a * 0.8 * w;
      return { sx: k, sy: k };
    }
  },
  pulse: {
    group: 'motion', name: ['Pulsowanie', 'Pulse'], word: ['pulsowanie', 'pulse'],
    params: { mode: SEL(['soft', 'beat']), s: S(35), n: N(2), ease: EASEP('linear') },
    apply(t, p) {
      const u = phase(t, p.n, p.ease), a = p.s / 100;
      let v;
      if (p.mode === 'beat') { // bicie serca: dwa uderzenia na cykl (odległość liczona „po okręgu”, więc okresowe)
        const g = (c, w) => { const d = Math.abs(u - c), dd = Math.min(d, 1 - d); return Math.exp(-(dd / w) * (dd / w)); };
        v = 0.35 * (g(0.15, 0.06) + 0.65 * g(0.4, 0.06));
      } else v = 0.25 * Math.sin(TAU * u);
      return { sx: 1 + a * v, sy: 1 + a * v };
    }
  },
  sway: {
    group: 'motion', name: ['Kołysanie', 'Sway'], word: ['kolysanie', 'sway'],
    params: { s: S(40), n: N(1), ease: EASEP('linear') },
    apply(t, p, box) {
      return { rot: (p.s / 100) * 30 * DEG * Math.sin(TAU * phase(t, p.n, p.ease)), py: box.h / 2 };
    }
  },
  float: {
    group: 'motion', name: ['Unoszenie się', 'Float'], word: ['unoszenie', 'float'],
    params: { s: S(40), n: N(1), ease: EASEP('linear') },
    apply(t, p, box) {
      const u = phase(t, p.n, p.ease), a = p.s / 100;
      return { ty: -a * 0.12 * box.h * Math.sin(TAU * u), tx: a * 0.03 * box.w * Math.sin(2 * TAU * u), rot: a * 4 * DEG * Math.cos(TAU * u) };
    }
  },
  slide: {
    group: 'motion', name: ['Przesuwanie', 'Slide'], word: ['przesuwanie', 'slide'],
    params: { dir: SEL(['h', 'v', 'diag']), s: S(50), n: N(1), ease: EASEP('smooth') },
    apply(t, p, box, frame) {
      const d = (p.s / 100) * 0.3 * Math.sin(TAU * phase(t, p.n, p.ease));
      return { tx: p.dir !== 'v' ? d * frame.W : 0, ty: p.dir !== 'h' ? d * frame.H : 0 };
    }
  },
  enterExit: {
    group: 'motion', name: ['Wjazd i wyjazd z kadru', 'Enter & exit'], word: ['wjazd', 'enter-exit'], noFit: true,
    params: { dir: SEL(['lr', 'rl', 'tb', 'bt']), s: S(50), n: N(1), ease: EASEP('smooth') },
    apply(t, p, box, frame) {
      const u = frac(t * p.n), f = EASE[p.ease] || EASE.linear;
      const hold = 0.15 + 0.5 * (p.s / 100), mv = (1 - hold) / 2;
      const horiz = p.dir === 'lr' || p.dir === 'rl', sign = p.dir === 'rl' || p.dir === 'bt' ? -1 : 1;
      // tylko przesunięcie wychodzi poza kadr: na początku i na końcu pętli obrazka nie widać (bezszwowo)
      const D = horiz ? (frame.W + box.w) / 2 * 1.08 + 2 : (frame.H + box.h) / 2 * 1.08 + 2;
      let x;
      if (u < mv) x = -D * (1 - f(u / mv));
      else if (u < mv + hold) x = 0;
      else x = D * (1 - f(1 - (u - mv - hold) / mv));
      return horiz ? { tx: sign * x } : { ty: sign * x };
    }
  },
  spin3d: {
    group: 'motion', name: ['Wirowanie 3D', '3D spin'], word: ['wirowanie-3d', 'spin-3d'],
    params: { dir: SEL(['y', 'x']), n: N(1), s: S(30), ease: EASEP('linear') },
    apply(t, p) {
      const u = phase(t, p.n, p.ease), c = Math.cos(TAU * u), k = Math.abs(c) < 0.02 ? (c < 0 ? -0.02 : 0.02) : c;
      const depth = 1 - (p.s / 100) * 0.15 * Math.abs(Math.sin(TAU * u));
      return p.dir === 'x' ? { sy: k, sx: depth } : { sx: k, sy: depth };
    }
  },
  kenburns: {
    group: 'motion', name: ['Najazd kamery (Ken Burns)', 'Ken Burns'], word: ['najazd', 'ken-burns'], noFit: true,
    params: { dir: SEL(['in', 'out']), s: S(50), n: N(1), ease: EASEP('smooth') },
    apply(t, p, box) {
      const w = wave01(phase(t, p.n, p.ease)), a = p.s / 100;
      const k = p.dir === 'out' ? 1 + a * 0.6 * (1 - w) : 1 + a * 0.6 * w;
      return { sx: k, sy: k, tx: -a * 0.06 * box.w * w, ty: -a * 0.03 * box.h * w };
    }
  },
  fade: {
    group: 'look', name: ['Zanikanie', 'Fade'], word: ['zanikanie', 'fade'],
    params: { s: S(80), n: N(1), ease: EASEP('linear') },
    apply(t, p) { return { alpha: 1 - (p.s / 100) * wave01(phase(t, p.n, p.ease)) }; },
    flash: p => p.s >= 60
  },
  blink: {
    group: 'look', name: ['Mruganie', 'Blink'], word: ['mruganie', 'blink'],
    params: { s: S(100), n: N(2, 12), duty: S(60) },
    apply(t, p) { return { alpha: frac(t * p.n) < p.duty / 100 ? 1 : 1 - p.s / 100 }; },
    flash: p => p.s >= 30
  },
  rainbow: {
    group: 'look', name: ['Tęcza', 'Rainbow'], word: ['tecza', 'rainbow'],
    params: { dir: SEL(['cw', 'ccw']), n: N(1), s: S(60) },
    apply(t, p) {
      const h = 360 * frac(t * p.n), sign = p.dir === 'ccw' ? -1 : 1, a = p.s / 100;
      // obrót odcienia + lekkie zabarwienie, żeby tęczowe były też szare i białe obrazki
      return { hue: sign * h, sat: 1 + a * 0.8, tint: hsl(((sign * h) % 360 + 360) % 360).concat(a * 0.35) };
    }
  },
  brightness: {
    group: 'look', name: ['Pulsowanie jasności', 'Brightness pulse'], word: ['jasnosc', 'brightness'],
    params: { s: S(50), n: N(2), ease: EASEP('linear') },
    apply(t, p) { return { bright: 1 + (p.s / 100) * 0.7 * Math.sin(TAU * phase(t, p.n, p.ease)) }; },
    flash: p => p.s >= 40
  },
  mirror: {
    group: 'look', name: ['Odbicie lustrzane', 'Mirror'], word: ['lustro', 'mirror'],
    params: { mode: SEL(['flip', 'static']), dir: SEL(['h', 'v']), n: N(2) },
    apply(t, p) {
      const k = p.mode === 'static' ? -1 : frac(t * p.n) < 0.5 ? 1 : -1;
      return p.dir === 'v' ? { sy: k } : { sx: k };
    }
  },
  rage: {
    group: 'meme', name: ['Rage (wściekłość)', 'Rage'], word: ['rage', 'rage'],
    params: { s: S(70), n: N(4, 10), seed: SEED },
    apply(t, p, box) {
      const a = p.s / 100, k = 10 * p.n, sd = p.seed | 0, amp = 0.03 + 0.09 * a;
      const red = (0.25 + 0.4 * a) * (0.75 + 0.25 * Math.sin(TAU * frac(t * p.n)));
      const z = 1 + 0.05 * a * noise(sd + 303, t, k);
      return {
        tx: amp * box.w * noise(sd, t, k), ty: amp * box.h * noise(sd + 101, t, k), rot: a * 6 * DEG * noise(sd + 202, t, k),
        sx: z, sy: z, sat: 1.25, tint: [255, 25, 25, red]
      };
    }
  },
  squash: {
    group: 'meme', name: ['Rozciąganie i ściskanie', 'Squash & stretch'], word: ['rozciaganie', 'squash'],
    params: { s: S(50), n: N(2), ease: EASEP('linear') },
    apply(t, p, box) {
      const k = 1 + (p.s / 100) * 0.3 * Math.sin(TAU * phase(t, p.n, p.ease));
      return { sx: k, sy: 1 / k, py: box.h / 2 };
    }
  },
  spin2win: {
    group: 'meme', name: ['Spin to win', 'Spin to win'], word: ['spin-to-win', 'spin-to-win'],
    params: { dir: SEL(['cw', 'ccw']), n: N(3, 8), s: S(70) },
    apply(t, p) {
      // przyspiesza, a pod koniec pętli hamuje do zera – prędkość też łączy się bezszwowo
      const u = frac(t), sign = p.dir === 'ccw' ? -1 : 1;
      return { rot: sign * TAU * p.n * EASE.smooth(Math.pow(u, 1 + 2 * (p.s / 100))) };
    }
  },
  dramatic: {
    group: 'meme', name: ['Dramatyczny zoom', 'Dramatic zoom'], word: ['dramatyczny-zoom', 'dramatic-zoom'], noFit: true,
    params: { s: S(60), n: N(1), focus: SEL(['t', 'c']), seed: SEED },
    apply(t, p, box) {
      const u = frac(t * p.n), a = p.s / 100, z1 = 1 + 0.5 * a, z2 = 1 + 1.3 * a;
      const snap = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
      let k, shake = 0;
      if (u < 0.12) k = 1;
      else if (u < 0.18) k = lerp(1, z1, snap((u - 0.12) / 0.06));
      else if (u < 0.45) k = z1;
      else if (u < 0.5) k = lerp(z1, z2, snap((u - 0.45) / 0.05));
      else if (u < 0.8) { k = z2; shake = 1; }
      else k = lerp(z2, 1, EASE.smooth((u - 0.8) / 0.2));
      const py = p.focus === 't' ? -box.h * 0.18 : 0, sd = p.seed | 0;
      return { sx: k, sy: k, py, tx: shake * a * 0.012 * box.w * noise(sd, t, 60), ty: shake * a * 0.012 * box.h * noise(sd + 7, t, 60) };
    }
  },
  jelly: {
    group: 'meme', name: ['Galareta', 'Jelly'], word: ['galareta', 'jelly'],
    params: { s: S(50), n: N(2), ease: EASEP('linear') },
    apply(t, p, box) {
      const u = phase(t, p.n, p.ease), a = p.s / 100;
      const w = 1 + a * 0.08 * Math.sin(2 * TAU * u);
      return { skx: a * 0.35 * Math.sin(TAU * u), sx: w, sy: 1 / w, py: box.h / 2 };
    }
  }
};

/** Kolor tęczy dla odcienia h (°) – [r, g, b]. */
function hsl(h) {
  const f = n => { const k = (n + h / 30) % 12; return 255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return [f(0), f(8), f(4)];
}

/**
  Ile „błysków” na sekundę dają efekty migające (mruganie, mocne pulsowanie jasności, zanikanie).
  Twitch nie pozwala na emotki migające częściej niż 3 razy na sekundę.
*/
export function flashRate(effects, dur) {
  let r = 0;
  for (const e of effects || []) {
    if (!e || e.on === false) continue;
    const d = EFFECTS[e.type];
    if (d && d.flash && d.flash(e.p)) r = Math.max(r, (e.p.n || 1) / Math.max(0.1, dur));
  }
  return r;
}

export const EFFECT_IDS = Object.keys(EFFECTS);

/** Domyślne parametry efektu (z nowym seedem). */
export function effectDefaults(type, seed) {
  const def = EFFECTS[type];
  if (!def) throw new Error('Nieznany efekt: ' + type);
  const p = {};
  for (const [k, d] of Object.entries(def.params)) p[k] = d.type === 'seed' ? (seed == null ? 1 : seed) >>> 0 : d.def;
  return p;
}
/** Parametry poprawione do zakresów (np. po wczytaniu projektu z pliku). */
export function sanitizeParams(type, p) {
  const def = EFFECTS[type], out = effectDefaults(type, p && p.seed);
  if (!p) return out;
  for (const [k, d] of Object.entries(def.params)) {
    const v = p[k];
    if (d.type === 'range' && Number.isFinite(+v)) out[k] = clamp(Math.round(+v / d.step) * d.step, d.min, d.max);
    else if (d.type === 'select' && d.opts.includes(v)) out[k] = v;
    else if (d.type === 'seed' && Number.isFinite(+v)) out[k] = (+v) >>> 0;
  }
  return out;
}
/** Nowa warstwa efektu. */
export function makeEffect(type, params, seed) {
  const id = 'e' + Math.floor(hash01(seed || Date.now(), 7) * 1e9).toString(36);
  return { id, type, on: true, p: Object.assign(effectDefaults(type, seed == null ? Math.floor(Math.random() * 1e9) : seed), params || {}) };
}

const NEUTRAL = () => ({ m: I.slice(), alpha: 1, hue: 0, bright: 1, sat: 1, tint: null });

/** Macierz jednego efektu wokół punktu obrotu: T(p + t) · R · Skew · S · T(−p). */
function effectMatrix(T) {
  const px = T.px || 0, py = T.py || 0;
  let m = translate(px + (T.tx || 0), py + (T.ty || 0));
  if (T.rot) m = mul(m, rotate(T.rot));
  if (T.skx) m = mul(m, skewX(T.skx));
  if ((T.sx != null && T.sx !== 1) || (T.sy != null && T.sy !== 1)) m = mul(m, scale(T.sx == null ? 1 : T.sx, T.sy == null ? 1 : T.sy));
  return mul(m, translate(-px, -py));
}

/**
  Stan połączonych efektów w chwili t: macierz w układzie obrazka (środek w 0,0) i kolor.
  opts.skipNoFit – pomiń efekty, które celowo wychodzą poza kadr (do „zmieść ruch w kadrze”).
*/
export function effectsState(effects, t, box, frame, opts) {
  const st = NEUTRAL();
  for (const e of effects || []) {
    if (!e || e.on === false) continue;
    const def = EFFECTS[e.type];
    if (!def) continue;
    if (opts && opts.skipNoFit && def.noFit) continue;
    const T = def.apply(t, e.p, box, frame) || {};
    st.m = mul(st.m, effectMatrix(T));
    if (T.alpha != null) st.alpha *= clamp(T.alpha, 0, 1);
    if (T.hue) st.hue += T.hue;
    if (T.bright != null) st.bright *= T.bright;
    if (T.sat != null) st.sat *= T.sat;
    if (T.tint && T.tint[3] > 0) {
      if (!st.tint) st.tint = T.tint.slice();
      else {
        const a1 = st.tint[3], a2 = T.tint[3], a = 1 - (1 - a1) * (1 - a2);
        st.tint = [0, 1, 2].map(i => (st.tint[i] * a1 + T.tint[i] * a2) / (a1 + a2)).concat(a);
      }
    }
  }
  st.hue = ((st.hue % 360) + 360) % 360;
  return st;
}

/** Czy efekt w ogóle zmienia kolor (wtedy renderer potrzebuje filtra pikseli). */
export function colorIsNeutral(c) {
  return !c || ((!c.hue || Math.abs(c.hue) < 1e-6 || Math.abs(c.hue - 360) < 1e-6) && Math.abs(c.bright - 1) < 1e-6 && Math.abs(c.sat - 1) < 1e-6 && !(c.tint && c.tint[3] > 0.001));
}

// ============================================================ Projekt i układ kadru
export const ASPECTS = { auto: null, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9, '9:16': 9 / 16 };

export function defaultProject() {
  return {
    v: 1,
    images: [], // [{ id, name, w, h, crop: {x, y, w, h} (ułamki 0–1) | null }]
    slides: { per: 1.5, transition: 'fade', trans: 0.4 },
    effects: [],
    text: { top: '', bottom: '', free: '', fx: 50, fy: 50, font: 'anton', size: 18, color: '#ffffff', stroke: '#000000', strokeW: 14, upper: true, anim: 'none' },
    frame: { aspect: '1:1', fit: 'contain', circle: false, pad: 4, autoFit: true },
    bg: { type: 'transparent', color: '#ffffff' },
    matte: { preset: 'dark', color: '#313338' },
    out: { size: 128, fps: 20, dur: 2, loops: 0, colors: 256, dither: false, format: 'gif' },
    profile: 'discord'
  };
}

/** Domyślny wycinek: największy prostokąt o proporcjach a, na środku. */
export function defaultCrop(iw, ih, a) {
  if (!a) return { x: 0, y: 0, w: 1, h: 1 };
  const ia = iw / ih;
  if (ia > a) { const w = a / ia; return { x: (1 - w) / 2, y: 0, w, h: 1 }; }
  const h = ia / a; return { x: 0, y: (1 - h) / 2, w: 1, h };
}
/** Wycinek obrazka w pikselach źródła. */
export function cropPx(img, project) {
  const a = ASPECTS[project.frame.aspect];
  const c = img.crop || (project.frame.fit === 'cover' && a ? defaultCrop(img.w, img.h, a) : { x: 0, y: 0, w: 1, h: 1 });
  return { x: c.x * img.w, y: c.y * img.h, w: Math.max(1, c.w * img.w), h: Math.max(1, c.h * img.h) };
}

/** Wymiary wyjścia: dłuższy bok = out.size, proporcje kadru (auto = jak wycinek pierwszego obrazka). */
export function outputSize(project, sizeOverride) {
  const L = Math.max(8, Math.round(sizeOverride || project.out.size));
  let a = ASPECTS[project.frame.aspect];
  if (!a) {
    const img = project.images[0];
    if (img) { const c = cropPx(img, project); a = c.w / c.h; } else a = 1;
  }
  return a >= 1 ? { W: L, H: Math.max(8, Math.round(L / a)) } : { W: Math.max(8, Math.round(L * a)), H: L };
}

/** Długość pętli w sekundach (pokaz slajdów: liczba slajdów × czas na slajd). */
export function loopDuration(project) {
  const n = project.images.length;
  if (n > 1) return Math.round(n * project.slides.per * 100) / 100;
  return project.out.dur;
}
export const frameCount = (project, fps, dur) => Math.max(1, Math.round((dur || loopDuration(project)) * (fps || project.out.fps)));

/** Prostokąt obrazka w kadrze (przed efektami): dopasowanie, margines i skala „zmieść ruch”. */
function baseBox(img, project, W, H, fitScale) {
  const c = cropPx(img, project);
  const pad = clamp(project.frame.pad || 0, 0, 40) / 100;
  const iw = W * (1 - 2 * pad), ih = H * (1 - 2 * pad);
  const k = project.frame.fit === 'cover' ? Math.max(iw / c.w, ih / c.h) : Math.min(iw / c.w, ih / c.h);
  return { w: c.w * k * fitScale, h: c.h * k * fitScale, crop: c };
}

/**
  „Zmieść ruch w kadrze”: największa skala ≤ 1, przy której narożniki obrazka po efektach (bez tych, które celowo
  wychodzą poza kadr) przez całą pętlę mieszczą się w kadrze. Wyszukiwanie binarne po skali, próbki co 1/120 pętli.
*/
export function motionFitScale(project, W, H) {
  if (!project.frame.autoFit || !project.images.length) return 1;
  const active = (project.effects || []).filter(e => e.on !== false && EFFECTS[e.type] && !EFFECTS[e.type].noFit);
  if (!active.length) return 1;
  const SAMPLES = 120;
  const fits = s => {
    for (const img of project.images) {
      const b = baseBox(img, project, W, H, s);
      for (let i = 0; i < SAMPLES; i++) {
        const m = effectsState(active, i / SAMPLES, b, { W, H }).m;
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const q = apply(m, x * b.w / 2, y * b.h / 2);
          if (Math.abs(q[0]) > W / 2 + 0.5 || Math.abs(q[1]) > H / 2 + 0.5) return false;
        }
      }
    }
    return true;
  };
  if (fits(1)) return 1;
  let lo = 0.05, hi = 1;
  if (!fits(lo)) return lo;
  for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  return lo;
}

/** Układ, który nie zależy od t (liczony raz na zmianę ustawień). */
export function layout(project, sizeOverride) {
  const { W, H } = outputSize(project, sizeOverride);
  const fit = motionFitScale(project, W, H);
  return { W, H, fit, dur: loopDuration(project), boxes: project.images.map(img => baseBox(img, project, W, H, fit)) };
}

/** Pokaz slajdów: który slajd w chwili t i jak daleko w przejściu do następnego. */
export function slideAt(project, t) {
  const n = project.images.length;
  if (n <= 1) return { i: 0, next: 0, q: 0 };
  const per = project.slides.per, time = frac(t) * n * per;
  const i = Math.min(n - 1, Math.floor(time / per)), local = time - i * per;
  const tr = project.slides.transition === 'cut' ? 0 : clamp(project.slides.trans, 0.05, per * 0.9);
  const q = tr > 0 && local > per - tr ? EASE.smooth((local - (per - tr)) / tr) : 0;
  return { i, next: (i + 1) % n, q };
}

/**
  Opis klatki w chwili t. L = layout(project) (można podać gotowy, żeby nie liczyć go co klatkę).
  Zwraca { W, H, bg, layers: [{ src, crop, w, h, m, alpha, color }], texts: [], circle }.
  m przekształca układ obrazka (środek w 0,0, rozmiar w × h) na piksele kadru.
*/
export function frameState(project, t, L) {
  L = L || layout(project);
  const { W, H } = L;
  const state = { W, H, bg: Object.assign({}, project.bg), layers: [], texts: [], circle: !!project.frame.circle };
  if (!project.images.length) return state;
  const sl = slideAt(project, t);
  const addLayer = (i, offX, alphaMul) => {
    const b = L.boxes[i];
    const st = effectsState(project.effects, t, b, { W, H });
    state.layers.push({
      src: i, crop: b.crop, w: b.w, h: b.h, m: mul(translate(W / 2 + offX, H / 2), st.m), alpha: st.alpha * alphaMul,
      color: colorIsNeutral(st) ? null : { hue: st.hue, bright: st.bright, sat: st.sat, tint: st.tint }
    });
  };
  if (sl.q > 0 && project.slides.transition === 'slide') {
    addLayer(sl.i, -sl.q * W, 1);
    addLayer(sl.next, (1 - sl.q) * W, 1);
  } else {
    addLayer(sl.i, 0, 1);
    if (sl.q > 0) addLayer(sl.next, 0, sl.q); // przenikanie: następny slajd pojawia się na wierzchu
  }
  if (state.bg.type === 'blur') state.bg.src = sl.q > 0.5 ? sl.next : sl.i;
  state.texts = textItems(project, t, L);
  return state;
}

// ============================================================ Napisy
export const FONTS = {
  anton: { family: 'OwnGIF Anton', weight: '400', label: 'Anton' },
  bebas: { family: 'OwnGIF Bebas', weight: '400', label: 'Bebas Neue' },
  inter: { family: 'OwnGIF Inter', weight: '800', label: 'Inter' }
};
export const TEXT_ANIMS = ['none', 'same', 'pulse', 'shake', 'bounce', 'appear'];
const TEXT_FX = {
  pulse: [{ type: 'pulse', on: true, p: { mode: 'soft', s: 40, n: 2, ease: 'linear' } }],
  shake: [{ type: 'shake', on: true, p: { s: 35, n: 3, seed: 9 } }],
  bounce: [{ type: 'bounce', on: true, p: { s: 30, n: 2, squash: 30, ease: 'linear' } }]
};
export const hasText = project => !!(project.text && ['top', 'bottom', 'free'].some(k => String(project.text[k] || '').trim()));

/**
  Napisy w chwili t: górny i dolny (jak w memach) oraz dowolny w wybranym miejscu.
  anchor: top / bottom / center; x, y – punkt zaczepienia w pikselach kadru; m – animacja względem środka napisu.
  Zawijanie wierszy i dopasowanie rozmiaru do szerokości robi renderer (potrzebuje pomiaru czcionki).
*/
export function textItems(project, t, L) {
  const T = project.text;
  if (!hasText(project)) return [];
  const { W, H } = L, base = Math.min(W, H);
  const px = Math.max(6, (clamp(+T.size || 18, 4, 60) / 100) * base);
  const font = FONTS[T.font] || FONTS.anton;
  const items = [];
  const add = (str, anchor, x, y, k) => {
    str = String(str || '').trim();
    if (!str) return;
    if (T.upper) str = str.toLocaleUpperCase('pl');
    const box = { w: Math.min(W * 0.9, str.length * px * 0.55), h: px };
    let m = I, alpha = 1;
    if (T.anim === 'same') { const st = effectsState(project.effects, t, box, { W, H }); m = st.m; alpha = st.alpha; }
    else if (TEXT_FX[T.anim]) {
      const fx = TEXT_FX[T.anim].map(e => (e.p.seed != null ? Object.assign({}, e, { p: Object.assign({}, e.p, { seed: e.p.seed + k }) }) : e));
      m = effectsState(fx, t, box, { W, H }).m;
    } else if (T.anim === 'appear') { // pojawia się na początku pętli i znika na końcu – bezszwowo
      const u = frac(t), a = u < 0.15 ? EASE.smooth(u / 0.15) : u > 0.85 ? EASE.smooth((1 - u) / 0.15) : 1;
      const sc = 0.6 + 0.4 * a;
      m = scale(sc, sc); alpha = a;
    }
    items.push({
      str, anchor, x, y, px, family: font.family, weight: font.weight, fill: T.color, stroke: T.stroke,
      lw: px * clamp(+T.strokeW || 0, 0, 40) / 100, m, alpha, maxW: W * 0.94, maxH: H * (anchor === 'center' ? 0.9 : 0.45)
    });
  };
  const edge = H * 0.03;
  add(T.top, 'top', W / 2, edge, 1);
  add(T.bottom, 'bottom', W / 2, H - edge, 2);
  add(T.free, 'center', W * clamp(+T.fx, 0, 100) / 100, H * clamp(+T.fy, 0, 100) / 100, 3);
  return items;
}

/** Czasy klatek w setnych sekundy (GIF): sumują się dokładnie do długości pętli (bez dryfu przy np. 30 kl./s). */
export function frameDelays(frames, fps) {
  const out = [];
  for (let i = 0; i < frames; i++) out.push(Math.max(2, Math.round((i + 1) * 100 / fps) - Math.round(i * 100 / fps)));
  return out;
}
