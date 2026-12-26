/**
 * Eigene Schrank-Fotos freistellen, kostenlos und direkt auf dem Gerät: das Foto wird nirgendwohin geschickt.
 * Läuft in einer unsichtbaren Seite in der App (src/components/CutoutMaker.tsx). Das Modell (u2netp) und die Rechen-Datei
 * (ONNX Runtime) liegen gepackt daneben, zusammen etwa 7 MB, und werden nur einmal geladen. Lizenzen: LIZENZEN.txt
 */
import * as ort from './ort.js';
import { quality, shades } from './messen.js';
import { boxAround, cutOut } from './schneiden.js';

/* global tell -- Nachricht an die App (src/utils/cutoutPage.ts) */

/** das Modell sieht das Foto immer in dieser Größe */
const SIDE = 320;
/** so groß wird das fertige Bild höchstens (wie bei den Shop-Fotos) */
const MAX = 640;

function surface(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.imageSmoothingQuality = 'high';
  return { canvas, pen };
}

/**
 * Gepackte Datei laden; über https bleibt sie auf dem Gerät und muss nur einmal geladen werden. Ändert sich eine
 * .bin-Datei, braucht sie deshalb einen neuen Namen (kein „?v=2“: `npx expo serve` findet Dateien damit nicht).
 */
async function load(name) {
  const url = new URL(name, import.meta.url).href;
  const store = await window.caches?.open('freisteller').catch(() => undefined);
  let file = await store?.match(url);
  if (!file) {
    file = await fetch(url);
    if (!file.ok) throw new Error(`${name}: ${file.status}`);
    await store?.put(url, file.clone()).catch(() => undefined);
  }
  return new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

async function start() {
  const [wasm, model] = await Promise.all([load('ort-wasm.bin'), load('u2netp.bin')]);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: new URL('ort-glue.js', import.meta.url).href };
  ort.env.wasm.wasmBinary = wasm;
  return ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
}

/** Maske für einen Ausschnitt des Fotos, in der Größe des ganzen Fotos */
async function maskOf(session, photo, box) {
  const small = surface(SIDE, SIDE);
  small.pen.drawImage(photo, box.x, box.y, box.w, box.h, 0, 0, SIDE, SIDE);
  const seen = small.pen.getImageData(0, 0, SIDE, SIDE);
  const count = SIDE * SIDE;
  const input = new Float32Array(3 * count);
  const mean = [0.485, 0.456, 0.406];
  const spread = [0.229, 0.224, 0.225];
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) input[c * count + i] = (seen.data[i * 4 + c] / 255 - mean[c]) / spread[c];
  }
  const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIDE, SIDE]) });
  const found = result[session.outputNames[0]].data;
  const top = Math.max(
    0.5,
    found.reduce((a, b) => Math.max(a, b)),
  );
  for (let i = 0; i < count; i++) {
    seen.data.fill((found[i] / top) * 255, i * 4, i * 4 + 3);
    seen.data[i * 4 + 3] = 255;
  }
  small.pen.putImageData(seen, 0, 0);
  const full = surface(photo.width, photo.height);
  full.pen.fillRect(0, 0, photo.width, photo.height);
  full.pen.drawImage(small.canvas, box.x, box.y, box.w, box.h);
  return full.pen.getImageData(0, 0, photo.width, photo.height).data.filter((_, i) => i % 4 === 0);
}

async function read(uri) {
  const image = new Image();
  image.src = uri;
  await image.decode();
  const scale = Math.min(1, MAX / Math.max(image.naturalWidth, image.naturalHeight));
  const w = Math.round(image.naturalWidth * scale);
  const h = Math.round(image.naturalHeight * scale);
  const { canvas, pen } = surface(w, h);
  pen.drawImage(image, 0, 0, w, h);
  return { canvas, w, h, rgba: pen.getImageData(0, 0, w, h).data };
}

async function make(session, { canvas, w, h, rgba }) {
  const box = boxAround(await maskOf(session, canvas, { x: 0, y: 0, w, h }), w, h);
  if (!box) return null;
  const cut = cutOut(rgba, await maskOf(session, canvas, box), w, h);
  if (!cut) return null;
  const out = surface(cut.width, cut.height);
  out.pen.putImageData(new ImageData(cut.data, cut.width, cut.height), 0, 0);
  return { uri: out.canvas.toDataURL('image/png'), colors: shades(cut.data) };
}

const session = start();
session.catch(() => undefined);
/** Aufträge nacheinander, das Modell kann nur ein Foto auf einmal */
let queue = Promise.resolve();

window.freistellen = (id, uri) => {
  queue = queue.then(async () => {
    try {
      const photo = await read(uri);
      // Licht und Schärfe sofort melden, das Modell lädt vielleicht noch
      tell({ photo: id, check: quality(photo.rgba, photo.w, photo.h) });
      tell({ id, uri: null, ...(await make(await session, photo)) });
    } catch (e) {
      tell({ id, uri: null, error: String(e) });
    }
  });
};
tell({ state: 'ready' });
