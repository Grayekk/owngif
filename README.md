<p align="center">
  <img src="icons/icon-192.png" width="120" alt="OwnGIF">
</p>

<h1 align="center">OwnGIF – animowany GIF z obrazka, bez znaku wodnego</h1>

<p align="center">
  <a href="https://grayekk.github.io/owngif/?lang=pl"><b>🇵🇱 Otwórz po polsku</b></a>
  &nbsp;·&nbsp;
  <a href="https://grayekk.github.io/owngif/?lang=en"><b>🇬🇧 Open in English</b></a>
</p>

<p align="center"><a href="#-polski">Polski</a> · <a href="#-english">English</a></p>

<p align="center">
  <img src="docs/demo-podskok.gif" width="120" alt="Podskakująca buźka">
  <img src="docs/demo-obrot.gif" width="120" alt="Obracająca się gwiazdka">
  <img src="docs/demo-serce.gif" width="120" alt="Bijące serce">
  <img src="docs/demo-rage.gif" width="120" alt="Wściekła buźka (Rage)">
  <img src="docs/demo-disco.gif" width="120" alt="Kula disco">
  <img src="docs/demo-napis.gif" width="120" alt="Buźka z napisem z polskimi znakami">
</p>
<p align="center"><sub>Wszystkie animacje powyżej zrobił OwnGIF z grafik narysowanych kodem (<code>npm run assets</code>).</sub></p>

---

## 🇵🇱 Polski

Darmowy kreator animowanych GIF-ów z jednego obrazka albo kilku. Działa **w 100% w Twojej przeglądarce**.
Wrzucasz obrazek, wybierasz ruch, np. obrót, podskok, drżenie albo tęczę, i pobierasz gotową emotkę na Discorda albo Twitcha. Nie ma znaku wodnego ani konta, a obrazek nie opuszcza urządzenia.

<p align="center"><img src="docs/zrzut.png" width="760" alt="OwnGIF na komputerze"></p>

### Co potrafi

| | |
|---|---|
| **Wejście** | Przeciągnij i upuść, wybierz z dysku albo wklej Ctrl+V. Obsługuje PNG, JPG, WebP i SVG. Zdjęcia z telefonu obraca według EXIF. Duże obrazki zmniejsza do 1024 px. |
| **Efekty jako warstwy** | Efekty dodajesz, usuwasz, włączasz i wyłączasz, a kolejność zmieniasz przeciąganiem albo strzałkami. Każdy efekt ma suwaki, krzywą ruchu (liniowo, płynnie, sprężyście, odbicie) i „Losuj ziarno” przy drżeniu. |
| **Zawsze płynna pętla** | Każdy efekt wykonuje całkowitą liczbę cykli, więc ostatnia klatka przechodzi w pierwszą bez szarpnięcia. Podgląd pokazuje to „szwem” pętli. |
| **Zestawy** | 39 gotowych zestawów w pięciu grupach: Emotki, Ruch, Kolor i światło, Memy, Do zdjęć. Wybrany zestaw jest podświetlony. Jest też „Losuj”. |
| **Tekst** | Napis jak w memach (biały z czarnym obrysem, u góry i u dołu) albo w dowolnym miejscu. Do wyboru 3 czcionki z polskimi znakami, kolor, obrys i animacja napisu. |
| **Kadr i tło** | Przycinanie z podglądem, proporcje (dowolne, 1:1, 4:3, 16:9, 9:16), maska koła, margines i „zmieść ruch w kadrze”. Tło może być przezroczyste, w kolorze albo rozmyte z obrazka. |
| **Przezroczystość GIF** | Kolor pod wygładzonymi krawędziami (ciemny/jasny Discord, Twitch, własny), więc wokół emotki nie ma obwódki. |
| **Podgląd** | Podgląd na żywo z pauzą i przewijaniem klatek. „Jak w czacie” pokazuje emotkę w rozmiarach 22, 48 i 128 px na jasnym i ciemnym tle. |
| **Rozmiar** | Osobna zakładka „Rozmiar”: dowolny rozmiar w px (dłuższy bok), przycisk „Jak obrazek”, klatki na sekundę, długość, powtórzenia, liczba kolorów i dithering. |
| **Profile** | Emotka Discord (128 × 128, do 256 KB), Emotka Twitch (112 × 112, ≤ 60 klatek, < 1 MB, paczka 112/56/28 px w ZIP, ostrzeżenie o miganiu), Awatar, GIF do wiadomości (480 px), Story/TikTok (MP4 9:16). |
| **Waga pliku** | Licznik wagi z limitem profilu. „Dopasuj do limitu” wyszukiwaniem binarnym zmniejsza kolejno liczbę kolorów, FPS, długość i rozmiar, a potem pokazuje, co zmienił. |
| **Zapis** | GIF, MP4 (WebCodecs), WebM albo klatki PNG w ZIP. Wynik możesz skopiować, udostępnić (Web Share) albo zapisać z nazwą typu `kot-podskok.gif`. Kodowanie działa w Web Workerze, z paskiem postępu i przyciskiem Anuluj. |
| **Pokaz slajdów** | Kilka obrazków z przejściem (cięcie, przenikanie, przesunięcie), czasem na slajd i kolejnością ustawianą przeciąganiem. |
| **Projekty** | Zapis i odczyt `.owngif.json` (ustawienia razem z obrazkami). Ostatni projekt wraca po odświeżeniu strony (IndexedDB). |

