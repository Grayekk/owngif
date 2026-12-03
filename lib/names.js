/*
  OwnGIF – lib/names.js: nazwy pobieranych plików, np. „kot-podskok.gif”.
  Bez polskich znaków i spacji – takie nazwy bezpiecznie przechodzą przez Discorda (nazwa emotki z nazwy pliku),
  komunikatory i systemy plików.
*/
import { EFFECTS } from './engine.js';

const PL_MAP = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z', Ą: 'a', Ć: 'c', Ę: 'e', Ł: 'l', Ń: 'n', Ó: 'o', Ś: 's', Ź: 'z', Ż: 'z' };

/** „Mój Kot (1).PNG” → „moj-kot-1”. */
export function slugify(s, max = 40) {
  let out = String(s || '').replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, c => PL_MAP[c])
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (out.length > max) out = out.slice(0, max).replace(/-+$/, '');
  return out;
}

/** Nazwa pliku bez ścieżki i rozszerzenia. */
export function baseName(name) {
  const b = String(name || '').split(/[\\/]/).pop();
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(0, i) : b;
}

/**
  Nazwa wyniku: obrazek + pierwszy włączony efekt (w języku interfejsu) + rozszerzenie.
  outName('Kot.png', [{type:'bounce'}], 'gif', 'pl') → 'kot-podskok.gif'; suffix np. '112' (paczka Twitch).
*/
export function outName(imageName, effects, ext, lang, suffix) {
  const li = lang === 'en' ? 1 : 0;
  const base = slugify(baseName(imageName)) || 'owngif';
  const fx = (effects || []).find(e => e && e.on !== false && EFFECTS[e.type]);
  const parts = [base];
  if (fx) {
    const w = EFFECTS[fx.type].word[li];
    if (w && !base.endsWith('-' + w) && base !== w) parts.push(w);
  } else if (base !== 'owngif') parts.push('owngif');
  if (suffix) parts.push(String(suffix));
  return parts.join('-') + '.' + String(ext || 'gif').replace(/^\./, '');
}

/** Rozszerzenie podane przez użytkownika jest poprawiane do formatu, a nazwa oczyszczana z niedozwolonych znaków. */
export function fixName(name, ext) {
  let b = baseName(name).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().replace(/^\.+/, '');
  if (!b) b = 'owngif';
  return b + '.' + ext;
}

/** 1536 → „1,5 KB” (pl) / „1.5 KB” (en); kilobajt = 1024 B, tak jak liczą limity Discorda. */
export function formatBytes(n, lang) {
  const u = ['B', 'KB', 'MB'];
  let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  const s = (i === 0 ? String(Math.round(v)) : v.toFixed(v < 10 ? 1 : 0));
  return (lang === 'en' ? s : s.replace('.', ',')) + ' ' + u[i];
}
