// Generuje lekkie strony docelowe pod wyszukiwarki (/emotki-discord/, /obracajacy-gif/ …) i sitemap.xml.
// Strony są statyczne, bez skryptów – przycisk prowadzi do kreatora z gotowym profilem lub zestawem (?profile=…, ?preset=…).
// Użycie: node tools/landings.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './serve.mjs';

const U = 'https://grayekk.github.io/owngif/';
const PAGES = [
  { slug: 'emotki-discord', q: 'profile=discord', demo: 'demo-podskok.gif', title: 'Emotki na Discorda – animowane, 128 × 128, do 256 KB', h1: 'Zrób animowaną emotkę na Discorda',
    desc: 'Zamień obrazek w animowaną emotkę na Discorda: 128 × 128 px, plik do 256 KB, przezroczyste tło dopasowane do ciemnego motywu. Bez znaku wodnego i bez konta – w przeglądarce.',
    steps: ['Wrzuć obrazek (PNG z przezroczystym tłem wygląda najlepiej).', 'Wybierz efekt, np. podskok, obrót albo „Rage”.', 'Kliknij „Pobierz GIF”. Jeśli plik jest za duży, „Dopasuj do limitu” zmieści go w 256 KB.', 'Na Discordzie: Ustawienia serwera → Emoji → Prześlij emoji.'] },
  { slug: 'emotki-twitch', q: 'profile=twitch', demo: 'demo-rage.gif', title: 'Animowane emotki na Twitcha – 112, 56 i 28 px w jednym ZIP', h1: 'Zrób animowaną emotkę na Twitcha',
    desc: 'Animowana emotka na Twitcha zgodna z wymaganiami: kwadrat 112 × 112, najwyżej 60 klatek, plik poniżej 1 MB, ostrzeżenie o zbyt szybkim miganiu. Paczka 112/56/28 px jednym kliknięciem.',
    steps: ['Wrzuć obrazek i wybierz efekt.', 'Sprawdź licznik wagi i ostrzeżenia (klatki, miganie).', 'Pobierz GIF albo „Paczkę Twitch” – trzy rozmiary w ZIP.', 'Na Twitchu: Panel twórcy → Nagrody dla widzów → Emotki.'] },
  { slug: 'obracajacy-gif', q: 'preset=spin', demo: 'demo-obrot.gif', title: 'Obracający się GIF z obrazka – płynna pętla', h1: 'Zrób obracający się GIF',
    desc: 'Obracający się GIF z dowolnego obrazka: płynna pętla bez szarpnięcia, wybór prędkości i kierunku, obrót 3D jak moneta. Bez znaku wodnego, w 100% w przeglądarce.',
    steps: ['Wrzuć obrazek.', 'Zestaw „Wirujący” jest już wybrany – zmień liczbę obrotów albo dodaj „Obrót 3D”.', 'Pobierz GIF albo MP4.'] },
  { slug: 'gif-z-napisem', q: 'preset=emote-bounce', demo: 'demo-napis.gif', title: 'GIF z napisem jak w memach – polskie znaki', h1: 'Dodaj napis do GIF-a jak w memie',
    desc: 'Biały napis z czarnym obrysem u góry i u dołu albo w dowolnym miejscu. Polskie znaki, trzy czcionki, animacja napisu. Zrób mema-GIF-a bez znaku wodnego.',
    steps: ['Wrzuć obrazek i wybierz efekt.', 'W zakładce „Tekst” wpisz górny i dolny napis.', 'Pobierz GIF – napis jest w każdej klatce.'] },
  { slug: 'pokaz-slajdow-gif', q: '', demo: 'demo-serce.gif', title: 'GIF z kilku zdjęć – pokaz slajdów z przejściami', h1: 'Zrób GIF z kilku zdjęć',
    desc: 'Połącz kilka zdjęć w animowany GIF albo MP4: przenikanie, przesunięcie albo cięcie, czas na slajd, kolejność przeciąganiem. Zdjęcia nie opuszczają urządzenia.',
    steps: ['Wrzuć kilka zdjęć naraz (albo dodawaj kolejne przyciskiem +).', 'Ustaw czas na slajd i przejście w zakładce „Efekty”.', 'Pobierz GIF – albo MP4, który waży kilka razy mniej.'] }
];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

for (const p of PAGES) {
  const url = U + p.slug + '/';
  const others = PAGES.filter(x => x !== p).map(x => `<li><a href="../${x.slug}/">${esc(x.h1)}</a></li>`).join('');
  const html = `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${esc(p.title)} | OwnGIF</title>
<meta name="description" content="${esc(p.desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="OwnGIF">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:image" content="${U}og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ff4fa3">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="../logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="../style.css">
</head>
<body class="landing">
<header class="wrap top"><a class="brand" href="../"><img src="../logo.svg" width="36" height="36" alt="">OwnGIF</a></header>
<main class="wrap land">
  <h1>${esc(p.h1)}</h1>
  <p class="lead">${esc(p.desc)}</p>
  <p class="land-demo"><img src="../docs/${p.demo}" width="160" height="160" alt="Przykładowa animacja zrobiona w OwnGIF"></p>
  <p><a class="btn primary big" href="../${p.q ? '?' + p.q : ''}">Otwórz OwnGIF</a></p>
  <h2>Jak to zrobić</h2>
  <ol class="steps">${p.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
  <h2>Dlaczego tutaj</h2>
  <ul class="checks">
    <li><b>Bez znaku wodnego i bez konta</b> – pobierasz czysty plik, bez logo w rogu.</li>
    <li><b>Obrazki nie opuszczają urządzenia</b> – animację liczy Twoja przeglądarka, nie ma serwera, na który coś by trafiło.</li>
    <li><b>Działa offline</b> – na telefonie dodaj OwnGIF do ekranu głównego.</li>
  </ul>
  <h2>Zobacz też</h2>
  <ul class="others">${others}</ul>
</main>
<footer><div class="wrap"><span>OwnGIF · darmowy i otwarty (MIT) · <a href="https://github.com/Grayekk/owngif">kod źródłowy</a></span><span><a href="../?lang=en">English version</a></span></div></footer>
</body>
</html>
`;
  await mkdir(join(ROOT, p.slug), { recursive: true });
  await writeFile(join(ROOT, p.slug, 'index.html'), html);
  console.log(p.slug + '/index.html');
}

const today = new Date().toISOString().slice(0, 10);
const urls = [U].concat(PAGES.map(p => U + p.slug + '/'));
await writeFile(join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);
console.log('sitemap.xml');