### Efekty

| Ruch | Wygląd | Memy |
|---|---|---|
| Obrót, Podskakiwanie (ze ściśnięciem), Drżenie, Powiększanie i pomniejszanie, Pulsowanie, Kołysanie, Unoszenie się, Przesuwanie, Wjazd i wyjazd z kadru, Wirowanie 3D, Najazd kamery (Ken Burns) | Zanikanie, Mruganie, Tęcza, Pulsowanie jasności, Odbicie lustrzane | Rage, Rozciąganie i ściskanie, Spin to win, Dramatyczny zoom, Galareta |

### Prywatność

Obrazki nie są nigdzie wysyłane: animację rysuje i koduje Twoja przeglądarka.
Strona nie łączy się z żadnym innym adresem, a pilnuje tego polityka bezpieczeństwa (CSP). Nie używa CDN, Google Fonts, analityki, ciasteczek ani reklam. Czcionki i biblioteki leżą w `vendor/`.

### Bez internetu i na telefonie jak aplikacja

Na telefonie podgląd zostaje u góry ekranu, a suwaki są większe.
Wybierz **Dodaj do ekranu głównego** (Safari: przycisk Udostępnij, Chrome: menu ⋮). OwnGIF uruchomi się jak aplikacja i **działa w trybie samolotowym**, bo Service Worker trzyma całą aplikację w pamięci.

### Uczciwie: ograniczenia

- **GIF ma najwyżej 256 kolorów i nie ma półprzezroczystości.** Dlatego istnieje ustawienie koloru pod krawędziami.
- **MP4 i WebM nie mają przezroczystości.** Tło filmu wypełnia kolor spod krawędzi.
- **MP4 wymaga WebCodecs z H.264.** Gdy przeglądarka go nie ma, opcja MP4 jest ukryta. WebM nagrywamy wtedy w czasie rzeczywistym (MediaRecorder).
- **Kopiowanie animowanego GIF-a do schowka** działa tylko w przeglądarkach, które na to pozwalają. W pozostałych zobaczysz komunikat z prośbą o pobranie albo udostępnienie pliku.

---

## 🇬🇧 English

A free animated GIF maker that turns one image or several into a GIF and runs **100% in your browser**. There is no watermark and no account, and your images never leave your device.

- **Effects as layers**:
  - Motion: rotate, bounce, shake, zoom, pulse, sway, float, slide, enter & exit, 3D spin, Ken Burns.
  - Look: fade, blink, rainbow, brightness pulse, mirror.
  - Meme: rage, squash & stretch, spin to win, dramatic zoom, jelly.
  - Easing curves and presets, plus a random mix.
