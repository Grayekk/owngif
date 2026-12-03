/*
  OwnGIF – lib/project.js: projekty – zapis do pliku .owngif.json (ustawienia + obrazki jako data URL),
  wczytanie z kontrolą poprawności oraz ostatni projekt w IndexedDB (żeby nie stracić pracy po odświeżeniu).
  Wszystko lokalnie – projekt nie jest nigdzie wysyłany.
*/
import { defaultProject, EFFECTS, sanitizeParams, ASPECTS, TEXT_ANIMS, FONTS, clamp } from './engine.js';
import { PROFILES } from './profiles.js';

export const PROJECT_APP = 'OwnGIF';
export const PROJECT_VERSION = 1;

const num = (v, lo, hi, def) => (Number.isFinite(+v) && v !== '' && v != null ? clamp(+v, lo, hi) : def);
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const color = (v, def) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : def);
const str = (v, max) => String(v == null ? '' : v).slice(0, max);

/** Projekt z dowolnego obiektu (np. z pliku) → poprawny projekt: domyślne wartości, zakresy, znane efekty. */
export function normalizeProject(raw) {
  const d = defaultProject(), r = raw && typeof raw === 'object' ? raw : {};
  const P = defaultProject();
  const crop = c => (c && typeof c === 'object' && [c.x, c.y, c.w, c.h].every(v => Number.isFinite(+v))
    ? (() => { const w = clamp(+c.w, 0.01, 1), h = clamp(+c.h, 0.01, 1); return { x: clamp(+c.x, 0, 1 - w), y: clamp(+c.y, 0, 1 - h), w, h }; })() : null);
  P.images = Array.isArray(r.images) ? r.images.filter(i => i && +i.w > 0 && +i.h > 0).slice(0, 50).map((i, k) => ({
    id: str(i.id || 'img' + k, 40), name: str(i.name || 'obrazek.png', 200), w: Math.round(+i.w), h: Math.round(+i.h), crop: crop(i.crop)
  })) : [];
  const s = r.slides || {};
  P.slides = { per: num(s.per, 0.2, 10, d.slides.per), transition: oneOf(s.transition, ['cut', 'fade', 'slide'], d.slides.transition), trans: num(s.trans, 0.05, 3, d.slides.trans) };
  P.effects = Array.isArray(r.effects) ? r.effects.filter(e => e && EFFECTS[e.type]).slice(0, 20).map((e, k) => ({
    id: str(e.id || 'e' + k, 40), type: e.type, on: e.on !== false, p: sanitizeParams(e.type, e.p)
  })) : [];
  const t = r.text || {};
  P.text = {
    top: str(t.top, 120), bottom: str(t.bottom, 120), free: str(t.free, 200),
    fx: num(t.fx, 0, 100, d.text.fx), fy: num(t.fy, 0, 100, d.text.fy), font: oneOf(t.font, Object.keys(FONTS), d.text.font),
    size: num(t.size, 4, 60, d.text.size), color: color(t.color, d.text.color), stroke: color(t.stroke, d.text.stroke),
    strokeW: num(t.strokeW, 0, 40, d.text.strokeW), upper: t.upper == null ? d.text.upper : !!t.upper, anim: oneOf(t.anim, TEXT_ANIMS, d.text.anim)
  };
  const f = r.frame || {};
  P.frame = {
    aspect: oneOf(f.aspect, Object.keys(ASPECTS), d.frame.aspect), fit: oneOf(f.fit, ['contain', 'cover'], d.frame.fit),
    circle: !!f.circle, pad: num(f.pad, 0, 40, d.frame.pad), autoFit: f.autoFit == null ? d.frame.autoFit : !!f.autoFit
  };
  const b = r.bg || {};
  P.bg = { type: oneOf(b.type, ['transparent', 'color', 'blur'], d.bg.type), color: color(b.color, d.bg.color) };
  const m = r.matte || {};
  P.matte = { preset: oneOf(m.preset, ['dark', 'light', 'twitch', 'custom'], d.matte.preset), color: color(m.color, d.matte.color) };
  const o = r.out || {};
  P.out = {
    size: Math.round(num(o.size, 16, 1920, d.out.size)), fps: Math.round(num(o.fps, 10, 50, d.out.fps)), dur: Math.round(num(o.dur, 0.5, 10, d.out.dur) * 10) / 10,
    loops: Math.round(num(o.loops, 0, 100, d.out.loops)), colors: Math.round(num(o.colors, 2, 256, d.out.colors)), dither: !!o.dither,
    format: oneOf(o.format, ['gif', 'mp4', 'webm', 'png'], d.out.format)
  };
  P.profile = oneOf(r.profile, Object.keys(PROFILES), 'custom');
  return P;
}

/** Plik projektu: { app, version, project, images: [{ id, data (data URL) }] }. */
export function serializeProject(P, imageData) {
  return JSON.stringify({ app: PROJECT_APP, version: PROJECT_VERSION, saved: new Date().toISOString(), project: P, images: imageData });
}

/** Odczyt pliku projektu. Zwraca { P, images: [data URL w kolejności P.images] } albo rzuca błąd z kodem. */
export function parseProject(text) {
  let o;
  try { o = JSON.parse(text); } catch (e) { throw Object.assign(new Error('not-json'), { code: 'not-json' }); }
  if (!o || o.app !== PROJECT_APP || !o.project) throw Object.assign(new Error('not-owngif'), { code: 'not-owngif' });
  if (+o.version > PROJECT_VERSION) throw Object.assign(new Error('too-new'), { code: 'too-new' });
  const P = normalizeProject(o.project);
  const byId = new Map((Array.isArray(o.images) ? o.images : []).map(i => [String(i && i.id), i && i.data]));
  const images = P.images.map(i => byId.get(i.id));
  if (images.some(d => typeof d !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(d))) throw Object.assign(new Error('no-images'), { code: 'no-images' });
  return { P, images };
}

// ------------------------------------------------------------ IndexedDB: ostatni projekt
const DB = 'owngif', STORE = 'kv';
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function idbSet(key, value) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => { d.close(); resolve(); };
    tx.onerror = () => { d.close(); reject(tx.error); };
  });
}
export async function idbGet(key) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readonly'), r = tx.objectStore(STORE).get(key);
    r.onsuccess = () => { d.close(); resolve(r.result); };
    r.onerror = () => { d.close(); reject(r.error); };
  });
}
export async function idbDel(key) {
  const d = await db();
  return new Promise(resolve => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => { d.close(); resolve(); };
    tx.onerror = () => { d.close(); resolve(); };
  });
}
