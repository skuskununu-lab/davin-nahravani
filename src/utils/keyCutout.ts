/**
 * Stellt ein Shopfoto frei, das auf einfarbigem Grund liegt (z. B. Channel3: hellgraues Quadrat).
 * Vom Rand aus wird alles entfernt, was die Hintergrundfarbe hat ("Zauberstab" ab dem Rand),
 * dann wird auf das Teil zugeschnitten – damit es wie die alten Freisteller aussieht.
 * Kein einfarbiger Rand (z. B. Foto mit Model oder Szene) → null, dann zeigt die App das normale Foto.
 */
export interface Rgba {
  data: Uint8Array;
  width: number;
  height: number;
}

const TOLERANCE = 14;
/** Hintergrund ganz gleichmäßig (z. B. Channel3-Grau)? Dann sehr knapp freistellen – helle Teile bleiben ganz. */
const TIGHT = 4;
const MEDIUM = 8;
/** kleine Reste neben dem Teil (unter 8 % des größten Stücks) fliegen raus */
const MIN_PIECE = 0.08;
/** so viele Pixel vom Rand des Teils weg (heller Saum) und so weich ist die neue Kante */
const EDGE_PEEL = 2;
const EDGE_ALPHA = 170;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

/** Vom Rand aus alles füllen, was die Hintergrundfarbe hat (bis tol) */
function floodBackground(w: number, h: number, edge: number[], diff: (i: number) => number, tol: number): Uint8Array {
  const isBg = new Uint8Array(w * h);
  const stack: number[] = [];
  edge.forEach((i) => {
    if (!isBg[i] && diff(i) <= tol) {
      isBg[i] = 1;
      stack.push(i);
    }
  });
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
    for (const n of next) {
      if (n >= 0 && n < w * h && !isBg[n] && diff(n) <= tol) {
        isBg[n] = 1;
        stack.push(n);
      }
    }
  }
  return isBg;
}

const countItem = (isBg: Uint8Array) => isBg.length - isBg.reduce((s, v) => s + v, 0);

/** Kleine abgetrennte Reste (Schatten, Ränder) zum Hintergrund zählen – zwei Schuhe bleiben beide */
function dropSpecks(isBg: Uint8Array, w: number, h: number): void {
  const label = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (isBg[start] || label[start] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    const stack = [start];
    label[start] = id;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const n of next) {
        if (n >= 0 && n < w * h && !isBg[n] && label[n] < 0) {
          label[n] = id;
          stack.push(n);
        }
      }
    }
    sizes.push(size);
  }
  if (sizes.length < 2) return;
  const biggest = Math.max(...sizes);
  for (let i = 0; i < w * h; i++) if (label[i] >= 0 && sizes[label[i]] < biggest * MIN_PIECE) isBg[i] = 1;
}

export function keyOutBackground(img: Rgba, tol = TOLERANCE): Rgba | null {
  const { data, width: w, height: h } = img;
  if (w < 8 || h < 8 || data.length < w * h * 4) return null;

  // Randpixel → Hintergrundfarbe
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const bg = [0, 1, 2].map((c) => median(edge.map((i) => data[i * 4 + c])));
  const diff = (i: number) =>
    Math.max(Math.abs(data[i * 4] - bg[0]), Math.abs(data[i * 4 + 1] - bg[1]), Math.abs(data[i * 4 + 2] - bg[2]));
  const plainEdge = edge.filter((i) => diff(i) <= tol).length / edge.length;
  if (plainEdge < 0.6) return null;

  // Wie gleichmäßig ist der Hintergrund? Ganz gleichmäßig → knapp freistellen (weiße Hose auf Hellgrau bleibt ganz).
  const uniform = edge.filter((i) => diff(i) <= 2).length / edge.length;
  const used = uniform >= 0.95 ? TIGHT : uniform >= 0.8 ? MEDIUM : tol;
  const isBg = floodBackground(w, h, edge, diff, used);
  if (used === tol) {
    // Unruhiger Hintergrund: frisst das normale Freistellen sichtbar vom Teil weg (helles Teil auf hellem Grund)?
    // Dann lieber kein Freisteller (die App zeigt das normale Foto) als ein zerschnittenes Teil.
    const careful = floodBackground(w, h, edge, diff, 6);
    const lost = countItem(careful) - countItem(isBg);
    if (lost > countItem(careful) * 0.05) return null;
  }
  dropSpecks(isBg, w, h);
  // Kante 2 Pixel nach innen: dort mischt sich die Teil-Farbe mit dem hellen Grund → sonst heller Saum (Regel 6c)
  for (let round = 0; round < EDGE_PEEL; round++) {
    const edgePx: number[] = [];
    for (let i = 0; i < w * h; i++) {
      if (isBg[i]) continue;
      const x = i % w;
      const y = (i - x) / w;
      if ((x > 0 && isBg[i - 1]) || (x < w - 1 && isBg[i + 1]) || (y > 0 && isBg[i - w]) || (y < h - 1 && isBg[i + w]))
        edgePx.push(i);
    }
    edgePx.forEach((i) => (isBg[i] = 1));
  }

  // Alpha setzen, Kante weich, Rahmen des Teils merken
  const out = new Uint8Array(data);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let bgCount = 0;
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = (i - x) / w;
    let alpha = 255;
    if (isBg[i]) {
      alpha = 0;
      bgCount++;
    } else {
      const touchesBg =
        (x > 0 && isBg[i - 1]) || (x < w - 1 && isBg[i + 1]) || (y > 0 && isBg[i - w]) || (y < h - 1 && isBg[i + w]);
      if (touchesBg) alpha = EDGE_ALPHA;
    }
    out[i * 4 + 3] = alpha;
    if (alpha > 0) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0 || bgCount < w * h * 0.05) return null;
  if ((maxX - minX + 1) * (maxY - minY + 1) < w * h * 0.02) return null;

  // auf das Teil zuschneiden (2 px Rand)
  minX = Math.max(0, minX - 2);
  minY = Math.max(0, minY - 2);
  maxX = Math.min(w - 1, maxX + 2);
  maxY = Math.min(h - 1, maxY + 2);
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const cropped = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const from = ((minY + y) * w + minX) * 4;
    cropped.set(out.subarray(from, from + cw * 4), y * cw * 4);
  }
  return { data: cropped, width: cw, height: ch };
}

/** Bilder, die so freigestellt werden (Live-Shopfotos). */
export function needsKeying(source?: string): boolean {
  return source === 'channel3' || source === 'affiliate';
}

/** Größte Kante beim Freistellen (schnell genug fürs Handy, scharf genug für die Übersicht). */
export const KEY_MAX_SIZE = 640;
