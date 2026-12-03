/*
  OwnGIF – worker.js (moduł): kodowanie GIF w tle, żeby strona się nie zawieszała.
  Gdy przeglądarka ma OffscreenCanvas, Worker sam rysuje klatki (lib/render.js – ten sam kod co podgląd).
  Bez niego klatki rysuje strona, a tutaj trafiają tylko do kodera (komunikaty enc-*).
  Pliki użytkownika nie opuszczają przeglądarki – Worker nie wykonuje żadnych zapytań sieciowych poza czcionkami aplikacji.
*/
import { Renderer } from './lib/render.js';
import { makeGif } from './lib/pipeline.js';
import { GifStream } from './lib/gif.js';
import * as Text from './lib/text.js';

const canOffscreen = (() => {
  try { return typeof OffscreenCanvas !== 'undefined' && !!new OffscreenCanvas(1, 1).getContext('2d'); } catch (e) { return false; }
})();
const hasFonts = !!(self.fonts && typeof FontFace !== 'undefined');
let sources = [];
const cancelled = new Set();
const streams = new Map();
let renderer = null, canvas = null, ctx = null, fontsReady = null;

function loadFonts() {
  if (!hasFonts) return Promise.resolve(false);
  if (!fontsReady) {
    fontsReady = Promise.all(Text.FONT_FILES.map(f => {
      const face = new FontFace(f.family, 'url(' + new URL('./' + f.file, import.meta.url).href + ')', f.descriptors || {});
      self.fonts.add(face);
      return face.load();
    })).then(() => true, () => false);
  }
  return fontsReady;
}

function getRenderer() {
  if (!renderer) {
    renderer = new Renderer((w, h) => new OffscreenCanvas(w, h));
    renderer.drawTexts = Text.drawTexts;
  }
  return renderer;
}

/** Rysuje klatkę na OffscreenCanvas i zwraca jej piksele. */
function renderFrame(state) {
  if (!canvas || canvas.width !== state.W || canvas.height !== state.H) {
    canvas = new OffscreenCanvas(state.W, state.H);
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  }
  getRenderer().render(ctx, state, sources, 1);
  return ctx.getImageData(0, 0, state.W, state.H).data;
}

async function gif(msg) {
  const { id, project } = msg;
  await loadFonts();
  const res = await makeGif(project, renderFrame, {
    cancelled: () => cancelled.has(id),
    onProgress: p => self.postMessage({ type: 'progress', id, p }),
    yieldEvery: 30,
    maxFrames: msg.maxFrames
  });
  return res;
}

self.onmessage = async e => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case 'caps':
        self.postMessage({ type: 'caps', id: msg.id, offscreen: canOffscreen, fonts: hasFonts });
        break;
      case 'sources':
        for (const s of sources) if (s && s.close) s.close();
        sources = msg.images;
        if (renderer) renderer.clearCache();
        break;
      case 'cancel':
        cancelled.add(msg.id);
        break;
      case 'gif': {
        const r = await gif(msg);
        self.postMessage({ type: 'done', id: msg.id, bytes: r.bytes, W: r.W, H: r.H, frames: r.frames }, [r.bytes.buffer]);
        break;
      }
      // kodowanie klatek narysowanych przez stronę
      case 'enc-start':
        streams.set(msg.id, new GifStream(msg.opts, msg.samples));
        self.postMessage({ type: 'ok', id: msg.id });
        break;
      case 'enc-frame':
        streams.get(msg.encId).addFrame(msg.rgba);
        self.postMessage({ type: 'ok', id: msg.id });
        break;
      case 'enc-end': {
        const bytes = streams.get(msg.encId).finish();
        streams.delete(msg.encId);
        self.postMessage({ type: 'done', id: msg.id, bytes }, [bytes.buffer]);
        break;
      }
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: String(err && err.message || err) });
  } finally {
    if (msg.type === 'gif' || msg.type === 'enc-end') cancelled.delete(msg.id);
  }
};
