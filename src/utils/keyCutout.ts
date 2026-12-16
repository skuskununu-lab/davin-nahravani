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
/** Schatten: höchstens so viel dunkler als der Grund, gleiche Farbe, ganz weicher Übergang */
const SHADOW_MIN = 0.6;
const SHADOW_MAX = 0.97;
const SHADOW_CHROMA = 10;
const SHADOW_STEP = 3;
/** mehr als 35 % des Teils „Schatten“? Dann ist es kein Schatten, sondern das Teil selbst */
const SHADOW_MAX_SHARE = 0.35;
/** so verschieden vom Grund ist ein klar andersfarbiges Teil (Median) */
const CLEAR_CONTRAST = 45;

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

/** Lineares Gleichungssystem lösen (Gauß, klein: 6×6) */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-9) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

const terms = (x: number, y: number) => [1, x, y, x * x, y * y, x * y];

/**
 * Hintergrund als glatte Fläche: viele Shops fotografieren auf einem Farbverlauf (z. B. oben heller, unten dunkler).
 * Aus den Randpixeln wird pro Farbkanal ein sanfter Verlauf berechnet (Teile, die den Rand berühren, zählen nicht mit).
 * Ergebnis: erwartete Hintergrundfarbe an jeder Stelle + wie gut der Rand dazu passt.
 */
function fitBackground(data: Uint8Array, w: number, h: number, edge: number[]) {
  const pos = edge.map((i) => {
    const x = i % w;
    return terms(x / w, (i - x) / w / h);
  });
  const value = (i: number, c: number) => data[i * 4 + c];
  let keep = edge.map(() => true);
  let coef: number[][] = [];
  const predict = (t: number[], c: number) => t.reduce((s, v, k) => s + v * coef[c][k], 0);
  const residual = (j: number) => Math.max(...[0, 1, 2].map((c) => Math.abs(predict(pos[j], c) - value(edge[j], c))));
  for (let round = 0; round < 3; round++) {
    const next: number[][] = [];
    for (let c = 0; c < 3; c++) {
      const A = Array.from({ length: 6 }, () => new Array(6).fill(0));
      const b = new Array(6).fill(0);
      edge.forEach((i, j) => {
        if (!keep[j]) return;
        const t = pos[j];
        for (let r = 0; r < 6; r++) {
          b[r] += t[r] * value(i, c);
          for (let k = 0; k < 6; k++) A[r][k] += t[r] * t[k];
        }
      });
      const sol = solve(A, b);
      if (!sol) return null;
      next.push(sol);
    }
    coef = next;
    const res = edge.map((_, j) => residual(j));
    const kept = res.filter((_, j) => keep[j]).sort((a, b) => a - b);
    const limit = Math.max(3, (kept[Math.floor(kept.length * 0.8)] ?? 0) * 2.5);
    keep = res.map((r) => r <= limit);
  }
  const residuals = edge.map((_, j) => residual(j));
  /** erwarteter Hintergrund für jedes Pixel (r, g, b hintereinander) */
  const plane = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const fy = y / h;
    for (let x = 0; x < w; x++) {
      const fx = x / w;
      const i = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const k = coef[c];
        plane[i + c] = k[0] + k[1] * fx + k[2] * fy + k[3] * fx * fx + k[4] * fy * fy + k[5] * fx * fy;
      }
    }
  }
  return { residuals, plane };
}

/**
 * Weiche Schatten neben dem Teil (grau, etwas dunkler als der Grund, ganz sanfter Übergang) zum Hintergrund zählen.
 * Kanten eines Kleidungsstücks sind nie so sanft – dort hört das Füllen auf.
 * Würde dabei viel vom Teil verschwinden (z. B. weiße Hose auf Hellgrau), bleibt alles wie vorher (Regel 6c).
 */
function dropShadows(data: Uint8Array, w: number, h: number, isBg: Uint8Array, bg: Float32Array): void {
  const shadowish = (i: number) => {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const k = (r + g + b + 1) / (bg[i * 3] + bg[i * 3 + 1] + bg[i * 3 + 2] + 1);
    if (k < SHADOW_MIN || k > SHADOW_MAX) return false;
    return (
      Math.abs(r / k - bg[i * 3]) <= SHADOW_CHROMA &&
      Math.abs(g / k - bg[i * 3 + 1]) <= SHADOW_CHROMA &&
      Math.abs(b / k - bg[i * 3 + 2]) <= SHADOW_CHROMA
    );
  };
  const step = (a: number, b: number) =>
    Math.max(
      Math.abs(data[a * 4] - data[b * 4]),
      Math.abs(data[a * 4 + 1] - data[b * 4 + 1]),
      Math.abs(data[a * 4 + 2] - data[b * 4 + 2]),
    );
  const added: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) if (isBg[i]) stack.push(i);
  const seen = new Uint8Array(isBg);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
    for (const n of next) {
      if (n >= 0 && n < w * h && !seen[n] && step(i, n) <= SHADOW_STEP && shadowish(n)) {
        seen[n] = 1;
        added.push(n);
        stack.push(n);
      }
    }
  }
  if (added.length > countItem(isBg) * SHADOW_MAX_SHARE) return;
  added.forEach((i) => (isBg[i] = 1));
}

