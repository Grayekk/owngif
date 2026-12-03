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
  /** Rozmyte tło: obrazek „cover” zmniejszony ok. 12× i powiększony z wygładzaniem (działa w każdej przeglądarce). */
  _blur(src, srcIndex, crop, w, h) {
    const key = srcIndex + ':' + w + 'x' + h + ':' + [crop.x, crop.y, crop.w, crop.h].map(v => v.toFixed(1)).join(',');
    let c = this.blurCache.get(key);
    if (c) return c;
    const sw = Math.max(2, Math.round(w / 12)), sh = Math.max(2, Math.round(h / 12));
    const small = this.make(sw, sh), sx = small.getContext('2d');
    const k = Math.max(sw / crop.w, sh / crop.h);
    sx.imageSmoothingQuality = 'high';
    sx.drawImage(src, crop.x, crop.y, crop.w, crop.h, sw / 2 - crop.w * k / 2, sh / 2 - crop.h * k / 2, crop.w * k, crop.h * k);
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
