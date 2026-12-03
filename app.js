/*
  OwnGIF – app.js: interfejs kreatora.
  Obrazek: dysk / przeciągnięcie / schowek → canvas roboczy (maks. 1024 px, obrót według EXIF) → podgląd na żywo
  (lib/render.js) → GIF kodowany w Web Workerze (worker.js). Żadnych zapytań sieciowych z plikami użytkownika.
*/
import * as E from './lib/engine.js';
import { Renderer } from './lib/render.js';
import { matteFrame } from './lib/gif.js';
import { hexToRgb } from './lib/color.js';
import { makeGif, hasTransparency, exportPlan } from './lib/pipeline.js';
import { outName, fixName, formatBytes } from './lib/names.js';
import * as Text from './lib/text.js';
import { PRESETS, PRESET_GROUPS, presetEffects, randomEffects } from './lib/presets.js';
import { SAMPLES, drawSample } from './lib/samples.js';
import { PROFILES, PROFILE_IDS, applyProfile, fitToLimit, profileWarnings } from './lib/profiles.js';
import * as Video from './lib/video.js';
import { serializeProject, parseProject, idbSet, idbGet, idbDel } from './lib/project.js';
import { EN, M } from './i18n.js';

// ============================================================ Język
// ?lang=pl|en w adresie, potem zapamiętany wybór, potem język przeglądarki. Zmiana bez przeładowania.
let LANG = (() => {
  try {
    const u = new URLSearchParams(location.search).get('lang');
    if (u === 'pl' || u === 'en') { localStorage.setItem('owngif-lang', u); return u; }
    return localStorage.getItem('owngif-lang') || (/^pl/i.test(navigator.language || '') ? 'pl' : 'en');
  } catch (e) { return 'pl'; }
})();
const L = () => (LANG === 'en' ? 1 : 0);
export function t(key, vars) {
  const m = M[key];
  let s = m ? m[L()] : key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : ''));
  return s;
}
const nameOf = type => E.EFFECTS[type].name[L()];
/** Etykieta parametru: najpierw właściwa dla efektu (p_typ_klucz), potem ogólna (p_klucz). */
const paramLabel = (type, key) => (M['p_' + type + '_' + key] ? t('p_' + type + '_' + key) : t('p_' + key));

// ============================================================ Narzędzia
const $ = id => document.getElementById(id);
const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = id => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';
const isTyping = el => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
const fmtNum = (v, d = 1) => { const s = (+v).toFixed(d).replace(/\.0+$/, ''); return LANG === 'en' ? s : s.replace('.', ','); };
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function notice(html, kind, key) {
  const box = $('notices');
  if (key) { const old = box.querySelector('[data-key="' + key + '"]'); if (old) old.remove(); }
  const p = document.createElement('p');
  p.className = 'note ' + (kind || '');
  if (key) p.dataset.key = key;
  p.innerHTML = '<span>' + html + '</span><button type="button" class="icon-btn" aria-label="OK">' + icon('i-x') + '</button>';
  p.querySelector('button').onclick = () => p.remove();
  box.appendChild(p);
  return p;
}
function clearNotice(key) { const el = $('notices').querySelector('[data-key="' + key + '"]'); if (el) el.remove(); }
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
/** Wypełnienie paska suwaka (WebKit nie ma ::-moz-range-progress). */
function syncRange(el) {
  const p = (el.value - el.min) / ((el.max - el.min) || 1) * 100;
  el.style.setProperty('--p', p + '%');
}
document.addEventListener('input', e => { if (e.target.type === 'range') syncRange(e.target); });

// ============================================================ Stan
export const S = {
  P: E.defaultProject(),
  sources: [],        // canvasy robocze (maks. 1024 px) w kolejności P.images
  L: null,            // layout(P) – przeliczany po każdej zmianie
  frame: 0,           // bieżąca klatka podglądu
  playing: !reduceMotion,
  dirty: true,
  nameEdited: false,
  busy: null          // trwający eksport { id, cancel }
};
const MAX_WORK = 1024;

// ============================================================ Web Worker
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let seq = 0;
const pending = new Map();
worker.onmessage = e => {
  const m = e.data, p = pending.get(m.id);
  if (!p) return;
  if (m.type === 'progress') { if (p.onProgress) p.onProgress(m.p); return; }
  pending.delete(m.id);
  if (m.type === 'error') p.reject(new Error(m.message)); else p.resolve(m);
};
worker.onerror = e => console.error('worker', e.message || e);
function call(msg, transfer, onProgress) {
  const id = ++seq;
  const promise = new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    worker.postMessage(Object.assign({}, msg, { id }), transfer || []);
  });
  return { id, promise };
}
const caps = call({ type: 'caps' }).promise.catch(() => ({ offscreen: false, fonts: false }));
let sourcesSent = Promise.resolve();
function sendSources() {
  sourcesSent = (async () => {
    if (!(await caps).offscreen) return;
    const images = await Promise.all(S.sources.map(c => createImageBitmap(c)));
    worker.postMessage({ type: 'sources', images }, images);
  })().catch(e => console.warn('sources', e));
}

// ============================================================ Wczytywanie obrazków
const OK_TYPES = /^image\/(png|jpeg|webp|svg\+xml)$/;
const OK_EXT = /\.(png|jpe?g|webp|svg)$/i;
const uid = () => Math.random().toString(36).slice(2, 10);