/** Löcher: Grund, der ganz vom Teil umschlossen ist (im Taschen-Henkel, zwischen den Hosenbeinen) */
const HOLE_MIN = 0.0015;
/** …und nur, wenn rundherum bloß ein schmaler Streifen ist (Henkel, Riemen): höchstens 4 % der Bildgröße bis zum Grund.
 * Ein heller Druck mitten auf einem dunklen Pullover bleibt so immer ganz (Regel 6c). */
const HOLE_RIM = 0.04;

/**
 * Vom Rand aus kommt das Füllen nicht in umschlossene Flächen (Henkel einer Tasche, Lücke zwischen den Hosenbeinen):
 * die blieben weiß stehen (Davin 16.12. 23:09). Solche Flächen werden auch entfernt – aber nur, wenn sie genau
 * Hintergrundfarbe haben und rundherum ein klar andersfarbiges Teil ist (weißes Shirt mit Naht bleibt ganz, Regel 6c).
 */
function dropHoles(w: number, h: number, isBg: Uint8Array, diff: (i: number) => number, tol: number): void {
  // wie weit ist jedes Pixel vom äußeren Grund entfernt (nur bis zur Rand-Breite zählen)
  const rim = Math.max(3, Math.round(HOLE_RIM * Math.max(w, h)));
  const dist = new Int32Array(w * h).fill(-1);
  let front: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!isBg[i]) continue;
    dist[i] = 0;
    front.push(i);
  }
  for (let d = 1; d <= rim && front.length; d++) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (n >= 0 && n < w * h && dist[n] < 0) {
          dist[n] = d;
          next.push(n);
        }
      }
    }
    front = next;
  }
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (isBg[start] || seen[start] || diff(start) > tol) continue;
    const region: number[] = [];
    const ring = new Set<number>();
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      region.push(i);
      const x = i % w;
      const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const n of next) {
        if (n < 0 || n >= w * h || isBg[n]) continue;
        if (diff(n) <= tol) {
          if (!seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        } else ring.add(n);
      }
    }
    if (region.length < w * h * HOLE_MIN || !ring.size) continue;
    const ringDiffs = [...ring].map(diff).sort((a, b) => a - b);
    if (ringDiffs[Math.floor(ringDiffs.length / 2)] < CLEAR_CONTRAST) continue;
    const thin = [...ring].filter((i) => dist[i] >= 0).length;
    if (thin < ring.size * 0.5) continue;
    region.forEach((i) => (isBg[i] = 1));
  }
}

export function keyOutBackground(img: Rgba, tol = TOLERANCE): Rgba | null {
  const { data, width: w, height: h } = img;
  if (w < 8 || h < 8 || data.length < w * h * 4) return null;

  // Randpixel → Hintergrundfarbe
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  // Hintergrund = sanfter Verlauf (einfarbig ist der Sonderfall davon)
  const fit = fitBackground(data, w, h, edge);
  if (!fit) return null;
  const bgPlane = fit.plane;
  const diff = (i: number) =>
    Math.max(
      Math.abs(data[i * 4] - bgPlane[i * 3]),
      Math.abs(data[i * 4 + 1] - bgPlane[i * 3 + 1]),
      Math.abs(data[i * 4 + 2] - bgPlane[i * 3 + 2]),
    );
  const plainEdge = fit.residuals.filter((r) => r <= tol).length / edge.length;
  if (plainEdge < 0.6) return null;

  // Wie gleichmäßig ist der Hintergrund? Ganz gleichmäßig → knapp freistellen (weiße Hose auf Hellgrau bleibt ganz).
  const uniform = fit.residuals.filter((r) => r <= 2).length / edge.length;
  // leicht verrauschter Verlauf: Toleranz nach dem Rauschen am Rand (statt gleich der groben Toleranz)
  const noise = [...fit.residuals].sort((a, b) => a - b)[Math.floor(edge.length * 0.9)] ?? tol;
  const used = uniform >= 0.95 ? TIGHT : uniform >= 0.8 ? MEDIUM : Math.min(tol, Math.max(MEDIUM, Math.ceil(noise * 2.5)));
  const isBg = floodBackground(w, h, edge, diff, used);
  dropShadows(data, w, h, isBg, bgPlane);
  if (used > MEDIUM) {
    // Unruhiger Hintergrund: frisst das normale Freistellen sichtbar vom Teil weg (helles Teil auf hellem Grund)?
    // Dann lieber kein Freisteller (die App zeigt das normale Foto) als ein zerschnittenes Teil.
    // (Schatten zählen bei beiden Varianten nicht zum Teil)
    const careful = floodBackground(w, h, edge, diff, 6);
    dropShadows(data, w, h, careful, bgPlane);
    // Deutlich andersfarbiges Teil (z. B. brauner Mantel auf hellem Verlauf)? Dann geht nichts vom Teil verloren.
    const itemDiffs: number[] = [];
    for (let i = 0; i < w * h; i += 7) if (!careful[i]) itemDiffs.push(diff(i));
    itemDiffs.sort((a, b) => a - b);
    const contrast = itemDiffs[Math.floor(itemDiffs.length / 2)] ?? 0;
    const lost = countItem(careful) - countItem(isBg);
    if (contrast < CLEAR_CONTRAST && lost > countItem(careful) * 0.01) return null;
  }
  dropHoles(w, h, isBg, diff, used);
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
