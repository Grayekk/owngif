/*
  OwnGIF – lib/text.js: napisy na canvasie (strona i Web Worker). Czcionki z vendor/fonts (SIL OFL, z polskimi znakami).
  Opis napisów (pozycja, rozmiar, animacja) liczy lib/engine.js (textItems); tutaj: zawijanie wierszy,
  dopasowanie do szerokości kadru, obrys i wypełnienie.
*/
import { hasText } from './engine.js';

export const FONT_FILES = [
  { family: 'OwnGIF Anton', file: 'vendor/fonts/Anton-Regular.ttf' },
  { family: 'OwnGIF Bebas', file: 'vendor/fonts/BebasNeue-Regular.ttf' },
  { family: 'OwnGIF Inter', file: 'vendor/fonts/Inter-ExtraBold.woff2', descriptors: { weight: '800' } }
];
export const usesText = hasText;

let loading = null;
/** Ładuje czcionki do document.fonts albo self.fonts (Worker). Zwraca obietnicę (true = gotowe). */
export function loadFonts(fontSet) {
  if (!fontSet || typeof FontFace === 'undefined') return Promise.resolve(false);
  if (!loading) {
    loading = Promise.all(FONT_FILES.map(f => {
      const face = new FontFace(f.family, 'url("' + new URL('../' + f.file, import.meta.url).href + '")', f.descriptors || {});
      fontSet.add(face);
      return face.load();
    })).then(() => true, e => { console.warn('fonts', e); return false; });
  }
  return loading;
}

const fontStr = (it, px) => it.weight + ' ' + px.toFixed(2) + 'px "' + it.family + '", Impact, "Arial Black", sans-serif';

/** Dzieli tekst na wiersze mieszczące się w maxW (słowa; zbyt długie słowo zostaje w całości). */
export function wrap(ctx, str, maxW) {
  const out = [];
  for (const para of String(str).split(/\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (line && ctx.measureText(test).width > maxW) { out.push(line); line = w; } else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Rozmiar i wiersze: najpierw zawijanie, potem zmniejszanie (do 45%), aż napis zmieści się w kadrze. */
export function fitText(ctx, it) {
  let px = it.px, lines;
  for (let i = 0; i < 12; i++) {
    ctx.font = fontStr(it, px);
    lines = wrap(ctx, it.str, it.maxW - it.lw);
    const wMax = Math.max(...lines.map(l => ctx.measureText(l).width)) + it.lw;
    const h = lines.length * px * 1.08 + it.lw;
    if ((wMax <= it.maxW && h <= it.maxH && lines.length <= 3) || px <= it.px * 0.45) break;
    px *= 0.92;
  }
  return { px, lines };
}

/** Rysuje napisy klatki (ctx w pikselach kadru × scale). */
export function drawTexts(ctx, state, scale = 1) {
  for (const it of state.texts) {
    if (it.alpha <= 0) continue;
    const { px, lines } = fitText(ctx, it);
    const lh = px * 1.08, h = lines.length * lh;
    const cy = it.anchor === 'top' ? it.y + h / 2 + it.lw / 2 : it.anchor === 'bottom' ? it.y - h / 2 - it.lw / 2 : it.y;
    const m = it.m;
    // T(środek napisu) · animacja, w skali podglądu
    ctx.setTransform(m[0] * scale, m[1] * scale, m[2] * scale, m[3] * scale, (it.x + m[4]) * scale, (cy + m[5]) * scale);
    ctx.globalAlpha = Math.min(1, it.alpha);
    ctx.font = fontStr(it, px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    lines.forEach((line, i) => {
      const y = (i - (lines.length - 1) / 2) * lh + px * 0.04;
      if (it.lw > 0) { ctx.lineWidth = it.lw; ctx.strokeStyle = it.stroke; ctx.strokeText(line, 0, y); }
      ctx.fillStyle = it.fill;
      ctx.fillText(line, 0, y);
    });
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
