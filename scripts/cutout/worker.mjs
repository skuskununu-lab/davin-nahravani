/**
 * Freisteller-Arbeiter: schneidet Kleidung aus Fotos aus (Hintergrund weg).
 *
 * Läuft als eigener Node-Prozess neben dem Server (wird von
 * src/app/api/cutout+api.ts gestartet). Liest pro Zeile einen Auftrag
 *   {"id": "...", "src": "https://...", "out": "/pfad/datei.webp"}
 * und antwortet pro Zeile mit {"id": "...", "ok": true} oder {"id": "...", "ok": false, "error": "..."}.
 *
 * KI-Modell: ISNet (DIS, Apache-2.0) aus dem rembg-Projekt. Wird beim ersten
 * Start einmal heruntergeladen (~170 MB) und in .cache/models gespeichert.
 * Ersatz: CUTOUT_MODEL=u2netp (klein, 4,6 MB, etwas ungenauer).
 */
import { Buffer } from 'node:buffer';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import * as ort from 'onnxruntime-node';
import sharp from 'sharp';

const MODELS = {
  'isnet-general-use': { size: 1024, mean: [0.5, 0.5, 0.5], std: [1, 1, 1] },
  u2netp: { size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] },
};
const MODEL_NAME = MODELS[process.env.CUTOUT_MODEL] ? process.env.CUTOUT_MODEL : 'isnet-general-use';
const MODEL = MODELS[MODEL_NAME];
const ROOT = process.cwd();
const MODEL_DIR = path.join(ROOT, '.cache', 'models');
const MODEL_PATH = path.join(MODEL_DIR, `${MODEL_NAME}.onnx`);
const MODEL_URL = `https://github.com/danielgatis/rembg/releases/download/v0.0.0/${MODEL_NAME}.onnx`;
const MAX_SIDE = 900;

async function ensureModel() {
  if (existsSync(MODEL_PATH)) return;
  mkdirSync(MODEL_DIR, { recursive: true });
  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`model download failed (${res.status})`);
  const tmp = `${MODEL_PATH}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
  await rename(tmp, MODEL_PATH);
}

let sessionPromise;
function session() {
  sessionPromise ??= ensureModel().then(() => ort.InferenceSession.create(MODEL_PATH));
  return sessionPromise;
}

async function loadImage(src) {
  if (src.startsWith('data:')) return Buffer.from(src.slice(src.indexOf(',') + 1), 'base64');
  const res = await fetch(src);
  if (!res.ok) throw new Error(`image download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/** Exportiert für Tests: Maske (0–255) für ein RGB-Bild. */
export async function cutout(input) {
  const base = sharp(input).rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true });
  const { data: rgb, info } = await base.clone().removeAlpha().raw().toBuffer({ resolveWithObject: true });

  // Eingabe fürs Modell: quadratisch, normalisiert, CHW
  const S = MODEL.size;
  const small = await sharp(rgb, { raw: { width: info.width, height: info.height, channels: 3 } })
    .resize(S, S, { fit: 'fill' })
    .raw()
    .toBuffer();
  let max = 1e-6;
  for (let i = 0; i < small.length; i++) if (small[i] > max) max = small[i];
  const tensor = new Float32Array(3 * S * S);
  for (let i = 0; i < S * S; i++) {
    for (let c = 0; c < 3; c++) {
      tensor[c * S * S + i] = (small[i * 3 + c] / max - MODEL.mean[c]) / MODEL.std[c];
    }
  }
  const sess = await session();
  const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, S, S]) });
  const pred = out[sess.outputNames[0]].data;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < S * S; i++) {
    if (pred[i] < lo) lo = pred[i];
    if (pred[i] > hi) hi = pred[i];
  }
  const mask = Buffer.alloc(S * S);
  for (let i = 0; i < S * S; i++) mask[i] = Math.round(((pred[i] - lo) / (hi - lo || 1)) * 255);

  const alpha = await sharp(mask, { raw: { width: S, height: S, channels: 1 } })
    .resize(info.width, info.height, { fit: 'fill', kernel: 'lanczos3' })
    .extractChannel(0)
    .raw()
    .toBuffer();

  return sharp(rgb, { raw: { width: info.width, height: info.height, channels: 3 } })
    .joinChannel(alpha, { raw: { width: info.width, height: info.height, channels: 1 } })
    .png()
    .toBuffer()
    .then((png) => sharp(png).trim({ threshold: 10 }).webp({ quality: 86, alphaQuality: 90 }).toBuffer());
}

/**
 * Outfit als EIN Bild zusammenlegen (für die Anprobe am Model):
 * freigestellte Teile von Kopf bis Fuß auf weißem Grund.
 */
const COMPOSE_BOXES = {
  head: [0.36, 0.0, 0.28, 0.12],
  outer: [0.08, 0.1, 0.5, 0.36],
  top: [0.3, 0.1, 0.44, 0.34],
  bottom: [0.28, 0.43, 0.44, 0.38],
  shoes: [0.3, 0.82, 0.4, 0.17],
  accessory: [0.72, 0.5, 0.26, 0.22],
};

async function compose(job) {
  const W = 1024;
  const H = 1365;
  const hasOuter = job.parts.some((p) => p.slot === 'outer');
  const layers = [];
  for (const part of job.parts) {
    const box = COMPOSE_BOXES[part.slot];
    if (!box) continue;
    let [x, y, w, h] = box;
    if (part.slot === 'top' && hasOuter) x = 0.48; // Jacke links, Oberteil rechts daneben
    const input = part.file ? await readFile(part.file) : await loadImage(part.src);
    const img = await sharp(input)
      .resize(Math.round(w * W), Math.round(h * H), { fit: 'inside' })
      .png()
      .toBuffer({ resolveWithObject: true });
    layers.push({
      input: img.data,
      left: Math.round(x * W + (w * W - img.info.width) / 2),
      top: Math.round(y * H + (h * H - img.info.height) / 2),
    });
  }
  return sharp({ create: { width: W, height: H, channels: 3, background: '#ffffff' } })
    .composite(layers)
    .jpeg({ quality: 88 })
    .toBuffer();
}

async function handle(job) {
  if (job.type === 'compose') {
    const jpg = await compose(job);
    mkdirSync(path.dirname(job.out), { recursive: true });
    await writeFile(job.out, jpg);
    return;
  }
  const buf = await loadImage(job.src);
  const webp = await cutout(buf);
  mkdirSync(path.dirname(job.out), { recursive: true });
  const tmp = `${job.out}.${process.pid}.tmp`;
  await writeFile(tmp, webp);
  await rename(tmp, job.out);
}

// Aufträge nacheinander abarbeiten (ein Modell, wenig Speicher)
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const rl = readline.createInterface({ input: process.stdin });
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    let job;
    try {
      job = JSON.parse(line);
    } catch {
      return;
    }
    queue = queue.then(async () => {
      try {
        await handle(job);
        process.stdout.write(JSON.stringify({ id: job.id, ok: true }) + '\n');
      } catch (error) {
        process.stdout.write(JSON.stringify({ id: job.id, ok: false, error: String(error?.message ?? error) }) + '\n');
      }
    });
  });
  rl.on('close', () => queue.then(() => process.exit(0)));
}
