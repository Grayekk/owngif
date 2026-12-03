// Profile, „Dopasuj do limitu” (z atrapą pomiaru) i nazwy plików.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, applyProfile, enforceFrames, fitToLimit, profileWarnings, FIT_FLOORS } from '../lib/profiles.js';
import { defaultProject, frameCount } from '../lib/engine.js';
import { slugify, outName, fixName, formatBytes, baseName } from '../lib/names.js';
import { makeEffect } from './helpers.js';

const base = () => { const p = defaultProject(); p.images = [{ id: 'a', name: 'kot.png', w: 300, h: 200, crop: null }]; return p; };

test('profil Discord: 128 × 128, ciemne tło pod krawędziami, limit 256 KiB', () => {
  const p = applyProfile(Object.assign(base(), { profile: 'custom' }), 'discord');
  assert.equal(p.out.size, 128); assert.equal(p.frame.aspect, '1:1');
  assert.equal(p.matte.color, '#313338'); assert.equal(p.profile, 'discord');
  assert.equal(PROFILES.discord.limit, 262144);
});

test('profil Twitch: 112 px, maks. 60 klatek, paczka 112/56/28 po < 512 KB', () => {
  const p0 = base(); p0.out.dur = 5; p0.out.fps = 30;
  const p = applyProfile(p0, 'twitch');
  assert.equal(p.out.size, 112);
  assert.ok(frameCount(p) <= 60, 'klatek: ' + frameCount(p));
  assert.deepEqual(PROFILES.twitch.pack.sizes, [112, 56, 28]);
  assert.ok(PROFILES.twitch.pack.limit <= 512 * 1024 && PROFILES.twitch.limit <= 1024 * 1024);
});

test('limit klatek: najpierw FPS (do 10), potem długość', () => {
  const p = base(); p.out.dur = 10; p.out.fps = 30;
  const r = enforceFrames(p, 60);
  assert.equal(r.P.out.fps, 10);
  assert.equal(r.P.out.dur, 6);
  assert.deepEqual(r.changes.map(c => c.key), ['fps', 'dur']);
  assert.equal(frameCount(r.P), 60);
});

test('profil Story: MP4 9:16 z rozmytym tłem', () => {
  const p = applyProfile(base(), 'story');
  assert.equal(p.out.format, 'mp4'); assert.equal(p.frame.aspect, '9:16'); assert.equal(p.bg.type, 'blur');
});

// atrapa: rozmiar ~ kolory × FPS × długość × bok²
const fake = p => Promise.resolve(Math.round(p.out.colors * p.out.fps * p.out.dur * p.out.size * p.out.size / 100) * (p.out.dither ? 1.4 : 1));

test('Dopasuj do limitu: kolejność etapów i wyszukiwanie binarne największej mieszczącej się wartości', async () => {
  const p = base(); p.out = Object.assign(p.out, { colors: 256, fps: 20, dur: 2, size: 128, dither: true });
  const start = await fake(p);
  // tylko dithering
  let r = await fitToLimit(p, start / 1.3, fake);
  assert.ok(r.ok); assert.deepEqual(r.changes.map(c => c.key), ['dither']);
  // dithering + kolory: wynik to największa liczba kolorów, która się mieści
  const lim = start / 1.4 / 2;
  r = await fitToLimit(p, lim, fake);
  assert.deepEqual(r.changes.map(c => c.key), ['dither', 'colors']);
  assert.ok(r.bytes <= lim);
  const more = JSON.parse(JSON.stringify(r.P)); more.out.colors++;
  assert.ok(await fake(more) > lim, 'kolorów nie da się zwiększyć: ' + r.P.out.colors);
  assert.ok(r.measured <= 12, 'mało pomiarów: ' + r.measured);
});

test('Dopasuj do limitu: przy bardzo małym limicie schodzi po kolei do FPS, długości i rozmiaru', async () => {
  const p = base(); p.out = Object.assign(p.out, { colors: 256, fps: 30, dur: 4, size: 128, dither: false });
  const lim = FIT_FLOORS.colors * FIT_FLOORS.fps * FIT_FLOORS.dur * 60 * 60 / 100; // mieści się dopiero przy 60 px
  const r = await fitToLimit(p, lim, fake);
  assert.ok(r.ok);
  assert.deepEqual(r.changes.map(c => c.key), ['colors', 'fps', 'dur', 'size']);
  assert.equal(r.P.out.colors, FIT_FLOORS.colors); assert.equal(r.P.out.fps, FIT_FLOORS.fps); assert.equal(r.P.out.dur, FIT_FLOORS.dur);
  assert.equal(r.P.out.size, 60);
  const imp = await fitToLimit(p, 10, fake);
  assert.equal(imp.ok, false, 'niemożliwy limit – uczciwe „nie da się”');
});

test('Dopasuj do limitu: plik już się mieści – bez zmian', async () => {
  const p = base();
  const r = await fitToLimit(p, 1e12, fake);
  assert.ok(r.ok); assert.equal(r.changes.length, 0); assert.equal(r.measured, 1);
});

test('ostrzeżenia profilu: waga, liczba klatek, miganie (Twitch)', () => {
  const p = applyProfile(base(), 'twitch');
  assert.deepEqual(profileWarnings(p, 2e6, 0).map(w => w.key), ['overLimit']);
  p.out.fps = 50;
  assert.deepEqual(profileWarnings(p, 1000, 4).map(w => w.key), ['tooManyFrames', 'flashing']);
  const d = applyProfile(base(), 'discord');
  assert.deepEqual(profileWarnings(d, 1000, 10), [], 'Discord nie ma zasady migania');
});

test('nazwy plików: obrazek + efekt, bez polskich znaków, z poprawnym rozszerzeniem', () => {
  assert.equal(slugify('Mój Żółty Kot (1)'), 'moj-zolty-kot-1');
  assert.equal(baseName('C:\\zdjęcia\\kot.final.PNG'), 'kot.final');
  assert.equal(outName('kot.png', [makeEffect('bounce', null, 1)], 'gif', 'pl'), 'kot-podskok.gif');
  assert.equal(outName('kot.png', [makeEffect('rotate', null, 1)], 'gif', 'en'), 'kot-spin.gif');
  const off = makeEffect('rainbow', null, 1); off.on = false;
  assert.equal(outName('Łódź.jpg', [off, makeEffect('rage', null, 2)], 'mp4', 'pl'), 'lodz-rage.mp4');
  assert.equal(outName('kot.png', [], 'gif', 'pl'), 'kot-owngif.gif');
  assert.equal(outName('', [], 'gif', 'pl'), 'owngif.gif');
  assert.equal(outName('kot.png', [makeEffect('bounce', null, 1)], 'gif', 'pl', 56), 'kot-podskok-56.gif');
  assert.equal(fixName('moja: emotka?.png', 'gif'), 'moja- emotka-.gif');
  assert.equal(fixName('   ', 'webm'), 'owngif.webm');
});

test('waga pliku: KB liczone po 1024 B (jak limit Discorda), przecinek po polsku', () => {
  assert.equal(formatBytes(262144, 'pl'), '256 KB');
  assert.equal(formatBytes(1536, 'pl'), '1,5 KB');
  assert.equal(formatBytes(1536, 'en'), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024, 'en'), '5.0 MB');
  assert.equal(formatBytes(900, 'pl'), '900 B');
});
