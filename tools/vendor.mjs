// Składa folder vendor/ – biblioteki strony z przypiętymi wersjami i plikami licencji.
// Użycie: npm install && npm run vendor
// Źródła: node_modules (gifenc, mp4-muxer, webm-muxer, JSZip) oraz – przez sieć, tylko przy budowaniu tego folderu –
// czcionki OFL (google/fonts, rsms/inter). Strona nie pobiera niczego z sieci.
import { mkdir, copyFile, writeFile, access, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NM = join(ROOT, 'node_modules');
const V = join(ROOT, 'vendor');
const require = createRequire(import.meta.url);

async function cp(from, to) { await mkdir(dirname(to), { recursive: true }); await copyFile(from, to); }
async function exists(p) { try { await access(p); return true; } catch (e) { return false; } }
async function fetchBuf(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}
async function dl(url, to) {
  if (await exists(to)) return;
  await mkdir(dirname(to), { recursive: true });
  await writeFile(to, await fetchBuf(url));
  console.log('  pobrano', url);
}

// gifenc 1.0.3 (MIT) – koder GIF z kwantyzacją palety (wersja ES module)
await mkdir(join(V, 'gifenc'), { recursive: true });
// bez odnośnika do mapy źródłowej (nie publikujemy jej)
await writeFile(join(V, 'gifenc/gifenc.js'), (await readFile(join(NM, 'gifenc/dist/gifenc.esm.js'), 'utf8')).replace(/\n?\/\/# sourceMappingURL=.*$/m, '') + '\n');
await cp(join(NM, 'gifenc/LICENSE.md'), join(V, 'gifenc/LICENSE.md'));
// mp4-muxer 5.2.2 i webm-muxer 5.1.4 (MIT) – zapis MP4 / WebM z klatek WebCodecs
await cp(join(NM, 'mp4-muxer/build/mp4-muxer.mjs'), join(V, 'mp4-muxer/mp4-muxer.js'));
await cp(join(NM, 'mp4-muxer/LICENSE'), join(V, 'mp4-muxer/LICENSE'));
await cp(join(NM, 'webm-muxer/build/webm-muxer.mjs'), join(V, 'webm-muxer/webm-muxer.js'));
await cp(join(NM, 'webm-muxer/LICENSE'), join(V, 'webm-muxer/LICENSE'));
// JSZip 3.10.2 (MIT lub GPLv3 – korzystamy z MIT)
await cp(join(NM, 'jszip/dist/jszip.min.js'), join(V, 'jszip/jszip.min.js'));
await cp(join(NM, 'jszip/LICENSE.markdown'), join(V, 'jszip/LICENSE.markdown'));

// Czcionki (SIL OFL 1.1) z polskimi znakami: Anton (memy), Bebas Neue, Inter ExtraBold
const GF = 'https://raw.githubusercontent.com/google/fonts/main/ofl/';
await dl(GF + 'anton/Anton-Regular.ttf', join(V, 'fonts/Anton-Regular.ttf'));
await dl(GF + 'anton/OFL.txt', join(V, 'fonts/OFL-Anton.txt'));
await dl(GF + 'bebasneue/BebasNeue-Regular.ttf', join(V, 'fonts/BebasNeue-Regular.ttf'));
await dl(GF + 'bebasneue/OFL.txt', join(V, 'fonts/OFL-BebasNeue.txt'));

// Inter 4.1 – z oficjalnego wydania (woff2, ok. 115 kB), z kontrolą sumy SHA-256
const INTER = 'https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip';
const INTER_SHA256 = '9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e';
if (!(await exists(join(V, 'fonts/Inter-ExtraBold.woff2')))) {
  const buf = await fetchBuf(INTER);
  if (createHash('sha256').update(buf).digest('hex') !== INTER_SHA256) throw new Error('Inter: zła suma SHA-256');
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buf);
  await writeFile(join(V, 'fonts/Inter-ExtraBold.woff2'), await zip.file('web/Inter-ExtraBold.woff2').async('nodebuffer'));
  await writeFile(join(V, 'fonts/OFL-Inter.txt'), await zip.file('LICENSE.txt').async('nodebuffer'));
  console.log('  pobrano', INTER);
}

// sumy kontrolne – do README i do sprawdzenia, że nic się nie zmieniło
const files = ['gifenc/gifenc.js', 'mp4-muxer/mp4-muxer.js', 'webm-muxer/webm-muxer.js', 'jszip/jszip.min.js',
  'fonts/Anton-Regular.ttf', 'fonts/BebasNeue-Regular.ttf', 'fonts/Inter-ExtraBold.woff2'];
for (const f of files) console.log('  ' + createHash('sha256').update(await readFile(join(V, f))).digest('hex').slice(0, 16) + '  ' + f);
console.log('vendor/ gotowe');
