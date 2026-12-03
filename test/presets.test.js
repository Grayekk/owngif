// Zestawy efektów, „Losuj” i wykrywanie migania (zasada Twitcha: maks. 3 błyski na sekundę).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, presetEffects, randomEffects } from '../lib/presets.js';
import { EFFECTS, makeEffect, flashRate, sanitizeParams } from '../lib/engine.js';

test('zestawy: wymagane z zadania istnieją, mają nazwy PL/EN i poprawne efekty', () => {
  for (const id of ['emote-bounce', 'spin', 'rage', 'soft-pulse', 'rainbow']) assert.ok(PRESETS.find(p => p.id === id), id);
  for (const p of PRESETS) {
    assert.ok(p.name[0] && p.name[1], p.id);
    const fx = presetEffects(p.id, 1);
    assert.ok(fx.length >= 1);
    for (const e of fx) {
      assert.ok(EFFECTS[e.type], e.type);
      assert.deepEqual(sanitizeParams(e.type, e.p), e.p, p.id + ': parametry w zakresach');
    }
  }
  assert.equal(presetEffects('nie-ma'), null);
});

test('Losuj: 1–3 różne efekty, powtarzalnie dla seeda, z parametrami w zakresach', () => {
  const sigs = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const a = randomEffects(seed), b = randomEffects(seed);
    assert.deepEqual(a.map(e => [e.type, e.p]), b.map(e => [e.type, e.p]), 'ten sam seed');
    assert.ok(a.length >= 1 && a.length <= 3);
    assert.equal(new Set(a.map(e => e.type)).size, a.length, 'bez powtórzeń');
    for (const e of a) assert.deepEqual(sanitizeParams(e.type, e.p), e.p);
    sigs.add(a.map(e => e.type).join('+'));
  }
  assert.ok(sigs.size > 40, 'różnorodne połączenia: ' + sigs.size);
});

test('miganie: mruganie 8× na 2 s to 4 błyski/s (za dużo dla Twitcha), 2× – w porządku', () => {
  assert.equal(flashRate([makeEffect('blink', { n: 8 }, 1)], 2), 4);
  assert.equal(flashRate([makeEffect('blink', { n: 2 }, 1)], 2), 1);
  assert.equal(flashRate([makeEffect('blink', { n: 8, s: 10 }, 1)], 2), 0, 'słabe przygaszanie to nie błysk');
  assert.equal(flashRate([makeEffect('rotate', { n: 8 }, 1)], 1), 0, 'obrót nie miga');
  const off = makeEffect('brightness', { n: 10, s: 90 }, 1); off.on = false;
  assert.equal(flashRate([off], 1), 0, 'wyłączony efekt się nie liczy');
});
