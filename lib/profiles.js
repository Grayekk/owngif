/*
  OwnGIF – lib/profiles.js: gotowe profile (Discord, Twitch, awatar, wiadomość, Story) i „Dopasuj do limitu”.

  Wymagania platform (sprawdzone 2026-12-03 w oficjalnych źródłach):
  - Discord – emotki (także animowane): plik do 256 KiB, zalecane 128 × 128 px
    (docs.discord.com/developers/resources/emoji, support.discord.com – „Custom Emojis”).
  - Twitch – emotki animowane: GIF, kwadrat, maks. 60 klatek, plik do 1 MB; przy ręcznym wgrywaniu trzy rozmiary
    112, 56 i 28 px. Animacja nie może migać częściej niż 3 razy na sekundę (Twitch – zasady emotek).
    Dla każdego pliku paczki przyjmujemy bezpieczny limit 512 KB (część źródeł podaje go dla ręcznego wgrywania).
  Limity Twitcha liczymy dziesiętnie (1 MB = 1 000 000 B, 512 KB = 512 000 B), żeby nie przekroczyć żadnej interpretacji.
*/
import { frameCount, loopDuration } from './engine.js';

export const PROFILES = {
  discord: {
    name: ['Emotka Discord', 'Discord emote'], desc: ['128 × 128 · do 256 KB', '128 × 128 · up to 256 KB'],
    set: { out: { size: 128, fps: 20, dur: 2, format: 'gif' }, frame: { aspect: '1:1' }, matte: { preset: 'dark', color: '#313338' } },
    limit: 256 * 1024, limitLabel: '256 KB'
  },
  twitch: {
    name: ['Emotka Twitch', 'Twitch emote'], desc: ['112 × 112 · ≤ 60 klatek · < 1 MB', '112 × 112 · ≤ 60 frames · < 1 MB'],
    set: { out: { size: 112, fps: 20, dur: 2, format: 'gif' }, frame: { aspect: '1:1' }, matte: { preset: 'twitch', color: '#18181b' } },
    limit: 1000 * 1000, limitLabel: '1 MB', maxFrames: 60, maxFlash: 3,
    pack: { sizes: [112, 56, 28], limit: 512 * 1000, limitLabel: '512 KB' }
  },
  avatar: {
    name: ['Awatar', 'Avatar'], desc: ['512 × 512 · kwadrat albo koło', '512 × 512 · square or circle'],
    set: { out: { size: 512, fps: 25, dur: 2, format: 'gif' }, frame: { aspect: '1:1' } }
  },
  message: {
    name: ['GIF do wiadomości', 'GIF for chats'], desc: ['480 px · do komunikatorów', '480 px · for messengers'],
    set: { out: { size: 480, fps: 20, dur: 3, format: 'gif' }, frame: { aspect: 'auto' } },
    limit: 8 * 1024 * 1024, limitLabel: '8 MB'
  },
  story: {
    name: ['Story / TikTok', 'Story / TikTok'], desc: ['MP4 9:16 · 720 × 1280', 'MP4 9:16 · 720 × 1280'],
    set: { out: { size: 1280, fps: 30, dur: 3, format: 'mp4' }, frame: { aspect: '9:16', fit: 'contain' }, bg: { type: 'blur' } }
  },
  custom: { name: ['Własne', 'Custom'], desc: ['Twoje ustawienia', 'Your settings'], set: {} }
};
export const PROFILE_IDS = Object.keys(PROFILES);

/** Ustawia profil w projekcie (zwraca nowy obiekt; reszta ustawień bez zmian). */
export function applyProfile(P, id) {
  const pr = PROFILES[id];
  if (!pr) return P;
  const out = JSON.parse(JSON.stringify(P));
  for (const [k, v] of Object.entries(pr.set)) out[k] = Object.assign({}, out[k], v);
  out.profile = id;
  return enforceFrames(out, pr.maxFrames).P;
}

/** Limit klatek (Twitch: 60): najpierw zmniejsza FPS (do 10), potem długość. Zwraca { P, changes }. */
export function enforceFrames(P, maxFrames) {
  const changes = [];
  if (!maxFrames || frameCount(P) <= maxFrames) return { P, changes };
  const out = JSON.parse(JSON.stringify(P));
  const dur = loopDuration(out);
  const fps = Math.max(10, Math.floor(maxFrames / dur));
  if (fps !== out.out.fps) { changes.push({ key: 'fps', from: out.out.fps, to: fps }); out.out.fps = fps; }
  if (frameCount(out) > maxFrames) {
    const nd = Math.floor(maxFrames / out.out.fps * 10) / 10;
    changes.push({ key: 'dur', from: dur, to: nd });
    setDuration(out, nd);
  }
  return { P: out, changes };
}