function loadImgEl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = url;
  });
}
/** Plik → canvas roboczy (dłuższy bok ≤ 1024 px). Zdjęcia z telefonu: obrót według EXIF (imageOrientation). */
export async function decodeFile(file) {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
  let src, w, h;
  if (isSvg) {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImgEl(url);
      w = img.naturalWidth || 512; h = img.naturalHeight || 512;
      // SVG rysujemy od razu w dużej rozdzielczości roboczej (jest wektorowy)
      const k = MAX_WORK / Math.max(w, h);
      w = Math.round(w * k); h = Math.round(h * k);
      src = img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  } else {
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { // starsze przeglądarki: <img> też obraca według EXIF (image-orientation: from-image)
      const url = URL.createObjectURL(file);
      try { src = await loadImgEl(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    }
    w = src.naturalWidth || src.width; h = src.naturalHeight || src.height;
  }
  if (!w || !h) throw new Error('decode');
  const ow = w, oh = h;
  const k = Math.min(1, MAX_WORK / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, cw, ch);
  if (src.close) src.close();
  return { canvas: c, scaled: !isSvg && k < 1, ow, oh };
}

export async function addFiles(files, opts = {}) {
  const proj = Array.from(files).find(f => /\.json$/i.test(f.name || '') || f.type === 'application/json');
  if (proj) { await loadProjectFile(proj); return; }
  const list = Array.from(files).filter(f => OK_TYPES.test(f.type) || OK_EXT.test(f.name || ''));
  for (const f of Array.from(files)) if (!list.includes(f)) notice(t('badFile', { name: esc(f.name || '?') }), 'bad');
  if (!list.length) return;
  const added = [];
  for (const f of list) {
    try {
      const d = await decodeFile(f);
      added.push({ meta: { id: uid(), name: f.name || 'obrazek.png', w: d.canvas.width, h: d.canvas.height, crop: null }, canvas: d.canvas });
      if (d.scaled) notice(t('scaled', { w: d.ow, h: d.oh, w2: d.canvas.width, h2: d.canvas.height }), 'info', 'scaled');
    } catch (e) {
      notice(t('badFile', { name: esc(f.name || '?') }), 'bad');
    }
  }
  if (!added.length) return;
  if (!opts.append) { S.P.images = []; S.sources = []; }
  for (const a of added) { S.P.images.push(a.meta); S.sources.push(a.canvas); }
  sourcesChanged();
  if (!opts.append && !S.P.effects.length && opts.defaultEffects !== false) {
    S.P.effects = [E.makeEffect('bounce')];
    renderLayers();
  }
  showEditor();
  changed();
}

function sourcesChanged() {
  sendSources();
  renderImages();
  if (!S.nameEdited) updateName();
}

function showEditor() {
  const has = S.P.images.length > 0;
  document.body.classList.toggle('has-image', has);
  $('start').hidden = has;
  $('stage').hidden = !has;
  $('panel').hidden = !has;
}

// wybór, przeciąganie, schowek
$('pick').onclick = () => $('file').click();
$('file').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
let dragDepth = 0;
const hasFilesDrag = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
window.addEventListener('dragenter', e => { if (!hasFilesDrag(e)) return; e.preventDefault(); dragDepth++; $('drop-overlay').hidden = false; });
window.addEventListener('dragover', e => { if (hasFilesDrag(e)) e.preventDefault(); });
window.addEventListener('dragleave', e => { if (!hasFilesDrag(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop-overlay').hidden = true; });
window.addEventListener('drop', e => {
  if (!hasFilesDrag(e)) return;
  e.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true;
  addFiles(e.dataTransfer.files);
});
document.addEventListener('paste', e => {
  if (isTyping(document.activeElement)) return;
  const files = Array.from((e.clipboardData && e.clipboardData.items) || []).filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
  if (files.length) { e.preventDefault(); addFiles(files).then(() => toast(t('pasted'))); }
});

// ============================================================ Zmiany i podgląd
let changeHooks = [];
export const onChange = fn => changeHooks.push(fn);
const langHooks = [];
export const onLang = fn => langHooks.push(fn);
/** Po każdej zmianie ustawień: nowy układ, przerysowanie, odświeżenie zależnych pól. */
export function changed() {
  S.L = E.layout(S.P);
  const n = E.frameCount(S.P);
  if (S.frame >= n) S.frame = 0;
  S.dirty = true;
  loopDirty = true;
  syncPreviewSize();
  updateSaveInfo();
  if (!S.nameEdited) updateName();
  for (const fn of changeHooks) fn();
}

const pv = $('pv');
const pvCtx = pv.getContext('2d', { willReadFrequently: true });
const renderer = new Renderer((w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; });
renderer.drawTexts = Text.drawTexts;
export { renderer };
let pvScale = 1;
function syncPreviewSize() {
  const { W, H } = S.L;
  pvScale = Math.min(1, 512 / Math.max(W, H));
  const cw = Math.round(W * pvScale), ch = Math.round(H * pvScale);
  if (pv.width !== cw || pv.height !== ch) { pv.width = cw; pv.height = ch; }
  // małe emotki pokazujemy powiększone 2× (wygładzone), duże – dopasowane do miejsca
  const disp = Math.max(W, H) <= 200 ? 2 : 1;
  // szerokość ograniczona też wysokością miejsca (--pvmax) – canvas zawsze zachowuje proporcje
  pv.style.width = `min(${Math.round(W * pvScale * disp)}px, 100%, calc(var(--pvmax) * ${(W / H).toFixed(4)}))`;
  $('pv-size').textContent = W + ' × ' + H;
  const n = E.frameCount(S.P);
  $('scrub').max = String(n - 1);
}

let lastTick = 0, clock = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (!S.P.images.length) return;
  const n = E.frameCount(S.P), fps = S.P.out.fps;
  if (S.playing) {
    clock += Math.min(250, now - (lastTick || now));
    const step = 1000 / fps;
    if (clock >= step) {
      const adv = Math.floor(clock / step);
      clock -= adv * step;
      S.frame = (S.frame + adv) % n;
      S.dirty = true;
    }
  }
  lastTick = now;
  if (S.dirty) { S.dirty = false; drawPreview(); }
}
requestAnimationFrame(tick);

export function drawPreview() {
  if (!S.L) return;
  const n = E.frameCount(S.P);
  const st = E.frameState(S.P, S.frame / n, S.L);
  renderer.render(pvCtx, st, S.sources, pvScale);
  $('scrub').value = String(S.frame);
  syncRange($('scrub'));
  $('fc').textContent = t('frameOf', { i: S.frame + 1, n });
  drawChat();
  if (loopDirty) { loopDirty = false; drawLoopStrip(); }
}

// podgląd „jak w czacie”: z progiem przezroczystości i kolorem matte – tak, jak będzie wyglądał GIF
const chatSrc = document.createElement('canvas');
const chatSrcCtx = chatSrc.getContext('2d');
function drawChat() {
  const more = $('more');
  if (!more.offsetParent) return; // schowane (telefon)
  const img = pvCtx.getImageData(0, 0, pv.width, pv.height);
  matteFrame(img.data, hexToRgb(S.P.matte.color), hasTransparency(S.P));
  chatSrc.width = pv.width; chatSrc.height = pv.height;
  chatSrcCtx.putImageData(img, 0, 0);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  for (const c of $$('canvas[data-chat]')) {
    const size = +c.dataset.chat, W = S.L.W, H = S.L.H, k = size / Math.max(W, H);
    const cw = Math.round(W * k), ch = Math.round(H * k);
    if (c.width !== Math.round(cw * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); c.style.width = cw + 'px'; c.style.height = ch + 'px'; }
    const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    x.imageSmoothingQuality = 'high';
    x.drawImage(chatSrc, 0, 0, c.width, c.height);
  }
}

// przejście pętli: dwie ostatnie i dwie pierwsze klatki obok siebie
let loopDirty = true;
function drawLoopStrip() {
  const box = $('loopstrip');
  const n = E.frameCount(S.P);
  const idx = n >= 4 ? [n - 2, n - 1, 0, 1] : Array.from({ length: n }, (_, i) => i);
  if (box.children.length !== idx.length + 1) {
    box.innerHTML = '';
    idx.forEach((_, k) => {
      if (k === idx.length - 2 && n >= 4) { const s = document.createElement('span'); s.className = 'seam'; s.textContent = '↻'; s.setAttribute('aria-hidden', 'true'); box.appendChild(s); }
      const f = document.createElement('figure');
      f.innerHTML = '<canvas width="56" height="56"></canvas><figcaption></figcaption>';
      box.appendChild(f);
    });
    if (n < 4) box.appendChild(document.createElement('span'));
  }
  const figs = $$('figure', box), tmp = document.createElement('canvas');
  const k = 112 / Math.max(S.L.W, S.L.H);
  tmp.width = Math.max(1, Math.round(S.L.W * k)); tmp.height = Math.max(1, Math.round(S.L.H * k));
  idx.forEach((fi, j) => {
    const st = E.frameState(S.P, fi / n, S.L);
    renderer.render(tmp.getContext('2d'), st, S.sources, k);
    const c = figs[j].querySelector('canvas');
    c.width = tmp.width; c.height = tmp.height;
    c.getContext('2d').drawImage(tmp, 0, 0);
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', t('frameFig', { i: fi + 1 }));
    figs[j].querySelector('figcaption').textContent = String(fi + 1);
  });
}

// sterowanie podglądem
function setPlaying(on) {
  S.playing = on;
  const b = $('play');
  b.innerHTML = icon(on ? 'i-pause' : 'i-play');
  b.setAttribute('aria-label', t(on ? 'pause' : 'play'));
  b.title = t(on ? 'pause' : 'play') + ' (spacja)';
  clock = 0;
}
$('play').onclick = () => setPlaying(!S.playing);
const stepFrame = d => { setPlaying(false); const n = E.frameCount(S.P); S.frame = (S.frame + d + n) % n; S.dirty = true; };
$('fprev').onclick = () => stepFrame(-1);
$('fnext').onclick = () => stepFrame(1);
$('scrub').addEventListener('input', e => { setPlaying(false); S.frame = +e.target.value; S.dirty = true; });
$$('[data-pvbg]').forEach(b => b.addEventListener('click', () => {
  $$('[data-pvbg]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  $('pv-box').classList.toggle('bg-dark', b.dataset.pvbg === 'dark');
  $('pv-box').classList.toggle('bg-light', b.dataset.pvbg === 'light');
}));
$('more-toggle').onclick = () => {
  const on = !document.body.classList.contains('show-more');
  document.body.classList.toggle('show-more', on);
  $('more-toggle').setAttribute('aria-expanded', String(on));
  S.dirty = true; loopDirty = true;
};
document.addEventListener('keydown', e => {
  if (!S.P.images.length || isTyping(document.activeElement) || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A' && tag !== 'SUMMARY') { e.preventDefault(); setPlaying(!S.playing); }
  else if (e.key === ',') stepFrame(-1);
  else if (e.key === '.') stepFrame(1);
});

// ============================================================ Zakładki
function selectTab(name, focus) {
  $$('#ptabs [role=tab]').forEach(tb => {
    const on = tb.dataset.tab === name;
    tb.setAttribute('aria-selected', String(on));
    tb.tabIndex = on ? 0 : -1;
    $(tb.getAttribute('aria-controls')).hidden = !on;
    if (on && focus) tb.focus();
  });
}
export { selectTab };
$('ptabs').addEventListener('click', e => { const tb = e.target.closest('[role=tab]'); if (tb) selectTab(tb.dataset.tab); });
$('ptabs').addEventListener('keydown', e => {
  const tabs = $$('#ptabs [role=tab]').filter(x => !x.hidden), i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  let j = null;
  if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
  else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') j = 0;
  else if (e.key === 'End') j = tabs.length - 1;
  if (j != null) { e.preventDefault(); selectTab(tabs[j].dataset.tab, true); }
});

// ============================================================ Przeciąganie na liście (efekty, obrazki)
/**
  Sortowanie wskaźnikiem (mysz i palec). list – kontener, handleSel – uchwyt, onMove(from, to).
  axis: 'y' (lista pionowa) albo 'x' (miniatury w rzędzie).
*/
export function sortable(list, itemSel, handleSel, onMove, axis = 'y') {
  let drag = null;
  list.addEventListener('pointerdown', e => {
    const h = e.target.closest(handleSel);
    if (!h || !list.contains(h) || e.button > 0) return;
    // przycisk wewnątrz elementu (np. „usuń” na miniaturze) – zwykłe kliknięcie, bez przechwytywania wskaźnika
    const btn = e.target.closest('button');
    if (btn && btn !== h) return;
    const item = h.closest(itemSel);
    drag = { item, from: $$(itemSel, list).indexOf(item), id: e.pointerId, x: e.clientX, y: e.clientY, started: false, target: null };
    h.setPointerCapture(e.pointerId);
  });
  list.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.started = true;
      drag.item.classList.add('dragging');
    }
    e.preventDefault();
    const items = $$(itemSel, list);
    items.forEach(i => i.classList.remove('drop-before', 'drop-after'));
    let best = null;
    for (const it of items) {
      const r = it.getBoundingClientRect();
      const inside = axis === 'y' ? e.clientY >= r.top && e.clientY <= r.bottom : e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - 10 && e.clientY <= r.bottom + 10;
      if (inside) { best = { it, after: axis === 'y' ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2 }; break; }
    }
    drag.target = best;
    if (best && best.it !== drag.item) best.it.classList.add(best.after ? 'drop-after' : 'drop-before');
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    $$(itemSel, list).forEach(i => i.classList.remove('drop-before', 'drop-after', 'dragging'));
    if (!d.started || !d.target || d.target.it === d.item) return;
    const items = $$(itemSel, list);
    let to = items.indexOf(d.target.it) + (d.target.after ? 1 : 0);
    if (to > d.from) to--;
    if (to !== d.from) onMove(d.from, to);
  };
  list.addEventListener('pointerup', end);
  list.addEventListener('pointercancel', end);
}
export function moveItem(arr, from, to) { const [x] = arr.splice(from, 1); arr.splice(to, 0, x); }

// ============================================================ Efekty (warstwy)
const open = new Set();
function buildAddSelect() {
  const sel = $('fx-add'), keep = sel.value;
  sel.innerHTML = '';
  for (const [g, gname] of Object.entries(E.GROUPS)) {
    const og = document.createElement('optgroup');
    og.label = gname[L()];
    for (const id of E.EFFECT_IDS.filter(i => E.EFFECTS[i].group === g)) {
      const o = document.createElement('option');
      o.value = id; o.textContent = nameOf(id);
      og.appendChild(o);
    }
    if (og.children.length) sel.appendChild(og);
  }
  if (keep) sel.value = keep;
}
$('fx-add-go').onclick = () => addEffect($('fx-add').value);
export function addEffect(type, params) {
  const e = E.makeEffect(type, params);
  S.P.effects.push(e);
  open.clear(); open.add(e.id);
  renderLayers();
  changed();
  toast(t('added', { name: nameOf(type) }));
  return e;
}

function paramControl(e, key, d) {
  const id = 'p-' + e.id + '-' + key, v = e.p[key], label = paramLabel(e.type, key);
  if (d.type === 'range') {
    const unit = key === 'n' ? '×' : '%';
    return `<div class="field"><label for="${id}"><span>${esc(label)}</span><output for="${id}">${v}${unit}</output></label>` +
      `<input type="range" id="${id}" data-k="${key}" data-unit="${unit}" min="${d.min}" max="${d.max}" step="${d.step}" value="${v}"></div>`;
  }
  if (d.type === 'select' && key === 'ease') {
    return `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}" data-k="${key}">` +
      d.opts.map(o => `<option value="${o}"${o === v ? ' selected' : ''}>${esc(t('o_' + o))}</option>`).join('') + '</select></div>';
  }
  if (d.type === 'select') {
    return `<fieldset class="seg"><legend>${esc(label)}</legend>` +
      d.opts.map(o => `<label><input type="radio" name="${id}" data-k="${key}" value="${o}"${o === v ? ' checked' : ''}><span>${esc(t('o_' + o))}</span></label>`).join('') + '</fieldset>';
  }
  if (d.type === 'seed') return `<button type="button" class="btn small" data-reseed style="margin-top:10px">${esc(t('p_seed'))}</button>`;
  return '';
}

export function renderLayers() {
  const ul = $('layers');
  ul.dataset.empty = t('emptyLayers');
  ul.innerHTML = '';
  S.P.effects.forEach((e, i) => {
    const def = E.EFFECTS[e.type];
    if (!def) return;
    const li = document.createElement('li');
    li.className = 'layer' + (e.on === false ? ' off' : '') + (open.has(e.id) ? ' open' : '');
    li.dataset.id = e.id;
    const name = nameOf(e.type), bodyId = 'lb-' + e.id;
    li.innerHTML =
      `<div class="lh"><button type="button" class="grip" aria-label="${esc(t('drag'))}: ${esc(name)}" title="${esc(t('drag'))}">${icon('i-grip')}</button>` +
      `<label class="switch" title="${esc(t('on', { name }))}"><input type="checkbox"${e.on === false ? '' : ' checked'} aria-label="${esc(t('on', { name }))}"><i></i></label>` +
      `<button type="button" class="lh-name" aria-expanded="${open.has(e.id)}" aria-controls="${bodyId}">${icon('i-chev')}<span>${esc(name)}</span><span class="gtag">${esc(E.GROUPS[def.group][L()])}</span></button>` +
      `<button type="button" class="icon-btn small" data-mv="-1" aria-label="${esc(t('moveUp'))}: ${esc(name)}"${i === 0 ? ' disabled' : ''}>${icon('i-up')}</button>` +
      `<button type="button" class="icon-btn small" data-mv="1" aria-label="${esc(t('moveDown'))}: ${esc(name)}"${i === S.P.effects.length - 1 ? ' disabled' : ''}>${icon('i-down')}</button>` +
      `<button type="button" class="icon-btn small danger" data-rm aria-label="${esc(t('remove'))}: ${esc(name)}">${icon('i-trash')}</button></div>` +
      `<div class="lb" id="${bodyId}"${open.has(e.id) ? '' : ' hidden'}>` + Object.entries(def.params).map(([k, d]) => paramControl(e, k, d)).join('') + '</div>';
    ul.appendChild(li);
  });
  $$('input[type=range]', ul).forEach(syncRange);
}
const effectOf = el => { const li = el.closest('.layer'); return li && S.P.effects.find(x => x.id === li.dataset.id); };
function moveEffect(from, to, focusSel) {
  if (to < 0 || to >= S.P.effects.length || from === to) return;
  const id = S.P.effects[from].id;
  moveItem(S.P.effects, from, to);
  renderLayers();
  changed();
  toast(t('movedTo', { n: to + 1 }));
  const li = $('layers').querySelector(`[data-id="${id}"]`);
  const f = li && (li.querySelector(focusSel || '.grip:not([disabled])') || li.querySelector('.grip'));
  if (f && !f.disabled) f.focus(); else if (li) li.querySelector('.grip').focus();
}
$('layers').addEventListener('click', ev => {
  const e = effectOf(ev.target);
  if (!e) return;
  const i = S.P.effects.indexOf(e);
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.classList.contains('lh-name')) {
    if (open.has(e.id)) open.delete(e.id); else open.add(e.id);
    const li = b.closest('.layer');
    li.classList.toggle('open', open.has(e.id));
    b.setAttribute('aria-expanded', String(open.has(e.id)));
    li.querySelector('.lb').hidden = !open.has(e.id);
  } else if (b.dataset.mv) moveEffect(i, i + +b.dataset.mv, '[data-mv="' + b.dataset.mv + '"]');
  else if (b.hasAttribute('data-rm')) {
    S.P.effects.splice(i, 1);
    renderLayers(); changed();
    toast(t('removed', { name: nameOf(e.type) }));
    const items = $$('#layers .layer');
    if (items.length) items[Math.min(i, items.length - 1)].querySelector('.lh-name').focus(); else $('fx-add').focus();
  } else if (b.hasAttribute('data-reseed')) {
    e.p.seed = Math.floor(Math.random() * 1e9);
    changed();
  }
});
$('layers').addEventListener('keydown', ev => {
  if (!ev.target.classList.contains('grip')) return;
  const e = effectOf(ev.target), i = S.P.effects.indexOf(e);
  if (ev.key === 'ArrowUp') { ev.preventDefault(); moveEffect(i, i - 1); }
  else if (ev.key === 'ArrowDown') { ev.preventDefault(); moveEffect(i, i + 1); }
});
$('layers').addEventListener('change', ev => {
  const e = effectOf(ev.target);
  if (!e) return;
  if (ev.target.closest('.switch')) {
    e.on = ev.target.checked;
    ev.target.closest('.layer').classList.toggle('off', !e.on);
    changed();
    return;
  }
  const k = ev.target.dataset.k;
  if (k && ev.target.type !== 'range') { e.p[k] = ev.target.value; changed(); }
});
$('layers').addEventListener('input', ev => {
  const e = effectOf(ev.target), k = ev.target.dataset.k;
  if (!e || !k || ev.target.type !== 'range') return;
  e.p[k] = +ev.target.value;
  const o = ev.target.parentElement.querySelector('output');
  if (o) o.textContent = ev.target.value + (ev.target.dataset.unit || '');
  changed();
});
sortable($('layers'), '.layer', '.grip', (from, to) => moveEffect(from, to));

// ============================================================ Zestawy i „Losuj”
function renderPresets() {
  const box = $('presets');
  box.innerHTML = `<div class="pg-row"><button type="button" class="chip-btn accent" id="random" title="${esc(t('randomTip'))}">${icon('i-dice')}<span>${esc(t('random'))}</span></button></div>` +
    PRESET_GROUPS.map(([g, name]) => `<div class="pg" role="group" aria-label="${esc(name[L()])}"><span class="pg-h" aria-hidden="true">${esc(name[L()])}</span><div class="pg-row">` +
      PRESETS.filter(p => p.g === g).map(p => `<button type="button" class="chip-btn" data-preset="${p.id}" aria-pressed="false">${esc(p.name[L()])}</button>`).join('') + '</div></div>').join('');
  markPreset();
}
// zaznaczenie zestawu, który jest teraz ustawiony (znika, gdy zmienisz efekty ręcznie)
let presetSig = null;
const fxSig = () => JSON.stringify(S.P.effects.map(e => [e.type, e.on, e.p]));
function markPreset() {
  const cur = presetSig && presetSig.sig === fxSig() ? presetSig.id : null;
  $$('#presets [data-preset]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.preset === cur)));
}
onChange(markPreset);
export function applyPreset(id) {
  const fx = presetEffects(id);
  if (!fx) return;
  S.P.effects = fx;
  presetSig = { id, sig: fxSig() };
  open.clear();
  renderLayers();
  changed();
  toast(t('presetApplied', { name: PRESETS.find(p => p.id === id).name[L()] }));
}
$('presets').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'random') {
    S.P.effects = randomEffects(Math.floor(Math.random() * 4294967295));
    open.clear();
    renderLayers();
    changed();
    toast(t('randomApplied', { list: S.P.effects.map(x => nameOf(x.type)).join(' + ') }));
  } else applyPreset(b.dataset.preset);
});

// ============================================================ Przykłady w pustym stanie
const exAnim = [];
function renderExamples() {
  const ul = $('ex-list');
  ul.innerHTML = '';
  exAnim.length = 0;
  for (const s of SAMPLES) {
    const preset = PRESETS.find(p => p.id === s.preset);
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" data-sample="${s.id}"><canvas width="144" height="144" aria-hidden="true"></canvas><span>${esc(s.name[L()])}</span></button>`;
    li.querySelector('button').setAttribute('aria-label', t('exLabel', { name: s.name[L()], preset: preset.name[L()] }));
    ul.appendChild(li);
    // podgląd przykładu: ta sama animacja (silnik + renderer), w małym rozmiarze
    const src = document.createElement('canvas');
    src.width = src.height = 160;
    drawSample(src.getContext('2d'), s.id, 160);
    const P = E.defaultProject();
    P.images = [{ id: s.id, name: s.file[L()], w: 160, h: 160, crop: null }];
    P.effects = presetEffects(s.preset, 7);
    P.out.size = 144;
    exAnim.push({ P, L: E.layout(P), src, ctx: li.querySelector('canvas').getContext('2d') });
  }
  drawExamples(0);
}
function drawExamples(now) {
  for (const a of exAnim) {
    const n = E.frameCount(a.P), f = reduceMotion ? 0 : Math.floor(now / 1000 * a.P.out.fps) % n;
    if (a.f === f) continue;
    a.f = f;
    renderer.render(a.ctx, E.frameState(a.P, f / n, a.L), [a.src], 1);
  }
}
(function exLoop(now) {
  if (!S.P.images.length && !reduceMotion) drawExamples(now);
  requestAnimationFrame(exLoop);
})(0);
$('ex-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-sample]');
  if (!b) return;
  const s = SAMPLES.find(x => x.id === b.dataset.sample);
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  drawSample(c.getContext('2d'), s.id, 512);
  S.P.images = [{ id: uid(), name: s.file[L()], w: 512, h: 512, crop: null }];
  S.sources = [c];
  S.P.effects = presetEffects(s.preset);
  open.clear();
  sourcesChanged();
  renderLayers();
  showEditor();
  changed();
  toast(t('presetApplied', { name: PRESETS.find(p => p.id === s.preset).name[L()] }));
});

