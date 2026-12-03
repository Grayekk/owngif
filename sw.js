/*
  OwnGIF – sw.js: praca offline (także po dodaniu do ekranu głównego).
  - Aplikacja i biblioteki z vendor/ trafiają do pamięci przy instalacji.
  - Strony i pliki aplikacji: najpierw sieć (świeża wersja), bez sieci – z pamięci. Biblioteki (przypięte wersje) – z pamięci.
  Obrazki użytkownika nigdy tu nie trafiają – Service Worker obsługuje wyłącznie pliki samej aplikacji.
*/
'use strict';
const VERSION = '1.0.2';
const APP = 'owngif-app-' + VERSION;

const CORE = [
  './', 'index.html', 'style.css', 'app.js', 'i18n.js', 'worker.js', 'manifest.webmanifest', 'logo.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'lib/engine.js', 'lib/color.js', 'lib/gif.js', 'lib/render.js', 'lib/pipeline.js', 'lib/text.js', 'lib/names.js',
  'lib/presets.js', 'lib/samples.js', 'lib/profiles.js', 'lib/video.js', 'lib/project.js',
  'vendor/gifenc/gifenc.js', 'vendor/mp4-muxer/mp4-muxer.js', 'vendor/webm-muxer/webm-muxer.js', 'vendor/jszip/jszip.min.js',
  'vendor/fonts/Anton-Regular.ttf', 'vendor/fonts/BebasNeue-Regular.ttf', 'vendor/fonts/Inter-ExtraBold.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(APP);
    await c.addAll(CORE);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('owngif-') && k !== APP) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const scope = new URL(self.registration.scope).pathname;
  const rel = url.pathname.startsWith(scope) ? url.pathname.slice(scope.length) : url.pathname;

  e.respondWith((async () => {
    const c = await caches.open(APP);
    if (req.mode === 'navigate') {
      // każda strona pod własnym adresem (bez ?…) – strony docelowe nie nadpisują aplikacji
      const key = url.origin + url.pathname;
      try {
        const res = await fetch(req);
        if (res.ok) c.put(key, res.clone());
        return res;
      } catch (err) {
        return (await c.match(key)) || (await c.match(scope + 'index.html')) || (await c.match(scope)) || new Response('Offline', { status: 503 });
      }
    }
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit && rel.startsWith('vendor/')) return hit;
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok && res.type === 'basic') c.put(req, res.clone());
      return res;
    } catch (err) {
      return hit || new Response('Offline', { status: 503 });
    }
  })());
});