- **Always a seamless loop**: every effect completes a whole number of cycles.
- **Meme captions** with full Unicode support (3 OFL fonts), plus crop, aspect ratios, circle mask, transparent/colour/blurred background and a GIF edge colour (matte) that prevents fringes.
- **Profiles**:
  - Discord emote: 128 × 128, up to 256 KB.
  - Twitch emote: 112 × 112, ≤ 60 frames, < 1 MB, a 112/56/28 px ZIP pack and a flashing warning.
  - Avatar, chat GIF and Story/TikTok MP4.
- **File size counter** with **Fit to limit**: a binary search over colours → fps → duration → size.
- **Export** to GIF (Web Worker), MP4 (WebCodecs), WebM or PNG frames in a ZIP. You can also copy and share (Web Share).
- **Slideshow** with transitions, and **projects** saved as `.owngif.json` with the last one autosaved in IndexedDB.
- **Offline & installable** via *Add to Home Screen*, with a Polish/English UI, full keyboard support and `prefers-reduced-motion`.

---

## Dla programistów / For developers

Czysty HTML, CSS i JavaScript (moduły ES), bez frameworków i bez kroku budowania. Wystarczy dowolny serwer statyczny.
Biblioteki leżą w `vendor/` razem z licencjami. Nic z `node_modules` nie trafia na stronę.

| Plik | Co robi |
|---|---|
| `index.html`, `style.css`, `i18n.js` | strona, style, SEO, tłumaczenia PL/EN |
| `app.js` | interfejs: wczytywanie, podgląd, warstwy, tekst, kadr, profile, zapis, projekty, Service Worker |
| `worker.js` | kodowanie GIF w Web Workerze (OffscreenCanvas – ten sam renderer co podgląd) |
| `lib/engine.js` | czysty silnik: `frameState(projekt, t)` → lista rysowania; 21 efektów jako czyste funkcje czasu t ∈ [0, 1), macierze, krzywe, szum okresowy |
| `lib/render.js`, `lib/raster.js` | rysowanie klatki (Canvas 2D) i programowy renderer do testów w Node |
| `lib/gif.js`, `lib/pipeline.js` | paleta, dithering, kolor pod krawędziami, strumień GIF (gifenc) |
| `lib/video.js` | MP4/WebM: WebCodecs + mp4-muxer / webm-muxer, zapasowo MediaRecorder |
| `lib/profiles.js` | profile platform i „Dopasuj do limitu” |
| `lib/text.js`, `lib/presets.js`, `lib/samples.js`, `lib/names.js`, `lib/color.js`, `lib/project.js` | napisy, zestawy, przykładowe grafiki, nazwy plików, kolory, projekty i IndexedDB |
| `sw.js`, `manifest.webmanifest` | praca offline, instalacja |
| `emotki-discord/`, `obracajacy-gif/`, … | statyczne strony docelowe (generuje `tools/landings.mjs`) |

```bash
npm install        # tylko narzędzia (gifenc, muxery, JSZip, playwright-core)
npm test           # node --test: silnik, płynność pętli każdego efektu, prawdziwe GIF-y, profile, projekty (wyniki w test/output/)
npm run check      # node --check wszystkich plików JS
npm run smoke      # test w przeglądarce (Chrome/Edge z systemu): od wrzucenia obrazka po MP4, offline i telefon
npm run assets     # ikony, og.png i animacje do README (docs/) – robi je sam OwnGIF
npm run vendor     # odtworzenie vendor/ z npm i czcionek OFL (z sumami kontrolnymi)
npm run serve      # lokalny podgląd na http://localhost:8080
```

## Licencja / License

[MIT](LICENSE) © 2026 Grayekk.

Biblioteki i czcionki w `vendor/` mają własne licencje. Ich pliki licencji są w odpowiednich podfolderach.

| Składnik | Licencja |
|---|---|
| [gifenc](https://github.com/mattdesl/gifenc) 1.0.3 | MIT |
| [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) 5.2.2 | MIT |
| [webm-muxer](https://github.com/Vanilagy/webm-muxer) 5.1.4 | MIT |
| [JSZip](https://github.com/Stuk/jszip) 3.10.2 | MIT (lub GPLv3 – wybrano MIT) |
| Anton, Bebas Neue | SIL OFL 1.1 |
| Inter 4.1 (ExtraBold) | SIL OFL 1.1 |
