/*
  OwnGIF – lib/gif.js: kodowanie GIF klatka po klatce (gifenc – kwantyzacja palety i LZW).
  Działa w Web Workerze i w Node (testy). Dodaje do gifenc:
  - „matte”: GIF ma tylko przezroczystość 0/1, więc piksele półprzezroczyste (miękkie krawędzie PNG) mieszamy
    z kolorem tła, na którym GIF będzie wyświetlany (np. ciemny motyw Discorda), a resztę robimy przezroczystą;
  - wspólną paletę dla całej animacji (z próbek klatek) – bez migotania kolorów i z mniejszym plikiem;
  - dithering Floyda–Steinberga (gifenc go nie ma), wyłączany;
  - przy nieprzezroczystym GIF-ie piksele, które się nie zmieniły od poprzedniej klatki, zapisujemy jako
    przezroczyste – LZW kompresuje je prawie do zera;
  - głębię kodu LZW dopasowaną do liczby kolorów (mniej kolorów = naprawdę mniejszy plik).
*/
import { GIFEncoder, quantize } from '../vendor/gifenc/gifenc.js';

export const ALPHA_THRESHOLD = 128;

/**
  Przygotowuje klatkę RGBA w miejscu: piksele z alfą ≥ 50% miesza z kolorem matte i robi nieprzezroczystymi,
  resztę – całkiem przezroczystymi. Gdy transparent = false, wszystko kładzie na matte (wynik bez przezroczystości).
*/
export function matteFrame(data, matte, transparent) {
  const mr = matte[0], mg = matte[1], mb = matte[2];
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255) continue;
    if (transparent && a < ALPHA_THRESHOLD) { data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0; continue; }
    const k = a / 255, j = 1 - k;
    data[i] = data[i] * k + mr * j + 0.5;
    data[i + 1] = data[i + 1] * k + mg * j + 0.5;
    data[i + 2] = data[i + 2] * k + mb * j + 0.5;
    data[i + 3] = 255;
  }
  return data;
}

/** Liczba powtórzeń z ustawień (0 = bez końca, N = odtwórz N razy) → pole NETSCAPE2.0 w gifenc. */
export const repeatField = loops => (!loops ? 0 : loops === 1 ? -1 : loops - 1);
const bitsFor = n => { let b = 1; while ((1 << b) < n) b++; return Math.max(2, b); };

/** Paleta z próbek klatek (tylko nieprzezroczyste piksele, maks. ok. 250 tys. pikseli). */
export function buildPalette(samples, maxColors) {
  let total = 0;
  for (const s of samples) for (let i = 3; i < s.length; i += 4) if (s[i] === 255) total++;
  if (!total) return [[0, 0, 0]];
  const step = Math.max(1, Math.ceil(total / 250000));
  const buf = new Uint8Array(Math.ceil(total / step) * 4 + 4);
  let n = 0, k = 0;
  for (const s of samples) {
    for (let i = 0; i < s.length; i += 4) {
      if (s[i + 3] !== 255) continue;
      if (k++ % step) continue;
      buf[n++] = s[i]; buf[n++] = s[i + 1]; buf[n++] = s[i + 2]; buf[n++] = 255;
    }
  }
  const pal = quantize(buf.slice(0, n), Math.max(1, maxColors), { format: 'rgb565' });
  return pal.length ? pal.map(c => [c[0], c[1], c[2]]) : [[0, 0, 0]];
}

