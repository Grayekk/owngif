// Testy silnika animacji (lib/engine.js): krzywe ruchu, seed, macierze, efekty, bezszwowość pętli, układ kadru.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../lib/engine.js';
import { rasterize } from '../lib/raster.js';
import { smiley, project } from './helpers.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const matClose = (A, B, eps = 1e-6) => A.every((v, i) => close(v, B[i], eps));

test('krzywe ruchu: zaczynają w 0 i kończą w 1 (warunek bezszwowej pętli)', () => {
  for (const [name, f] of Object.entries(E.EASE)) {
    assert.ok(close(f(0), 0, 1e-9), name + '(0)');
    assert.ok(close(f(1), 1, 1e-9), name + '(1)');
  }
  assert.ok(E.EASE.smooth(0.5) > 0.49 && E.EASE.smooth(0.5) < 0.51);
  assert.ok(Math.max(...Array.from({ length: 100 }, (_, i) => E.EASE.elastic(i / 100))) > 1, 'sprężysta przeskakuje ponad 1');
  assert.ok(E.EASE.bounce(0.5) > 0 && E.EASE.bounce(0.99) <= 1);
});

test('seed: ta sama liczba dla tych samych argumentów, inna dla innego seeda', () => {
  assert.equal(E.hash01(42, 7), E.hash01(42, 7));
  assert.notEqual(E.hash01(42, 7), E.hash01(43, 7));
  const vals = Array.from({ length: 2000 }, (_, i) => E.hash01(9, i));
  assert.ok(Math.min(...vals) >= 0 && Math.max(...vals) < 1);
  const mean = vals.reduce((a, b) => a + b) / vals.length;
  assert.ok(mean > 0.45 && mean < 0.55, 'rozkład w miarę równomierny: ' + mean);
  const r1 = E.rng(5), r2 = E.rng(5);
  assert.deepEqual([r1(), r1(), r1()], [r2(), r2(), r2()]);
});

test('szum drżenia jest okresowy: noise(t = 1) = noise(t = 0) i mieści się w [-1, 1]', () => {
  for (const k of [3, 8, 24]) for (const seed of [1, 77, 123456]) {
    assert.equal(E.noise(seed, 0, k), E.noise(seed, 1, k));
    assert.equal(E.noise(seed, 0.25, k), E.noise(seed, 1.25, k));
    for (let i = 0; i < 50; i++) { const v = E.noise(seed, i / 50, k, i % 2); assert.ok(v >= -1 && v <= 1); }
  }
  assert.notEqual(E.noise(1, 0.3, 8), E.noise(2, 0.3, 8), 'inny seed – inne drżenie');
});

test('macierze: składanie, odwracanie i punkty', () => {
  const m = E.mul(E.translate(10, 5), E.mul(E.rotate(Math.PI / 2), E.scale(2)));
  assert.deepEqual(E.apply(m, 1, 0).map(v => Math.round(v * 1e9) / 1e9), [10, 7]);
  const inv = E.invert(m);
  assert.ok(matClose(E.mul(m, inv), E.I));
  assert.equal(E.invert([0, 0, 0, 0, 1, 1]), null);
});

test('efekty: każdy ma nazwę PL/EN, słowo do nazwy pliku i domyślne parametry w zakresach', () => {
  for (const id of E.EFFECT_IDS) {
    const d = E.EFFECTS[id];
    assert.ok(d.name[0] && d.name[1], id);
    assert.match(d.word[0], /^[a-z0-9-]+$/, id);
    assert.ok(E.GROUPS[d.group], id + ' grupa');
    const p = E.effectDefaults(id, 5);
    for (const [k, pd] of Object.entries(d.params)) {
      if (pd.type === 'range') assert.ok(p[k] >= pd.min && p[k] <= pd.max, id + '.' + k);
      if (pd.type === 'select') assert.ok(pd.opts.includes(p[k]), id + '.' + k);
    }
  }
});

