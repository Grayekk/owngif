// Test w prawdziwej przeglądarce (Chrome/Edge z systemu przez playwright-core):
// strona bez błędów w konsoli i bez zapytań poza stronę, wrzucenie obrazka → podgląd, efekty, eksport GIF.
// Użycie: npm run smoke [-- katalog-na-zrzuty]
import { chromium } from 'playwright-core';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from './serve.mjs';
import * as H from '../test/helpers.js';
import JSZip from 'jszip';

const SHOTS = process.argv[2] || null;
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const FIX = join(H.OUT, 'smoke');
await mkdir(FIX, { recursive: true });

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✔ ' : '  ✖ ') + msg); if (!cond) failed++; };

async function launch() {
  for (const channel of ['chrome', 'msedge']) {
    try { return await chromium.launch({ channel }); } catch (e) { /* następna */ }
  }
  return chromium.launch();
}

// pliki testowe – własne grafiki
const fSmiley = join(FIX, 'buźka.png');
await writeFile(fSmiley, H.encodePng(H.smiley(200)));

const browser = await launch();
const { server, url } = await serve();
const consoleErrors = [], external = [];

async function newPage(opts = {}) {
  const ctx = await browser.newContext(Object.assign({ acceptDownloads: true, serviceWorkers: 'block' }, opts));
  const page = await ctx.newPage();
  page.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/blocked by Playwright/.test(m.text())) consoleErrors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e.message));
  page.on('request', r => { const u = r.url(); if (!u.startsWith(url) && !/^(data|blob):/.test(u)) external.push(u); });
  return page;
}
/** Ile pikseli podglądu jest nieprzezroczystych. */
const pvPixels = page => page.evaluate(() => {
  const c = document.getElementById('pv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
  return n;
});
async function download(page, sel) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(sel)]);
  return { name: dl.suggestedFilename(), bytes: await readFile(await dl.path()) };
}