/** Długość pętli: zwykle out.dur, w pokazie slajdów – czas na slajd. */
export function setDuration(P, d) {
  if (P.images.length > 1) P.slides.per = Math.max(0.2, Math.round(d / P.images.length * 100) / 100);
  else P.out.dur = d;
}

export const FIT_FLOORS = { colors: 32, fps: 10, dur: 1, size: 32 };

/**
  „Dopasuj do limitu”: kolejno wyłącza dithering i zmniejsza liczbę kolorów, FPS, długość i rozmiar –
  na każdym etapie wyszukiwaniem binarnym największą wartość, przy której plik się mieści; kończy, gdy się zmieści.
  measure(P) → Promise<liczba bajtów>. Zwraca { P, bytes, ok, changes: [{ key, from, to }], measured }.
*/
export async function fitToLimit(P, limit, measure, opts = {}) {
  const floors = Object.assign({}, FIT_FLOORS, opts.floors);
  let cur = JSON.parse(JSON.stringify(P));
  const changes = [];
  const ef = enforceFrames(cur, opts.maxFrames);
  cur = ef.P; changes.push(...ef.changes);
  const cache = new Map();
  let measured = 0;
  const size = async p => {
    const key = JSON.stringify([p.out, p.slides]);
    if (!cache.has(key)) { measured++; if (opts.onStep) opts.onStep(p, measured); cache.set(key, await measure(p)); }
    return cache.get(key);
  };
  let bytes = await size(cur);
  if (bytes <= limit) return { P: cur, bytes, ok: true, changes, measured };

  if (cur.out.dither) {
    changes.push({ key: 'dither', from: true, to: false });
    cur.out.dither = false;
    bytes = await size(cur);
    if (bytes <= limit) return { P: cur, bytes, ok: true, changes, measured };
  }
  const stages = [
    ['colors', p => p.out.colors, (p, v) => { p.out.colors = v; }, 1],
    ['fps', p => p.out.fps, (p, v) => { p.out.fps = v; }, 1],
    ['dur', p => loopDuration(p), (p, v) => setDuration(p, v), 0.1],
    ['size', p => p.out.size, (p, v) => { p.out.size = v; }, 1]
  ];
  for (const [key, get, set, step] of stages) {
    const from = get(cur), lo = floors[key];
    if (from <= lo) continue;
    const at = v => { const p = JSON.parse(JSON.stringify(cur)); set(p, v); return p; };
    // najmniejsza wartość etapu – jeśli nawet ona nie wystarcza, zostaje i przechodzimy dalej
    const pLo = at(lo), bLo = await size(pLo);
    if (bLo > limit) { cur = pLo; bytes = bLo; changes.push({ key, from, to: lo }); continue; }
    // wyszukiwanie binarne największej wartości, która się mieści (na siatce co „step”)
    let a = 0, b = Math.round((from - lo) / step), best = { v: lo, bytes: bLo };
    while (a < b) {
      const mid = Math.ceil((a + b) / 2), v = Math.round((lo + mid * step) * 10) / 10;
      const bm = await size(at(v));
      if (bm <= limit) { a = mid; best = { v, bytes: bm }; } else b = mid - 1;
    }
    cur = at(best.v);
    bytes = best.bytes;
    changes.push({ key, from, to: best.v });
    return { P: cur, bytes, ok: true, changes, measured };
  }
  return { P: cur, bytes, ok: bytes <= limit, changes, measured };
}

/** Ostrzeżenia profilu: limit wagi, liczba klatek, miganie. */
export function profileWarnings(P, bytes, flashRate) {
  const pr = PROFILES[P.profile] || PROFILES.custom, w = [];
  if (pr.limit && bytes != null && bytes > pr.limit) w.push({ key: 'overLimit', limit: pr.limitLabel });
  if (pr.maxFrames && frameCount(P) > pr.maxFrames) w.push({ key: 'tooManyFrames', n: frameCount(P), max: pr.maxFrames });
  if (pr.maxFlash && flashRate > pr.maxFlash) w.push({ key: 'flashing', rate: Math.round(flashRate * 10) / 10, max: pr.maxFlash });
  return w;
}