// ============================================================ Zapis
function updateSaveInfo() {
  const o = S.P.out, plan = exportPlan(S.P);
  if (document.activeElement !== $('o-size')) $('o-size').value = o.size;
  $('o-dims').textContent = t('dims', { w: plan.W, h: plan.H, n: plan.frames });
  $('save-sum').textContent = t('saveSum', { w: plan.W, h: plan.H, n: plan.frames }) + (S.est && S.est.key === estKey() && effFormat() === 'gif' ? ' · ' + formatBytes(S.est.bytes, LANG) : '');
  $('o-fps').value = o.fps; $('o-fps-o').textContent = t('fpsV', { v: o.fps });
  $('o-dur').value = o.dur; $('o-dur-o').textContent = t('sec', { v: fmtNum(E.loopDuration(S.P)) });
  const slides = S.P.images.length > 1;
  $('o-dur-f').hidden = slides;
  $('o-dur-sl').hidden = !slides;
  if (slides) $('o-dur-sl').textContent = t('slidesDur', { n: S.P.images.length, per: fmtNum(S.P.slides.per, 2), sec: fmtNum(E.loopDuration(S.P), 2) });
  $('o-colors').value = o.colors; $('o-colors-o').textContent = String(o.colors);
  $('o-dither').checked = !!o.dither;
  $('o-loops').value = String(o.loops);
  $$('#p-save input[type=range]').forEach(syncRange);
}
function updateName() {
  const img = S.P.images[0];
  const f = effFormat();
  $('o-name').value = outName(img ? img.name : 'owngif', S.P.effects, f === 'png' ? 'zip' : f, LANG);
}
$('o-name').addEventListener('input', () => { S.nameEdited = !!$('o-name').value.trim(); });
$('o-size').addEventListener('change', e => {
  const v = Math.round(+e.target.value);
  S.P.out.size = Math.max(16, Math.min(1920, Number.isFinite(v) && v > 0 ? v : 128));
  changed();
});
// „Jak obrazek”: proporcje obrazka (kadr „auto”) i jego rozmiar (po przycięciu; obrazki robocze mają maks. 1024 px)
$('o-orig').addEventListener('click', () => {
  const img = S.P.images[0];
  if (!img) return;
  S.P.frame.aspect = 'auto';
  const c = E.cropPx(img, S.P);
  S.P.out.size = Math.max(16, Math.min(1920, Math.round(Math.max(c.w, c.h))));
  S.P.profile = 'custom';
  renderProfiles();
  changed();
  toast(t('origSet', { w: S.L.W, h: S.L.H }));
});
$('o-fps').addEventListener('input', e => { S.P.out.fps = +e.target.value; changed(); });
$('o-dur').addEventListener('input', e => { S.P.out.dur = +e.target.value; changed(); });
$('o-colors').addEventListener('input', e => { S.P.out.colors = +e.target.value; changed(); });
$('o-dither').addEventListener('change', e => { S.P.out.dither = e.target.checked; changed(); });
$('o-loops').addEventListener('change', e => { S.P.out.loops = +e.target.value; changed(); });

