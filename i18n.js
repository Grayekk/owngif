/*
  OwnGIF – i18n.js: tłumaczenia.
  EN – teksty elementów strony po angielsku (polskie są w index.html, klucze w atrybutach data-i18n*).
  M  – komunikaty z kodu: [polski, angielski]; {n}, {name} itd. podstawia app.js.
  Nazwy efektów są w lib/engine.js (EFFECTS[…].name).
*/
export const EN = {
  title: 'Online GIF maker – animated emotes for Discord and Twitch, no watermark | OwnGIF',
  desc: 'Turn an image into an animated GIF: spin, bounce, shake, rainbow, meme captions. Discord and Twitch emotes in the right size, no watermark and no account. Your files never leave your device.',
  skip: 'Skip to the editor', homeLabel: 'OwnGIF – home',
  kicker: 'Free · no account · no watermark · works offline',
  h1: 'Animated GIFs and emotes from a single image – <em>without uploading anything</em>',
  lead: 'Drop an image, add a spin, bounce, shake or rainbow and download a GIF ready for Discord, Twitch or your chats. Everything happens in your browser.',
  hStart: 'Choose an image', dropT: 'Drop an image',
  dropS: 'PNG (transparency too), JPG, WebP or SVG. Several images at once = slideshow.',
  pick: 'Choose an image', dropH: 'or paste from the clipboard (Ctrl+V)', dropPriv: 'Your image stays on your device',
  hPv: 'Animation preview', pvLabel: 'Animation preview', pause: 'Pause', fprev: 'Previous frame', fnext: 'Next frame', frameL: 'Frame',
  pvBg: 'Preview background', pvChk: 'Checkerboard (transparency)', pvDark: 'Dark (Discord)', pvLight: 'Light',
  moreToggle: 'Loop, chat preview and result',
  loopH: 'Loop seam', loopOk: 'seamless',
  loopHint: 'The last frames flow smoothly into the first ones – every effect runs a whole number of cycles per loop.',
  chatH: 'As in a chat (real size)', chatMsg: 'me on Monday', resultH: 'Your file',
  panelLabel: 'Settings', tabFx: 'Effects', tabSave: 'Save',
  fxAddL: 'Effect to add', fxAdd: 'Add', layersL: 'Active effects',
  layersHint: 'Effects work like layers: the top one acts on everything below it. Reorder them by dragging or with the arrows.',
  oSize: 'Size (longer side)', oLoops: 'Repeats', loopsInf: 'forever', oFps: 'Frames per second', oDur: 'Length',
  oColors: 'Number of colours', oDither: 'Dithering (smoother colour gradients, bigger file)', oName: 'File name',
  dlGif: 'Download GIF', cancel: 'Cancel',
  whyH: 'Why OwnGIF',
  why1H: 'No watermark, no account', why1P: 'No paid plan, no file limit and no “free version” with a logo in the corner. You download a clean GIF.',
  why2H: 'Files stay on your device', why2P: 'Your image is never uploaded – your browser computes and encodes the animation.',
  why3H: 'Works in airplane mode', why3P: 'Open OwnGIF, switch on airplane mode and keep creating. It works because nothing has to go over the internet.',
  footFree: 'free and open source (MIT)', footSrc: 'source code', footBy: 'Made by',
  dropOver: 'Drop to add the image'
};

export const M = {
  emptyLayers: ['Brak efektów – dodaj efekt albo wybierz zestaw.', 'No effects – add one or pick a preset.'],
  p_s: ['Siła', 'Strength'], p_n: ['Liczba cykli', 'Cycles'], p_dir: ['Kierunek', 'Direction'], p_mode: ['Tryb', 'Mode'],
  p_ease: ['Krzywa ruchu', 'Easing'], p_squash: ['Spłaszczenie przy lądowaniu', 'Squash on landing'],
  p_seed: ['Nowe losowanie', 'Reshuffle'],
  o_cw: ['w prawo', 'clockwise'], o_ccw: ['w lewo', 'anticlockwise'], o_full: ['pełny obrót', 'full turn'], o_pendulum: ['wahadło', 'pendulum'],
  o_linear: ['liniowa', 'linear'], o_smooth: ['płynna', 'smooth'], o_elastic: ['sprężysta', 'elastic'], o_bounce: ['odbicie', 'bounce'],
  on: ['Włącz efekt: {name}', 'Enable effect: {name}'],
  drag: ['Przeciągnij albo użyj strzałek, żeby zmienić kolejność', 'Drag or use the arrow keys to reorder'],
  moveUp: ['Przesuń wyżej', 'Move up'], moveDown: ['Przesuń niżej', 'Move down'], remove: ['Usuń efekt', 'Remove effect'],
  movedTo: ['Przeniesiono na pozycję {n}', 'Moved to position {n}'],
  added: ['Dodano: {name}', 'Added: {name}'], removed: ['Usunięto: {name}', 'Removed: {name}'],
  play: ['Odtwórz', 'Play'], pause: ['Pauza', 'Pause'],
  frameOf: ['{i} / {n}', '{i} / {n}'],
  frameFig: ['klatka {i}', 'frame {i}'],
  dims: ['{w} × {h} px · {n} klatek', '{w} × {h} px · {n} frames'],
  sec: ['{v} s', '{v} s'], fpsV: ['{v} kl./s', '{v} fps'],
  badFile: ['Nie udało się odczytać pliku <b>{name}</b> – obsługujemy PNG, JPG, WebP i SVG.', 'Could not read <b>{name}</b> – PNG, JPG, WebP and SVG are supported.'],
  scaled: ['Duży obrazek ({w} × {h}) zmniejszyliśmy do {w2} × {h2} px, żeby podgląd był płynny.', 'The large image ({w} × {h}) was scaled down to {w2} × {h2} px to keep the preview smooth.'],
  pasted: ['Wklejono obrazek ze schowka', 'Image pasted from the clipboard'],
  encoding: ['Koduję… {p}%', 'Encoding… {p}%'],
  cancelled: ['Anulowano', 'Cancelled'],
  done: ['Gotowe: {name} ({size})', 'Done: {name} ({size})'],
  failed: ['Coś poszło nie tak: {msg}', 'Something went wrong: {msg}'],
  resInfo: ['{w} × {h} px · {n} klatek · <b>{size}</b>', '{w} × {h} px · {n} frames · <b>{size}</b>'],
  saveAgain: ['Pobierz jeszcze raz', 'Download again']
};