test('sanitizeParams: wartości spoza zakresu i nieznane opcje wracają do poprawnych', () => {
  const p = E.sanitizeParams('rotate', { s: 500, n: 2.6, dir: 'zygzak', mode: 'pendulum', ease: 'smooth' });
  assert.equal(p.s, 100);
  assert.equal(p.n, 3);
  assert.equal(p.dir, 'cw');
  assert.equal(p.mode, 'pendulum');
  assert.equal(E.sanitizeParams('shake', { seed: -1 }).seed, 4294967295);
});

const box = { w: 100, h: 80 }, frame = { W: 128, H: 128 };

test('bezszwowość: stan każdego efektu w t = 1 jest taki sam jak w t = 0 (wszystkie krzywe i liczby cykli)', () => {
  for (const id of E.EFFECT_IDS) {
    const d = E.EFFECTS[id];
    const eases = d.params.ease ? d.params.ease.opts : [undefined];
    for (const ease of eases) for (const n of [1, 2, 3]) {
      const e = E.makeEffect(id, Object.assign({ n }, ease ? { ease } : {}), 7);
      const a = E.effectsState([e], 0, box, frame), b = E.effectsState([e], 1, box, frame);
      if (!d.noFit) assert.ok(matClose(a.m, b.m, 1e-6), `${id} ${ease} n=${n}: macierz`);
      assert.ok(close(a.alpha, b.alpha, 1e-9), id + ' alfa');
      assert.ok(close(a.bright, b.bright, 1e-9) && close(a.sat, b.sat, 1e-9), id + ' kolor');
      assert.ok(close(a.hue % 360, b.hue % 360, 1e-6), id + ' odcień');
    }
  }
});

test('bezszwowość na pikselach: klatka dla t = 0 jest identyczna z klatką „po ostatniej” (t = 1) dla każdego efektu', () => {
  const src = smiley(48);
  for (const id of E.EFFECT_IDS) {
    const p = project(src, [[id, { s: 80, n: 2 }]], { out: { size: 64 } });
    const L = E.layout(p);
    const a = rasterize(E.frameState(p, 0, L), [src]), b = rasterize(E.frameState(p, 1, L), [src]);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
    assert.ok(diff <= 1, id + ': różnica ' + diff);
  }
});

test('efekty naprawdę ruszają obrazkiem (klatka w połowie pętli różni się od pierwszej)', () => {
  for (const id of E.EFFECT_IDS) {
    const e = E.makeEffect(id, { s: 80, n: 1 }, 3);
    const ts = [0.13, 0.25, 0.37, 0.5, 0.63];
    const moved = ts.some(t => {
      const a = E.effectsState([e], 0, box, frame), b = E.effectsState([e], t, box, frame);
      return !matClose(a.m, b.m, 1e-3) || !close(a.alpha, b.alpha, 1e-3) || !close(a.hue, b.hue, 1e-3) || !close(a.bright, b.bright, 1e-3) || (a.tint && b.tint && !close(a.tint[3], b.tint[3], 1e-3));
    });
    assert.ok(moved, id);
  }
});

test('obrót: pełny obrót w lewo i w prawo, n cykli = n × 360°', () => {
  const cw = E.makeEffect('rotate', { dir: 'cw', n: 2 }, 1), ccw = E.makeEffect('rotate', { dir: 'ccw', n: 1 }, 1);
  const ang = st => Math.atan2(st.m[1], st.m[0]);
  assert.ok(close(ang(E.effectsState([cw], 0.125, box, frame)), Math.PI / 2, 1e-9), '2 cykle: 1/8 pętli = 90°');
  assert.ok(close(ang(E.effectsState([ccw], 0.25, box, frame)), -Math.PI / 2, 1e-9), 'w lewo: -90°');
});

test('drżenie: powtarzalne dla seeda, różne dla innego seeda', () => {
  const a = E.makeEffect('shake', {}, 1); a.p.seed = 11;
  const b = E.makeEffect('shake', {}, 1); b.p.seed = 11;
  const c = E.makeEffect('shake', {}, 1); c.p.seed = 12;
  const st = e => E.effectsState([e], 0.37, box, frame).m;
  assert.deepEqual(st(a), st(b));
  assert.notDeepEqual(st(a), st(c));
});