/** Kopia projektu do Workera (bez pól interfejsu). */
const snapshot = P => JSON.parse(JSON.stringify(P));

/**
  GIF z projektu: w Workerze (rysuje OffscreenCanvas), a bez niego – klatki rysuje strona, koduje Worker.
  Zwraca { bytes, W, H, frames }. opts: { onProgress, maxFrames, token: { cancelled } }.
*/
export async function encodeGif(P, opts = {}) {
  const c = await caps;
  const needFonts = Text.usesText && Text.usesText(P);
  if (c.offscreen && (!needFonts || c.fonts)) {
    await sourcesSent;
    const job = call({ type: 'gif', project: snapshot(P), maxFrames: opts.maxFrames }, [], opts.onProgress);
    if (opts.token) opts.token.cancel = () => worker.postMessage({ type: 'cancel', id: job.id });
    const r = await job.promise;
    return { bytes: r.bytes, W: r.W, H: r.H, frames: r.frames };
  }
  // zapasowa ścieżka: rysowanie na stronie, kodowanie w Workerze
  const can = document.createElement('canvas'), cx = can.getContext('2d', { willReadFrequently: true });
  const r2 = new Renderer((w, h) => { const x = document.createElement('canvas'); x.width = w; x.height = h; return x; });
  r2.drawTexts = Text.drawTexts;
  let encId = 0;
  return makeGif(P, st => {
    if (can.width !== st.W || can.height !== st.H) { can.width = st.W; can.height = st.H; }
    r2.render(cx, st, S.sources, 1);
    return cx.getImageData(0, 0, st.W, st.H).data;
  }, {
    onProgress: opts.onProgress, maxFrames: opts.maxFrames, yieldEvery: 16,
    cancelled: () => opts.token && opts.token.cancelled,
    makeStream: async (sopts, samples) => {
      const j = call({ type: 'enc-start', opts: sopts, samples });
      encId = j.id;
      await j.promise;
      return {
        addFrame: rgba => call({ type: 'enc-frame', encId, rgba }, [rgba.buffer]).promise,
        finish: async () => (await call({ type: 'enc-end', encId }).promise).bytes
      };
    }
  });
}

