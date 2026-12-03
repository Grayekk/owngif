// Test kodowania w Node: GIF z własnej grafiki dla kilku efektów (lib/raster.js → lib/pipeline.js → gifenc).
// Wyniki do obejrzenia: test/output/*.gif
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGif } from '../lib/pipeline.js';
import { rasterize } from '../lib/raster.js';
import { matteFrame, repeatField, GifStream, buildPalette } from '../lib/gif.js';
import { smiley, photo, project, parseGif, save } from './helpers.js';

const SMILEY = smiley(96), PHOTO = photo(120, 90);
const render = src => { const cache = {}; return st => rasterize(st, [src], cache); };

for (const [file, effects] of [
  ['buzka-podskok.gif', ['bounce']],
  ['buzka-obrot.gif', ['rotate']],
  ['buzka-drzenie.gif', ['shake']],
  ['buzka-obrot-podskok.gif', ['bounce', ['rotate', { mode: 'pendulum', s: 60 }]]]
]) {
  test('GIF ' + file + ': nagłówek GIF89a, wymiary, liczba klatek, zapętlenie', async () => {
    const p = project(SMILEY, effects);
    const r = await makeGif(p, render(SMILEY));
    save(file, r.bytes);
    const g = parseGif(r.bytes);
    assert.equal(g.header, 'GIF89a');
    assert.equal(g.width, 128); assert.equal(g.height, 128);
    assert.equal(g.frames, 40, '2 s × 20 kl./s');
    assert.equal(g.loop, 0, 'NETSCAPE2.0: bez końca');
    assert.ok(g.trailer, 'kończy się bajtem 0x3B');
    assert.ok(g.delays.every(d => d === 5), 'po 5 setnych sekundy');
    assert.ok(g.transparent.every(Boolean), 'przezroczyste tło');
    assert.ok(g.disposal.every(d => d === 2), 'przezroczysty GIF: każda klatka czyści tło');
    assert.ok(r.bytes.length < 256 * 1024, 'emotka mieści się w limicie Discorda');
  });
}

test('powtórzenia: 0 = bez końca, 1 = raz (bez pętli), N = N razy', async () => {
  assert.equal(repeatField(0), 0);
  assert.equal(repeatField(1), -1);
  assert.equal(repeatField(3), 2);
  const p = project(SMILEY, ['rotate'], { out: { loops: 3, fps: 10, dur: 1, size: 48 } });
  const g = parseGif((await makeGif(p, render(SMILEY))).bytes);
  assert.equal(g.loop, 2, 'pole NETSCAPE: 2 powtórzenia po pierwszym odtworzeniu');
  assert.equal(g.frames, 10);
  const p1 = project(SMILEY, ['rotate'], { out: { loops: 1, fps: 10, dur: 1, size: 48 } });
  assert.equal(parseGif((await makeGif(p1, render(SMILEY))).bytes).loop, null, 'bez bloku NETSCAPE');
});

test('nieprzezroczysty GIF (zdjęcie na rozmytym tle): wspólna paleta, niezmienione piksele jako przezroczyste, rozmiar 4:3', async () => {
  const p = project(PHOTO, ['shake'], { frame: { aspect: 'auto' }, bg: { type: 'blur' }, out: { size: 160 } });
  const r = await makeGif(p, render(PHOTO));
  save('zdjecie-drzenie.gif', r.bytes);
  const g = parseGif(r.bytes);
  assert.equal(g.width, 160); assert.equal(g.height, 120);
  assert.ok(g.disposal.every(d => d === 1), 'klatki nakładane na poprzednie');
  assert.equal(g.transparent[0], false, 'pierwsza klatka pełna');
  assert.ok(g.transparent.slice(1).every(Boolean), 'kolejne: tylko zmienione piksele');
});

test('mniej kolorów = mniejszy plik (głębia kodu LZW dopasowana do palety)', async () => {
  const sizes = [];
  for (const colors of [256, 32, 8]) {
    const p = project(PHOTO, ['rotate'], { frame: { aspect: 'auto' }, bg: { type: 'color', color: '#202020' }, out: { colors, size: 120 } });
    const r = await makeGif(p, render(PHOTO));
    const g = parseGif(r.bytes);
    assert.ok(g.globalColors <= Math.max(4, colors * 2), 'paleta ≤ ' + colors);
    sizes.push(r.bytes.length);
  }
  assert.ok(sizes[0] > sizes[1] && sizes[1] > sizes[2], sizes.join(' > '));
});

