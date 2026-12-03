/*
  OwnGIF – lib/render.js: rysowanie klatki na canvasie (podgląd na stronie i eksport w Web Workerze z OffscreenCanvas).
  Rysuje opis klatki z lib/engine.js (frameState) – ten sam, który w testach rysuje lib/raster.js.
*/
import { applyColor } from './color.js';

export class Renderer {
  /** makeCanvas(w, h) → OffscreenCanvas albo <canvas> (w Workerze i na stronie). */
  constructor(makeCanvas) {
    this.make = makeCanvas;
    this.scratch = null;
    this.blurCache = new Map();
  }
  _scratch(w, h) {
    if (!this.scratch || this.scratch.width !== w || this.scratch.height !== h) {
      this.scratch = this.make(w, h);
      this.sctx = this.scratch.getContext('2d', { willReadFrequently: true });
    }
    return this.sctx;
  }
  clearCache() { this.blurCache.clear(); }
  /**
    Rozmyte tło: obrazek „cover” zmniejszony ok. 8×, rozmyty programowo (3 przejścia rozmycia pudełkowego –
    blisko rozmycia Gaussa, działa w każdej przeglądarce i w Workerze) i powiększony z wygładzaniem.
    Samo powiększenie bez rozmycia dawało widoczne „kafelki” przy ostrych krawędziach.
  */
  _blur(src, srcIndex, crop, w, h) {
    const key = srcIndex + ':' + w + 'x' + h + ':' + [crop.x, crop.y, crop.w, crop.h].map(v => v.toFixed(1)).join(',');
    let c = this.blurCache.get(key);
    if (c) return c;
    const sw = Math.max(4, Math.round(w / 8)), sh = Math.max(4, Math.round(h / 8));
    const small = this.make(sw, sh), sx = small.getContext('2d', { willReadFrequently: true });
    const k = Math.max(sw / crop.w, sh / crop.h);
    sx.fillStyle = '#000';
    sx.fillRect(0, 0, sw, sh);
    sx.imageSmoothingEnabled = true;
    sx.imageSmoothingQuality = 'high';
    sx.drawImage(src, crop.x, crop.y, crop.w, crop.h, sw / 2 - crop.w * k / 2, sh / 2 - crop.h * k / 2, crop.w * k, crop.h * k);
    const img = sx.getImageData(0, 0, sw, sh);
    boxBlur(img.data, sw, sh, Math.max(1, Math.round(Math.min(sw, sh) / 20)), 3);
    sx.putImageData(img, 0, 0);
    c = this.make(w, h);
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(small, 0, 0, w, h);
    cx.fillStyle = 'rgba(0,0,0,0.15)';
    cx.fillRect(0, 0, w, h);
    if (this.blurCache.size > 12) this.blurCache.clear();
    this.blurCache.set(key, c);
    return c;
  }
  /**
    Rysuje klatkę na ctx (canvas o wymiarach W·scale × H·scale).
    sources – obrazki (ImageBitmap / canvas) w kolejności project.images.
  */
  render(ctx, state, sources, scale = 1) {
    const cw = Math.round(state.W * scale), ch = Math.round(state.H * scale);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (state.bg.type === 'color') {
      ctx.fillStyle = state.bg.color;
      ctx.fillRect(0, 0, cw, ch);
    } else if (state.bg.type === 'blur' && state.layers.length) {
      const si = state.bg.src || 0, L = state.layers.find(l => l.src === si) || state.layers[0];
      if (sources[si]) ctx.drawImage(this._blur(sources[si], si, L.crop, cw, ch), 0, 0);
    }
    for (const L of state.layers) {
      const src = sources[L.src];
      if (!src || L.alpha <= 0) continue;
      const m = L.m;
      if (!L.color) {
        ctx.globalAlpha = Math.min(1, L.alpha);
        ctx.setTransform(m[0] * scale, m[1] * scale, m[2] * scale, m[3] * scale, m[4] * scale, m[5] * scale);
        ctx.drawImage(src, L.crop.x, L.crop.y, L.crop.w, L.crop.h, -L.w / 2, -L.h / 2, L.w, L.h);
        continue;
      }
      // filtr koloru: warstwa osobno → piksele → na kadr
      const s = this._scratch(cw, ch);
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.clearRect(0, 0, cw, ch);
      s.imageSmoothingEnabled = true;
      s.imageSmoothingQuality = 'high';
      s.setTransform(m[0] * scale, m[1] * scale, m[2] * scale, m[3] * scale, m[4] * scale, m[5] * scale);
      s.drawImage(src, L.crop.x, L.crop.y, L.crop.w, L.crop.h, -L.w / 2, -L.h / 2, L.w, L.h);
      s.setTransform(1, 0, 0, 1, 0, 0);
      const img = s.getImageData(0, 0, cw, ch);
      applyColor(img.data, L.color);
      s.putImageData(img, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = Math.min(1, L.alpha);
      ctx.drawImage(this.scratch, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (state.circle) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, Math.min(cw, ch) / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (state.texts && state.texts.length && this.drawTexts) this.drawTexts(ctx, state, scale);
  }
}

/** Rozmycie pudełkowe RGB w miejscu (krawędzie powielone), passes przejść poziomo i pionowo. */
export function boxBlur(d, w, h, r, passes) {
  const tmp = new Float32Array(Math.max(w, h) * 3);
  const run = (n, idx) => {
    for (let i = 0; i < n; i++) { const o = idx(i); tmp[i * 3] = d[o]; tmp[i * 3 + 1] = d[o + 1]; tmp[i * 3 + 2] = d[o + 2]; }
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[Math.min(n - 1, Math.max(0, k)) * 3 + c];
      for (let i = 0; i < n; i++) {
        d[idx(i) + c] = acc / (2 * r + 1);
        acc += tmp[Math.min(n - 1, i + r + 1) * 3 + c] - tmp[Math.max(0, i - r) * 3 + c];
      }
    }
  };
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) run(w, x => (y * w + x) * 4);
    for (let x = 0; x < w; x++) run(h, y => (y * w + x) * 4);
  }
}