function setBusy(on, label) {
  $('prog').hidden = !on;
  $('dl').disabled = on;
  if (on) { $('prog-bar').value = 0; $('prog-t').textContent = label || ''; }
  for (const id of ['fit', 'pack', 'copy', 'share', 'proj-save', 'proj-load', 'proj-new']) $(id).disabled = on;
}
export async function runExport(kind, fn) {
  if (S.busy) return;
  const token = { cancelled: false, cancel: null };
  S.busy = token;
  setBusy(true, t('encoding', { p: 0 }));
  $('cancel').onclick = () => { token.cancelled = true; if (token.cancel) token.cancel(); };
  try {
    return await fn(token, p => { $('prog-bar').value = Math.round(p * 100); $('prog-t').textContent = t('encoding', { p: Math.round(p * 100) }); });
  } catch (e) {
    if (token.cancelled || /cancelled/.test(e.message)) toast(t('cancelled'));
    else { console.error(e); notice(esc(t('failed', { msg: e.message })), 'bad', 'export'); }
    return null;
  } finally {
    S.busy = null;
    setBusy(false);
  }
}
export function showResult(blob, name, info) {
  const box = $('result');
  if (box.dataset.url) URL.revokeObjectURL(box.dataset.url);
  const url = URL.createObjectURL(blob);
  box.dataset.url = url;
  const isVideo = /^video\//.test(blob.type);
  box.innerHTML = (isVideo ? `<video src="${url}" autoplay loop muted playsinline></video>` : `<img src="${url}" alt="">`) +
    `<div class="rs"><p><b>${esc(name)}</b></p><p>${info}</p><button type="button" class="btn small" id="res-dl">${icon('i-download')}<span>${esc(t('saveAgain'))}</span></button></div>`;
  $('res-dl').onclick = () => saveBlob(blob, name);
  $('result-wrap').hidden = false;
}
// ============================================================ Tekst
const setVal = (id, v) => { const el = $(id); if (document.activeElement !== el && el.value !== String(v)) el.value = v; if (el.type === 'range') syncRange(el); };
const setSeg = (name, v) => $$('input[name=' + name + ']').forEach(r => { r.checked = r.value === v; });
function bindSeg(name, apply) {
  $$('input[name=' + name + ']').forEach(r => r.addEventListener('change', () => { if (r.checked) { apply(r.value); changed(); } }));
}
function syncText() {
  const T = S.P.text;
  setVal('tx-top', T.top); setVal('tx-bottom', T.bottom); setVal('tx-free', T.free);
  setVal('tx-fx', T.fx); $('tx-fx-o').textContent = T.fx + '%';
  setVal('tx-fy', T.fy); $('tx-fy-o').textContent = T.fy + '%';
  setVal('tx-size', T.size); $('tx-size-o').textContent = T.size + '%';
  setVal('tx-strokew', T.strokeW); $('tx-strokew-o').textContent = T.strokeW + '%';
  setVal('tx-color', T.color); setVal('tx-stroke', T.stroke);
  $('tx-upper').checked = !!T.upper;
  setVal('tx-anim', T.anim);
  setSeg('txfont', T.font);
  $('tx-pos').hidden = !String(T.free || '').trim();
}
for (const [id, key, num] of [['tx-top', 'top'], ['tx-bottom', 'bottom'], ['tx-free', 'free'], ['tx-fx', 'fx', 1], ['tx-fy', 'fy', 1], ['tx-size', 'size', 1], ['tx-strokew', 'strokeW', 1], ['tx-color', 'color'], ['tx-stroke', 'stroke']]) {
  $(id).addEventListener('input', e => { S.P.text[key] = num ? +e.target.value : e.target.value; changed(); });
}
$('tx-upper').addEventListener('change', e => { S.P.text.upper = e.target.checked; changed(); });
$('tx-anim').addEventListener('change', e => { S.P.text.anim = e.target.value; changed(); });
bindSeg('txfont', v => { S.P.text.font = v; });
Text.loadFonts(document.fonts).then(() => { S.dirty = true; loopDirty = true; });

// ============================================================ Kadr, tło, przezroczystość
const MATTES = { dark: '#313338', light: '#ffffff', twitch: '#18181b' };
function syncFrame() {
  const F = S.P.frame, B = S.P.bg, Mt = S.P.matte;
  setSeg('fraspect', F.aspect); setSeg('frfit', F.fit);
  $('fr-circle').checked = !!F.circle;
  setVal('fr-pad', F.pad); $('fr-pad-o').textContent = F.pad + '%';
  $('fr-autofit').checked = !!F.autoFit;
  $('fr-fit-info').textContent = !F.autoFit || !S.L ? '' : S.L.fit < 0.995 ? t('fitInfo', { p: Math.round(S.L.fit * 100) }) : t('fitNone');
  $('crop-reset').hidden = !S.P.images.some(i => i.crop);
  setSeg('bgtype', B.type);
  setVal('bg-color', B.color);
  $('bg-color-row').hidden = B.type !== 'color';
  setSeg('matte', Mt.preset);
  setVal('matte-color', Mt.color);
  $('matte-color-row').hidden = Mt.preset !== 'custom';
  const transp = hasTransparency(S.P);
  $('matte-box').classList.toggle('muted', !transp);
  $('matte-hint').textContent = transp ? (LANG === 'en' ? EN.matteHint : PL_MATTE) : t('matteNA');
}
const PL_MATTE = $('matte-hint').textContent;
bindSeg('fraspect', v => { S.P.frame.aspect = v; });
bindSeg('frfit', v => { S.P.frame.fit = v; });
bindSeg('bgtype', v => { S.P.bg.type = v; });
bindSeg('matte', v => { S.P.matte.preset = v; if (MATTES[v]) S.P.matte.color = MATTES[v]; });
$('fr-circle').addEventListener('change', e => { S.P.frame.circle = e.target.checked; changed(); });
$('fr-autofit').addEventListener('change', e => { S.P.frame.autoFit = e.target.checked; changed(); });
$('fr-pad').addEventListener('input', e => { S.P.frame.pad = +e.target.value; changed(); });
$('bg-color').addEventListener('input', e => { S.P.bg.color = e.target.value; changed(); });
$('matte-color').addEventListener('input', e => { S.P.matte.color = e.target.value; S.P.matte.preset = 'custom'; changed(); });
$('crop-reset').onclick = () => { S.P.images.forEach(i => { i.crop = null; }); changed(); };
onChange(() => { syncText(); syncFrame(); });
onLang(() => { if (S.L) { syncText(); syncFrame(); } });

// okno przycinania
const crop = { i: 0, c: null, lock: null };
function cropLock() {
  const a = E.ASPECTS[S.P.frame.aspect], img = S.P.images[crop.i];
  return S.P.frame.fit === 'cover' && a ? a * img.h / img.w : null; // proporcja w ułamkach: w / h
}
function openCrop(i) {
  crop.i = Math.max(0, Math.min(S.P.images.length - 1, i));
  const img = S.P.images[crop.i], src = S.sources[crop.i];
  const cp = E.cropPx(img, S.P);
  crop.c = { x: cp.x / img.w, y: cp.y / img.h, w: cp.w / img.w, h: cp.h / img.h };
  crop.lock = cropLock();
  const c = $('crop-c');
  c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  $('crop-pick').hidden = S.P.images.length < 2;
  $('crop-which').textContent = t('cropWhich', { i: crop.i + 1, n: S.P.images.length });
  $('crop-box').classList.toggle('round', !!S.P.frame.circle && !!crop.lock && Math.abs(crop.lock * img.w / img.h - 1) < 0.01);
  if (!$('crop-dlg').open) $('crop-dlg').showModal();
  requestAnimationFrame(drawCropBox);
}
function drawCropBox() {
  const c = $('crop-c'), b = $('crop-box'), cw = c.clientWidth, ch = c.clientHeight, q = crop.c;
  b.style.left = q.x * cw + 'px'; b.style.top = q.y * ch + 'px';
  b.style.width = q.w * cw + 'px'; b.style.height = q.h * ch + 'px';
  const img = S.P.images[crop.i];
  b.setAttribute('aria-valuetext', Math.round(q.w * img.w) + ' × ' + Math.round(q.h * img.h) + ' px');
}
/** Poprawia wycinek: minimalny rozmiar, proporcje (gdy zablokowane), mieści się w obrazku. */
function clampCrop(q, anchor) {
  let { x, y, w, h } = q;
  w = Math.max(0.05, Math.min(1, w)); h = Math.max(0.05, Math.min(1, h));
  if (crop.lock) {
    h = w / crop.lock;
    if (h > 1) { h = 1; w = crop.lock; }
    if (w > 1) { w = 1; h = 1 / crop.lock; }
  }
  if (anchor) { if (anchor.includes('w')) x = q.x + q.w - w; if (anchor.includes('n')) y = q.y + q.h - h; }
  x = Math.max(0, Math.min(1 - w, x)); y = Math.max(0, Math.min(1 - h, y));
  return { x, y, w, h };
}
$('crop-open').onclick = () => {
  const n = E.frameCount(S.P);
  openCrop(E.slideAt(S.P, S.frame / n).i);
};
$('crop-prev').onclick = () => openCrop((crop.i - 1 + S.P.images.length) % S.P.images.length);
$('crop-next').onclick = () => openCrop((crop.i + 1) % S.P.images.length);
$('crop-full').onclick = () => {
  const img = S.P.images[crop.i];
  const d = crop.lock ? E.defaultCrop(img.w, img.h, crop.lock * img.w / img.h) : { x: 0, y: 0, w: 1, h: 1 };
  crop.c = d; drawCropBox();
};
$('crop-ok').onclick = () => {
  const img = S.P.images[crop.i], q = crop.c;
  img.crop = q.x < 0.001 && q.y < 0.001 && q.w > 0.999 && q.h > 0.999 ? null : q;
  $('crop-dlg').close();
  changed();
  toast(t('cropped', { w: Math.round(q.w * img.w), h: Math.round(q.h * img.h) }));
};
$$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
(() => {
  const box = $('crop-box');
  let d = null;
  box.addEventListener('pointerdown', e => {
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    const c = $('crop-c');
    d = { id: e.pointerId, h: e.target.dataset.h || null, x: e.clientX, y: e.clientY, q: Object.assign({}, crop.c), cw: c.clientWidth, ch: c.clientHeight };
  });
  box.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = (e.clientX - d.x) / d.cw, dy = (e.clientY - d.y) / d.ch, q = d.q;
    if (!d.h) crop.c = clampCrop({ x: q.x + dx, y: q.y + dy, w: q.w, h: q.h });
    else {
      const w = d.h.includes('e') ? q.w + dx : q.w - dx, h = d.h.includes('s') ? q.h + dy : q.h - dy;
      const nx = d.h.includes('w') ? q.x + q.w - w : q.x, ny = d.h.includes('n') ? q.y + q.h - h : q.y;
      crop.c = clampCrop({ x: Math.max(0, nx), y: Math.max(0, ny), w: Math.min(w, d.h.includes('w') ? q.x + q.w : 1 - q.x), h: Math.min(h, d.h.includes('n') ? q.y + q.h : 1 - q.y) }, d.h);
    }
    drawCropBox();
  });
  const end = e => { if (d && e.pointerId === d.id) d = null; };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener('keydown', e => {
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k) return;
    e.preventDefault();
    const st = 0.01, q = crop.c;
    crop.c = e.shiftKey ? clampCrop({ x: q.x, y: q.y, w: q.w + k[0] * st, h: q.h + (crop.lock ? 0 : k[1] * st) }) : clampCrop({ x: q.x + k[0] * st, y: q.y + k[1] * st, w: q.w, h: q.h });
    drawCropBox();
  });
  window.addEventListener('resize', () => { if ($('crop-dlg').open) drawCropBox(); });
  // „jak w czacie” jest schowane na wąskim ekranie – po zmianie szerokości rysujemy je od nowa (także w pauzie)
  window.addEventListener('resize', () => { S.dirty = true; });
})();

