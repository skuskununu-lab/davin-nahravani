/**
 * Freisteller auf dem Server: schneidet Kleidungsfotos aus (Hintergrund weg),
 * damit die Teile in der Outfit-Übersicht realistisch übereinander liegen.
 *
 * Die eigentliche Arbeit macht scripts/cutout/worker.mjs in einem eigenen
 * Node-Prozess (KI-Modell + Bildbearbeitung). Fertige Bilder landen in
 * .cache/cutouts und werden danach sofort ausgeliefert.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';

/** Nur Bilder von diesen Adressen werden geladen (Schutz vor Missbrauch). */
const ALLOWED_HOSTS = ['images.unsplash.com'];
const JOB_TIMEOUT_MS = 180_000; // beim allerersten Mal wird das Modell geladen
const FAIL_TTL_MS = 10 * 60_000;

const CACHE_DIR = path.join(process.cwd(), '.cache', 'cutouts');
const WORKER = path.join(process.cwd(), 'scripts', 'cutout', 'worker.mjs');

export function isAllowedSource(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && ALLOWED_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

interface Worker {
  proc: ChildProcessWithoutNullStreams;
  pending: Map<string, { resolve(): void; reject(e: Error): void }>;
}

// Über Neuladen des Servers hinweg nur EIN Arbeiter
const g = globalThis as typeof globalThis & {
  __cutoutWorker?: Worker | null;
  __cutoutJobs?: Map<string, Promise<void>>;
  __cutoutFails?: Map<string, number>;
};
const jobs = (g.__cutoutJobs ??= new Map());
const fails = (g.__cutoutFails ??= new Map());

function worker(): Worker {
  if (g.__cutoutWorker) return g.__cutoutWorker;
  const proc = spawn(process.execPath, [WORKER], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
  const w: Worker = { proc, pending: new Map() };
  readline.createInterface({ input: proc.stdout }).on('line', (line) => {
    try {
      const msg = JSON.parse(line) as { id: string; ok: boolean; error?: string };
      const p = w.pending.get(msg.id);
      if (!p) return;
      w.pending.delete(msg.id);
      if (msg.ok) p.resolve();
      else p.reject(new Error(msg.error ?? 'cutout failed'));
    } catch {
      // keine JSON-Zeile – ignorieren
    }
  });
  proc.stderr.on('data', (d) => console.warn('[cutout]', String(d).trim()));
  proc.on('exit', () => {
    w.pending.forEach((p) => p.reject(new Error('cutout worker stopped')));
    if (g.__cutoutWorker === w) g.__cutoutWorker = null;
  });
  g.__cutoutWorker = w;
  return w;
}

function fileFor(src: string): string {
  return path.join(CACHE_DIR, `${createHash('sha1').update(src).digest('hex')}.webp`);
}

function run(src: string, out: string, extra?: Record<string, unknown>): Promise<void> {
  const w = worker();
  const id = createHash('sha1').update(`${src}${Date.now()}${Math.random()}`).digest('hex').slice(0, 12);
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      w.pending.delete(id);
      reject(new Error('cutout timeout'));
    }, JOB_TIMEOUT_MS);
    w.pending.set(id, {
      resolve: () => {
        clearTimeout(timer);
        resolve();
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    w.proc.stdin.write(JSON.stringify({ id, src, out, ...extra }) + '\n');
  });
}

/** Liefert das freigestellte Bild (WebP mit Transparenz) oder wirft einen Fehler. */
export async function getCutout(src: string): Promise<Buffer> {
  const out = fileFor(src);
  if (existsSync(out)) return readFile(out);
  const failedAt = fails.get(src);
  if (failedAt && Date.now() - failedAt < FAIL_TTL_MS) throw new Error('cutout failed recently');
  let job = jobs.get(src);
  if (!job) {
    job = run(src, out).finally(() => jobs.delete(src));
    jobs.set(src, job);
  }
  try {
    await job;
  } catch (error) {
    fails.set(src, Date.now());
    throw error;
  }
  return readFile(out);
}

/** Erlaubt: Bilder aus dem Netz über https, aber keine Adressen im eigenen Netz. */
export function isPublicImageUrl(src: string): boolean {
  try {
    const url = new URL(src);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname;
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (/^[0-9.]+$/.test(host) || host.includes(':')) return false; // keine IP-Adressen
    return true;
  } catch {
    return false;
  }
}

/**
 * Legt ein Outfit als ein Bild zusammen (JPEG, weißer Grund).
 * Demo-Fotos werden dafür freigestellt, Shop-Fotos (Channel3) sind es schon.
 */
export async function composeOutfit(parts: { src: string; slot: string }[]): Promise<Buffer> {
  const prepared: { slot: string; file?: string; src?: string }[] = [];
  for (const part of parts) {
    if (isAllowedSource(part.src)) {
      await getCutout(part.src);
      prepared.push({ slot: part.slot, file: fileFor(part.src) });
    } else if (isPublicImageUrl(part.src)) {
      prepared.push({ slot: part.slot, src: part.src });
    }
  }
  if (!prepared.length) throw new Error('no usable images');
  const key = createHash('sha1').update(JSON.stringify(prepared)).digest('hex');
  const out = path.join(CACHE_DIR, `outfit-${key}.jpg`);
  if (!existsSync(out)) await run('', out, { type: 'compose', parts: prepared });
  return readFile(out);
}