/** Indeksowanie klatki paletą: najbliższy kolor (z pamięcią podręczną) i opcjonalny dithering. */
export class Indexer {
  constructor(palette) {
    this.n = palette.length;
    this.r = new Int16Array(palette.map(c => c[0]));
    this.g = new Int16Array(palette.map(c => c[1]));
    this.b = new Int16Array(palette.map(c => c[2]));
    this.cache = new Int16Array(32768).fill(-1);
  }
  nearest(r, g, b) {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let c = this.cache[key];
    if (c >= 0) return c;
    // najbliższy do środka „kubełka” 5-5-5 – stabilne wyniki niezależnie od kolejności pikseli
    const cr = (r & ~7) + 4, cg = (g & ~7) + 4, cb = (b & ~7) + 4;
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.n; i++) {
      const dr = this.r[i] - cr, dg = this.g[i] - cg, db = this.b[i] - cb;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3; // waga zbliżona do czułości oka
      if (d < bd) { bd = d; best = i; }
    }
    this.cache[key] = best;
    return best;
  }
  /** RGBA (alfa 0 albo 255) → indeksy; piksele przezroczyste dostają tIndex. */
  index(data, W, H, dither, tIndex) {
    const out = new Uint8Array(W * H);
    if (!dither) {
      for (let p = 0, i = 0; p < out.length; p++, i += 4) out[p] = data[i + 3] ? this.nearest(data[i], data[i + 1], data[i + 2]) : tIndex;
      return out;
    }
    // Floyd–Steinberg, wężykiem; błąd tłumiony do 80%, żeby statyczne miejsca nie „szumiały”
    let cur = new Float32Array((W + 2) * 3), nxt = new Float32Array((W + 2) * 3);
    const K = 0.8 / 16;
    for (let y = 0; y < H; y++) {
      const ltr = (y & 1) === 0, dx = ltr ? 1 : -1;
      for (let s = 0; s < W; s++) {
        const x = ltr ? s : W - 1 - s, p = y * W + x, i = p * 4, e = (x + 1) * 3;
        if (!data[i + 3]) { out[p] = tIndex; continue; }
        const r = clamp8(data[i] + cur[e]), g = clamp8(data[i + 1] + cur[e + 1]), b = clamp8(data[i + 2] + cur[e + 2]);
        const c = this.nearest(r, g, b);
        out[p] = c;
        const er = r - this.r[c], eg = g - this.g[c], eb = b - this.b[c];
        const f = e + dx * 3, bk = e - dx * 3;
        cur[f] += er * 7 * K; cur[f + 1] += eg * 7 * K; cur[f + 2] += eb * 7 * K;
        nxt[bk] += er * 3 * K; nxt[bk + 1] += eg * 3 * K; nxt[bk + 2] += eb * 3 * K;
        nxt[e] += er * 5 * K; nxt[e + 1] += eg * 5 * K; nxt[e + 2] += eb * 5 * K;
        nxt[f] += er * K; nxt[f + 1] += eg * K; nxt[f + 2] += eb * K;
      }
      const tmp = cur; cur = nxt; nxt = tmp; nxt.fill(0);
    }
    return out;
  }
}
const clamp8 = v => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/**
  Strumień GIF: new GifStream(opts, próbki) → addFrame(rgba) dla każdej klatki → finish() → Uint8Array.
  opts: { W, H, colors (2–256), dither, transparent, matte [r,g,b], delays (setne s na klatkę), loops }.
  Klatki RGBA mogą być „surowe” – matte i próg alfy nakładamy tutaj (dane wejściowe są modyfikowane).
*/
export class GifStream {
  constructor(opts, samples) {
    this.o = opts;
    this.W = opts.W; this.H = opts.H;
    this.transparent = !!opts.transparent;
    this.matte = opts.matte || [0, 0, 0];
    const frames = opts.delays.length;
    this.diff = !this.transparent && frames > 1; // niezmienione piksele → przezroczyste
    const reserve = this.transparent || this.diff ? 1 : 0;
    const colors = Math.max(2, Math.min(256, Math.round(opts.colors || 256)));
    for (const s of samples) matteFrame(s, this.matte, this.transparent);
    const pal = buildPalette(samples, colors - reserve);
    this.indexer = new Indexer(pal);
    this.palette = pal.slice();
    if (reserve) { this.tIndex = this.palette.length; this.palette.push([0, 0, 0]); } else this.tIndex = 0;
    this.depth = bitsFor(this.palette.length);
    this.gif = GIFEncoder({ initialCapacity: 1 << 16 });
    this.i = 0;
    this.prev = null;
  }
  addFrame(rgba) {
    const { W, H, o } = this;
    matteFrame(rgba, this.matte, this.transparent);
    const idx = this.indexer.index(rgba, W, H, !!o.dither, this.tIndex);
    let out = idx, useT = this.transparent;
    if (this.diff && this.prev) {
      out = new Uint8Array(idx.length);
      const t = this.tIndex, prev = this.prev;
      for (let p = 0; p < idx.length; p++) out[p] = idx[p] === prev[p] ? t : idx[p];
      useT = true;
    }
    this.prev = idx;
    this.gif.writeFrame(out, W, H, {
      palette: this.i === 0 ? this.palette : undefined,
      delay: (o.delays[this.i] || 5) * 10,
      repeat: repeatField(o.loops || 0),
      transparent: useT, transparentIndex: this.tIndex,
      dispose: this.transparent ? 2 : 1,
      colorDepth: this.depth
    });
    this.i++;
  }
  finish() {
    this.gif.finish();
    return this.gif.bytes();
  }
}