// ============================================================ Profile, waga pliku, „Dopasuj do limitu”, paczka Twitch
function renderProfiles() {
  $('profiles').innerHTML = PROFILE_IDS.map(id => {
    const p = PROFILES[id];
    return `<button type="button" data-profile="${id}" aria-pressed="${S.P.profile === id}"><b>${esc(p.name[L()])}</b><span>${esc(p.desc[L()])}</span></button>`;
  }).join('');
}
$('profiles').addEventListener('click', e => {
  const b = e.target.closest('[data-profile]');
  if (!b) return;
  const images = S.P.images;
  S.P = applyProfile(S.P, b.dataset.profile);
  S.P.images = images;
  $('fit-res').hidden = true;
  renderProfiles();
  changed();
  toast(t('profApplied', { name: PROFILES[b.dataset.profile].name[L()] }));
});

S.est = null; // { bytes, exact, key }
let estTimer = null, estToken = null;
const estKey = () => JSON.stringify([S.P.out, S.P.frame, S.P.bg, S.P.matte, S.P.effects, S.P.text, S.P.slides, S.P.images.map(i => [i.id, i.crop])]);
function scheduleEstimate() {
  clearTimeout(estTimer);
  if (!S.P.images.length || effFormat() !== 'gif') return;
  if (S.est && S.est.key === estKey()) { renderWeight(); return; }
  S.est = null;
  renderWeight();
  estTimer = setTimeout(estimate, 450);
}
async function estimate() {
  if (effFormat() !== 'gif') return;
  if (S.busy) { estTimer = setTimeout(estimate, 800); return; }
  if (S.est && S.est.key === estKey()) return;
  if (estToken && estToken.cancel) estToken.cancel();
  const token = { cancelled: false, cancel: null }, key = estKey();
  estToken = token;
  const plan = exportPlan(S.P);
  // małe animacje kodujemy w całości (dokładna waga), duże – co n-tą klatkę i przeliczamy
  const exact = plan.W * plan.H * plan.frames <= 128 * 128 * 240;
  try {
    const r = await encodeGif(S.P, exact ? { token } : { token, maxFrames: 10 });
    if (estToken !== token || key !== estKey()) return;
    const bytes = exact ? r.bytes.length : Math.round(900 + (r.bytes.length - 900) * plan.frames / r.frames);
    S.est = { bytes, exact, key };
    renderWeight();
  } catch (e) { if (!/cancelled/.test(e.message)) console.warn('estimate', e); }
}
function renderWeight() {
  if (effFormat() !== 'gif') return;
  const pr = PROFILES[S.P.profile] || PROFILES.custom, est = S.est;
  const box = $('weight'), bar = $('weight-bar');
  if (!est) { $('weight-t').textContent = t('weightCalc'); bar.hidden = true; $('weight-h').textContent = ''; box.classList.remove('over'); }
  else {
    const size = formatBytes(est.bytes, LANG);
    $('weight-t').innerHTML = t(est.exact ? 'weightExact' : 'weightEst', { size }) + (pr.limit ? esc(t('weightLimit', { limit: pr.limitLabel })) : '');
    bar.hidden = !pr.limit;
    if (pr.limit) bar.firstElementChild.style.width = Math.min(100, est.bytes / pr.limit * 100) + '%';
    const over = !!pr.limit && est.bytes > pr.limit;
    box.classList.toggle('over', over);
    $('weight-h').textContent = !pr.limit ? t('weightNoLimit') : over ? '' : t('weightOk', { name: pr.name[L()] });
  }
  const warns = profileWarnings(S.P, est ? est.bytes : null, E.flashRate(S.P.effects, E.loopDuration(S.P)));
  $('warns').innerHTML = warns.map(w => `<p class="note ${w.key === 'overLimit' ? 'bad' : ''}"><span>${esc(t(w.key, w))}</span></p>`).join('');
  $('fit').hidden = !pr.limit || !warns.some(w => w.key === 'overLimit' || w.key === 'tooManyFrames');
  $('pack').hidden = !pr.pack;
  if (S.L) updateSaveInfo();
}
onChange(scheduleEstimate);
onLang(() => { renderProfiles(); if (S.P.images.length) renderWeight(); });

const changeText = c => c.key === 'dither' ? t('ch_dither') : t('ch_' + c.key, { from: c.key === 'dur' ? fmtNum(c.from) : c.from, to: c.key === 'dur' ? fmtNum(c.to) : c.to });
/** Pomiar wagi dla „Dopasuj do limitu” – pełne kodowanie w Workerze. */
const measurer = token => async q => {
  if (token.cancelled) throw new Error('cancelled');
  return (await encodeGif(q, { token })).bytes.length;
};
$('fit').onclick = () => runExport('fit', async token => {
  const pr = PROFILES[S.P.profile];
  $('prog-bar').removeAttribute('value');
  const r = await fitToLimit(S.P, pr.limit, measurer(token), {
    maxFrames: pr.maxFrames,
    onStep: (q, n) => { $('prog-t').textContent = t('fitting', { n, colors: q.out.colors, fps: q.out.fps, dur: fmtNum(E.loopDuration(q)), size: q.out.size }); }
  });
  const images = S.P.images;
  S.P = r.P; S.P.images = images;
  const ul = $('fit-res');
  ul.hidden = false;
  if (!r.ok) ul.innerHTML = `<li>${esc(t('fitFail', { size: formatBytes(r.bytes, LANG) }))}</li>`;
  else if (!r.changes.length) ul.innerHTML = `<li>${esc(t('fitNoChange'))}</li>`;
  else ul.innerHTML = `<li style="list-style:none;margin-left:-20px">${esc(t('fitDone', { size: formatBytes(r.bytes, LANG) }))}</li>` + r.changes.map(c => `<li>${esc(changeText(c))}</li>`).join('');
  changed();
  clearTimeout(estTimer);
  if (estToken && estToken.cancel) estToken.cancel();
  S.est = { bytes: r.bytes, exact: true, key: estKey() };
  renderWeight();
  $('prog-bar').value = 0;
  return r;
});