test('podskok: w najwyższym punkcie obrazek jest nad ziemią, przy lądowaniu – spłaszczony', () => {
  const e = E.makeEffect('bounce', { n: 1, s: 100, squash: 100 }, 1);
  const top = E.effectsState([e], 0.5, box, frame).m, land = E.effectsState([e], 0, box, frame).m;
  assert.ok(top[5] < -30, 'w górze: przesunięcie w górę ' + top[5]);
  assert.ok(land[0] > 1.1 && land[3] < 0.9, 'przy ziemi: szerszy i niższy');
});

test('kolejność warstw: górny efekt działa na wszystko pod nim', () => {
  const rot = E.makeEffect('rotate', { n: 1 }, 1), bounce = E.makeEffect('bounce', { n: 1, s: 100, squash: 0 }, 1);
  const t = 0.25;
  // podskok na górze: obrót wokół środka obrazka, potem przesunięcie – środek obrazka idzie tylko w górę
  const a = E.effectsState([bounce, rot], t, box, frame).m;
  assert.ok(close(a[4], 0, 1e-9));
  // obrót na górze: przesunięcie z podskoku też się obraca – środek przesuwa się w bok
  const b = E.effectsState([rot, bounce], t, box, frame).m;
  assert.ok(Math.abs(b[4]) > 10);
});

test('wyłączona warstwa nic nie zmienia', () => {
  const e = E.makeEffect('rotate', {}, 1); e.on = false;
  assert.ok(matClose(E.effectsState([e], 0.3, box, frame).m, E.I));
});

test('rozmiar wyjścia: dłuższy bok i proporcje kadru', () => {
  const p = E.defaultProject();
  p.images = [{ id: 'a', name: 'a.png', w: 400, h: 200, crop: null }];
  p.out.size = 480;
  p.frame.aspect = 'auto';
  assert.deepEqual(E.outputSize(p), { W: 480, H: 240 });
  p.frame.aspect = '9:16';
  assert.deepEqual(E.outputSize(p), { W: 270, H: 480 });
  p.frame.aspect = '1:1';
  assert.deepEqual(E.outputSize(p, 112), { W: 112, H: 112 });
});

test('domyślny wycinek: największy prostokąt o zadanych proporcjach, na środku', () => {
  assert.deepEqual(E.defaultCrop(400, 200, 1), { x: 0.25, y: 0, w: 0.5, h: 1 });
  const c = E.defaultCrop(200, 400, 16 / 9);
  assert.ok(close(c.w, 1) && close(c.h, (0.5) / (16 / 9)) && close(c.y, (1 - c.h) / 2));
});

test('„zmieść ruch w kadrze”: obrót kwadratu zmniejsza go o ok. 1/√2, a cały ruch zostaje w kadrze', () => {
  const p = E.defaultProject();
  p.images = [{ id: 'a', name: 'a.png', w: 100, h: 100, crop: null }];
  p.frame.pad = 0;
  p.effects = [E.makeEffect('rotate', { n: 1 }, 1)];
  const s = E.motionFitScale(p, 128, 128);
  assert.ok(s > 0.69 && s < 0.72, 'skala ' + s);
  p.frame.autoFit = false;
  assert.equal(E.motionFitScale(p, 128, 128), 1);
  p.frame.autoFit = true;
  p.effects = [E.makeEffect('bounce', { s: 100 }, 1)];
  const L = E.layout(p);
  for (let i = 0; i < 60; i++) {
    const st = E.frameState(p, i / 60, L), l = st.layers[0];
    for (const [x, y] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) {
      const q = E.apply(l.m, x * l.w / 2, y * l.h / 2);
      assert.ok(q[0] >= -0.6 && q[0] <= 128.6 && q[1] >= -0.6 && q[1] <= 128.6, 'klatka ' + i);
    }
  }
});

test('czasy klatek GIF: sumują się do długości pętli bez dryfu', () => {
  for (const [fps, dur] of [[30, 2], [24, 1.5], [50, 1], [10, 3.3]]) {
    const n = Math.round(fps * dur), d = E.frameDelays(n, fps);
    assert.equal(d.length, n);
    assert.ok(Math.abs(d.reduce((a, b) => a + b) - Math.round(n * 100 / fps)) <= 0, `${fps} kl./s`);
    assert.ok(d.every(x => x >= 2));
  }
});

