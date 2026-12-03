// Tworzy ikony (PNG 180/192/512 + maskowalna), obraz do udostępniania og.png 1200×630 i animacje do README (docs/*.gif).
// Animacje robi sam OwnGIF w przeglądarce (te same funkcje co przycisk „Pobierz”) z własnych grafik rysowanych kodem.
// Użycie: npm run assets  (pliki są w repozytorium – wystarczy po zmianie logo lub efektów)
import { chromium } from 'playwright-core';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve } from './serve.mjs';

const svg = await readFile(join(ROOT, 'logo.svg'), 'utf8');
const logo = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
let browser;
for (const channel of ['chrome', 'msedge']) { try { browser = await chromium.launch({ channel }); break; } catch (e) { /* następna */ } }
browser = browser || await chromium.launch();
await mkdir(join(ROOT, 'icons'), { recursive: true });
await mkdir(join(ROOT, 'docs'), { recursive: true });

async function shot(w, h, html, file) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:' + w + 'px;height:' + h + 'px;overflow:hidden}</style></head><body>' + html + '</body></html>');
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(ROOT, file), omitBackground: true });
  await page.close();
  console.log(file);
}

for (const [size, file] of [[180, 'icons/apple-touch-icon.png'], [192, 'icons/icon-192.png'], [512, 'icons/icon-512.png']]) {
  // apple-touch-icon: pełny kwadrat (iOS sam zaokrągla rogi)
  const bg = size === 180 ? 'background:#ff4fa3;' : '';
  await shot(size, size, '<div style="' + bg + 'width:100%;height:100%"><img src="' + logo + '" width="' + size + '" height="' + size + '"></div>', file);
}
// maskowalna: tło do krawędzi, logo w bezpiecznej strefie (80%)
await shot(512, 512, '<div style="width:512px;height:512px;background:#ff4fa3;display:grid;place-items:center"><img src="' + logo + '" width="400" height="400"></div>', 'icons/icon-maskable-512.png');

const { server, url } = await serve();
try {
  // og.png – z przykładowymi grafikami OwnGIF (lib/samples.js) i czcionką aplikacji
  const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await og.goto(url + '?lang=pl');
  await og.evaluate(async logo => {
    const { SAMPLES, drawSample } = await import('./lib/samples.js');
    document.head.querySelectorAll('link[rel=stylesheet]').forEach(l => l.remove());
    await document.fonts.ready;
    document.body.innerHTML = `<div id="og" style="position:fixed;inset:0;width:1200px;height:630px;box-sizing:border-box;padding:64px 76px;background:linear-gradient(135deg,#fff5fa 0%,#ffd9ec 100%);font-family:'OwnGIF Inter','Segoe UI',system-ui,sans-serif;font-weight:800;color:#2a0716;display:flex;flex-direction:column;justify-content:space-between">
      <div style="display:flex;align-items:center;gap:24px"><img src="${logo}" width="112" height="112"><span style="font-size:74px;letter-spacing:-1px">OwnGIF</span></div>
      <div style="font-size:54px;line-height:1.1;letter-spacing:-.5px">Animowany GIF z obrazka<br>– bez znaku wodnego</div>
      <div style="font-size:27px;font-weight:600;color:#5c3149;font-family:'Segoe UI',system-ui,sans-serif">Emotki Discord i Twitch · napisy · MP4 · w 100% w przeglądarce</div>
      <div id="smp" style="position:absolute;right:56px;top:60px;display:grid;grid-template-columns:repeat(2,170px);gap:22px"></div>
    </div>`;
    const box = document.getElementById('smp'), rot = [-8, 6, 4, -6];
    SAMPLES.slice(0, 4).forEach((s, i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 340;
      drawSample(c.getContext('2d'), s.id, 340);
      c.style.cssText = `width:170px;height:170px;background:#fff;border-radius:28px;box-shadow:0 10px 30px rgba(160,15,90,.18);transform:rotate(${rot[i]}deg)`;
      box.appendChild(c);
    });
  }, logo);
  await og.waitForTimeout(200);
  await og.screenshot({ path: join(ROOT, 'og.png') });
  console.log('og.png');
  await og.close();

  // animacje do README – zrobione przez OwnGIF
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await page.goto(url + '?lang=pl&nosw');
  await page.waitForFunction(() => window.OwnGIF);
  const DEMOS = [
    ['smile', 'emote-bounce', 'demo-podskok.gif', {}],
    ['star', 'spin', 'demo-obrot.gif', {}],
    ['heart', 'heartbeat', 'demo-serce.gif', {}],
    ['angry', 'rage', 'demo-rage.gif', {}],
    ['disco', 'party', 'demo-disco.gif', {}],
    ['smile', 'emote-bounce', 'demo-napis.gif', { text: { top: 'Zażółć', bottom: 'gęślą jaźń' } }]
  ];
  for (const [sample, preset, file, patch] of DEMOS) {
    const b64 = await page.evaluate(async ({ sample, preset, patch }) => {
      const G = window.OwnGIF;
      const { drawSample } = await import('./lib/samples.js');
      const { presetEffects } = await import('./lib/presets.js');
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      drawSample(c.getContext('2d'), sample, 512);
      // jak użytkownik: plik PNG wrzucony do kreatora (Worker dostaje obrazek), potem zestaw efektów
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      G.S.P = G.E.defaultProject();
      await G.addFiles([new File([blob], sample + '.png', { type: 'image/png' })]);
      const P = G.S.P;
      P.effects = presetEffects(preset, 11);
      P.out.size = 160;
      Object.assign(P.text, patch.text || {});
      G.renderLayers(); G.changed();
      await new Promise(r => setTimeout(r, 300));
      const r = await G.encodeGif(P, {});
      let s = '';
      for (let i = 0; i < r.bytes.length; i += 32768) s += String.fromCharCode.apply(null, r.bytes.subarray(i, i + 32768));
      return btoa(s);
    }, { sample, preset, patch });
    await writeFile(join(ROOT, 'docs', file), Buffer.from(b64, 'base64'));
    console.log('docs/' + file);
  }
  // zrzut ekranu kreatora
  await page.evaluate(() => { window.OwnGIF.S.playing = false; });
  await page.screenshot({ path: join(ROOT, 'docs', 'zrzut.png') });
  console.log('docs/zrzut.png');
} finally {
  await browser.close();
  server.close();
}