let jszip = null;
/** JSZip (UMD) ładujemy na żądanie jako zwykły skrypt – z vendor/, bez sieci zewnętrznej. */
export function loadJSZip() {
  if (window.JSZip) return Promise.resolve(window.JSZip);
  if (!jszip) jszip = new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = 'vendor/jszip/jszip.min.js';
    sc.onload = () => resolve(window.JSZip);
    sc.onerror = () => reject(new Error('JSZip'));
    document.head.appendChild(sc);
  });
  return jszip;
}
$('pack').onclick = () => runExport('pack', async (token, progress) => {
  const pack = PROFILES.twitch.pack, JSZip = await loadJSZip(), zip = new JSZip();
  const base = fixName($('o-name').value, 'gif').replace(/\.gif$/, '');
  const done = [];
  for (let k = 0; k < pack.sizes.length; k++) {
    const sz = pack.sizes[k];
    $('prog-t').textContent = t('packing', { s: sz });
    let q = JSON.parse(JSON.stringify(S.P));
    q.out.size = sz;
    let r = await encodeGif(q, { token, onProgress: p => progress((k + p) / pack.sizes.length) });
    if (r.bytes.length > pack.limit) { // za duży: dopasuj (bez zmniejszania rozmiaru)
      const f = await fitToLimit(q, pack.limit, measurer(token), { maxFrames: PROFILES.twitch.maxFrames, floors: { size: sz } });
      r = await encodeGif(f.P, { token });
    }
    zip.file(base + '-' + sz + '.gif', r.bytes);
    done.push(sz + ' px: ' + formatBytes(r.bytes.length, LANG));
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const name = base + '-twitch.zip';
  saveBlob(blob, name);
  toast(t('packDone', { list: done.join(', ') }));
  $('result-wrap').hidden = false;
  $('result').innerHTML = `<div class="rs"><p><b>${esc(name)}</b></p><p>${esc(done.join(' · '))}</p></div>`;
  return blob;
});

// ============================================================ Obrazki i pokaz slajdów
const thumbs = new WeakMap();
function thumbOf(canvas) {
  if (!thumbs.has(canvas)) {
    const k = 128 / Math.max(canvas.width, canvas.height), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(canvas.width * k)); c.height = Math.max(1, Math.round(canvas.height * k));
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    thumbs.set(canvas, c.toDataURL('image/png'));
  }
  return thumbs.get(canvas);
}
function renderImages() {
  const ul = $('imgs');
  ul.innerHTML = S.P.images.map((im, i) =>
    `<li tabindex="0" data-i="${i}" aria-label="${esc(t('imgN', { i: i + 1, name: im.name }))}"><img src="${thumbOf(S.sources[i])}" alt=""><b aria-hidden="true">${i + 1}</b>` +
    `<button type="button" data-rm-img="${i}" aria-label="${esc(t('imgRm', { i: i + 1 }))}">${icon('i-x')}</button></li>`).join('') +
    `<li class="add"><button type="button" id="img-add" aria-label="${esc(t('imgAdd'))}" title="${esc(t('imgAdd'))}">${icon('i-plus')}</button></li>`;
  const multi = S.P.images.length > 1;
  $('slides-opts').hidden = !multi;
  if (multi) syncSlides();
}
function syncSlides() {
  const sl = S.P.slides;
  setVal('sl-per', sl.per); $('sl-per-o').textContent = t('sec', { v: fmtNum(sl.per, 2) });
  setVal('sl-tr', sl.trans); $('sl-tr-o').textContent = t('sec', { v: fmtNum(sl.trans, 2) });
  setSeg('sltrans', sl.transition);
  $('sl-tr-f').hidden = sl.transition === 'cut';
}
function moveImage(from, to, focus) {
  moveItem(S.P.images, from, to);
  moveItem(S.sources, from, to);
  sourcesChanged(); renderImages(); changed();
  if (focus) { const li = $('imgs').querySelector(`li[data-i="${to}"]`); if (li) li.focus(); }
}
function removeImage(i) {
  S.P.images.splice(i, 1); S.sources.splice(i, 1);
  sourcesChanged(); renderImages(); showEditor(); changed();
  const lis = $$('#imgs li[data-i]');
  if (lis.length) lis[Math.min(i, lis.length - 1)].focus();
}
const addInput = Object.assign(document.createElement('input'), { type: 'file', multiple: true, hidden: true, accept: $('file').accept });
document.body.appendChild(addInput);
addInput.onchange = e => { addFiles(e.target.files, { append: true }); e.target.value = ''; };
$('imgs').addEventListener('click', e => {
  const rm = e.target.closest('[data-rm-img]');
  if (rm) removeImage(+rm.dataset.rmImg);
  else if (e.target.closest('#img-add')) addInput.click();
});
$('imgs').addEventListener('keydown', e => {
  const li = e.target.closest('li[data-i]');
  if (!li || e.target !== li) return;
  const i = +li.dataset.i, n = S.P.images.length;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && i > 0) { e.preventDefault(); moveImage(i, i - 1, true); }
  else if ((e.key === 'ArrowRight' || e.key === 'ArrowDown') && i < n - 1) { e.preventDefault(); moveImage(i, i + 1, true); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeImage(i); }
});
sortable($('imgs'), 'li[data-i]', 'li[data-i]', (from, to) => moveImage(from, to), 'x');
$('sl-per').addEventListener('input', e => { S.P.slides.per = +e.target.value; changed(); });
$('sl-tr').addEventListener('input', e => { S.P.slides.trans = +e.target.value; changed(); });
bindSeg('sltrans', v => { S.P.slides.transition = v; });
onChange(() => { if (S.P.images.length > 1) syncSlides(); if ($$('#imgs li[data-i]').length !== S.P.images.length) renderImages(); });
onLang(renderImages);

// ============================================================ Formaty: GIF, MP4, WebM, klatki PNG
const fmtOk = { gif: true, png: true, mp4: false, webm: false };
const fmtReady = Promise.all([Video.supports('mp4'), Video.supports('webm')]).then(([mp4, webm]) => {
  fmtOk.mp4 = mp4; fmtOk.webm = webm;
  $('fmt-mp4').hidden = !mp4; $('fmt-webm').hidden = !webm;
  syncFormat();
}).catch(() => {});
const fmt = () => S.P.out.format || 'gif';
const isVideo = f => f === 'mp4' || f === 'webm';
/** Kolor tła filmu (wideo nie ma przezroczystości): kolor „pod krawędziami” z zakładki Kadr. */
const videoMatte = () => S.P.matte.color || '#313338';
function syncFormat() {
  let f = fmt();
  const req = f;
  if (!fmtOk[f]) { f = f === 'mp4' && fmtOk.webm ? 'webm' : 'gif'; }
  setSeg('fmt', f);
  $('dl-t').textContent = t('dl_' + f);
  $('gif-only').hidden = f !== 'gif';
  for (const id of ['weight', 'warns', 'fit', 'fit-res']) if (f !== 'gif') $(id).hidden = true;
  if (f === 'gif') { $('weight').hidden = false; $('warns').hidden = false; }
  $('copy').hidden = f !== 'gif' || typeof ClipboardItem === 'undefined';
  let note = '';
  if (req === 'mp4' && !fmtOk.mp4) note = t('fmtNoMp4') + ' ';
  if (isVideo(f)) {
    const d = E.loopDuration(S.P), n = Video.videoRepeats(S.P);
    note += t('fmtVideo', { color: videoMatte(), sec: fmtNum(d * n), n });
    if (f === 'webm' && !Video.hasWebCodecs()) note += t('fmtRec');
  } else if (f === 'png') note += t('fmtPngNote');
  $('fmt-note').textContent = note;
  $('fmt-note').hidden = !note;
  if (!S.nameEdited) updateName();
  else $('o-name').value = fixName($('o-name').value, f === 'png' ? 'zip' : f);
}
/** Format w projekcie może być niedostępny w tej przeglądarce – wtedy bierzemy zastępczy. */
const effFormat = () => { const f = fmt(); return fmtOk[f] ? f : f === 'mp4' && fmtOk.webm ? 'webm' : 'gif'; };
bindSeg('fmt', v => { S.P.out.format = v; });
onChange(syncFormat);
onLang(syncFormat);

function frameRenderer() {
  const r = new Renderer((w, h) => { const x = document.createElement('canvas'); x.width = w; x.height = h; return x; });
  r.drawTexts = Text.drawTexts;
  return r;
}
async function exportVideo(kind, token, progress) {
  await Text.loadFonts(document.fonts);
  const r = frameRenderer();
  const blob = await Video.encodeVideo(kind, S.P, (ctx, st) => r.render(ctx, st, S.sources, 1), {
    onProgress: progress, cancelled: () => token.cancelled, matte: videoMatte()
  });
  const L0 = E.layout(S.P), dims = Video.evenSize(L0.W, L0.H);
  return { blob, info: t('videoInfo', { w: dims.W, h: dims.H, sec: fmtNum(E.loopDuration(S.P) * Video.videoRepeats(S.P)), size: formatBytes(blob.size, LANG) }) };
}
async function exportPngZip(token, progress) {
  await Text.loadFonts(document.fonts);
  const JSZip = await loadJSZip(), zip = new JSZip(), r = frameRenderer();
  const L0 = E.layout(S.P), n = E.frameCount(S.P), c = document.createElement('canvas');
  c.width = L0.W; c.height = L0.H;
  const ctx = c.getContext('2d'), base = fixName($('o-name').value, 'zip').replace(/\.zip$/, ''), w = String(n).length;
  for (let i = 0; i < n; i++) {
    if (token.cancelled) throw new Error('cancelled');
    r.render(ctx, E.frameState(S.P, i / n, L0), S.sources, 1);
    const png = await new Promise(res => c.toBlob(res, 'image/png'));
    zip.file(base + '-' + String(i + 1).padStart(Math.max(3, w), '0') + '.png', png);
    progress((i + 1) / n * 0.9);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }, m => progress(0.9 + m.percent / 1000));
  return { blob: new Blob([blob], { type: 'application/zip' }), info: t('resInfo', { w: L0.W, h: L0.H, n, size: formatBytes(blob.size, LANG) }) };
}