test('napisy: górny i dolny jak w memach, wielkie litery z polskimi znakami, dowolne położenie', () => {
  const p = E.defaultProject();
  p.images = [{ id: 'a', name: 'a.png', w: 100, h: 100, crop: null }];
  assert.equal(E.hasText(p), false);
  p.text.top = 'zażółć gęślą jaźń'; p.text.bottom = 'dół'; p.text.free = 'tu'; p.text.fx = 25; p.text.fy = 75;
  const L = E.layout(p), items = E.textItems(p, 0.3, L);
  assert.equal(items.length, 3);
  assert.equal(items[0].str, 'ZAŻÓŁĆ GĘŚLĄ JAŹŃ');
  assert.equal(items[0].anchor, 'top'); assert.ok(items[0].y < 10);
  assert.equal(items[1].anchor, 'bottom'); assert.ok(items[1].y > 118);
  assert.deepEqual([items[2].x, items[2].y], [32, 96]);
  assert.ok(items[0].lw > 0 && items[0].family === 'OwnGIF Anton');
  p.text.upper = false;
  assert.equal(E.textItems(p, 0, L)[1].str, 'dół');
});

test('animacja napisu „pojawianie się” jest bezszwowa, „jak obrazek” używa efektów obrazka', () => {
  const p = E.defaultProject();
  p.images = [{ id: 'a', name: 'a.png', w: 100, h: 100, crop: null }];
  p.text.top = 'HEJ';
  p.text.anim = 'appear';
  const L = E.layout(p);
  assert.equal(E.textItems(p, 0, L)[0].alpha, 0);
  assert.equal(E.textItems(p, 1, L)[0].alpha, 0);
  assert.equal(E.textItems(p, 0.5, L)[0].alpha, 1);
  p.text.anim = 'same';
  p.effects = [E.makeEffect('rotate', { n: 1 }, 1)];
  const m = E.textItems(p, 0.25, L)[0].m;
  assert.ok(Math.abs(Math.atan2(m[1], m[0]) - Math.PI / 2) < 1e-9, 'napis obraca się razem z obrazkiem');
  for (const anim of E.TEXT_ANIMS) {
    p.text.anim = anim;
    const a = E.textItems(p, 0, L)[0], b = E.textItems(p, 1, L)[0];
    assert.ok(a.m.every((v, i) => Math.abs(v - b.m[i]) < 1e-6) && Math.abs(a.alpha - b.alpha) < 1e-9, anim);
  }
});

test('kadr: wypełnienie (cover) przycina do proporcji, margines zmniejsza obrazek, maska koła trafia do klatki', () => {
  const p = E.defaultProject();
  p.images = [{ id: 'a', name: 'a.png', w: 400, h: 200, crop: null }];
  p.frame.pad = 0; p.frame.fit = 'cover';
  let L = E.layout(p);
  assert.deepEqual(L.boxes[0].crop, { x: 100, y: 0, w: 200, h: 200 });
  assert.equal(Math.round(L.boxes[0].w), 128);
  p.frame.fit = 'contain'; p.frame.pad = 10;
  L = E.layout(p);
  assert.equal(Math.round(L.boxes[0].w), Math.round(128 * 0.8));
  p.frame.circle = true;
  assert.equal(E.frameState(p, 0, L).circle, true);
  p.images[0].crop = { x: 0.5, y: 0, w: 0.5, h: 1 };
  assert.deepEqual(E.cropPx(p.images[0], p), { x: 200, y: 0, w: 200, h: 200 });
});

test('tło rozmyte i kolorowe: klatka bez przezroczystych pikseli', () => {
  const src = smiley(40);
  for (const bg of [{ type: 'blur' }, { type: 'color', color: '#336699' }]) {
    const p = project(src, ['rotate'], { bg, out: { size: 48 } });
    const f = rasterize(E.frameState(p, 0.2, E.layout(p)), [src]);
    let minA = 255;
    for (let i = 3; i < f.length; i += 4) minA = Math.min(minA, f[i]);
    assert.equal(minA, 255, bg.type);
  }
});