test('dithering: działa i daje inny wynik niż bez niego', async () => {
  const base = project(PHOTO, ['rotate'], { frame: { aspect: 'auto' }, out: { colors: 16, size: 96, fps: 10, dur: 1 } });
  const a = await makeGif(base, render(PHOTO));
  const b = await makeGif(Object.assign({}, base, { out: Object.assign({}, base.out, { dither: true }) }), render(PHOTO));
  save('zdjecie-dithering.gif', b.bytes);
  assert.equal(parseGif(b.bytes).frames, 10);
  assert.notEqual(Buffer.compare(Buffer.from(a.bytes), Buffer.from(b.bytes)), 0);
});

test('matte: półprzezroczyste krawędzie mieszamy z kolorem tła, resztę robimy przezroczystą', () => {
  const d = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 200, 255, 255, 255, 100, 255, 255, 255, 0]);
  matteFrame(d, [49, 51, 56], true);
  assert.deepEqual(Array.from(d.slice(0, 4)), [255, 255, 255, 255], 'pełny piksel bez zmian');
  assert.equal(d[7], 255, 'alfa 200 → nieprzezroczysty');
  assert.ok(d[4] < 255 && d[4] > 200, 'zmieszany z ciemnym tłem: ' + d[4]);
  assert.deepEqual(Array.from(d.slice(8, 16)), [0, 0, 0, 0, 0, 0, 0, 0], 'alfa < 50% → przezroczysty');
  const o = new Uint8ClampedArray([255, 0, 0, 0]);
  matteFrame(o, [0, 0, 255], false);
  assert.deepEqual(Array.from(o), [0, 0, 255, 255], 'bez przezroczystości wszystko kładziemy na matte');
});

test('paleta: nie przekracza limitu kolorów, a jednolity obrazek daje 1 kolor', () => {
  const pal = buildPalette([PHOTO.data.slice()], 12);
  assert.ok(pal.length <= 12 && pal.length > 4);
  const flat = new Uint8ClampedArray(64 * 4).fill(255);
  assert.equal(buildPalette([flat], 64).length, 1);
  const s = new GifStream({ W: 8, H: 8, colors: 2, delays: [5], transparent: true, matte: [0, 0, 0] }, [flat.slice()]);
  s.addFrame(flat.slice());
  const g = parseGif(s.finish());
  assert.equal(g.frames, 1);
  assert.ok(g.globalColors <= 4);
});

test('każdy efekt daje poprawny GIF (do obejrzenia w test/output/efekty/)', async () => {
  const { EFFECT_IDS } = await import('../lib/engine.js');
  for (const id of EFFECT_IDS) {
    const p = project(SMILEY, [[id, { s: 70 }]], { out: { size: 96, fps: 20, dur: 2 } });
    const r = await makeGif(p, render(SMILEY));
    save('efekty/' + id + '.gif', r.bytes);
    const g = parseGif(r.bytes);
    assert.ok(g.header === 'GIF89a' && g.frames === 40 && g.width === 96, id);
  }
});

test('Dopasuj do limitu na prawdziwym kodowaniu: ciężka emotka zmieści się w 256 KiB (Discord)', async () => {
  const { fitToLimit, PROFILES } = await import('../lib/profiles.js');
  // „zdjęcie” z tęczą, drżeniem i ditheringiem przy 50 kl./s – na pewno ponad limit
  const p = project(PHOTO, ['rainbow', ['shake', { s: 60 }]], { frame: { aspect: '1:1', fit: 'cover' }, bg: { type: 'blur' }, out: { size: 128, fps: 50, dur: 3, dither: true } });
  const measure = async q => (await makeGif(q, render(PHOTO))).bytes.length;
  const before = await measure(p);
  assert.ok(before > PROFILES.discord.limit, 'przed: ' + before);
  const r = await fitToLimit(p, PROFILES.discord.limit, measure);
  assert.ok(r.ok && r.bytes <= PROFILES.discord.limit, 'po: ' + r.bytes);
  const g = await makeGif(r.P, render(PHOTO));
  save('dopasowana-256k.gif', g.bytes);
  const info = parseGif(g.bytes);
  assert.ok(g.bytes.length <= 256 * 1024 && info.header === 'GIF89a' && info.width === 128);
  assert.ok(r.changes.length >= 1, r.changes.map(c => c.key + ': ' + c.from + '→' + c.to).join(', '));
});