/** Ostatni gotowy plik (do „Udostępnij” i „Kopiuj” bez ponownego kodowania). */
S.last = null;
const lastKey = f => estKey() + '|' + f;
async function produce(f, token, progress) {
  const name = fixName($('o-name').value, f === 'png' ? 'zip' : f);
  if (S.last && S.last.key === lastKey(f)) return Object.assign({}, S.last, { name });
  let out;
  if (f === 'gif') {
    const r = await encodeGif(S.P, { onProgress: progress, token });
    const blob = new Blob([r.bytes], { type: 'image/gif' });
    S.est = { bytes: blob.size, exact: true, key: estKey() };
    renderWeight();
    out = { blob, info: t('resInfo', { w: r.W, h: r.H, n: r.frames, size: formatBytes(blob.size, LANG) }) };
  } else if (f === 'png') out = await exportPngZip(token, progress);
  else out = await exportVideo(f, token, progress);
  S.last = { key: lastKey(f), blob: out.blob, info: out.info, name };
  return S.last;
}
$('dl').onclick = () => runExport('dl', async (token, progress) => {
  const f = effFormat(), r = await produce(f, token, progress);
  saveBlob(r.blob, r.name);
  if (f !== 'png') showResult(r.blob, r.name, r.info);
  else { $('result-wrap').hidden = false; $('result').innerHTML = `<div class="rs"><p><b>${esc(r.name)}</b></p><p>${r.info}</p></div>`; }
  toast(t('done', { name: r.name, size: formatBytes(r.blob.size, LANG) }));
  return r;
});
$('copy').onclick = () => runExport('copy', async (token, progress) => {
  const r = await produce('gif', token, progress);
  try {
    if (ClipboardItem.supports && !ClipboardItem.supports('image/gif')) throw new Error('unsupported');
    await navigator.clipboard.write([new ClipboardItem({ 'image/gif': r.blob })]);
    toast(t('copied'));
  } catch (e) { notice(esc(t('copyNo')), 'info', 'copy'); }
  return r;
});
const canShareFiles = (() => {
  try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(8)], 'a.gif', { type: 'image/gif' })] })); } catch (e) { return false; }
})();
$('share').hidden = !canShareFiles;
$('share').onclick = async () => {
  const f = effFormat();
  if (!(S.last && S.last.key === lastKey(f))) {
    // przygotowanie pliku trwa – przeglądarka wymaga potem ponownego kliknięcia
    const r = await runExport('share', (token, progress) => produce(f, token, progress));
    if (r) toast(t('shareAgain'));
    return;
  }
  const r = S.last, name = fixName($('o-name').value, f === 'png' ? 'zip' : f);
  try { await navigator.share({ files: [new File([r.blob], name, { type: r.blob.type })], title: name }); }
  catch (e) { if (e.name !== 'AbortError') { saveBlob(r.blob, name); toast(t('shareFail')); } }
};

// ============================================================ Projekty: plik .owngif.json i ostatni projekt w IndexedDB
function hasAlpha(canvas) {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
  return false;
}
const imageData = () => S.sources.map((c, i) => ({ id: S.P.images[i].id, data: hasAlpha(c) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92) }));
/** Projekt + obrazki (data URL) → stan aplikacji. */
async function loadProject(P, images) {
  const sources = await Promise.all(images.map(async url => {
    const img = await loadImgEl(url), c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  }));
  P.images.forEach((im, i) => { im.w = sources[i].width; im.h = sources[i].height; });
  S.P = P; S.sources = sources; S.nameEdited = false; S.est = null; S.last = null;
  open.clear();
  sourcesChanged(); renderLayers(); renderImages(); renderProfiles(); showEditor(); changed();
}
async function loadProjectFile(file) {
  try {
    const { P, images } = parseProject(await file.text());
    await loadProject(P, images);
    toast(t('projLoaded'));
  } catch (e) {
    console.warn('project', e);
    notice(esc(t(e.code === 'too-new' ? 'projTooNew' : 'projBad')), 'bad', 'project');
  }
}
export { loadProjectFile };
$('proj-save').onclick = () => {
  if (!S.P.images.length) return;
  const name = fixName($('o-name').value, 'gif').replace(/\.gif$/, '') + '.owngif.json';
  saveBlob(new Blob([serializeProject(S.P, imageData())], { type: 'application/json' }), name);
  toast(t('projSaved', { name }));
};
$('proj-load').onclick = () => $('proj-file').click();
$('proj-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadProjectFile(f); };
export function newProject() {
  S.P = E.defaultProject(); S.sources = []; S.nameEdited = false; S.est = null; S.last = null;
  open.clear();
  autosaveOff = true;
  clearTimeout(autosaveTimer);
  idbDel('last').catch(() => {}).finally(() => { autosaveOff = false; });
  sourcesChanged(); renderLayers(); renderImages(); renderProfiles(); showEditor(); changed();
  $('result-wrap').hidden = true;
  $('notices').innerHTML = '';
  $('pick').focus();
}
$('proj-new').onclick = () => { if (confirm(t('projNewAsk'))) newProject(); };

// autozapis: ustawienia po każdej zmianie (z opóźnieniem), obrazki jako Bloby – kodowane raz na obrazek
const blobCache = new WeakMap();
const blobOf = c => {
  if (!blobCache.has(c)) blobCache.set(c, new Promise(res => c.toBlob(res, hasAlpha(c) ? 'image/png' : 'image/jpeg', 0.92)));
  return blobCache.get(c);
};
let autosaveTimer = null, autosaveOff = false, restoring = false;
function scheduleAutosave() {
  if (restoring || autosaveOff || typeof indexedDB === 'undefined') return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(async () => {
    if (!S.P.images.length) return;
    try {
      const P = snapshot(S.P), blobs = await Promise.all(S.sources.map(blobOf));
      await idbSet('last', { v: 1, P, images: P.images.map((im, i) => ({ id: im.id, blob: blobs[i] })) });
    } catch (e) { console.warn('autosave', e); }
  }, 1200);
}
onChange(scheduleAutosave);
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
async function restoreLast() {
  if (typeof indexedDB === 'undefined' || S.P.images.length) return;
  try {
    const rec = await idbGet('last');
    if (!rec || !rec.P || !Array.isArray(rec.images) || !rec.images.length || S.P.images.length) return;
    const images = await Promise.all(rec.images.map(i => blobToDataURL(i.blob)));
    const { P, images: urls } = parseProject(serializeProject(rec.P, rec.images.map((i, k) => ({ id: i.id, data: images[k] }))));
    restoring = true;
    await loadProject(P, urls);
    restoring = false;
    notice(esc(t('projRestored')) + ` <button type="button" class="btn small" id="start-over">${esc(t('projStartOver'))}</button>`, 'info', 'restored');
  } catch (e) { restoring = false; console.warn('restore', e); }
}
$('notices').addEventListener('click', e => { if (e.target.closest('#start-over')) newProject(); });

// ============================================================ Tłumaczenie strony
const PL = { text: new Map(), al: new Map(), title: new Map(), ph: new Map() };
function captureLang() {
  $$('[data-i18n]').forEach(el => PL.text.set(el, el.innerHTML));
  $$('[data-i18n-al]').forEach(el => PL.al.set(el, el.getAttribute('aria-label')));
  $$('[data-i18n-title]').forEach(el => PL.title.set(el, el.getAttribute('title')));
  $$('[data-i18n-ph]').forEach(el => PL.ph.set(el, el.getAttribute('placeholder')));
  PL.docTitle = document.title;
  const md = document.querySelector('meta[name=description]');
  PL.desc = md ? md.getAttribute('content') : '';
}
function applyLang() {
  const en = LANG === 'en';
  document.documentElement.lang = LANG;
  $$('.lang a').forEach(a => { if (a.dataset.l === LANG) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  for (const [el, v] of PL.text) el.innerHTML = en && EN[el.dataset.i18n] != null ? EN[el.dataset.i18n] : v;
  for (const [el, v] of PL.al) el.setAttribute('aria-label', en && EN[el.dataset.i18nAl] != null ? EN[el.dataset.i18nAl] : v);
  for (const [el, v] of PL.title) el.setAttribute('title', en && EN[el.dataset.i18nTitle] != null ? EN[el.dataset.i18nTitle] : v);
  for (const [el, v] of PL.ph) el.setAttribute('placeholder', en && EN[el.dataset.i18nPh] != null ? EN[el.dataset.i18nPh] : v);
  document.title = en ? EN.title : PL.docTitle;
  const md = document.querySelector('meta[name=description]');
  if (md) md.setAttribute('content', en ? EN.desc : PL.desc);
  buildAddSelect();
  renderLayers();
  renderPresets();
  renderExamples();
  setPlaying(S.playing);
  if (S.P.images.length) { updateSaveInfo(); if (!S.nameEdited) updateName(); S.dirty = true; loopDirty = true; }
  for (const fn of langHooks) fn();
}
$$('.lang a').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  LANG = a.dataset.l;
  try { localStorage.setItem('owngif-lang', LANG); } catch (err) { /* tryb prywatny */ }
  const u = new URL(location.href);
  u.searchParams.set('lang', LANG);
  history.replaceState(null, '', u);
  applyLang();
}));
export const lang = () => LANG;

// ============================================================ Start
captureLang();
applyLang();
showEditor();
setPlaying(S.playing);
renderImages();
syncFormat();
// strony docelowe (np. /emotki-discord/) otwierają kreator z profilem lub zestawem: ?profile=discord, ?preset=spin
(() => {
  const q = new URLSearchParams(location.search), pr = q.get('profile'), ps = q.get('preset');
  if (!pr && !ps) { restoreLast(); return; }
  if (pr && PROFILES[pr]) { S.P = applyProfile(S.P, pr); renderProfiles(); }
  if (ps && PRESETS.some(p => p.id === ps)) { S.P.effects = presetEffects(ps); renderLayers(); }
  changed();
})();

// praca offline: Service Worker (pomijany przez ?nosw)
if ('serviceWorker' in navigator && window.isSecureContext && !/[?&]nosw/.test(location.search)) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) notice(esc(t('swUpdated')), 'info', 'sw'); });
}

// Dostęp dla testów w przeglądarce (tools/smoke.mjs) i dla kolejnych modułów.
window.OwnGIF = { S, E, t, addFiles, changed, encodeGif, renderLayers, addEffect, applyPreset, renderImages, loadProjectFile, newProject, fmtOk, fmtReady, lang: () => LANG };
