// Pomocnicze funkcje testów: własne grafiki testowe (bez cudzych obrazków) i odczyt struktury pliku GIF.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultProject, makeEffect } from '../lib/engine.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(ROOT, 'test', 'output');

export function save(name, bytes) {
  mkdirSync(dirname(join(OUT, name)), { recursive: true });
  writeFileSync(join(OUT, name), bytes);
  return join(OUT, name);
}

/** Buźka: żółte koło z miękką (półprzezroczystą) krawędzią, oczy i uśmiech – na przezroczystym tle. */
export function smiley(S = 96) {
  const d = new Uint8ClampedArray(S * S * 4), c = (S - 1) / 2, R = S * 0.46;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4, r = Math.hypot(x - c, y - c);
    const a = Math.max(0, Math.min(1, R - r + 0.5)); // wygładzona krawędź
    if (a <= 0) continue;
    let col = [255, 204, 40];
    const ex = Math.abs(Math.abs(x - c) - S * 0.15), ey = y - (c - S * 0.1);
    if (ex * ex / (S * S * 0.003) + ey * ey / (S * S * 0.006) < 1) col = [40, 20, 30];
    const sr = Math.hypot(x - c, y - (c + S * 0.02));
    if (y > c + S * 0.08 && Math.abs(sr - S * 0.24) < S * 0.035) col = [200, 40, 100];
    if (r > R - S * 0.04) col = [120, 70, 10];
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = Math.round(a * 255);
  }
  return { data: d, width: S, height: S };
}

/** Kolorowa gwiazdka na pełnym (nieprzezroczystym) tle z gradientem – „zdjęcie”. */
export function photo(W = 120, H = 90) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, a = Math.atan2(y - H / 2, x - W / 2), r = Math.hypot(x - W / 2, y - H / 2);
    const star = r < (H * 0.22) * (1 + 0.6 * Math.max(0, Math.cos(a * 5)));
    d[o] = star ? 255 : 40 + x; d[o + 1] = star ? 80 : 60 + y; d[o + 2] = star ? 160 : 140; d[o + 3] = 255;
  }
  return { data: d, width: W, height: H };
}

/** Projekt z jednym obrazkiem i podanymi efektami (typ albo [typ, parametry]). */
export function project(src, effects, patch) {
  const p = defaultProject();
  p.images = [{ id: 'a', name: 'buzka.png', w: src.width, h: src.height, crop: null }];
  p.effects = (effects || []).map((e, i) => Array.isArray(e) ? makeEffect(e[0], e[1], 100 + i) : makeEffect(e, null, 100 + i));
  if (patch) for (const [k, v] of Object.entries(patch)) Object.assign(p[k], v);
  return p;
}

/** Struktura pliku GIF: nagłówek, wymiary, liczba klatek, pętla (NETSCAPE2.0), opóźnienia, paleta. */
export function parseGif(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let p = 0;
  const u8 = () => b[p++], u16 = () => { const v = b[p] | (b[p + 1] << 8); p += 2; return v; };
  const header = String.fromCharCode(...b.slice(0, 6)); p = 6;
  const width = u16(), height = u16(), flags = u8(); p += 2;
  const gct = flags & 0x80 ? 2 << (flags & 7) : 0;
  p += gct * 3;
  const out = { header, width, height, globalColors: gct, frames: 0, loop: null, delays: [], disposal: [], transparent: [], frameDims: [], trailer: false };
  const skipSub = () => { let n; while ((n = u8())) p += n; };
  while (p < b.length) {
    const t = u8();
    if (t === 0x3b) { out.trailer = true; break; }
    if (t === 0x21) {
      const label = u8();
      if (label === 0xf9) {
        u8(); const f = u8(); out.delays.push(u16()); u8(); u8();
        out.disposal.push((f >> 2) & 7); out.transparent.push(!!(f & 1));
      } else if (label === 0xff) {
        const n = u8(); const id = String.fromCharCode(...b.slice(p, p + n)); p += n;
        if (id === 'NETSCAPE2.0') { u8(); u8(); out.loop = u16(); u8(); } else skipSub();
      } else skipSub();
    } else if (t === 0x2c) {
      p += 4; const w = u16(), h = u16(), f = u8();
      if (f & 0x80) p += (2 << (f & 7)) * 3;
      u8(); skipSub();
      out.frames++; out.frameDims.push([w, h]);
    } else throw new Error('Nieznany blok GIF 0x' + t.toString(16) + ' @' + (p - 1));
  }
  return out;
}

export { makeEffect };

// ------------------------------------------------------------------ pliki testowe PNG i JPEG z EXIF
import { deflateSync, crc32 } from 'node:zlib';

/** RGBA → plik PNG (do testów w przeglądarce). */
export function encodePng({ data, width, height }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  const chunk = (type, body) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb) >>> 0);
    return Buffer.concat([len, tb, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Dokleja do JPEG-a segment EXIF (APP1) z orientacją (np. 6 = obróć o 90° w prawo, jak w zdjęciach z telefonu). */
export function withExifOrientation(jpeg, orientation) {
  const tiff = Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const len = Buffer.alloc(2); len.writeUInt16BE(body.length + 2);
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, body, jpeg.subarray(2)]);
}
