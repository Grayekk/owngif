/*
  OwnGIF – lib/raster.js: programowe rysowanie klatki (bez canvasu) – do testów w Node.
  Rysuje ten sam opis klatki z lib/engine.js (frameState) co lib/render.js w przeglądarce:
  tło (kolor / rozmyty obrazek), warstwy obrazków z macierzą, przezroczystością i filtrem koloru, maskę koła.
  Napisów nie rysuje (do tego potrzebna jest czcionka) – sprawdzają je testy w przeglądarce.
  Źródła: [{ data: RGBA (Uint8ClampedArray), width, height }].
*/
import { invert, apply } from './engine.js';
import { hexToRgb, colorMatrix } from './color.js';

/** Próbka dwuliniowa (premultiplied) z obrazka źródłowego. */
function sample(src, x, y, out) {
  const w = src.width, h = src.height, d = src.data;
  x -= 0.5; y -= 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  out[0] = out[1] = out[2] = out[3] = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const xi = Math.min(w - 1, Math.max(0, x0 + i)), yi = Math.min(h - 1, Math.max(0, y0 + j));
    const wgt = (i ? fx : 1 - fx) * (j ? fy : 1 - fy), k = (yi * w + xi) * 4, a = d[k + 3] / 255;
    out[0] += d[k] * a * wgt; out[1] += d[k + 1] * a * wgt; out[2] += d[k + 2] * a * wgt; out[3] += a * wgt;
  }
  return out;
}

/** Rozmyte tło: obrazek „cover” w kadrze, zmniejszony ok. 12× i powiększony z powrotem. */
export function blurredBackground(src, crop, W, H) {
  const k = Math.max(W / crop.w, H / crop.h);
  const sw = Math.max(2, Math.round(W / 12)), sh = Math.max(2, Math.round(H / 12));
  const small = new Float32Array(sw * sh * 4), px = [0, 0, 0, 0];
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const fx = ((x + (i + 0.5) / 3) / sw) * W, fy = ((y + (j + 0.5) / 3) / sh) * H;
      sample(src, crop.x + crop.w / 2 + (fx - W / 2) / k, crop.y + crop.h / 2 + (fy - H / 2) / k, px);
      r += px[0]; g += px[1]; b += px[2]; n++;
    }
    const o = (y * sw + x) * 4; small[o] = r / n; small[o + 1] = g / n; small[o + 2] = b / n; small[o + 3] = 255;
  }
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(sw - 1.001, Math.max(0, (x + 0.5) / W * sw - 0.5)), sy = Math.min(sh - 1.001, Math.max(0, (y + 0.5) / H * sh - 0.5));
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) {
      const v = small[(y0 * sw + x0) * 4 + c] * (1 - fx) * (1 - fy) + small[(y0 * sw + x0 + 1) * 4 + c] * fx * (1 - fy) +
        small[((y0 + 1) * sw + x0) * 4 + c] * (1 - fx) * fy + small[((y0 + 1) * sw + x0 + 1) * 4 + c] * fx * fy;
      out[o + c] = v * 0.85; // lekko przyciemnione, żeby obrazek na wierzchu był czytelny
    }
    out[o + 3] = 255;
  }
  return out;
}

/** Rysuje klatkę → RGBA W × H (nieprzemnożone alfą). cache – obiekt na rozmyte tła między klatkami. */
export function rasterize(state, sources, cache) {
  const { W, H } = state;
  // bufor roboczy: premultiplied, 0–1
  const acc = new Float32Array(W * H * 4);
  if (state.bg.type === 'color') {
    const [r, g, b] = hexToRgb(state.bg.color);
    for (let i = 0; i < acc.length; i += 4) { acc[i] = r; acc[i + 1] = g; acc[i + 2] = b; acc[i + 3] = 1; }
  } else if (state.bg.type === 'blur' && state.layers.length) {
    const si = state.bg.src || 0, layer = state.layers.find(l => l.src === si) || state.layers[0];
    const key = 'blur' + si + ':' + W + 'x' + H;
    const bg = (cache && cache[key]) || blurredBackground(sources[si], layer.crop, W, H);
    if (cache) cache[key] = bg;
    for (let i = 0; i < acc.length; i += 4) { acc[i] = bg[i]; acc[i + 1] = bg[i + 1]; acc[i + 2] = bg[i + 2]; acc[i + 3] = 1; }
  }
  const px = [0, 0, 0, 0];
  for (const L of state.layers) {
    const inv = invert(L.m);
    if (!inv || L.alpha <= 0) continue;
    const src = sources[L.src], M = L.color ? colorMatrix(L.color) : null;
    // obszar kadru zajęty przez warstwę
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => apply(L.m, x * L.w / 2, y * L.h / 2));
    const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0])))), x1 = Math.min(W, Math.ceil(Math.max(...pts.map(p => p[0]))));
    const y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1])))), y1 = Math.min(H, Math.ceil(Math.max(...pts.map(p => p[1]))));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const q = apply(inv, x + 0.5, y + 0.5);
      if (Math.abs(q[0]) > L.w / 2 || Math.abs(q[1]) > L.h / 2) continue;
      const sx = L.crop.x + (q[0] / L.w + 0.5) * L.crop.w, sy = L.crop.y + (q[1] / L.h + 0.5) * L.crop.h;
      sample(src, sx, sy, px);
      let a = px[3] * L.alpha;
      if (a <= 0) continue;
      let r = px[0] / px[3], g = px[1] / px[3], b = px[2] / px[3];
      if (M) {
        const r2 = M[0] * r + M[1] * g + M[2] * b + M[3], g2 = M[4] * r + M[5] * g + M[6] * b + M[7], b2 = M[8] * r + M[9] * g + M[10] * b + M[11];
        r = Math.min(255, Math.max(0, r2)); g = Math.min(255, Math.max(0, g2)); b = Math.min(255, Math.max(0, b2));
      }
      const o = (y * W + x) * 4, k = 1 - a;
      acc[o] = r * a + acc[o] * k; acc[o + 1] = g * a + acc[o + 1] * k; acc[o + 2] = b * a + acc[o + 2] * k; acc[o + 3] = a + acc[o + 3] * k;
    }
  }
  const out = new Uint8ClampedArray(W * H * 4);
  const R = Math.min(W, H) / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    let a = acc[o + 3];
    if (state.circle) {
      const d = Math.hypot(x + 0.5 - W / 2, y + 0.5 - H / 2);
      if (d > R) a *= Math.max(0, 1 - (d - R));
    }
    if (a <= 0) continue;
    const s = acc[o + 3] || 1;
    out[o] = acc[o] / s; out[o + 1] = acc[o + 1] / s; out[o + 2] = acc[o + 2] / s; out[o + 3] = a * 255;
  }
  return out;
}
