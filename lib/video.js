/*
  OwnGIF – lib/video.js: zapis MP4 i WebM (dużo lżejsze niż GIF – do Instagrama, TikToka i komunikatorów).
  WebCodecs (VideoEncoder) + mp4-muxer / webm-muxer. Gdy przeglądarka nie ma WebCodecs: MP4 jest niedostępne,
  a WebM nagrywamy przez MediaRecorder (w czasie rzeczywistym).
  Wideo nie ma przezroczystości – przezroczyste tło zastępujemy kolorem „pod krawędziami” (matte).
*/
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from '../vendor/mp4-muxer/mp4-muxer.js';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from '../vendor/webm-muxer/webm-muxer.js';
import { layout, frameState, loopDuration } from './engine.js';

export const hasWebCodecs = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
export const hasRecorder = () => typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;

const CODECS = {
  mp4: [['avc', 'avc1.640028'], ['avc', 'avc1.4d0028'], ['avc', 'avc1.42001f'], ['avc', 'avc1.42e01f']],
  webm: [['V_VP9', 'vp09.00.10.08'], ['V_VP8', 'vp8']]
};
/** Pierwszy kodek, który przeglądarka obsługuje dla tych wymiarów. */
export async function pickCodec(kind, W, H, fps) {
  if (!hasWebCodecs()) return null;
  for (const [mux, codec] of CODECS[kind]) {
    const cfg = { codec, width: W, height: H, framerate: fps, bitrate: videoBitrate(W, H, fps) };
    if (kind === 'mp4') cfg.avc = { format: 'avc' };
    try { const r = await VideoEncoder.isConfigSupported(cfg); if (r.supported) return { mux, cfg }; } catch (e) { /* następny */ }
  }
  return null;
}
export const supports = async kind => (kind === 'webm' && hasRecorder()) || !!(await pickCodec(kind, 640, 640, 30));

/** Przepływność: ok. 0,12 bita na piksel klatki, 0,4–8 Mb/s. */
export const videoBitrate = (W, H, fps) => Math.round(Math.min(8e6, Math.max(4e5, W * H * fps * 0.12)));
/** Wymiary parzyste (wymaga tego H.264). */
export const evenSize = (W, H) => ({ W: Math.max(2, W - (W % 2)), H: Math.max(2, H - (H % 2)) });
/** Ile razy powtórzyć pętlę w filmie: podana liczba powtórzeń albo tyle, żeby film trwał ok. 6 s (maks. 30 s). */
export function videoRepeats(project) {
  const d = loopDuration(project);
  if (project.out.loops > 0) return Math.max(1, Math.min(project.out.loops, Math.floor(30 / d) || 1));
  return Math.max(1, Math.min(Math.ceil(6 / d), Math.floor(30 / d) || 1));
}

/**
  Koduje film. render(ctx, state) rysuje klatkę na canvasie W × H (lib/render.js).
  opts: { onProgress, cancelled, matte (kolor tła zamiast przezroczystości) }.
  Zwraca Blob (video/mp4 albo video/webm).
*/
export async function encodeVideo(kind, project, render, opts = {}) {
  const L0 = layout(project);
  const { W, H } = evenSize(L0.W, L0.H);
  const L = Object.assign({}, L0, { W, H });
  const fps = Math.max(10, Math.min(60, project.out.fps));
  const dur = loopDuration(project), loopFrames = Math.max(1, Math.round(dur * fps));
  const total = loopFrames * videoRepeats(project);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  layer.width = W; layer.height = H;
  const lctx = layer.getContext('2d');
  const draw = i => {
    render(lctx, frameState(project, (i % loopFrames) / loopFrames, L));
    ctx.fillStyle = opts.matte || '#000000';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(layer, 0, 0);
  };
  const pick = await pickCodec(kind, W, H, fps);
  if (!pick) {
    if (kind === 'webm' && hasRecorder()) return recordWebm(canvas, draw, total, fps, opts);
    throw new Error(kind === 'mp4' ? 'MP4 (H.264) is not supported in this browser' : 'WebM is not supported in this browser');
  }
  const target = kind === 'mp4' ? new Mp4Target() : new WebmTarget();
  const muxer = kind === 'mp4'
    ? new Mp4Muxer({ target, video: { codec: pick.mux, width: W, height: H, frameRate: fps }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' })
    : new WebmMuxer({ target, video: { codec: pick.mux, width: W, height: H, frameRate: fps }, firstTimestampBehavior: 'offset' });
  let failure = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failure = e; } });
  enc.configure(pick.cfg);
  const step = 1e6 / fps;
  try {
    for (let i = 0; i < total; i++) {
      if (failure) throw failure;
      if (opts.cancelled && opts.cancelled()) throw new Error('cancelled');
      draw(i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * step), duration: Math.round(step) });
      enc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      if (opts.onProgress) opts.onProgress((i + 1) / total);
      // oddajemy sterowanie (interfejs nie zamarza) i nie zapychamy kolejki kodera
      while (enc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 4));
      if (i % 4 === 3) await new Promise(r => setTimeout(r, 0));
    }
    await enc.flush();
    if (failure) throw failure;
  } finally {
    if (enc.state !== 'closed') enc.close();
  }
  muxer.finalize();
  return new Blob([target.buffer], { type: kind === 'mp4' ? 'video/mp4' : 'video/webm' });
}

/** WebM bez WebCodecs: nagrywanie canvasu przez MediaRecorder w czasie rzeczywistym. */
async function recordWebm(canvas, draw, total, fps, opts) {
  const stream = canvas.captureStream(fps);
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('WebM is not supported in this browser');
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: videoBitrate(canvas.width, canvas.height, fps) });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  draw(0);
  rec.start();
  const t0 = performance.now();
  for (let i = 0; i < total; i++) {
    if (opts.cancelled && opts.cancelled()) { rec.stop(); await stopped; throw new Error('cancelled'); }
    draw(i);
    if (opts.onProgress) opts.onProgress((i + 1) / total);
    const wait = t0 + (i + 1) * 1000 / fps - performance.now();
    await new Promise(r => setTimeout(r, Math.max(0, wait)));
  }
  rec.stop();
  await stopped;
  stream.getTracks().forEach(tr => tr.stop());
  return new Blob(chunks, { type: 'video/webm' });
}
