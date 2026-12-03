/*
  OwnGIF – lib/color.js: filtry koloru (obrót odcienia, nasycenie, jasność, zabarwienie) liczone na pikselach.
  Nie używamy ctx.filter, bo nie ma go w każdej przeglądarce – dzięki temu podgląd, eksport i testy w Node
  dają ten sam wynik.
*/

/** Kolor #rrggbb → [r, g, b]. */
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(hex || '').trim());
  if (!m) return [0, 0, 0];
  let h = m[1];
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
export const rgbToHex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Macierz 3×4 (wiersze: r, g, b; kolumny: r, g, b, przesunięcie) dla { hue, bright, sat, tint }. */
export function colorMatrix(c) {
  const a = (c.hue || 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  // obrót odcienia jak feColorMatrix type="hueRotate"
  const H = [
    0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.140, 0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072
  ];
  const s = c.sat == null ? 1 : c.sat;
  const Sm = [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s
  ];
  const b = c.bright == null ? 1 : c.bright;
  const M = new Float32Array(12);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
    let v = 0;
    for (let j = 0; j < 3; j++) v += Sm[r * 3 + j] * H[j * 3 + k];
    M[r * 4 + k] = v * b;
  }
  const t = c.tint && c.tint[3] > 0 ? c.tint : null;
  if (t) { // mieszanie z kolorem: out = out · (1 − a) + kolor · a
    const ta = Math.max(0, Math.min(1, t[3]));
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 3; k++) M[r * 4 + k] *= 1 - ta;
      M[r * 4 + 3] = t[r] * ta;
    }
  }
  return M;
}

/** Nakłada filtr na dane RGBA (nieprzemnożone alfą) w miejscu; piksele przezroczyste pomija. */
export function applyColor(data, c) {
  const M = colorMatrix(c);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    data[i] = M[0] * r + M[1] * g + M[2] * b + M[3];
    data[i + 1] = M[4] * r + M[5] * g + M[6] * b + M[7];
    data[i + 2] = M[8] * r + M[9] * g + M[10] * b + M[11];
  }
  return data;
}
