/*
  OwnGIF – lib/pipeline.js: od projektu do pliku GIF – wspólne dla Web Workera (canvas), strony i testów w Node.
  renderFrame(state) → RGBA klatki (Uint8ClampedArray, W × H); dostarcza go lib/render.js albo lib/raster.js.
*/
import { layout, frameState, frameCount, frameDelays, loopDuration } from './engine.js';
import { GifStream } from './gif.js';
import { hexToRgb } from './color.js';

/** Czy wynik ma przezroczystość (przezroczyste tło albo maska koła). */
export const hasTransparency = project => project.bg.type === 'transparent' || !!project.frame.circle;

/** Parametry eksportu wyliczone z projektu. */
export function exportPlan(project) {
  const L = layout(project);
  const dur = loopDuration(project), fps = project.out.fps;
  const frames = frameCount(project, fps, dur);
  return { L, W: L.W, H: L.H, fps, dur, frames, delays: frameDelays(frames, fps) };
}

const SAMPLE_FRAMES = 8;

/**
  Tworzy GIF. opts: { onProgress(0–1), cancelled() → bool, yieldEvery (ms; w przeglądarce oddaje sterowanie,
  żeby dało się anulować), maxFrames (do szacowania: tylko co k-ta klatka) }.
  Zwraca { bytes, W, H, frames }.
*/
export async function makeGif(project, renderFrame, opts = {}) {
  const plan = exportPlan(project);
  const { L, W, H } = plan;
  let idx = Array.from({ length: plan.frames }, (_, i) => i);
  let delays = plan.delays;
  if (opts.maxFrames && idx.length > opts.maxFrames) { // szacowanie: równomierna próbka klatek
    const k = idx.length / opts.maxFrames;
    idx = Array.from({ length: opts.maxFrames }, (_, i) => Math.floor(i * k));
    delays = idx.map(() => 5);
  }
  const at = i => frameState(project, i / plan.frames, L);
  const sIdx = idx.length <= SAMPLE_FRAMES ? idx : Array.from({ length: SAMPLE_FRAMES }, (_, i) => idx[Math.floor(i * idx.length / SAMPLE_FRAMES)]);
  const samples = [];
  for (const i of sIdx) samples.push(new Uint8ClampedArray(await renderFrame(at(i))));
  const sopts = {
    W, H, colors: project.out.colors, dither: project.out.dither, transparent: hasTransparency(project),
    matte: hexToRgb(project.matte.color), delays, loops: project.out.loops
  };
  // makeStream – np. kodowanie w Web Workerze, gdy klatki rysuje strona (przeglądarka bez OffscreenCanvas)
  const stream = opts.makeStream ? await opts.makeStream(sopts, samples) : new GifStream(sopts, samples);
  let last = Date.now();
  for (let n = 0; n < idx.length; n++) {
    if (opts.cancelled && opts.cancelled()) throw new Error('cancelled');
    await stream.addFrame(new Uint8ClampedArray(await renderFrame(at(idx[n]))));
    if (opts.onProgress) opts.onProgress((n + 1) / idx.length);
    if (opts.yieldEvery && Date.now() - last > opts.yieldEvery) { await new Promise(r => setTimeout(r, 0)); last = Date.now(); }
  }
  return { bytes: await stream.finish(), W, H, frames: idx.length };
}