try {
  console.log('PL – komputer');
  const page = await newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(url + '?lang=pl');
  ok((await page.title()).startsWith('Kreator GIF online'), 'tytuł strony po polsku');
  ok(await page.locator('#drop').isVisible(), 'pusty stan: strefa „Upuść obrazek”');
  ok(await page.locator('#ex-list button').count() === 5, 'pusty stan: 5 przykładowych animacji');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'empty-pl.png'), fullPage: true });

  await page.setInputFiles('#file', fSmiley);
  await page.waitForSelector('#stage:not([hidden])');
  await page.waitForTimeout(400);
  ok(await page.locator('#panel').isVisible(), 'po wrzuceniu: podgląd i panel ustawień');
  ok(await pvPixels(page) > 1000, 'podgląd rysuje obrazek');
  ok(await page.locator('#layers .layer').count() === 1, 'domyślny efekt: podskok');
  const f1 = await page.textContent('#fc');
  await page.waitForTimeout(300);
  ok(f1 !== await page.textContent('#fc'), 'podgląd się odtwarza (zmienia klatki)');
  ok(await page.inputValue('#o-name') === 'buzka-podskok.gif', 'nazwa pliku: buzka-podskok.gif');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'desktop-pl.png'), fullPage: false });

  // dodanie efektu obrotu
  await page.selectOption('#fx-add', 'rotate');
  await page.click('#fx-add-go');
  ok(await page.locator('#layers .layer').count() === 2, 'dodano obrót');

  // zestawy i „Losuj”
  ok(await page.locator('#presets [data-preset]').count() >= 39 && await page.locator('#presets .pg').count() === 5, 'gotowe zestawy: 39 w 5 grupach');
  await page.click('[data-preset="rage"]');
  ok(await page.locator('#layers .layer').count() === 1 && (await page.textContent('#layers .lh-name')).includes('Rage'), 'zestaw „Rage” zastępuje efekty');
  ok(await page.getAttribute('[data-preset="rage"]', 'aria-pressed') === 'true', 'wybrany zestaw jest podświetlony');
  await page.click('#random');
  ok(await page.locator('#presets [aria-pressed="true"]').count() === 0, 'po „Losuj” żaden zestaw nie jest podświetlony');
  const nRand = await page.locator('#layers .layer').count();
  ok(nRand >= 1 && nRand <= 3, 'Losuj: 1–3 efekty (' + nRand + ')');
  // klawiatura: rozwinięcie warstwy i zmiana parametru strzałką
  await page.click('[data-preset="party"]');
  await page.locator('#layers .lh-name').first().click();
  const r0 = page.locator('#layers input[type=range]').first();
  const v0 = await r0.inputValue();
  await r0.focus(); await page.keyboard.press('ArrowRight');
  ok(await r0.inputValue() !== v0, 'suwak parametru reaguje na klawiaturę');
  // kolejność warstw strzałką na uchwycie
  const first = await page.textContent('#layers .layer:nth-child(1) .lh-name span');
  await page.locator('#layers .layer:nth-child(1) .grip').focus();
  await page.keyboard.press('ArrowDown');
  ok(await page.textContent('#layers .layer:nth-child(2) .lh-name span') === first, 'zmiana kolejności warstw klawiaturą');
  // przeciąganie myszą: druga warstwa na górę
  const second = await page.textContent('#layers .layer:nth-child(2) .lh-name span');
  const g2 = await page.locator('#layers .layer:nth-child(2) .grip').boundingBox(), l1 = await page.locator('#layers .layer:nth-child(1)').boundingBox();
  await page.mouse.move(g2.x + g2.width / 2, g2.y + g2.height / 2); await page.mouse.down();
  await page.mouse.move(g2.x + 10, l1.y + 8, { steps: 8 }); await page.mouse.up();
  ok(await page.textContent('#layers .layer:nth-child(1) .lh-name span') === second, 'zmiana kolejności warstw przeciąganiem');
  await page.click('[data-preset="emote-bounce"]');
  await page.selectOption('#fx-add', 'rotate');
  await page.click('#fx-add-go');

  // tekst z polskimi znakami
  await page.click('#tab-text');
  const before = await pvPixels(page);
  await page.fill('#tx-top', 'zażółć gęślą jaźń');
  await page.fill('#tx-bottom', 'ŹDŹBŁO');
  await page.waitForTimeout(300);
  ok(await pvPixels(page) > before, 'napis górny i dolny w podglądzie');
  ok(await page.evaluate(() => document.fonts.check('40px "OwnGIF Anton"', 'ąćęłńóśźż')), 'czcionka Anton z polskimi znakami załadowana');
  await page.selectOption('#tx-anim', 'shake');

  // kadr i tło
  await page.click('#tab-frame');
  await page.check('input[name=bgtype][value=color]', { force: true });
  ok(await page.locator('#bg-color-row').isVisible(), 'tło: kolor – wybór koloru widoczny');
  await page.check('input[name=bgtype][value=transparent]', { force: true });
  await page.check('#fr-circle', { force: true });
  await page.check('input[name=fraspect][value="auto"]', { force: true });
  await page.click('#crop-open');
  await page.waitForSelector('#crop-dlg[open]');
  await page.locator('#crop-box').focus();
  for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+ArrowLeft');
  await page.click('#crop-ok');
  ok(/^128 × 1\d\d$/.test(await page.textContent('#pv-size')) || /^\d+ × 128$/.test(await page.textContent('#pv-size')), 'przycięcie (proporcje „jak obrazek”) zmienia kadr: ' + await page.textContent('#pv-size'));
  ok(await page.locator('#crop-reset').isVisible(), 'przycisk „Cofnij przycięcie”');
  await page.click('#crop-reset');
  await page.check('input[name=fraspect][value="1:1"]', { force: true });
  ok((await page.textContent('#fr-fit-info')).includes('%') , 'informacja o „zmieść ruch w kadrze”');
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'text-frame.png') });

  // eksport GIF
  await page.click('#tab-save');
  const gif = await download(page, '#dl');
  const g = H.parseGif(gif.bytes);
  ok(g.header === 'GIF89a' && g.width === 128 && g.height === 128, 'GIF89a 128×128');
  ok(g.frames === 40 && g.loop === 0, 'GIF: 40 klatek, pętla bez końca');
  ok(gif.bytes.length < 256 * 1024, 'GIF mniejszy niż 256 KiB (' + gif.bytes.length + ' B)');
  ok(await page.locator('#result img').count() === 1, 'wynik pokazany w podglądzie');
  ok(g.transparent.every(Boolean), 'GIF z maską koła ma przezroczystość');
  // napis jest w pliku: GIF z napisem waży więcej niż bez niego (Worker ma czcionki)
  const withText = gif.bytes.length;
  await page.click('#tab-text'); await page.fill('#tx-top', ''); await page.fill('#tx-bottom', '');
  await page.click('#tab-save');
  const noText = await download(page, '#dl');
  ok(withText > noText.bytes.length * 1.05, `napis trafia do GIF-a (${withText} B z napisem, ${noText.bytes.length} B bez)`);
  await writeFile(join(FIX, gif.name), gif.bytes);

  // profile, waga, ostrzeżenia, „Dopasuj do limitu”, paczka Twitch
  ok(/128 × 128 px · 40 klatek/.test(await page.textContent('#save-sum')), 'podsumowanie przy pobieraniu: ' + await page.textContent('#save-sum'));
  await page.click('#tab-size');
  await page.waitForFunction(() => /KB/.test(document.getElementById('weight-t').textContent), null, { timeout: 30000 });
  ok(/256 KB/.test(await page.textContent('#weight-t')), 'licznik wagi z limitem Discorda: ' + (await page.textContent('#weight-t')).trim());
  await page.click('[data-profile="twitch"]');
  ok(await page.textContent('#pv-size') === '112 × 112', 'profil Twitch: 112 × 112');
  await page.click('#tab-save');
  ok(await page.locator('#pack').isVisible(), 'przycisk paczki Twitch');
  await page.click('#tab-fx');
  await page.selectOption('#fx-add', 'blink'); await page.click('#fx-add-go');
  await page.locator('#layers .layer:last-child input[data-k="n"]').fill('8');
  await page.click('#tab-size');
  ok((await page.textContent('#warns')).includes('3 razy na sekundę'), 'ostrzeżenie o miganiu (Twitch)');
  await page.locator('#layers .layer:last-child [data-rm]').click({ force: true }).catch(() => {});
  await page.evaluate(() => { const S = window.OwnGIF.S; S.P.effects = S.P.effects.filter(e => e.type !== 'blink'); window.OwnGIF.renderLayers(); window.OwnGIF.changed(); });
  await page.click('#tab-save');
  const zipDl = await download(page, '#pack');
  const zip = await JSZip.loadAsync(zipDl.bytes);
  const names = Object.keys(zip.files).sort();
  ok(names.length === 3 && names.every(n => /-(112|56|28)\.gif$/.test(n)), 'ZIP: 112, 56 i 28 px – ' + names.join(', '));
  let packOk = true;
  for (const n of names) {
    const b = await zip.file(n).async('uint8array'), gi = H.parseGif(b), sz = +/-(\d+)\.gif$/.exec(n)[1];
    if (gi.width !== sz || gi.height !== sz || b.length >= 512000 || gi.frames > 60) packOk = false;
  }
  ok(packOk, 'każdy plik paczki: właściwy rozmiar, < 512 KB, ≤ 60 klatek');
  await writeFile(join(FIX, zipDl.name), zipDl.bytes);
  // ciężka emotka Discorda → „Dopasuj do limitu”
  await page.click('#tab-size');
  await page.click('[data-profile="discord"]');
  await page.evaluate(() => { const S = window.OwnGIF.S; S.P.out.fps = 50; S.P.out.dur = 4; S.P.out.dither = true; S.P.bg.type = 'blur'; window.OwnGIF.changed(); });
  await page.click('#tab-fx'); await page.click('[data-preset="rainbow"]'); await page.click('#tab-size');
  await page.waitForSelector('#fit:not([hidden])', { timeout: 60000 });
  ok(true, 'ponad limit: pojawia się „Dopasuj do limitu”');
  await page.click('#fit');
  await page.waitForSelector('#fit-res:not([hidden])', { timeout: 120000 });
  ok(/mieści się|fits/.test(await page.textContent('#fit-res')), 'dopasowano: ' + (await page.textContent('#fit-res')).replace(/\s+/g, ' ').slice(0, 140));
  await page.click('#tab-save');
  const fitted = await download(page, '#dl');
  ok(fitted.bytes.length <= 256 * 1024 && H.parseGif(fitted.bytes).width === 128, 'emotka po dopasowaniu ≤ 256 KiB (' + fitted.bytes.length + ' B)');
  await writeFile(join(FIX, 'discord-dopasowana.gif'), fitted.bytes);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'save-pl.png') });

  // klawiatura: spacja zatrzymuje podgląd
  await page.locator('#pv').focus().catch(() => {});
  await page.keyboard.press('Space');
  const a = await page.textContent('#fc'); await page.waitForTimeout(250);
  ok(a === await page.textContent('#fc'), 'spacja: pauza');

  console.log('Pokaz slajdów, wideo, projekt, EXIF');
  const p5 = await newPage({ viewport: { width: 1280, height: 900 } });
  await p5.goto(url + '?lang=pl');
  // zdjęcie „z telefonu”: JPEG 200 × 100 z EXIF orientacją 6 → po wczytaniu 100 × 200
  const jpegB64 = await p5.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 200; c.height = 100;
    const x = c.getContext('2d'); x.fillStyle = '#2a7'; x.fillRect(0, 0, 200, 100); x.fillStyle = '#e24'; x.fillRect(0, 0, 60, 100);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const fJpeg = join(FIX, 'zdjęcie-telefon.jpg');
  await writeFile(fJpeg, H.withExifOrientation(Buffer.from(jpegB64, 'base64'), 6));
  const fPhoto = join(FIX, 'krajobraz.png');
  await writeFile(fPhoto, H.encodePng(H.photo(240, 160)));
  await p5.setInputFiles('#file', [fJpeg, fSmiley, fPhoto]);
  await p5.waitForSelector('#stage:not([hidden])');
  const imgs = await p5.evaluate(() => window.OwnGIF.S.P.images.map(i => [i.w, i.h]));
  ok(imgs.length === 3, 'trzy obrazki naraz → pokaz slajdów');
  ok(imgs[0][0] === 100 && imgs[0][1] === 200, 'EXIF: zdjęcie obrócone (' + imgs[0].join(' × ') + ')');
  ok(await p5.locator('#imgs li[data-i]').count() === 3 && await p5.locator('#slides-opts').isVisible(), 'pasek obrazków i ustawienia slajdów');
  await p5.locator('#imgs li[data-i="0"]').focus();
  await p5.keyboard.press('ArrowRight');
  ok((await p5.evaluate(() => window.OwnGIF.S.P.images.map(i => i.name)))[1] === 'zdjęcie-telefon.jpg', 'kolejność slajdów strzałką');
  // usuwanie obrazka myszą (przycisk × na miniaturze) i ponowne dodanie
  await p5.click('#imgs li[data-i="2"] [data-rm-img]');
  ok(await p5.evaluate(() => window.OwnGIF.S.P.images.length) === 2, 'przycisk × usuwa obrazek');
  await p5.setInputFiles('#file', [fJpeg, fSmiley, fPhoto]);
  await p5.waitForFunction(() => window.OwnGIF.S.P.images.length === 3);
  await p5.locator('#imgs li[data-i="0"]').focus();
  await p5.keyboard.press('ArrowRight');
  await p5.click('#sl-trans input[value="slide"]', { force: true });
  await p5.locator('#sl-per').fill('1');
  ok(await p5.evaluate(() => window.OwnGIF.E.loopDuration(window.OwnGIF.S.P)) === 3, 'pętla = 3 slajdy × 1 s');
  await p5.click('#tab-size');
  ok(await p5.locator('#o-dur-sl').isVisible() && !(await p5.locator('#o-dur-f').isVisible()), 'długość pokazu z czasu na slajd');
  await p5.click('#tab-save');
  const sgif = H.parseGif((await download(p5, '#dl')).bytes);
  ok(sgif.frames === 60, 'GIF pokazu: 60 klatek (3 s × 20 fps)');
  if (SHOTS) await p5.screenshot({ path: join(SHOTS, 'slides.png') });

  // „Jak obrazek” i proporcje podglądu
  await p5.click('#tab-size');
  await p5.click('#o-orig');
  const L1 = await p5.evaluate(() => [window.OwnGIF.S.L.W, window.OwnGIF.S.L.H, window.OwnGIF.S.P.frame.aspect]);
  ok(L1[2] === 'auto' && Math.max(L1[0], L1[1]) === 200, '„Jak obrazek”: ' + L1[0] + ' × ' + L1[1]);
  await p5.evaluate(() => { window.OwnGIF.S.P.frame.aspect = '9:16'; window.OwnGIF.S.P.out.size = 1280; window.OwnGIF.changed(); });
  const box = await p5.locator('#pv').boundingBox();
  ok(Math.abs(box.width / box.height - 9 / 16) < 0.02, 'podgląd 9:16 bez zniekształceń (' + Math.round(box.width) + ' × ' + Math.round(box.height) + ')');
  await p5.evaluate(() => { window.OwnGIF.S.P.frame.aspect = '1:1'; window.OwnGIF.S.P.out.size = 128; window.OwnGIF.changed(); });
  await p5.click('#tab-save');

  // formaty
  await p5.evaluate(() => window.OwnGIF.fmtReady);
  const fo = await p5.evaluate(() => window.OwnGIF.fmtOk);
  ok(await p5.locator('#fmt-mp4').isVisible() === fo.mp4, 'MP4 ' + (fo.mp4 ? 'dostępne' : 'ukryte – brak WebCodecs/H.264'));
  if (fo.mp4) {
    await p5.click('#fmt input[value="mp4"]', { force: true });
    ok(await p5.inputValue('#o-name') === 'krajobraz-podskok.mp4' || /\.mp4$/.test(await p5.inputValue('#o-name')), 'nazwa .mp4');
    const mp4 = await download(p5, '#dl');
    ok(mp4.bytes.subarray(4, 8).toString() === 'ftyp' && mp4.bytes.length > 1000, 'MP4: nagłówek ftyp (' + mp4.bytes.length + ' B)');
    ok(await p5.locator('#result video').count() === 1, 'wynik MP4 w podglądzie');
    await writeFile(join(FIX, mp4.name), mp4.bytes);
  }
  if (fo.webm) {
    await p5.click('#fmt input[value="webm"]', { force: true });
    const webm = await download(p5, '#dl');
    ok(webm.bytes[0] === 0x1a && webm.bytes[1] === 0x45 && webm.bytes[2] === 0xdf && webm.bytes[3] === 0xa3, 'WebM: nagłówek EBML (' + webm.bytes.length + ' B)');
    await writeFile(join(FIX, webm.name), webm.bytes);
  }
  await p5.click('#fmt input[value="png"]', { force: true });
  await p5.click('#tab-size');
  ok(await p5.locator('#gif-only').isHidden(), 'ustawienia GIF ukryte dla innych formatów');
  await p5.click('#tab-save');
  const pz = await download(p5, '#dl');
  const pzip = await JSZip.loadAsync(pz.bytes), pnames = Object.keys(pzip.files);
  const p0 = await pzip.file(pnames.sort()[0]).async('uint8array');
  ok(/\.zip$/.test(pz.name) && pnames.length === 60 && p0[1] === 0x50 && p0[2] === 0x4e, 'klatki PNG w ZIP: ' + pnames.length + ' plików');
  await p5.click('#fmt input[value="gif"]', { force: true });

  // projekt: zapis → nowy → wczytanie
  const proj = await download(p5, '#proj-save');
  ok(/\.owngif\.json$/.test(proj.name), 'plik projektu: ' + proj.name);
  const pj = JSON.parse(proj.bytes.toString('utf8'));
  ok(pj.app === 'OwnGIF' && pj.images.length === 3 && pj.project.slides.transition === 'slide', 'projekt zawiera ustawienia i 3 obrazki');
  await writeFile(join(FIX, proj.name), proj.bytes);
  p5.once('dialog', d => d.accept());
  await p5.click('#proj-new');
  ok(await p5.locator('#drop').isVisible(), 'nowy projekt: powrót do pustego stanu');
  await p5.click('#tab-save').catch(() => {});
  await p5.setInputFiles('#file', join(FIX, proj.name));
  await p5.waitForSelector('#stage:not([hidden])');
  const back = await p5.evaluate(() => ({ n: window.OwnGIF.S.P.images.length, tr: window.OwnGIF.S.P.slides.transition, per: window.OwnGIF.S.P.slides.per }));
  ok(back.n === 3 && back.tr === 'slide' && back.per === 1, 'projekt wczytany z pliku');
  // ostatni projekt z IndexedDB po odświeżeniu
  await p5.evaluate(() => { window.OwnGIF.S.P.slides.per = 1.2; window.OwnGIF.changed(); });
  await p5.waitForTimeout(2500);
  await p5.reload();
  await p5.waitForSelector('#stage:not([hidden])', { timeout: 15000 });
  const rest = await p5.evaluate(() => ({ n: window.OwnGIF.S.P.images.length, per: window.OwnGIF.S.P.slides.per }));
  ok(rest.n === 3 && rest.per === 1.2, 'po odświeżeniu: przywrócony ostatni projekt');
  ok((await p5.textContent('#notices')).includes('Przywróciliśmy'), 'informacja o przywróceniu');
  await p5.click('#start-over');
  ok(await p5.locator('#drop').isVisible(), '„Zacznij od nowa”');

  console.log('Strony docelowe, ruch ograniczony, telefon, offline');
  const lp = await newPage({ viewport: { width: 1280, height: 900 } });
  await lp.goto(url + 'emotki-twitch/');
  ok((await lp.title()).includes('Twitch') && await lp.locator('.land-demo img').evaluate(i => i.naturalWidth === 160), 'strona docelowa /emotki-twitch/ z animacją');
  await lp.click('a.btn.primary');
  await lp.waitForURL(/profile=twitch/);
  await lp.setInputFiles('#file', fSmiley);
  await lp.waitForSelector('#stage:not([hidden])');
  ok(await lp.textContent('#pv-size') === '112 × 112', 'przycisk otwiera kreator z profilem Twitch');
  await lp.goto(url + '?preset=spin');
  await lp.setInputFiles('#file', fSmiley);
  await lp.waitForSelector('#stage:not([hidden])');
  ok(await lp.evaluate(() => window.OwnGIF.S.P.effects.some(e => e.type === 'rotate')), '?preset=spin – zestaw „Wirujący”');
  const rm = await newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await rm.goto(url + '?lang=pl');
  await rm.setInputFiles('#file', fSmiley);
  await rm.waitForSelector('#stage:not([hidden])');
  ok(await rm.evaluate(() => window.OwnGIF.S.playing === false), 'prefers-reduced-motion: podgląd zatrzymany na starcie');
  const mob = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await mob.goto(url + '?lang=pl');
  await mob.setInputFiles('#file', fSmiley);
  await mob.waitForSelector('#stage:not([hidden])');
  ok(await mob.evaluate(() => getComputedStyle(document.getElementById('stage')).position === 'sticky' && document.documentElement.scrollWidth <= 390), 'telefon: podgląd przyklejony u góry, bez przewijania w bok');
  await mob.evaluate(() => window.scrollTo(0, 900));
  await mob.waitForTimeout(200);
  ok(await mob.evaluate(() => Math.abs(document.getElementById('stage').getBoundingClientRect().top) < 2), 'telefon: podgląd widoczny po przewinięciu');
  if (SHOTS) await mob.screenshot({ path: join(SHOTS, 'mobile.png') });
  // offline: Service Worker
  const swCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const sw = await swCtx.newPage();
  sw.on('pageerror', e => consoleErrors.push('pageerror (sw): ' + e.message));
  await sw.goto(url + '?lang=pl');
  await sw.evaluate(() => navigator.serviceWorker.ready);
  await sw.reload();
  await sw.waitForFunction(() => !!navigator.serviceWorker.controller);
  await swCtx.setOffline(true);
  await sw.reload();
  await sw.setInputFiles('#file', fSmiley);
  await sw.waitForSelector('#stage:not([hidden])');
  await sw.click('#tab-save');
  const off = await download(sw, '#dl');
  ok(H.parseGif(off.bytes).frames === 40, 'offline: strona działa i tworzy GIF bez sieci');
  await swCtx.close();

  console.log('EN');
  const en = await newPage({ viewport: { width: 1280, height: 900 } });
  await en.goto(url + '?lang=en');
  ok((await en.title()).startsWith('Online GIF maker'), 'title in English');
  ok((await en.textContent('#pick')).includes('Choose an image'), 'button in English');

  ok(external.length === 0, 'brak zapytań poza stronę' + (external.length ? ': ' + external.join(', ') : ''));
  ok(consoleErrors.length === 0, 'brak błędów w konsoli' + (consoleErrors.length ? ':\n    ' + consoleErrors.join('\n    ') : ''));
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? `\n${failed} problem(ów)` : '\nWszystko działa');
process.exit(failed ? 1 : 0);
