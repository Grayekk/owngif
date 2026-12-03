// Projekty (.owngif.json) i pomocnicze funkcje wideo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProject, serializeProject, parseProject, PROJECT_VERSION } from '../lib/project.js';
import { evenSize, videoRepeats, videoBitrate } from '../lib/video.js';
import { defaultProject, makeEffect } from '../lib/engine.js';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const sample = () => {
  const P = defaultProject();
  P.images = [{ id: 'a', name: 'kot.png', w: 300, h: 200, crop: { x: 0.1, y: 0, w: 0.5, h: 1 } }, { id: 'b', name: 'pies.jpg', w: 200, h: 200, crop: null }];
  P.effects = [makeEffect('rotate', {}, 3), makeEffect('bounce', {}, 4)];
  P.text.top = 'Zażółć gęślą jaźń';
  P.slides = { per: 1.2, transition: 'slide', trans: 0.3 };
  P.out.format = 'mp4';
  return P;
};

test('projekt: zapis i odczyt dają ten sam projekt', () => {
  const P = sample();
  const json = serializeProject(P, [{ id: 'a', data: PNG }, { id: 'b', data: PNG.replace('png', 'jpeg') }]);
  const r = parseProject(json);
  assert.deepEqual(r.P, normalizeProject(P));
  assert.equal(r.P.text.top, 'Zażółć gęślą jaźń');
  assert.equal(r.P.effects.length, 2);
  assert.equal(r.images.length, 2);
  assert.equal(JSON.parse(json).version, PROJECT_VERSION);
});

test('projekt: normalizacja przycina złe wartości i pomija nieznane efekty', () => {
  const P = normalizeProject({
    images: [{ id: 'x', name: 'a.png', w: 10, h: 10, crop: { x: 0.9, y: -1, w: 0.5, h: 2 } }, { id: 'zły', w: 0 }],
    effects: [{ type: 'nieistnieje' }, { type: 'rotate', p: { turns: 999 } }],
    out: { fps: 500, dur: -3, colors: 1000, format: 'exe', size: 'dużo' },
    text: { color: 'red', font: 'comic', anim: 'x' }, frame: { aspect: '7:3' }, bg: { type: 'video' }, profile: 'myspace'
  });
  assert.equal(P.images.length, 1);
  const c = P.images[0].crop;
  assert.ok(c.x + c.w <= 1 && c.y >= 0 && c.h <= 1);
  assert.deepEqual(P.effects.map(e => e.type), ['rotate']);
  assert.equal(P.out.fps, 50); assert.equal(P.out.dur, 0.5); assert.equal(P.out.colors, 256);
  assert.equal(P.out.format, 'gif'); assert.equal(P.out.size, 128);
  assert.equal(P.text.color, '#ffffff'); assert.equal(P.text.font, 'anton');
  assert.equal(P.frame.aspect, '1:1'); assert.equal(P.bg.type, 'transparent'); assert.equal(P.profile, 'custom');
});

test('projekt: błędne pliki dają czytelne kody błędów', () => {
  const code = s => { try { parseProject(s); return 'ok'; } catch (e) { return e.code; } };
  assert.equal(code('to nie json'), 'not-json');
  assert.equal(code('{"app":"Inna","project":{}}'), 'not-owngif');
  assert.equal(code(JSON.stringify({ app: 'OwnGIF', version: PROJECT_VERSION + 1, project: {} })), 'too-new');
  assert.equal(code(serializeProject(sample(), [{ id: 'a', data: PNG }])), 'no-images');
  assert.equal(code(serializeProject(sample(), [{ id: 'a', data: PNG }, { id: 'b', data: 'javascript:alert(1)' }])), 'no-images');
});

test('wideo: parzyste wymiary, powtórzenia pętli i przepływność', () => {
  assert.deepEqual(evenSize(721, 1281), { W: 720, H: 1280 });
  assert.deepEqual(evenSize(1, 3), { W: 2, H: 2 });
  const P = defaultProject();
  P.images = [{ id: 'a', name: 'a.png', w: 10, h: 10, crop: null }];
  P.out.dur = 2; assert.equal(videoRepeats(P), 3);    // ok. 6 s
  P.out.dur = 10; assert.equal(videoRepeats(P), 1);
  P.out.dur = 2; P.out.loops = 5; assert.equal(videoRepeats(P), 5);
  P.out.dur = 10; P.out.loops = 10; assert.equal(videoRepeats(P), 3); // maks. 30 s
  assert.equal(videoBitrate(16, 16, 10), 4e5);
  assert.equal(videoBitrate(1920, 1920, 60), 8e6);
});
