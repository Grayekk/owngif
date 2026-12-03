# Changelog

Wszystkie istotne zmiany w tym projekcie. Format: [Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), wersje: [Semantic Versioning](https://semver.org/lang/pl/).

## [1.1.0] - 2026-12-04

### Dodane
- 25 nowych gotowych zestawów, razem 39, w pięciu grupach:
  - Emotki: Radosny skok, Machanie, Kiwanie głową, Zawrót głowy, Nieśmiały, Na luzie.
  - Ruch: Obrót w lewo, Salto, Przybliżanie, Ślizg na boki, Dryf, Wjazd z boku.
  - Kolor i światło: Błysk, Duch, Mruganie, Lustro, Disco.
  - Memy: Szok, Tęczowy wir, Boing, Tornado.
  - Do zdjęć: Najazd kamery, Odjazd kamery, Oddech, Pocztówka.
- Wybrany zestaw jest podświetlony, dopóki nie zmienisz efektów ręcznie.

## [1.0.2] - 2026-12-04

### Poprawione
- Przycisk × na miniaturze obrazka znowu usuwa obrazek myszą i palcem (wcześniej przechwytywało go przeciąganie).

## [1.0.1] - 2026-12-03

### Zmienione
- Rozmiar, liczba klatek na sekundę, długość, kolory i profile mają własną zakładkę „Rozmiar”. W zakładce „Zapis” zostały: format, pobieranie, udostępnianie i projekt. Nad przyciskiem „Pobierz” jest podsumowanie wymiarów, liczby klatek i wagi.
- Przycisk „Jak obrazek” ustawia rozmiar i proporcje takie jak w obrazku.

### Poprawione
- Podgląd nie jest już ściśnięty ani rozciągnięty, gdy brakuje miejsca w pionie (np. koło wyglądało jak elipsa).
- Rozmyte tło jest naprawdę rozmyte, bez widocznych „kafelków” przy ostrych krawędziach.
- „Jak w czacie” rysuje się od nowa po zmianie szerokości okna, także w pauzie.

## [1.0.0] - 2026-12-03

### Dodane
- Wczytywanie obrazków:
  - Przeciąganie, okno wyboru i Ctrl+V.
  - Formaty PNG, JPG, WebP i SVG.
  - Obrót zdjęć według EXIF.
  - Zmniejszanie do 1024 px roboczych.
- Silnik animacji:
  - Efekty to czyste funkcje czasu t ∈ [0, 1), złożone w stałej kolejności (macierze).
  - Pętla jest zawsze płynna, a krzywe ruchu to: liniowo, płynnie, sprężyście i odbicie.
  - Ten sam kod rysuje podgląd i eksport.
- 21 efektów w trzech grupach:
  - Ruch: obrót, podskakiwanie ze ściśnięciem, drżenie z ziarnem, zoom, pulsowanie, kołysanie, unoszenie, przesuwanie, wjazd i wyjazd, wirowanie 3D, Ken Burns.
  - Wygląd: zanikanie, mruganie, tęcza, pulsowanie jasności, odbicie lustrzane.
  - Memy: Rage, rozciąganie i ściskanie, Spin to win, dramatyczny zoom, galareta.
- Warstwy efektów: dodawanie, usuwanie, włączanie i wyłączanie, kolejność przeciąganiem i z klawiatury.
- 14 gotowych zestawów i „Losuj”.
- Napisy:
  - Styl memów (u góry i u dołu) albo w dowolnym miejscu.
  - 3 czcionki OFL z polskimi znakami, kolor, obrys i animacja napisu.
- Kadr i tło:
  - Przycinanie z podglądem, proporcje, maska koła, margines, „zmieść ruch w kadrze”.
  - Tło przezroczyste, w kolorze albo rozmyte.
  - Kolor pod krawędziami GIF-a (matte).
- Podgląd:
  - Odtwarzanie i pauza, przewijanie klatek.
  - Szew pętli.
  - „Jak w czacie” w rozmiarach 22, 48 i 128 px.
- Profile:
  - Emotka Discord.
  - Emotka Twitch, z paczką 112/56/28 px w ZIP i ostrzeżeniem o miganiu.
  - Awatar, GIF do wiadomości, Story/TikTok (MP4 9:16).
- Waga pliku:
  - Licznik wagi z limitem profilu.
  - „Dopasuj do limitu”: wyszukiwanie binarne kolejno po liczbie kolorów, FPS, długości i rozmiarze, z listą zmian.
- Eksport:
  - GIF w Web Workerze, z paskiem postępu i przyciskiem Anuluj.
  - MP4 (WebCodecs + mp4-muxer), WebM (WebCodecs + webm-muxer albo MediaRecorder).
  - Klatki PNG w ZIP.
  - Kopiowanie i udostępnianie (Web Share).
- Pokaz slajdów z kilku obrazków: przejścia (cięcie, przenikanie, przesunięcie) i czas na slajd.
- Projekty `.owngif.json` (ustawienia razem z obrazkami). Ostatni projekt jest zapamiętany w IndexedDB.
- Interfejs po polsku i angielsku.
- Jasny i ciemny motyw.
- Dostępność: pełna obsługa z klawiatury, opisy dla czytników ekranu, `prefers-reduced-motion`.
- Wygodna obsługa na telefonie.
- Praca offline i instalacja na ekranie głównym (Service Worker, manifest, ikony).
- SEO:
  - Metadane OG/Twitter, og.png, JSON-LD, robots.txt i sitemap.xml.
  - Sekcja pytań.
  - Strony docelowe: emotki Discord, emotki Twitch, obracający się GIF, GIF z napisem, pokaz slajdów.
- Testy:
  - `node --test`: silnik, płynność pętli, prawdziwe GIF-y, profile, projekty.
  - Testy w przeglądarce (Playwright).

[1.1.0]: https://github.com/Grayekk/owngif/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/Grayekk/owngif/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/Grayekk/owngif/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Grayekk/owngif/releases/tag/v1.0.0
