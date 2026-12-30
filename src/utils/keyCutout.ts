/**
 * Stellt ein Shopfoto frei, das auf einfarbigem Grund liegt (z. B. Channel3: hellgraues Quadrat).
 * Vom Rand aus wird alles entfernt, was die Hintergrundfarbe hat ("Zauberstab" ab dem Rand),
 * dann wird auf das Teil zugeschnitten – damit es wie die alten Freisteller aussieht.
 * Kein einfarbiger Rand (z. B. Foto mit Model oder Szene) → null, dann zeigt die App das normale Foto.
 */
import { studioBackdrop } from './backdrop';
import { closeCracks, redoLight } from './lightCutout';
import { blurField, border, countItem, dropSpecks, morph } from './maskTools';

export interface Rgba {
  data: Uint8Array;
  width: number;
  height: number;
  /** nicht sauber zu zeigen: Schuh schon auf dem Shop-Foto abgeschnitten, helles Teil nicht vom Grund zu trennen */
  cropped?: boolean;
}

const TOLERANCE = 14;
/** Hintergrund ganz gleichmäßig (z. B. Channel3-Grau)? Dann sehr knapp freistellen – helle Teile bleiben ganz. */
const TIGHT = 4;
const MEDIUM = 8;
/** so viele Pixel vom Rand des Teils weg (heller Saum) und so weich ist die neue Kante */
const EDGE_PEEL = 2;
/** halbe Breite des Kreises pro Zeile (Radius 3); ab diesem Anteil beginnt die weiche Kante; so deckend bleibt ein dünner Riemen */
const EDGE_WIDTHS = [3, 3, 2, 1];
const EDGE_FROM = 0.3;
const EDGE_THIN = 0.7;
/** Schatten: höchstens so viel dunkler als der Grund, gleiche Farbe, ganz weicher Übergang */
const SHADOW_MIN = 0.6;
const SHADOW_MAX = 0.97;
const SHADOW_CHROMA = 10;
/** so nah am Grund (aber dunkler) zählt ein Pixel immer als Schatten-Rest */
const SHADOW_NEAR = 10;
const SHADOW_STEP = 3;
/** Schritt auf dem geglätteten Bild (gründliche Schatten-Suche) */
const SHADOW_STEP_SOFT = 2;
/** so viel vom übrigen Teil darf wie Schatten aussehen, damit die gründliche Suche benutzt wird */
const SHADOW_LOOKALIKE = 0.12;
/** mehr als 35 % des Teils „Schatten“? Dann ist es kein Schatten, sondern das Teil selbst */
const SHADOW_MAX_SHARE = 0.35;
/** Kante ohne echten Farbsprung: unter diesem Unterschied innen/außen */
const WEAK_STEP = 12;
/** ganz gleichmäßiger Grund: dort reicht schon ein kleiner, aber sauberer Sprung (Off-White-Hose auf Hellgrau) */
const WEAK_STEP_TIGHT = 5;
/** mehr als 45 % der Kante so schwach (bei hellem Teil) → normales Foto statt Freisteller */
const WEAK_EDGE_MAX = 0.45;
const WEAK_DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
/** so verschieden vom Grund ist ein klar andersfarbiges Teil (Median) */
const CLEAR_CONTRAST = 45;
/** bis zu diesem Unterschied wird der fertige Freisteller geprüft und notfalls neu gemacht (lightCutout.ts) */
const LIGHT_CONTRAST = 62;

/*
 * Tempo (Davin 24.12.): Auf dem iPhone läuft das ohne schnellen Übersetzer, und solange hier gerechnet wird, steht die
 * App still. Darum in den inneren Schleifen: keine kleinen Listen und Funktionen pro Pixel, feste Zahlenfelder als
 * Stapel, und weichgezeichnet wird nur, wo es gebraucht wird. Das Ergebnis ist Byte für Byte dasselbe wie vorher.
 */

/** Vom Rand aus alles füllen, was die Hintergrundfarbe hat (bis tol) */
function floodBackground(w: number, h: number, edge: number[], diff: ArrayLike<number>, tol: number): Uint8Array {
  const n = w * h;
  const isBg = new Uint8Array(n);
  const stack = new Int32Array(n);
  let size = 0;
  for (const i of edge)
    if (!isBg[i] && diff[i] <= tol) {
      isBg[i] = 1;
      stack[size++] = i;
    }
  while (size) {
    const i = stack[--size];
    const x = i % w;
    if (x > 0 && !isBg[i - 1] && diff[i - 1] <= tol) {
      isBg[i - 1] = 1;
      stack[size++] = i - 1;
    }
    if (x < w - 1 && !isBg[i + 1] && diff[i + 1] <= tol) {
      isBg[i + 1] = 1;
      stack[size++] = i + 1;
    }
    if (i >= w && !isBg[i - w] && diff[i - w] <= tol) {
      isBg[i - w] = 1;
      stack[size++] = i - w;
    }
    if (i + w < n && !isBg[i + w] && diff[i + w] <= tol) {
      isBg[i + w] = 1;
      stack[size++] = i + w;
    }
  }
  return isBg;
}

/** mittlerer Wert der ersten `size` Werte (auf 1/16 genau; gezählt statt sortiert, das ist schneller) */
function middle(values: Float64Array, size: number): number {
  if (!size) return 0;
  const bins = new Int32Array(512 * 16);
  for (let i = 0; i < size; i++) bins[Math.floor((values[i] + 256) * 16)]++;
  let at = 0;
  for (let sum = bins[0]; sum <= size / 2; sum += bins[at]) at++;
  return at / 16 - 256;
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

/**
 * Hintergrund als glatte Fläche: viele Shops fotografieren auf einem Farbverlauf (z. B. oben heller, unten dunkler).
 * Aus den Randpixeln wird pro Farbkanal ein sanfter Verlauf berechnet (Teile, die den Rand berühren, zählen nicht mit).
 * Ergebnis: erwartete Hintergrundfarbe an jeder Stelle + wie gut der Rand dazu passt.
 */
function fitBackground(data: Uint8Array, w: number, h: number, edge: number[]) {
  const m = edge.length;
  // je Randpixel: 1, x, y, x², y², xy
  const pos = new Float64Array(m * 6);
  edge.forEach((i, j) => {
    const x = (i % w) / w;
    const y = (i - (i % w)) / w / h;
    pos.set([1, x, y, x * x, y * y, x * y], j * 6);
  });
  const keep = new Uint8Array(m).fill(1);
  let coef: number[][] = [];
  const residuals = new Float64Array(m);
  const measure = () => {
    for (let j = 0; j < m; j++) {
      let worst = 0;
      for (let c = 0; c < 3; c++) {
        const k = coef[c];
        let sum = 0;
        for (let t = 0; t < 6; t++) sum += pos[j * 6 + t] * k[t];
        const off = Math.abs(sum - data[edge[j] * 4 + c]);
        if (off > worst) worst = off;
      }
      residuals[j] = worst;
    }
  };
  for (let round = 0; round < 3; round++) {
    // die Randpunkte sind für alle drei Farben gleich
    const A = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
    const b = [0, 1, 2].map(() => new Array<number>(6).fill(0));
    for (let j = 0; j < m; j++) {
      if (!keep[j]) continue;
      const at = j * 6;
      for (let r = 0; r < 6; r++) {
        const v = pos[at + r];
        for (let c = 0; c < 3; c++) b[c][r] += v * data[edge[j] * 4 + c];
        const row = A[r];
        for (let k = 0; k < 6; k++) row[k] += v * pos[at + k];
      }
    }
    const next = b.map((right) => solve(A, right));
    if (next.some((k) => !k)) return null;
    coef = next as number[][];
    measure();
    const kept = residuals.filter((_, j) => keep[j] === 1).sort();
    const limit = Math.max(3, (kept[Math.floor(kept.length * 0.8)] ?? 0) * 2.5);
    for (let j = 0; j < m; j++) keep[j] = residuals[j] <= limit ? 1 : 0;
  }
  /** erwarteter Hintergrund für jedes Pixel (r, g, b hintereinander) und der größte Abstand der drei Farben dazu */
  const plane = new Float32Array(w * h * 3);
  const diff = new Float64Array(w * h);
  for (let c = 0; c < 3; c++) {
    const k = coef[c];
    for (let y = 0, i = 0, p = c, d = c; y < h; y++) {
      const fy = y / h;
      // Zeile für Zeile: a + b·x + c·x²
      const a = k[0] + k[2] * fy + k[4] * fy * fy;
      const b = (k[1] + k[5] * fy) / w;
      const q = k[3] / w / w;
      for (let x = 0; x < w; x++, i++, p += 3, d += 4) {
        const v = a + (b + q * x) * x;
        plane[p] = v;
        const off = data[d] > v ? data[d] - v : v - data[d];
        if (off > diff[i]) diff[i] = off;
      }
    }
  }
  return { residuals, plane, diff };
}

/**
 * Weiche Schatten neben dem Teil (grau, etwas dunkler als der Grund, ganz sanfter Übergang) zum Hintergrund zählen.
 * Kanten eines Kleidungsstücks sind nie so sanft – dort hört das Füllen auf.
 * Würde dabei viel vom Teil verschwinden (z. B. weiße Hose auf Hellgrau), bleibt alles wie vorher (Regel 6c).
 */
function dropShadows(data: Uint8Array, w: number, h: number, isBg: Uint8Array, bg: Float32Array, nearOk: boolean, blur: Blur): void {
  const shadowish = (i: number) => {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const k = (r + g + b + 1) / (bg[i * 3] + bg[i * 3 + 1] + bg[i * 3 + 2] + 1);
    // ganz schwacher Rest-Schatten (fast Grund-Farbe, aber knapp über der Füll-Toleranz) gehört auch dazu –
    // sonst bleibt zwischen Schatten und Grund ein heller Streifen stehen (Davin 17.12.: weißer Rand unter Hut/Schuhen).
    // Nur bei klar andersfarbigen Teilen: bei weißen Teilen sehen ihre eigenen Schatten-Stellen genauso aus (Regel 6c).
    const max =
      nearOk && r - bg[i * 3] <= 0 && g - bg[i * 3 + 1] <= 0 && b - bg[i * 3 + 2] <= 0 && bg[i * 3] - r <= SHADOW_NEAR
        ? 1
        : SHADOW_MAX;
    if (k < SHADOW_MIN || k > max) return false;
    return (
      Math.abs(r / k - bg[i * 3]) <= SHADOW_CHROMA &&
      Math.abs(g / k - bg[i * 3 + 1]) <= SHADOW_CHROMA &&
      Math.abs(b / k - bg[i * 3 + 2]) <= SHADOW_CHROMA
    );
  };
  const n = w * h;
  const stack = new Int32Array(n);
  const added = new Int32Array(n);
  /** füllt in `seen`, neue Pixel stehen in added[0 … Rückgabe] */
  const fill = (px: ArrayLike<number>, need: ((i: number) => void) | null, seen: Uint8Array, maxStep: number): number => {
    let size = border(isBg, 1, w, h, stack);
    let count = 0;
    while (size) {
      const i = stack[--size];
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        let to = i;
        if (side === 0) {
          if (x === 0) continue;
          to = i - 1;
        } else if (side === 1) {
          if (x === w - 1) continue;
          to = i + 1;
        } else if (side === 2) {
          to = i - w;
          if (to < 0) continue;
        } else {
          to = i + w;
          if (to >= n) continue;
        }
        if (seen[to]) continue;
        if (need) {
          need(i);
          need(to);
        }
        const a = i * 4;
        const b = to * 4;
        if (!within(px[a] - px[b], maxStep) || !within(px[a + 1] - px[b + 1], maxStep) || !within(px[a + 2] - px[b + 2], maxStep))
          continue;
        if (!shadowish(to)) continue;
        seen[to] = 1;
        added[count++] = to;
        stack[size++] = to;
      }
    }
    return count;
  };
  const item = countItem(isBg);
  // wie bisher: Schritt ≤ 3 auf dem echten Bild
  const careful = new Uint8Array(isBg);
  const some = fill(data, null, careful, SHADOW_STEP) <= item * SHADOW_MAX_SHARE;
  // Gründlicher (Schritt auf leicht geglättetem Bild – sonst stoppt JPEG-Rauschen den Schatten gleich am Anfang):
  // nur, wenn das Teil selbst kaum „schattenartige“ Stellen hat (dunkle oder farbige Teile). Bei weißen/grauen
  // Teilen sehen beschattete Stellen IM Teil (Ferse eines weißen Schuhs) wie Schatten aus → dort vorsichtig bleiben.
  const thorough = new Uint8Array(isBg);
  const more = fill(blur.px, blur.need, thorough, SHADOW_STEP_SOFT);
  if (more && more <= item * SHADOW_MAX_SHARE) {
    let rest = 0;
    let look = 0;
    for (let i = 0; i < n; i += 3) {
      if (thorough[i] || (some && careful[i])) continue;
      rest++;
      if (shadowish(i)) look++;
    }
    if (look <= rest * SHADOW_LOOKALIKE) isBg.set(thorough);
  }
  if (some) for (let i = 0; i < n; i++) if (careful[i]) isBg[i] = 1;
}

/** so viel ändert sich glatter Grund über 4 Pixel höchstens; ohne grundfarbene Stellen am Schuh darf es mehr sein */
const SMOOTH_STEP = 2;
const SMOOTH_WIDE = 3.5;
const SMOOTH_ALIKE = 0.07;
/** auf so viel seines Umrisses darf ein Schuh höchstens ohne jede Kante in den Grund übergehen (echte Fotos: bis 6 %) */
const SMOOTH_FADE = 0.12;

/**
 * Wie floodBackground, aber nur durch glatten Grund: auch eine schwache Kante (weißes Leder auf Hellgrau) hält auf.
 * null = der Schuh läuft weich in den Grund aus, da hält nichts auf.
 */
function floodSmooth(w: number, h: number, edge: number[], open: Uint8Array, diff: ArrayLike<number>, tol: number, { px, need }: Blur) {
  const n = w * h;
  const step = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % w;
    const l = x > 1 ? i - 2 : i;
    const r = x < w - 2 ? i + 2 : i;
    const u = i >= 2 * w ? i - 2 * w : i;
    const d = i + 2 * w < n ? i + 2 * w : i;
    need(l); need(r); need(u); need(d);
    let most = 0;
    for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(px[l * 4 + c] - px[r * 4 + c]), Math.abs(px[u * 4 + c] - px[d * 4 + c]));
    step[i] = most;
  }
  const flood = (max: number) => {
    const rough = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (!open[i] || step[i] > max) rough[i] = 1;
    // nicht durch eine Lücke in der Kante, und am Ende zurück bis an die Kante (3 Pixel daneben merkt man sie schon)
    const mask = floodBackground(w, h, edge, morph(rough, w, h, 1, false), 0);
    const near = morph(mask, w, h, 4, false);
    for (let i = 0; i < n; i++) if (near[i] && open[i]) mask[i] = 1;
    // Krümel, die am Rand stehen bleiben (Bildrauschen)
    const opened = morph(morph(mask, w, h, 3, false), w, h, 3, true);
    for (let i = 0; i < n; i++) if (opened[i] && open[i]) mask[i] = 1;
    return mask;
  };
  let mask = flood(SMOOTH_WIDE);
  let own = 0;
  let alike = 0;
  for (let i = 0; i < n; i++)
    if (!mask[i]) {
      own++;
      if (diff[i] <= tol) alike++;
    }
  if (alike >= own * SMOOTH_ALIKE) mask = flood(SMOOTH_STEP);
  const sharp = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (step[i] > SMOOTH_STEP) sharp[i] = 1;
  const close = morph(sharp, w, h, 2, false);
  const list = new Int32Array(n);
  const rim = border(mask, 0, w, h, list);
  let fades = 0;
  for (let k = 0; k < rim; k++) if (!close[list[k]]) fades++;
  return fades > rim * SMOOTH_FADE ? null : mask;
}

/** höchstens `max` auseinander (in beide Richtungen) */
const within = (d: number, max: number) => d <= max && d >= -max;

/**
 * 3×3-Mittelwert (nur RGB), erst waagrecht, dann senkrecht. Gerechnet wird nur für die Pixel, die jemand braucht:
 * need(i) füllt px an dieser Stelle. source = vorher dieses Pixel der Vorlage bereitstellen (für doppeltes Glätten).
 */
function lazyBlur(data: Uint8Array, w: number, h: number, source?: (i: number) => void) {
  const px = new Float32Array(w * h * 4);
  const done = new Uint8Array(w * h);
  const need = (i: number) => {
    if (done[i]) return;
    done[i] = 1;
    const x = i % w;
    const y = (i - x) / w;
    const left = x > 0 ? 4 : 0;
    const right = x < w - 1 ? 4 : 0;
    const nx = 1 + (left ? 1 : 0) + (right ? 1 : 0);
    const up = y > 0 ? w : 0;
    const down = y < h - 1 ? w : 0;
    const ny = 1 + (up ? 1 : 0) + (down ? 1 : 0);
    if (source)
      for (let r = -up; r <= down; r += w) {
        source(i + r);
        if (left) source(i + r - 1);
        if (right) source(i + r + 1);
      }
    for (let at = i * 4; at < i * 4 + 3; at++) {
      let sum = 0;
      for (let p = at - up * 4; p <= at + down * 4; p += w * 4)
        sum += data[p] + (left ? data[p - 4] : 0) + (right ? data[p + 4] : 0);
      px[at] = sum / (nx * ny);
    }
  };
  return { px, need };
}
type Blur = ReturnType<typeof lazyBlur>;

/** Löcher: Grund, der ganz vom Teil umschlossen ist (im Taschen-Henkel, zwischen den Hosenbeinen) */
const HOLE_MIN = 0.0015;
/** …und nur, wenn rundherum bloß ein schmaler Streifen ist (Henkel, Riemen): höchstens 8 % der Bildgröße bis zum Grund.
 * Ein heller Druck mitten auf einem dunklen Pullover bleibt so immer ganz (Regel 6c). */
const HOLE_RIM = 0.08;
/** so viel Rauschen darf beim Füllen des Lochs sein; so tief im Teil wird der Kontrast gemessen; so viel vom Rand muss schmal sein */
const HOLE_NOISE = 12;
const HOLE_DEPTH = 3;
const HOLE_THIN = 0.25;
const HOLE_THIN_SHOES = 0.6;
/** echter Grund im Loch ist glatt; weiße Sohlen, Schnürsenkel und Stoff haben Struktur und Schattierung (Regel 6c) */
const HOLE_CLEAN = 0.05;
/** so groß ist ein Loch mindestens, so schmal das Teil daneben höchstens (Anteil der Bildgröße), auf so viel vom Rand, so unruhig darf es sein */
interface HoleKind {
  min: number;
  rim: number;
  thin: number;
  rough: number;
}
const HOLE_WIDE: HoleKind = { min: HOLE_MIN, rim: HOLE_RIM, thin: HOLE_THIN, rough: HOLE_CLEAN };
/** Schuhe: auch kleine Schlaufen und Riemchen (dort mischt sich mehr vom Leder hinein), dafür fast ringsum ganz schmal:
 * ein weißes Logo hat rundherum Leder */
const HOLE_LOOP: HoleKind = { min: 0.00015, rim: 0.0375, thin: 0.85, rough: 0.4 };
/** Kleidung und Taschen: kleine Aufhänger, Riemen und Schnallen dicht am Rand (ein Etikett im Kragen hat Struktur und bleibt) */
const HOLE_BAND: HoleKind = { min: 0.0002, rim: 0.022, thin: 0.5, rough: HOLE_CLEAN };

/**
 * Vom Rand aus kommt das Füllen nicht in umschlossene Flächen (Henkel einer Tasche, Lücke zwischen den Hosenbeinen):
 * die blieben weiß stehen (Davin 16.12. 23:09). Solche Flächen werden auch entfernt – aber nur, wenn sie genau
 * Hintergrundfarbe haben und rundherum ein klar andersfarbiges Teil ist (weißes Shirt mit Naht bleibt ganz, Regel 6c).
 */
function dropHoles(
  w: number,
  h: number,
  isBg: Uint8Array,
  diff: Float64Array,
  tol: number,
  { min, rim, thin, rough: roughest }: HoleKind = HOLE_WIDE,
): number[] {
  const size = w * h;
  // JPEG-Rauschen mitten im Loch darf das Loch nicht in Stücke teilen (sonst zählen die Rausch-Punkte als „Rand“)
  const grow = Math.max(tol * 2, HOLE_NOISE);
  const owner = new Int32Array(size).fill(-1);
  /** zu welcher Fläche ein Pixel zuletzt als Rand / als Schicht darüber gezählt wurde */
  const seen = new Int32Array(size).fill(-1);
  const near = (i: number) => {
    const x = i % w;
    return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].filter((n) => n >= 0 && n < size);
  };
  // wie weit ist jedes Pixel vom äußeren Grund entfernt (nur bis zur Rand-Breite; erst, wenn es ein Loch geben könnte)
  let dist: Int32Array | null = null;
  const reach = Math.max(3, Math.round(rim * Math.max(w, h)));
  /** innen am zweiten Henkel: noch nirgends schmal, vielleicht aber, sobald das Loch daneben leer ist */
  let waiting: { ring: number[]; region: Int32Array }[] = [];
  let found = false;
  /** alles, was hier Grund geworden ist */
  const gone: number[] = [];
  const region = new Int32Array(size);
  for (let start = 0; start < size; start++) {
    if (isBg[start] || owner[start] >= 0 || diff[start] > tol) continue;
    const ring: number[] = [];
    let count = 1;
    region[0] = start;
    owner[start] = start;
    for (let k = 0; k < count; k++) {
      const i = region[k];
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        const n = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (n < 0 || n >= size || isBg[n]) continue;
        if (diff[n] <= grow) {
          if (owner[n] < 0) {
            owner[n] = start;
            region[count++] = n;
          }
        } else if (owner[n] !== start && seen[n] !== start) {
          seen[n] = start;
          ring.push(n);
        }
      }
    }
    if (count < size * min || !ring.length) continue;
    let rough = 0;
    let inside = 0;
    for (let k = 0; k < count; k++) {
      const i = region[k];
      // direkt am Teil mischt sich dessen Farbe hinein: nur innen messen (enge Lücke zwischen Hosenbeinen, Taschen-Henkel)
      if (
        owner[i - 1] !== start || owner[i + 1] !== start || owner[i - 2] !== start || owner[i + 2] !== start ||
        owner[i - w] !== start || owner[i + w] !== start || owner[i - 2 * w] !== start || owner[i + 2 * w] !== start
      )
        continue;
      inside++;
      if (diff[i] > tol) rough++;
    }
    const legs = isGap(region, count, w, h);
    if (!inside || rough > inside * (legs ? HOLE_CLEAN * 3 : roughest)) continue;
    // Kontrast ein paar Pixel tiefer im Teil messen: direkt am Loch liegen nur weiche Übergangs-Pixel
    let layer = ring;
    for (let step = 0; step < HOLE_DEPTH; step++) {
      const next: number[] = [];
      for (const i of layer)
        for (const n of near(i))
          if (!isBg[n] && owner[n] !== start && seen[n] !== start) {
            seen[n] = start;
            next.push(n);
          }
      if (!next.length) break;
      layer = next;
    }
    if (
      middle(
        Float64Array.from(layer, (i) => diff[i]),
        layer.length,
      ) < CLEAR_CONTRAST
    )
      continue;
    // schmaler Riemen auf wenigstens einem Teil des Randes (Henkel); ein Druck mitten im Pullover hat keinen
    dist ??= outsideDistance(w, h, isBg, reach);
    if (legs || isThin(ring, dist, thin)) {
      for (let k = 0; k < count; k++) {
        isBg[region[k]] = 1;
        gone.push(region[k]);
      }
      found = true;
    } else waiting.push({ ring, region: region.slice(0, count) });
  }
  // hinter einem Henkel liegt oft noch ein zweiter: jetzt zählt das erste Loch schon als Grund
  while (found && waiting.length) {
    found = false;
    const now = outsideDistance(w, h, isBg, reach);
    waiting = waiting.filter((hole) => {
      if (!isThin(hole.ring, now, thin)) return true;
      for (const i of hole.region) {
        isBg[i] = 1;
        gone.push(i);
      }
      found = true;
      return false;
    });
  }
  return gone;
}

const isThin = (ring: number[], dist: Int32Array, share: number) => ring.filter((i) => dist[i] >= 0).length >= ring.length * share;

/** Spalt zwischen zwei Hosenbeinen, die sich unten berühren (hoch, schmal, in der Mitte), oder zwischen Ärmel und Körper */
function isGap(region: Int32Array, count: number, w: number, h: number): boolean {
  let left = w;
  let right = 0;
  let top = h;
  let bottom = 0;
  for (let k = 0; k < count; k++) {
    const x = region[k] % w;
    const y = (region[k] - x) / w;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  const middle = (left + right) / 2 / w;
  const high = bottom - top;
  const wide = right - left;
  // unten zwischen den Beinen reicht auch ein kürzerer Spalt (Beine kreuzen sich am Saum)
  if (middle > 0.4 && middle < 0.6) return high >= h * (top > h * 0.5 ? 0.2 : 0.25) && high >= wide * 4;
  return (middle < 0.3 || middle > 0.7) && high >= h * 0.15 && wide >= w * 0.03 && high >= wide * 1.5;
}

/** heller Rand (harter Schatten, Spiegelung, Rest vom Grund) neben einem klar andersfarbigen Teil: höchstens so breit */
const HALO_MAX = 0.025;
/** so hell (im Verhältnis zum Grund) muss ein Rest-Pixel sein; darunter ist es dunkel genug und fällt kaum auf */
const HALO_MIN = 0.7;
/** hat das Teil selbst mehr als so viel solcher hellen, grauen Stellen (weiße Sohle, weiße Streifen), bleibt alles */
const HALO_LOOKALIKE = 0.02;

/**
 * Davin 17.12.: weiße Ränder neben dunklen Hosen und unter Stiefeln sollen IMMER weg. Das sind helle, graue
 * Pixel (Grund-Farbe, nur etwas dunkler) in einem schmalen Streifen am Rand des Teils, die das Füllen nicht
 * erreicht hat (harte Schattenkante). Sie werden vom Grund aus abgetragen – aber nur, wenn das Teil selbst
 * keine solchen hellen grauen Stellen hat (sonst könnten es weiße Sohlen oder Streifen sein, Regel 6c).
 */
function dropHalo(data: Uint8Array, w: number, h: number, isBg: Uint8Array, bg: Float32Array): void {
  const light = (i: number) => {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const k = (r + g + b + 1) / (bg[i * 3] + bg[i * 3 + 1] + bg[i * 3 + 2] + 1);
    if (k < HALO_MIN || k > 1.03) return false;
    return (
      Math.abs(r / k - bg[i * 3]) <= SHADOW_CHROMA &&
      Math.abs(g / k - bg[i * 3 + 1]) <= SHADOW_CHROMA &&
      Math.abs(b / k - bg[i * 3 + 2]) <= SHADOW_CHROMA
    );
  };
  const maxDepth = Math.max(2, Math.round(HALO_MAX * Math.max(w, h)));
  const n = w * h;
  let deepLight = 0;
  const deep = deepInside(isBg, w, h, maxDepth, (i) => {
    if (light(i)) deepLight++;
  });
  if (!deep || deepLight > deep * HALO_LOOKALIKE) return;
  // vom Grund aus nur durch helle graue Pixel, höchstens maxDepth tief
  const dist = outsideDistance(w, h, isBg, maxDepth);
  const stack = new Int32Array(n);
  let size = border(isBg, 1, w, h, stack);
  while (size) {
    const i = stack[--size];
    const x = i % w;
    for (let side = 0; side < 4; side++) {
      const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
      if (to < 0 || to >= n || isBg[to] || dist[to] < 0 || !light(to)) continue;
      isBg[to] = 1;
      stack[size++] = to;
    }
  }
}

/** Schuhe: so viel darf der Schatten unter der Sohle höchstens hoch sein (Anteil der Teil-Höhe) */
const SOLE_SHADOW_MAX = 0.12;
/** dunkler als das ist Sohle/Leder, kein Schatten */
const SOLE_SHADOW_MIN_K = 0.35;
/** Schatten wird nach oben gleichmäßig dunkler (geglättetes Bild): größerer Sprung nach unten = Kante */
const SOLE_SHADOW_STEP = 20;
/** …und nie deutlich heller (heller = weiße Sohle beginnt) */
const SOLE_SHADOW_RISE = 4;
/** Streifen, der oben wieder an den Grund stößt: nur Schatten, wenn er im Mittel sichtbar dunkler als der Grund ist */
const SOLE_SLIVER_K = 0.93;
/** so schmal (×2 px) sind Schatten-Zipfel neben/unter der Sohle */
const SOLE_SPUR = 6;
/** …nur im unteren Teil des Schuhs (dort liegt der Schatten) */
const SOLE_SPUR_ZONE = 0.35;

/** Randstreifen sind höchstens so breit (Anteil am Foto) */
const STRIP_MAX = 0.25;
/** …so gleichmäßig (je Farbkanal), der Grund dahinter auch, bis auf das Licht */
const STRIP_SAME = 4;
const STRIP_LIGHT = 24;
/** …und so verschieden sind beide mindestens (sonst ist es nur ein Verlauf) */
const STRIP_STEP = 12;
/** so viele Pixel verläuft der Übergang */
const STRIP_BLUR = 3;

/**
 * Manche Shops setzen ihr Foto mit einfarbigen Streifen am Rand auf ein Quadrat (Davin 24.12.: Hose auf Creme, links und
 * rechts weiß). Der Bildrand ist dann nicht der Grund, auf dem das Teil liegt, und der Schatten bliebe stehen → Streifen
 * weg, aber nur, wenn gleich dahinter überall Grund liegt (berührt das Teil den Streifen, ist das Foto abgeschnitten).
 */
function withoutStrips(img: Rgba): Rgba {
  const { data, width: w, height: h } = img;
  const differ = (a: number, b: number) =>
    Math.max(Math.abs(data[a] - data[b]), Math.abs(data[a + 1] - data[b + 1]), Math.abs(data[a + 2] - data[b + 2]));
  /** Linien vom Rand bis hinter den Streifen; at = Stelle im Bild für die k-te Linie, t-tes Pixel */
  const strip = (depth: number, length: number, at: (k: number, t: number) => number) => {
    const middle = length >> 1;
    const color = at(0, middle);
    let k = 1;
    while (k < depth * STRIP_MAX && differ(color, at(k, middle)) <= STRIP_SAME) k++;
    if (k >= depth * STRIP_MAX) return 0;
    k += STRIP_BLUR;
    for (let t = 0; t < length; t++)
      if (
        differ(color, at(0, t)) > STRIP_SAME ||
        differ(color, at(k, t)) < STRIP_STEP ||
        differ(at(k, middle), at(k, t)) > STRIP_LIGHT
      )
        return 0;
    return k;
  };
  const left = strip(w, h, (k, t) => (t * w + k) * 4);
  const right = strip(w, h, (k, t) => (t * w + w - 1 - k) * 4);
  const top = strip(h, w, (k, t) => (k * w + t) * 4);
  const bottom = strip(h, w, (k, t) => ((h - 1 - k) * w + t) * 4);
  if (!(left || right || top || bottom)) return img;
  const width = w - left - right;
  const height = h - top - bottom;
  const inner = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((y + top) * w + left) * 4;
    inner.set(data.subarray(from, from + width * 4), y * width * 4);
  }
  return { data: inner, width, height };
}

/**
 * Schuhe (Davin 17.12.: keine Hintergrundreste, nichts abgeschnitten): Der Schatten direkt unter der Sohle ist oft
 * hart und dunkel (zu dunkel für dropShadows). Spaltenweise von unten: graue Pixel, die nach oben gleichmäßig dunkler
 * werden, gehören zum Schatten, bis eine echte Kante kommt (dunkle Sohle, hellere Sohle, Farbe).
 * Reicht der „Schatten“ höher als ein Schatten sein kann, ist es der Schuh selbst → die Spalte bleibt.
 * Stößt er oben wieder an den Grund (schmaler Streifen), zählt er nur, wenn er klar dunkler ist (weiße Sohlen-Spitze bleibt).
 */
function peelShoeShadow(w: number, h: number, isBg: Uint8Array, bg: Float32Array, blur: Blur): void {
  const { px, need } = blur;
  let top = h;
  let bottom = -1;
  for (let i = 0; i < w * h; i++)
    if (!isBg[i]) {
      const y = Math.floor(i / w);
      if (y < top) top = y;
      bottom = y;
      // Rest der Zeile bringt nichts Neues
      i = (y + 1) * w - 1;
    }
  if (bottom < 0) return;
  const kOf = (i: number) => (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] + 1) / (bg[i * 3] + bg[i * 3 + 1] + bg[i * 3 + 2] + 1);
  const grey = (i: number) => {
    need(i);
    const k = kOf(i);
    if (k < SOLE_SHADOW_MIN_K || k > 1.01) return false;
    return (
      Math.abs(px[i * 4] / k - bg[i * 3]) <= SHADOW_CHROMA &&
      Math.abs(px[i * 4 + 1] / k - bg[i * 3 + 1]) <= SHADOW_CHROMA &&
      Math.abs(px[i * 4 + 2] / k - bg[i * 3 + 2]) <= SHADOW_CHROMA
    );
  };
  const lum = (i: number) => (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3;
  // von unten (Schatten unter der Sohle): jede Spalte ab dem ersten Teil-Pixel abtragen, solange es Schatten ist
  const maxUp = Math.max(3, Math.round((bottom - top + 1) * SOLE_SHADOW_MAX));
  const run = new Int32Array(maxUp + 1);
  for (let x = 0; x < w; x++) {
    let y = bottom;
    while (y >= top && isBg[y * w + x]) y--;
    let count = 0;
    let prev = -1;
    let edge = false;
    let reachedBg = false;
    let kSum = 0;
    for (; y >= top && count <= maxUp; y--) {
      const i = y * w + x;
      if (isBg[i]) {
        reachedBg = true;
        break;
      }
      const ok = grey(i) && (prev < 0 || (lum(i) <= lum(prev) + SOLE_SHADOW_RISE && lum(prev) - lum(i) <= SOLE_SHADOW_STEP));
      if (!ok) {
        edge = true;
        break;
      }
      run[count++] = i;
      kSum += kOf(i);
      prev = i;
    }
    if (count && (edge || (reachedBg && kSum / count <= SOLE_SLIVER_K))) for (let k = 0; k < count; k++) isBg[run[k]] = 1;
  }
  const ground = clearUnderSole(w, h, isBg, bg, blur, top, bottom);
  const low = Math.round(bottom - (bottom - top + 1) * SOLE_SPUR_ZONE);
  // schmale Schatten-Zipfel, die zwischen den Spalten stehen bleiben: Öffnen mit Radius 6 im unteren Drittel, aber nur graue
  // Schatten-Pixel gehen weg (dünne Schnürsenkel, Farbe, dunkles Leder bleiben)
  const opened = morph(morph(isBg, w, h, SOLE_SPUR, false), w, h, SOLE_SPUR, true);
  for (let i = low * w; i < w * h; i++) if (opened[i] && !isBg[i] && (grey(i) || ground?.(i))) isBg[i] = 1;
}

/** dunkler oder farbiger als das (Anteil vom Grund, Unterschied der Farbkanäle) ist Sohle und kein Boden */
const UNDER_K = 0.42;
const UNDER_TINT = 16;
const UNDER_COLOUR = 30;
/** so hoch darf der Rest höchstens sein (Anteil der Schuhhöhe, höchstens das 1,5-Fache der höchsten Spalte), so breit (px) ist der Übergang zur Sohle */
const UNDER_MAX = 0.1;
const UNDER_TALL = 1.5;
const UNDER_EDGE = 4;
/** auf so viel der Breite muss die Sohle unten dunkel oder farbig sein, so wenig vom Schuh darf selbst wie Boden aussehen */
const UNDER_SOLE = 0.6;
/** …und auf so viel der Breite ganz ohne Rest darunter */
const UNDER_SOLID = 0.4;
const UNDER_LOOKALIKE = 0.12;
/** neben dem Schuh wird nur geräumt, wenn er selbst gar nichts Helles hat (sonst ist es die Seite einer hellen Sohle) */
const UNDER_DARK_ONLY = 0.02;
/** …oder wenn das Stück auf so viel seiner Höhe an Dunkles grenzt */
const UNDER_BESIDE = 0.8;
/** ein Zehntel davon ist so hell (Anteil vom Grund): die beleuchtete Seite einer grauen Sohle ist überall dunkler */
const UNDER_BRIGHT = 0.72;
const UNDER_BRIGHT_SHARE = 0.1;
/** so hell ist es sicher Boden; dunkler darf es kaum farbig sein (graue und fliederfarbene Sohlen, Davin: nichts vom Schuh) */
const UNDER_SURE = 0.85;
const UNDER_PALE = 8;
/** …und eine Fläche, deren Helligkeit weniger als so viel schwankt, ist kein Schatten */
const UNDER_FLAT = 0.05;
/** so genau (px) muss die dunkle Sohle daneben weitergehen, sonst wäre es eine weiße Zwischensohle */
const UNDER_JOINT = 5;
/** vor flachen Absätzen: so breit höchstens (Anteil der Schuhbreite), so dick der dunkle Strich am Boden, so langsam wird es heller */
const UNDER_ARCH = 0.45;
const UNDER_LINE = 14;
const UNDER_LINE_K = 0.5;
const UNDER_FADE = 24;

/** wie farbig gegenüber dem Grund bei Helligkeit k */
function colourAt(px: Float32Array, plane: Float32Array, i: number, k: number): number {
  const r = px[i * 4] - k * plane[i * 3];
  const g = px[i * 4 + 1] - k * plane[i * 3 + 1];
  const b = px[i * 4 + 2] - k * plane[i * 3 + 2];
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/**
 * Unter einer dunklen oder farbigen Sohle ist alles Helle, Graue nur noch Boden: Wo die Sohle vorne hochgeht oder der flache
 * Absatz beginnt, liegt zwischen ihr und dem Schatten oft ein heller Keil (Davin 27.12.). peelShoeShadow hält ihn für den
 * Anfang einer weißen Sohle. Zurück kommt, was bei diesem Schuh sicher Boden ist, oder null (helle Sohle, viel Weiß am Schuh).
 */
function clearUnderSole(w: number, h: number, isBg: Uint8Array, plane: Float32Array, { px, need }: Blur, top: number, bottom: number) {
  const height = bottom - top + 1;
  // zwei Schuhe übereinander (von oben fotografiert): gemessen wird nur einer, ein hoher Absatzschuh ist in keiner Spalte ganz hoch
  let tall = 0;
  for (let x = 0; x < w; x++) {
    let y = bottom;
    while (y > top && isBg[y * w + x]) y--;
    const from = y;
    while (y > top && !isBg[y * w + x]) y--;
    tall = Math.max(tall, from - y);
  }
  const maxUp = Math.max(4, Math.round(Math.min(height, tall * UNDER_TALL) * UNDER_MAX));
  const low = Math.max(1, Math.round(bottom - height * SOLE_SPUR_ZONE));
  const lum = (i: number) => {
    need(i);
    return px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
  };
  const share = (i: number) => lum(i) / (plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2] + 1);
  const colour = (i: number, k: number) => colourAt(px, plane, i, k);
  const ground = (i: number) => {
    const k = share(i);
    return k >= UNDER_K && k <= REST_MAX && colour(i, k) <= UNDER_TINT;
  };
  /** schwarzer Schatten ohne Farbe (eine Laufsohle aus Gummi ist farbig) */
  const shadow = (i: number) => share(i) < UNDER_LINE_K && colour(i, share(i)) <= UNDER_TINT;
  const sole = (i: number) => {
    const k = share(i);
    return k < UNDER_K || colour(i, k) >= UNDER_COLOUR;
  };
  /** je Spalte: unterstes Pixel und so viel Boden darüber */
  const foot = new Int32Array(w);
  const count = new Int32Array(w);
  /** …danach kommt: 1 = Sohle, 2 = nur noch Grund; 3 = Durchblick über dem dunklen Strich */
  const kind = new Uint8Array(w);
  /** Stücke unter dem Schuh, durch Grund von ihm getrennt (Spalte, unten, bis) */
  const loose: [number, number, number][] = [];
  let columns = 0;
  let solid = 0;
  let near = 0;
  for (let x = 0; x < w; x++) {
    for (let y = bottom; ; ) {
      while (y >= low && isBg[y * w + x]) y--;
      if (y < low) break;
      let end = y;
      while (end >= low && !isBg[end * w + x]) end--;
      let to = y;
      while (to > end && ground(to * w + x)) to--;
      let above = end;
      while (above >= low && isBg[above * w + x]) above--;
      const piece = y - end;
      if (above >= low && (piece <= EDGE_PEEL || (to === end && piece <= maxUp))) {
        if (y > to) loose.push([x, y, to]);
        y = end;
        continue;
      }
      columns++;
      foot[x] = y;
      count[x] = y - to;
      if (to === end && end >= low) kind[x] = 2;
      else for (let k = 0; k < UNDER_EDGE && to - k >= top; k++) if (sole((to - k) * w + x)) kind[x] = 1;
      if (kind[x] === 1 && count[x] < 3) solid++;
      if (kind[x] === 1 && count[x] <= maxUp) near++;
      break;
    }
  }
  if (!columns || solid < columns * UNDER_SOLID || near < columns * UNDER_SOLE) return null;
  let own = 0;
  let same = 0;
  for (let y = top; y <= bottom; y += 4)
    for (let i = y * w; i < (y + 1) * w; i += 4)
      if (!isBg[i]) {
        own++;
        if (ground(i)) same++;
      }
  let beside = 0;
  for (let x = 0; x < w; x++) if (kind[x] === 2) beside += count[x];
  const darkOnly = same - beside / 16 <= own * UNDER_DARK_ONLY;
  /** heller Boden: ab `least` nur ohne Farbe */
  const bright = (i: number, k: number, least: number) => k >= UNDER_SURE || (k >= least && colour(i, k) <= UNDER_PALE);
  /** Spalten räumen, wenn das Stück heller Boden ist (ohne die untersten Pixel, dort mischt sich die Kante mit dem Grund) */
  const clear = (from: number, to: number, least = UNDER_BRIGHT) => {
    let light = 0;
    let inner = 0;
    let most = 0;
    let sum = 0;
    let squares = 0;
    for (let c = from; c <= to; c++)
      for (let up = EDGE_PEEL + 1; up < count[c]; up++, inner++) {
        const i = (foot[c] - up) * w + c;
        const k = share(i);
        if (bright(i, k, least)) light++;
        most = Math.max(most, k);
        sum += k;
        squares += k * k;
      }
    if (!inner || light < inner * UNDER_BRIGHT_SHARE) return;
    // Schatten läuft aus; eine gleichmäßige Fläche, die nirgends so hell wie der Grund wird, ist eine Seite vom Schuh
    if (most < UNDER_SURE && squares / inner - (sum / inner) ** 2 < UNDER_FLAT * UNDER_FLAT) return;
    for (let c = from; c <= to; c++) for (let k = 0; k < count[c]; k++) isBg[(foot[c] - k) * w + c] = 1;
  };
  const solidAt = (x: number) => x >= 0 && x < w && kind[x] === 1 && count[x] < 3;
  /** Unterkante der Sohle, wenn der Boden darunter weg ist */
  const edge = (x: number) => foot[x] - count[x];
  const wedge = (x: number) => x < w && kind[x] === 1 && count[x] > 0 && count[x] <= maxUp;
  /** Stück neben dem Schuh, das auf ganzer Höhe an eine dunkle Sohle oder einen dunklen Absatz grenzt */
  const besideDark = (from: number, to: number) =>
    [
      [from, from - UNDER_EDGE],
      [to, to + UNDER_EDGE],
    ].some(([own, next]) => {
      if (next < 0 || next >= w || kind[next] !== 1) return false;
      let dark = 0;
      for (let k = 0; k < count[own]; k++) if (sole((foot[own] - k) * w + next)) dark++;
      return dark >= count[own] * UNDER_BESIDE;
    });
  for (let x = 0; x < w; x++) {
    if (kind[x] === 2) {
      let end = x;
      while (end + 1 < w && kind[end + 1] === 2) end++;
      if (darkOnly || (end - x >= UNDER_EDGE && besideDark(x, end))) for (let c = x; c <= end; c++) clear(c, c);
      x = end;
      continue;
    }
    if (!wedge(x)) continue;
    let end = x;
    while (wedge(end + 1) && Math.abs(edge(end + 1) - edge(end)) <= UNDER_JOINT) end++;
    const joins = (a: number, b: number) => solidAt(b) && Math.abs(edge(a) - edge(b)) <= UNDER_JOINT;
    if (joins(x, x - 1) || joins(end, end + 1) || solidAt(x) || solidAt(end)) clear(x, end);
    x = end;
  }
  // die losen Stücke sind Schatten, außer sie gehen zur Seite in eine helle Sohle über
  const paint = ([x, from, to]: [number, number, number], value: number) => {
    for (let y = from; y > to; y--) isBg[y * w + x] = value;
  };
  for (const piece of loose) paint(piece, 1);
  for (const [side, pieces] of [[-1, loose], [1, [...loose].reverse()]] as const)
    for (const piece of pieces) {
      const [x, from, to] = piece;
      let light = 0;
      for (let y = from; y > to; y--) if (x + side >= 0 && x + side < w && !isBg[y * w + x + side] && ground(y * w + x + side)) light++;
      if (light * 2 > from - to) paint(piece, 0);
    }
  // flacher Absatz: unten der dunkle Strich, mit dem der Schuh auf dem Boden steht, darüber heller Boden, darüber die Sohle
  for (let x = 0; x < w; x++) {
    if (kind[x] !== 1) continue;
    let y = foot[x];
    while (y >= low && isBg[y * w + x]) y--;
    foot[x] = y;
    count[x] = 0;
    while (foot[x] - y < EDGE_PEEL && !shadow(y * w + x)) y--; // weiche Kante unter dem Strich
    const start = y;
    while (y >= low && foot[x] - y <= UNDER_LINE && !isBg[y * w + x] && shadow(y * w + x)) y--;
    const line = y;
    while (y >= low && !isBg[y * w + x] && ground(y * w + x) && lum(y * w + x) - lum((y + 1) * w + x) <= UNDER_FADE * 3) y--;
    const to = y;
    while (y >= low && isBg[y * w + x]) y--;
    if (line < start && to < line && y >= low && !ground(y * w + x)) {
      count[x] = foot[x] - to;
      kind[x] = 3;
    }
  }
  const arches: [number, number][] = [];
  let arch = 0;
  for (let x = 0; x < w; x++) {
    if (kind[x] !== 3) continue;
    const from = x;
    while (x + 1 < w && kind[x + 1] === 3) x++;
    if (x - from >= columns * UNDER_ARCH) continue;
    arches.push([from, x]);
    for (let c = from; c <= x; c++) arch += count[c];
  }
  // hat der Schuh sonst viel Helles, könnte es zu ihm gehören
  if (same - (beside + arch) / 16 > own * UNDER_LOOKALIKE) return null;
  for (const [from, to] of arches) clear(from, to, UNDER_SURE);
  return darkOnly ? (i: number) => ground(i) && share(i) >= UNDER_BRIGHT : null;
}

/** Durchblick unter dem Schuh: so groß (Anteil am Bild; unter dunklem Leder reicht weniger), und so viel vom Rand muss passen */
const ARCH_MIN = 0.0004;
const ARCH_MIN_DARK = 0.0001;
const ARCH_DARK = 0.6;
const ARCH_BLACK = 0.25;
const ARCH_FITS = 0.94;
/** schwarzer Strich, mit dem der Schuh auf dem Boden steht: so dick höchstens, davor wird es so weit und so stark dunkler */
const ARCH_LINE = 8;
const ARCH_FADE = 30;
const ARCH_FADE_K = 0.6;
/** …und die Fläche selbst ist genau so hell wie der Grund */
const ARCH_BRIGHT = 0.98;

/**
 * Zwischen Absatz und Sohle sieht man den Grund, unten schließt oft der Schatten auf dem Boden die Fläche ab. Dann kommt das
 * Füllen von außen nicht hinein, und sie blieb hell stehen (Davin 27.12.: „dass kein Rand mehr übrig bleibt“).
 * Grund ist so eine helle, glatte Fläche nur, wenn links, rechts und darüber Schuh ist und darunter nichts mehr: eine weiße
 * Sohle reicht bis an die Außenkante, unter einer weißen Zwischensohle liegt noch die Laufsohle. Bei flachen Absätzen liegt
 * darunter oft ein schwarzer Schattenstrich: der zählt nur, wenn die Fläche bis dorthin langsam dunkler wird.
 */
function clearArches(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array, blur: Blur): void {
  const n = w * h;
  const { px, need } = blur;
  const { tint, flat } = groundLook(w, h, plane, blur);
  /** 1 = heller Grund oder Schatten, 2 = dazu hell und glatt */
  const look = new Uint8Array(n);
  // wo der Schuh selbst liegt: je Zeile von links und rechts, je Spalte von oben und unten
  const left = new Int32Array(h).fill(w);
  const right = new Int32Array(h).fill(-1);
  const top = new Int32Array(w).fill(h);
  const bottom = new Int32Array(w).fill(-1);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (isBg[i]) continue;
      // schwarzes Leder ist sicher Schuh: spart das Glätten
      const black = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2] < (plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2]) * ARCH_BLACK;
      const k = black ? 0 : tint(i);
      if (k >= SOLE_SHADOW_MIN_K && k <= REST_MAX) {
        look[i] = k >= REST_MIN && flat(i) ? 2 : 1;
        continue;
      }
      if (x < left[y]) left[y] = x;
      right[y] = x;
      if (y < top[x]) top[x] = y;
      bottom[x] = y;
    }
  let first = 0;
  let last = right.length - 1;
  while (first < last && right[first] < 0) first++;
  while (last > first && right[last] < 0) last--;
  /** ab hier abwärts liegt der Boden, darüber ist ein schmaler dunkler Strich eine Schlaufe */
  const low = last - (last - first + 1) * SOLE_SPUR_ZONE;
  const seen = new Uint8Array(n);
  const area = new Int32Array(n);
  const lum = (i: number) => px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
  /** wie hell im Verhältnis zum Grund, egal in welcher Farbe */
  const share = (i: number) => lum(i) / Math.max(1, plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2]);
  /** Kommt unter der Fläche nur noch weicher Schatten und dann der schmale schwarze Strich auf dem Boden? */
  const onLine = (x: number, to: number) => {
    if (to < low) return false;
    let i = (to + 1) * w + x;
    let fade = 0;
    for (; i < n && look[i] && !isBg[i]; i += w) fade++;
    if (!fade || fade > ARCH_FADE || share(i - w) > ARCH_FADE_K) return false;
    let thick = 0;
    for (; i < n && !isBg[i]; i += w) if (!look[i]) thick++;
    return thick <= ARCH_LINE;
  };
  for (let start = 0; start < n; start++) {
    if (look[start] !== 2 || seen[start]) continue;
    seen[start] = 1;
    area[0] = start;
    let size = 1;
    /** je Zeile bzw. Spalte: von, bis */
    const rows = new Map<number, [number, number]>();
    const cols = new Map<number, [number, number]>();
    for (let k = 0; k < size; k++) {
      const i = area[k];
      const x = i % w;
      const y = (i - x) / w;
      const row = rows.get(y);
      if (!row) rows.set(y, [x, x]);
      else if (x < row[0]) row[0] = x;
      else if (x > row[1]) row[1] = x;
      const col = cols.get(x);
      if (!col) cols.set(x, [y, y]);
      else if (y < col[0]) col[0] = y;
      else if (y > col[1]) col[1] = y;
      for (let side = 0; side < 4; side++) {
        const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (to < 0 || to >= n || seen[to] || look[to] !== 2) continue;
        seen[to] = 1;
        area[size++] = to;
      }
    }
    if (size < n * ARCH_MIN_DARK) continue;
    const sides = [...rows].filter(([y, [from, to]]) => left[y] < from && right[y] > to).length;
    if (sides < rows.size * ARCH_FITS) continue;
    let bright = 0;
    let colour = 0;
    for (let k = 0; k < size; k++) {
      const s = share(area[k]);
      bright += s;
      colour += colourAt(px, plane, area[k], s);
    }
    // grau und farbig: die helle Kante einer Sohle
    if (bright < size * UNDER_SURE && colour > size * UNDER_PALE) continue;
    let dark = 0;
    let open = 0;
    let line = 0;
    for (const [x, [from, to]] of cols) {
      if (top[x] >= from) continue;
      let up = from;
      while (look[(up - 1) * w + x] || isBg[(up - 1) * w + x]) up--;
      const leather = Math.max(top[x], up - 4) * w + x;
      need(leather);
      if (share(leather) < ARCH_DARK) dark++;
      if (bottom[x] < to) open++;
      else if (onLine(x, to)) line++;
    }
    const onDark = dark >= cols.size * ARCH_FITS;
    if (!onDark && size < n * ARCH_MIN) continue;
    if (open + (onDark && bright >= size * ARCH_BRIGHT ? line : 0) < cols.size * ARCH_FITS) continue;
    for (let k = 0; k < size; k++) isBg[area[k]] = 1;
    // darunter liegt nur noch Schatten; daneben der schmale, dunklere Saum bis zum Schuh
    for (const [x, [, to]] of cols) {
      const all = onLine(x, to);
      for (let i = (to + 1) * w + x; i < n && !isBg[i] && (all || look[i]); i += w) { isBg[i] = 1; area[size++] = i; }
    }
    for (let from = 0, end = size, depth = 0; depth < REST_SEAM; depth++, end = size)
      for (; from < end; from++) {
        const i = area[from];
        const x = i % w;
        for (let side = 0; side < 4; side++) {
          const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
          if (to < 0 || to >= n || isBg[to] || !look[to] || lum(to) > lum(i) + 6) continue;
          isBg[to] = 1;
          area[size++] = to;
        }
      }
  }
}

export function keyOutBackground(img: Rgba, tol = TOLERANCE, shoes = false): Rgba | null {
  const { data, width: w, height: h } = shoes ? img : withoutStrips(img);
  if (w < 8 || h < 8 || data.length < w * h * 4) return null;

  // Randpixel → Hintergrundfarbe
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  // Hintergrund = sanfter Verlauf (einfarbig ist der Sonderfall davon)
  const bow = fitBackground(data, w, h, edge);
  if (!bow) return null;
  const fit = studioBackdrop(data, w, h, edge, bow) ?? bow;
  const bgPlane = fit.plane;
  // Abstand jedes Pixels zum erwarteten Grund (größter der drei Farbkanäle)
  const diff = fit.diff;
  const plainEdge = fit.residuals.filter((r) => r <= tol).length / edge.length;
  if (plainEdge < 0.6) return null;

  // Wie gleichmäßig ist der Hintergrund? Ganz gleichmäßig → knapp freistellen (weiße Hose auf Hellgrau bleibt ganz).
  const uniform = fit.residuals.filter((r) => r <= 2).length / edge.length;
  // leicht verrauschter Verlauf: Toleranz nach dem Rauschen am Rand (statt gleich der groben Toleranz)
  const noise = fit.residuals.slice().sort()[Math.floor(edge.length * 0.9)] ?? tol;
  // Schuhe: knapp freistellen, sonst läuft der Grund durch weiße Sohlen/Kragen ins Innere (Logo-Etikett fiel weg)
  const used =
    uniform >= 0.95 || (shoes && uniform >= 0.8)
      ? TIGHT
      : uniform >= 0.8
        ? MEDIUM
        : Math.min(tol, Math.max(MEDIUM, Math.ceil(noise * 2.5)));
  const isBg = floodBackground(w, h, edge, diff, used);
  const blur = lazyBlur(data, w, h);
  const peelSeam = (mask: Uint8Array) => {
    const peeled = new Uint8Array(mask);
    peelToItem(data, w, h, peeled, bgPlane, blur);
    if (countItem(peeled) >= countItem(mask) * (1 - PEEL_MAX_LOSS)) mask.set(peeled);
  };
  /** entfernter Grund in Schlaufen, Aufhängern und zwischen Riemchen */
  let loops: number[] = [];
  const done = (mask: Uint8Array | null) => {
    if (!mask) return null;
    const peel = (cut: Uint8Array) => {
      if (itemTone(w * h, data, cut, bgPlane) >= TONED_ITEM) peelSeam(cut);
    };
    const light = !shoes && itemContrast(w * h, mask, diff) < LIGHT_CONTRAST;
    const redone = light ? redoLight(data, w, h, bgPlane, mask, peel) : null;
    const best = redone?.isBg ?? mask;
    const torn = (light && closeCracks(best, diff, w, h)) || (fit !== bow && !shoes && losesStraps(best, w, h));
    const cut = finish(data, w, h, best, bgPlane, light, loops);
    return cut && (redone?.bad || torn || (shoes && cutByPhoto(data, w, h, isBg, diff))) ? { ...cut, cropped: true } : cut;
  };
  growSpotlight(data, w, h, isBg, bgPlane, diff, blur);
  const clearItem = itemContrast(w * h, isBg, diff) >= CLEAR_CONTRAST;
  // Schuhe ohne den schwachen Rest-Schatten: weiße Sohlen im Halbschatten sehen genauso aus (die Schuh-Regel unten
  // nimmt den Schatten unter der Sohle stattdessen spaltenweise weg)
  dropShadows(data, w, h, isBg, bgPlane, clearItem && !shoes, blur);
  // nicht bei weißen und cremefarbenen Teilen: glatter Stoff sieht dort genauso aus wie Grund (Regel 6c)
  const toned = !shoes && itemTone(w * h, data, isBg, bgPlane) >= TONED_ITEM;
  if (shoes || clearItem || toned) dropRemnants(data, w, h, isBg, bgPlane, !shoes && clearItem, toned, blur);
  if (used > MEDIUM) {
    // Unruhiger Hintergrund: frisst das normale Freistellen sichtbar vom Teil weg (helles Teil auf hellem Grund)?
    // Dann lieber kein Freisteller (die App zeigt das normale Foto) als ein zerschnittenes Teil.
    // (Schatten zählen bei beiden Varianten nicht zum Teil)
    const careful = floodBackground(w, h, edge, diff, 6);
    dropShadows(data, w, h, careful, bgPlane, clearItem, blur);
    // Deutlich andersfarbiges Teil (z. B. brauner Mantel auf hellem Verlauf)? Dann geht nichts vom Teil verloren.
    const contrast = itemContrast(w * h, careful, diff);
    const lost = countItem(careful) - countItem(isBg);
    if (contrast < CLEAR_CONTRAST && lost > countItem(careful) * 0.01) {
      const soft = softKey(data, w, h, edge, bgPlane, blur);
      // Schuhe: Der grobe Weg ließ einen hellen Rand, die Fläche am Absatz und den Schatten stehen (Davin 27.12.)
      const smooth = shoes && soft ? floodSmooth(w, h, edge, isBg, diff, used, blur) : null;
      if (!smooth) return done(soft);
      isBg.set(smooth);
    }
  }
  // Schuhe: nur Schlaufen (ringsum schmal), kein weißes Etikett auf der Zunge
  const holes = dropHoles(w, h, isBg, diff, used, shoes ? { ...HOLE_WIDE, thin: HOLE_THIN_SHOES } : HOLE_WIDE);
  if (clearItem) dropHalo(data, w, h, isBg, bgPlane);
  else if (!shoes && itemTone(w * h, data, isBg, bgPlane) >= TONED_ITEM) {
    // Farbiges, aber helles Teil auf ähnlich hellem Grund (hellblaues Hemd auf Creme): der weiche Schatten-Saum
    // daneben ist farblos und bleibt sonst als Creme-Rand stehen (Live-Test 19.12.) → wie beim zweiten Freisteller
    // von außen abtragen, was farblos und nicht heller als der Grund ist. Frisst das zu viel, bleibt es wie vorher.
    peelSeam(isBg);
  }
  if (shoes) {
    clearArches(data, w, h, isBg, bgPlane, blur);
    // nicht bei weißen Schuhen: zwischen weißen Schnürsenkeln sieht das Leder genauso aus wie Grund (Regel 6c)
    loops = clearItem ? [...holes, ...dropHoles(w, h, isBg, diff, Math.min(used, MEDIUM), HOLE_LOOP)] : holes;
    peelShoeShadow(w, h, isBg, bgPlane, blur);
  } else if (clearItem) {
    loops = dropHoles(w, h, isBg, diff, Math.min(used, MEDIUM), HOLE_BAND);
    dropDarkShadow(data, w, h, isBg, bgPlane, blur);
    dropShadowRest(data, w, h, isBg, bgPlane, blur);
  }
  dropSpecks(isBg, w, h);
  // Helles Teil auf hellem Grund, und an der neuen Kante ist meist gar keine echte Kante (nur Grund-Verlauf oder
  // mitten im Stoff abgeschnitten)? Dann lieber das normale Foto als ein angefressenes Teil oder ein Schattenrand (Regel 6c).
  const weak =
    weakEdgeShare(data, w, h, isBg, used <= TIGHT ? WEAK_STEP_TIGHT : WEAK_STEP) > WEAK_EDGE_MAX &&
    itemContrast(w * h, isBg, diff) < CLEAR_CONTRAST;
  return done(weak ? softKey(data, w, h, edge, bgPlane, blur) : isBg);
}

/** ab diesem Abstand zum Grund ist es sicher Schuh und kein Schatten */
const CROP_CONTRAST = 25;
/** Schuh am Bildrand: so lang (Anteil der Höhe) muss er ihn berühren; knapp beschnittene ganze Schuhe kommen auf 0,08 */
const CROP_BORDER = 0.12;
/** aufgefüllter Rand: auf so viel der Höhe fängt das eigentliche Foto genau an derselben Linie an… */
const CROP_LINE = 0.3;
/** …und so lang liegt der Schuh an dieser Linie an; ganze Schuhe kommen dabei höchstens auf eine Linie von 0,2 */
const CROP_TOUCH = 0.05;

/**
 * Hat schon der Shop den Schuh links oder rechts abgeschnitten (Davin 24.12.: „nur zur Hälfte zu sehen“)?
 * Entweder läuft er aus dem Foto heraus, oder das Foto wurde danach mit einem einfarbigen Streifen verbreitert:
 * dann endet der Schuh mitten im Bild an einer schnurgeraden Linie. Oben und unten zählt nicht, Schäfte und Sohlen sind gerade.
 */
function cutByPhoto(data: Uint8Array, w: number, h: number, isBg: Uint8Array, diff: ArrayLike<number>): boolean {
  return [false, true].some((right) => {
    const at = (y: number, d: number) => y * w + (right ? w - 1 - d : d);
    /** längstes Stück der Höhe, auf dem `hit` gilt (Anteil) */
    const longest = (hit: (y: number) => boolean) => {
      let best = 0;
      for (let y = 0, run = 0; y < h; y++) best = Math.max(best, (run = hit(y) ? run + 1 : 0));
      return best / h;
    };
    const shoeAt = (y: number, d: number, far: (i: number) => number) =>
      [0, 1, 2].some((k) => !isBg[at(y, d + k)] && far(at(y, d + k)) > CROP_CONTRAST);
    if (longest((y) => shoeAt(y, 0, (i) => diff[i])) >= CROP_BORDER) return true;

    // mittlere Farbe des Streifens ganz außen (Median)
    const [r, g, b] = [0, 1, 2].map((c) => Uint8Array.from({ length: h }, (_, y) => data[at(y, 0) * 4 + c]).sort()[h >> 1]);
    const off = (i: number) => Math.max(Math.abs(data[i * 4] - r), Math.abs(data[i * 4 + 1] - g), Math.abs(data[i * 4 + 2] - b));
    /** Anteil der Höhe, der hier nicht mehr die Farbe des Streifens hat */
    const share: number[] = [];
    const reach = Math.floor(w / 3);
    for (let d = 0; d < reach && (share[d - 8] ?? 0) <= 0.03; d++) {
      let other = 0;
      for (let y = 0; y < h; y++) if (off(at(y, d)) > 3) other++;
      share.push(other / h);
    }
    let line = 0;
    let jump = 0;
    for (let d = 1; d + 1 < share.length; d++)
      if (share[d + 1] - share[d - 1] > jump) {
        jump = share[d + 1] - share[d - 1];
        line = d;
      }
    return jump >= CROP_LINE && longest((y) => shoeAt(y, line + 1, off)) >= CROP_TOUCH;
  });
}

/** Reste vom Grund: höchstens so viel dunkler / heller als der erwartete Grund */
const REST_MIN = 0.55;
const REST_MAX = 1.05;
const REST_SKIP = 0.35;
/** …und so glatt (Unterschied über 4 Pixel auf dem geglätteten Bild) */
const REST_SMOOTH = 12;
/** so breit muss der Weg sein, auf dem weitergefüllt wird: durch eine Lücke in der Kante einer hellen Sohle passt das nicht */
const REST_REACH = 3;
/** so breit (px) ist der Saum zwischen Rest und Teil höchstens */
const REST_SEAM = 8;
/** hat das Teil selbst so gut wie nichts Helles, Graues, wird auch in engen Winkeln geräumt, bis zu diesem Anteil der Bildgröße tief */
const REST_FLOOR_MAX = 0.75;
const REST_CLEAR = 0.05;
const REST_STRIPES = 0.88;
/** cremefarbene Streifen und Einsätze zählen beim Teil selbst als „sieht aus wie Grund“ */
const REST_LOOSE = 18;
const REST_CORNER = 0.06;
/** so viel vom übrigen Teil darf selbst wie Grund aussehen */
const REST_LOOKALIKE = 0.3;

/** dunkler als das ist kein Schatten mehr; so viel vom Teil darf höchstens über der Grenze liegen */
const REST_DARKEST = 0.47;
const REST_FLOOR_SHARE = 0.02;
/** graue und schwarze Teile: harter, dunkler Schatten nur neben wirklich schwarzem, mattem Stoff */
const REST_BLACK = 0.36;

/** Stichprobe (jedes 4. Pixel in beide Richtungen) tiefer als `depth` im Teil; zurück kommt, wie viele es sind */
function deepInside(isBg: Uint8Array, w: number, h: number, depth: number, visit: (i: number) => void): number {
  const cols = Math.floor(w / 4);
  const rows = Math.floor(h / 4);
  const small = new Uint8Array(cols * rows);
  for (let y = 0, at = 0; y < rows; y++) for (let x = 0; x < cols; x++) small[at++] = isBg[(y * w + x) * 4];
  const dist = outsideDistance(cols, rows, small, Math.round(depth / 4));
  let count = 0;
  for (let y = 0, at = 0; y < rows; y++)
    for (let x = 0; x < cols; x++, at++) {
      if (dist[at] >= 0) continue;
      count++;
      visit((y * w + x) * 4);
    }
  return count;
}

/** dunkelste Helligkeit (Anteil vom Grund), ab der tief im Teil höchstens 2 % genauso grau sind */
function shadowFloor(isBg: Uint8Array, w: number, h: number, depth: number, tint: (i: number) => number): number {
  const bins = new Int32Array(100);
  const count = deepInside(isBg, w, h, depth, (i) => bins[Math.min(99, Math.floor(tint(i) * 80))]++);
  if (!count) return 1;
  let above = 0;
  let b = 99;
  while (b > 0 && above + bins[b] <= count * REST_FLOOR_SHARE) above += bins[b--];
  return (b + 1) / 80 + 0.04;
}

/** Sieht ein Pixel aus wie Grund oder Schatten auf dem Grund? (geglättetes Bild) */
function groundLook(w: number, h: number, plane: Float32Array, { px, need }: Blur) {
  const n = w * h;
  /** wie hell im Verhältnis zum Grund (1 = gleich hell); 0 = andere Farbe, also kein Grund und kein Schatten */
  const tint = (i: number, loose = false) => {
    need(i);
    const r = px[i * 4];
    const g = px[i * 4 + 1];
    const b = px[i * 4 + 2];
    const k = (r + g + b + 1) / (plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2] + 1);
    // fast so hell wie der Grund: dann auch fast genau seine Farbe (gelbliche Sohle, cremefarbene Streifen sind Teil)
    const tone = loose ? REST_LOOSE : Math.min(SHADOW_CHROMA, 3 + Math.abs(1 - k) * 40);
    return within(r / k - plane[i * 3], tone) && within(g / k - plane[i * 3 + 1], tone) && within(b / k - plane[i * 3 + 2], tone) ? k : 0;
  };
  /** glatt wie Grund (erst nach tint: das Pixel muss schon geglättet sein) */
  const flat = (i: number) => {
    const k = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] + 1) / (plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2] + 1);
    const step = Math.min(REST_SMOOTH, 6 + Math.abs(1 - k) * 25);
    const x = i % w;
    const l = x > 1 ? i - 2 : i;
    const r = x < w - 2 ? i + 2 : i;
    const u = i >= 2 * w ? i - 2 * w : i;
    const d = i + 2 * w < n ? i + 2 * w : i;
    need(l); need(r); need(u); need(d);
    for (let c = 0; c < 3; c++)
      if (!within(px[l * 4 + c] - px[r * 4 + c], step) || !within(px[u * 4 + c] - px[d * 4 + c], step)) return false;
    return true;
  };
  return { tint, flat };
}

function dropRemnants(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array, seams: boolean, coloured: boolean, { px, need }: Blur): void {
  const n = w * h;
  const { tint, flat } = groundLook(w, h, plane, { px, need });
  const ground = (i: number) => {
    const k = tint(i);
    return k >= REST_MIN && k <= REST_MAX;
  };
  // 1 = begehbar (Grund oder glatter Rest)
  const way = new Uint8Array(isBg);
  const like = new Uint8Array(n);
  let more = false;
  for (let i = 0; i < n; i++) {
    // viel zu dunkel für einen Schatten (schwarze Hose): gar nicht erst glätten
    if (isBg[i] || data[i * 4 + 1] < plane[i * 3 + 1] * REST_SKIP || !ground(i)) continue;
    like[i] = 1;
    if (!flat(i)) continue;
    way[i] = 1;
    more = true;
  }
  // nur breite Wege: Weg schrumpfen, füllen, wieder wachsen
  const stack = new Int32Array(n);
  let size = 0;
  let grown = isBg;
  if (more) {
    const wide = morph(way, w, h, REST_REACH, true); // Teil wächst = Weg schrumpft
    const reach = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (isBg[i] && wide[i]) reach[i] = 1;
    size = border(reach, 1, w, h, stack);
    while (size) {
      const i = stack[--size];
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (to < 0 || to >= n || reach[to] || !wide[to]) continue;
        reach[to] = 1;
        stack[size++] = to;
      }
    }
    grown = morph(reach, w, h, REST_REACH, false);
  }
  let rest = 0;
  let look = 0;
  let gone = 0;
  const left = new Uint8Array(isBg);
  for (let i = 0; i < n; i++) {
    if (isBg[i]) continue;
    if (grown[i] && way[i]) {
      left[i] = 1;
      gone++;
      continue;
    }
    rest++;
    if (like[i]) look++;
  }
  // weißes oder hellgraues Teil: dort sieht der Stoff selbst aus wie Grund
  if (look > rest * REST_LOOKALIKE) return;
  // Hat das Teil innen selbst so gut wie nichts Graues in Schatten-Helligkeit, wird auch in engen Winkeln geräumt
  // (Schritt einer Hose, unter dem Arm) und harter Schatten neben dem Teil geht mit weg
  const corner = Math.round(REST_CORNER * Math.max(w, h));
  const deep = seams ? shadowFloor(left, w, h, corner, (i) => tint(i, true)) : 1;
  const everywhere = seams && (deep < REST_FLOOR_MAX || (look <= rest * REST_CLEAR && deep < REST_STRIPES));
  // graue und schwarze Teile haben am Rand oft hellere Falten: dort nur, was sicher heller ist als das Teil
  const darkest = deep < REST_FLOOR_MAX ? Math.max(deep, coloured || deep <= REST_BLACK ? REST_DARKEST : REST_MIN) : REST_MIN;
  if (!gone && !everywhere) return;
  // Saum zwischen Rest und Teil: der Schatten wird zum Teil hin dunkler; wird es wieder heller, beginnt eine helle Sohle
  const depth = new Uint8Array(n);
  size = 0;
  for (let i = 0; i < n; i++) if (grown[i] && way[i] && !isBg[i]) { isBg[i] = 1; stack[size++] = i; }
  // Teil ohne eigene helle, graue Stellen: auch enge Winkel (Schritt einer Hose, unter dem Arm) leer räumen
  if (everywhere) {
    const list = new Int32Array(n);
    const end = border(isBg, 1, w, h, list);
    for (let k = 0; k < end; k++) { need(list[k]); stack[size++] = list[k]; }
  }
  const reachSeam = everywhere ? corner : REST_SEAM;
  const lum = (i: number) => px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
  const dark = (i: number) => {
    // auch ungeglättet hell genug: sonst ginge vom dunklen Teil rundherum 1 px mit weg (dünne Riemen)
    if (data[i * 4 + 1] < plane[i * 3 + 1] * (darkest - 0.05)) return false;
    const k = tint(i);
    return k >= darkest && k <= REST_MAX;
  };
  for (let from = 0; from < size; from++) {
    const i = stack[from];
    if (depth[i] >= reachSeam) continue;
    const x = i % w;
    for (let side = 0; side < 4; side++) {
      const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
      if (to < 0 || to >= n || isBg[to] || !(everywhere ? dark(to) : like[to] && lum(to) <= lum(i) + 6)) continue;
      isBg[to] = 1;
      depth[to] = depth[i] + 1;
      stack[size++] = to;
    }
  }
}

/** dunkler Schatten: so dunkel (Anteil vom Grund) wird er am Teil mindestens und höchstens */
const DARK_MIN = 0.3;
const DARK_MAX = 0.68;
/** etwas heller darf er nur gleich neben so einer Stelle sein */
const DARK_NEXT = 0.8;
/** so hell ist der Grund, bei dem der Schatten anfängt */
const DARK_START = 0.88;
/** so weich (je Farbkanal und Pixel) wird der Schatten dunkler; die Kante eines Teils ist auch geglättet viel steiler */
const DARK_STEP = 18;
/** mitten im Schatten (Kernschatten zwischen Hosenbeinen) geht es schneller, aber nur heller als alles Graue im Teil */
const DARK_CORE = 28;
/** so viel Farbstich hat der Schatten höchstens (bei H&M ist er am Teil leicht warm) */
const DARK_TINT = 15;
/** höchstens so breit (Anteil der Bildgröße) */
const DARK_WIDTH = 0.1;
/** direkt dahinter muss das deutlich dunklere Teil kommen */
const DARK_ITEM = 0.75;
/** so viel vom Inneren des Teils darf selbst hellgrau sein */
const DARK_LOOKALIKE = 0.2;
/** so viele Zeilen müssen es mindestens sein (sonst ist es eine Falte), so große Lücken stören nicht */
const DARK_LINES = 20;
const DARK_GAP = 10;

/**
 * Dunkler Schatten neben dunklen Teilen (Davin 24.12.: grauer Saum links an Polo und Mantel, Fotos von H&M). Er wird vom
 * Grund aus weich immer dunkler und bricht dann hart zum Teil ab. Zeile für Zeile und Spalte für Spalte kommt nur weg,
 * was genau so aussieht: Borten, weiße Streifen und Bänder haben schon zum Grund hin eine harte Kante (Regel 6c).
 */
function dropDarkShadow(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array, { px, need }: Blur): void {
  const lum = (i: number) => px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
  const ground = (i: number) => plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2];
  const shade = (i: number) => {
    // auch ungeglättet hell genug: sonst ginge vom dunklen Teil rundherum 1 px mit weg
    if (data[i * 4 + 1] < plane[i * 3 + 1] * DARK_MIN) return false;
    need(i);
    const k = lum(i) / ground(i);
    if (k < DARK_MIN || k > 1) return false;
    for (let c = 0; c < 3; c++) if (!within(px[i * 4 + c] - k * plane[i * 3 + c], DARK_TINT)) return false;
    return true;
  };
  const maxDepth = Math.round(DARK_WIDTH * Math.max(w, h));
  // hellgraues Teil: seine Falten sehen genauso aus wie ein Schatten auf dem Grund (Regel 6c)
  let light = 0;
  const deep = deepInside(isBg, w, h, maxDepth / 2, (i) => {
    if (shade(i) && lum(i) > ground(i) * DARK_MAX) light++;
  });
  if (light > deep * DARK_LOOKALIKE) return;
  const floor = shadowFloor(isBg, w, h, maxDepth / 2, (i) => (shade(i) ? lum(i) / ground(i) : 0));
  /** so viel dunkler darf Pixel i höchstens sein als der Weg davor */
  const step = (i: number, before: number) =>
    (before < ground(i) * DARK_START && lum(i) > ground(i) * floor ? DARK_CORE : DARK_STEP) * 3;
  /** Teil: deutlich dunkler als der Schatten oder eine andere Farbe */
  const item = (i: number, shadow: number) => {
    need(i);
    if (isBg[i]) return false;
    const k = lum(i) / ground(i);
    let tint = 0;
    for (let c = 0; c < 3; c++) tint = Math.max(tint, Math.abs(px[i * 4 + c] - k * plane[i * 3 + c]));
    return lum(i) < shadow * DARK_ITEM || tint > DARK_TINT * 2;
  };
  const found = new Uint8Array(w * h);
  /** eine Zeile (oder Spalte) ab `from` in Richtung `dir`, `room` Pixel bis zum Bildrand */
  const walk = (from: number, dir: number, room: number, mask: Uint8Array) => {
    need(from);
    let last = lum(from);
    // schon der Weg vom hellen Grund bis hierher muss weich sein, sonst ist es die (angeschnittene) Kante des Teils
    for (let i = from, k = 0; lum(i) < ground(i) * DARK_START; i -= dir, k++) {
      if (k > maxDepth || !isBg[i - dir]) return;
      need(i - dir);
      if (lum(i - dir) - lum(i) > step(i, lum(i - dir))) return;
    }
    let length = 0;
    const end = Math.min(maxDepth, room - 5);
    while (length < end) {
      const i = from + dir * (length + 1);
      if (isBg[i] || !shade(i) || last - lum(i) > step(i, last) || lum(i) > last + SHADOW_STEP * 3) break;
      last = Math.min(last, lum(i));
      length++;
    }
    // dunkel genug schon kurz vor der Kante: die silberne Fassung einer Uhr wird erst direkt an der Kante dunkel
    const near = from + dir * (length - 2);
    if (length < 3 || length >= end || lum(near) > ground(near) * DARK_NEXT) return;
    const kind = lum(near) > ground(near) * DARK_MAX ? 1 : 2;
    const inner = from + dir * (length + 4);
    if (!item(inner, last)) return;
    // die geglättete Kante selbst: bis zur Mitte zwischen Schatten und Teil
    for (let k = 0; k < 2 && shade(from + dir * (length + 1)) && lum(from + dir * (length + 1)) > (last + lum(inner)) / 2; k++) length++;
    for (let k = 1; k <= length; k++) mask[from + dir * k] = kind;
  };
  /** quer zur Richtung: Lücken bis DARK_GAP schließen, Stücke ohne DARK_LINES wirklich dunkle Zeilen fallen weg */
  const settle = (mask: Uint8Array, lines: number, line: number, across: number, count: number) => {
    for (let l = 0; l < lines; l++) {
      let start = -1;
      let end = -1;
      let dark = 0;
      const keep = () => {
        if (dark >= DARK_LINES) for (let k = start; k <= end; k++) found[l * line + k * across] = 1;
      };
      for (let k = 0; k < count; k++) {
        const i = l * line + k * across;
        if (!mask[i]) continue;
        let joined = start >= 0 && k - end <= DARK_GAP;
        for (let g = end + 1; joined && g < k; g++) joined = isBg[l * line + g * across] === 1 || shade(l * line + g * across);
        if (!joined) {
          keep();
          start = k;
          dark = 0;
        }
        if (mask[i] === 2) dark++;
        end = k;
      }
      keep();
    }
  };
  const rows = new Uint8Array(w * h);
  const cols = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (!isBg[i]) continue;
      if (x + 1 < w && !isBg[i + 1]) walk(i, 1, w - 1 - x, rows);
      if (x > 0 && !isBg[i - 1]) walk(i, -1, x, rows);
      if (y + 1 < h && !isBg[i + w]) walk(i, w, h - 1 - y, cols);
      if (y > 0 && !isBg[i - w]) walk(i, -w, y, cols);
    }
  settle(rows, w, 1, w, h);
  settle(cols, h, w, 1, w);
  for (let i = 0; i < w * h; i++) if (found[i]) isBg[i] = 1;
}

/** weicher Schattenrand: so wenig ändert sich das Bild quer über die Kante des Freistellers (an einem Teil viel mehr) */
const FADE_STEP = 14;
/** so weit außen und innen neben der Kante wird verglichen */
const FADE_OUT = 4;
const FADE_IN = 3;
/** heller als das ist es eher eine weiße Borte auf weißem Grund */
const FADE_MAX = 0.94;
/** dunkler wird auch der Schatten im Schritt einer schwarzen Hose nicht */
const FADE_DARKEST = 0.15;
/** so wenig vom Inneren des Teils darf selbst grau wie ein Schatten sein: gestreifte und bunte Teile bleiben, wie sie sind */
const FADE_LOOKALIKE = 0.02;
/** so viele Randpixel und so große Flecken müssen es mindestens sein, so groß (Anteil vom Teil) höchstens */
const FADE_SEEDS = 10;
const FADE_PIECE = 20;
const FADE_AREA = 0.08;
/** ab diesem Unterschied beginnt hinter dem Schatten das Teil; das muss an der Hälfte seines Randes so sein */
const FADE_HARD = 30;
const FADE_HARD_SHARE = 0.5;
/** so viel vom Rand zum Grund hin muss weich sein: weiße Streifen am Ärmel und die feine Kante des Teils selbst sind es nicht */
const FADE_SOFT = 21;
const FADE_SOFT_SHARE = 0.15;

/**
 * Letzte Reste vom Schatten, vor allem der helle Keil zwischen dunklen Hosenbeinen (Davin 24.12.): Hier endet der
 * Freisteller mitten im weichen Schatten, also an keiner echten Kante, und erst dahinter kommt hart das Teil.
 */
function dropShadowRest(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array, { px, need }: Blur): void {
  const n = w * h;
  const dirs = [1, -1, w, -w];
  const lum = (i: number) => px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
  /** wie hell im Verhältnis zum Grund; 0 = eine andere Farbe, also kein Schatten */
  const tint = (i: number) => {
    need(i);
    const k = lum(i) / (plane[i * 3] + plane[i * 3 + 1] + plane[i * 3 + 2]);
    for (let c = 0; c < 3; c++) if (!within(px[i * 4 + c] - k * plane[i * 3 + c], DARK_TINT)) return 0;
    return k;
  };
  let darkest = DARK_MIN;
  const shade = (i: number) => {
    // auch ungeglättet: der Rand eines weißen Streifens auf schwarzem Stoff wird erst durch das Glätten grau
    const raw = data[i * 4 + 1] / plane[i * 3 + 1];
    if (raw < darkest || raw > FADE_MAX) return false;
    const k = tint(i);
    return k >= darkest && k <= FADE_MAX;
  };
  const apart = (a: number, b: number) => {
    need(a);
    need(b);
    return Math.max(Math.abs(px[a * 4] - px[b * 4]), Math.abs(px[a * 4 + 1] - px[b * 4 + 1]), Math.abs(px[a * 4 + 2] - px[b * 4 + 2]));
  };
  // Anfang: hier läuft die Kante des Freistellers durch weichen Schatten
  const mark = new Uint8Array(n);
  const queue: number[] = [];
  for (let y = FADE_OUT; y < h - FADE_OUT; y++)
    for (let x = FADE_OUT; x < w - FADE_OUT; x++) {
      const i = y * w + x;
      if (isBg[i]) continue;
      const soft = (s: number) => isBg[i - s] && isBg[i - s * FADE_OUT] && !isBg[i + s * FADE_IN] && apart(i - s * FADE_OUT, i + s * FADE_IN) < FADE_STEP;
      if (!dirs.some(soft) || !shade(i)) continue;
      mark[i] = 1;
      queue.push(i);
    }
  if (queue.length < FADE_SEEDS) return;
  let grey = 0;
  const deep = deepInside(isBg, w, h, FADE_STEP, (i) => {
    if (shade(i)) grey++;
  });
  if (grey > deep * FADE_LOOKALIKE) return;
  // schwarze Hose: der Schatten im Schritt ist fast schwarz, aber immer noch heller als alles im Teil
  darkest = Math.min(DARK_MIN, Math.max(FADE_DARKEST, shadowFloor(isBg, w, h, FADE_STEP, tint)));
  // von dort weiter, solange es gleichmäßig grau bleibt
  const inside = (i: number) => i >= 0 && i < n;
  for (let f = 0; f < queue.length; f++) {
    const i = queue[f];
    for (const s of dirs) {
      const j = i + s;
      if (!inside(j) || isBg[j] || mark[j] || !shade(j) || Math.abs(lum(i) - lum(j)) > FADE_STEP) continue;
      mark[j] = 1;
      queue.push(j);
    }
  }
  const most = countItem(isBg) * FADE_AREA;
  const seen = new Uint8Array(n);
  for (const start of queue) {
    if (seen[start]) continue;
    seen[start] = 1;
    const piece = [start];
    let hard = 0;
    let rim = 0;
    let soft = 0;
    let outer = 0;
    for (let f = 0; f < piece.length; f++)
      for (const s of dirs) {
        const j = piece[f] + s;
        if (!inside(j)) continue;
        if (mark[j]) {
          if (!seen[j]) piece.push(j);
          seen[j] = 1;
        } else if (isBg[j] && inside(piece[f] + s * FADE_OUT)) {
          outer++;
          if (apart(piece[f], piece[f] + s * FADE_OUT) < FADE_SOFT) soft++;
        } else if (!isBg[j] && inside(piece[f] + s * 5)) {
          rim++;
          if (apart(piece[f], piece[f] + s * 5) >= FADE_HARD) hard++;
        }
      }
    if (piece.length < FADE_PIECE || piece.length > most) continue;
    if (hard >= rim * FADE_HARD_SHARE && soft >= outer * FADE_SOFT_SHARE) for (const i of piece) isBg[i] = 1;
  }
}

/** Spot-Licht auf dem Grund: so viel ändert sich der (leicht geglättete) Grund höchstens von Pixel zu Pixel */
const SPOT_STEP = 1;
/** …so farblos ist er (wie PEEL_TONE gemessen), und so viel heller / dunkler als der vom Rand geschätzte Grund */
const SPOT_TONE = 4;
const SPOT_LIGHTER = 30;
const SPOT_DARKER = 4;

/**
 * Davin 21.12.: großes weißes Oval hinter einer grauen Hose, weiße eckige Fetzen um schwarze Stiefel. Manche Shops
 * fotografieren mit einem Spot-Licht: die Mitte des Grunds ist heller als sein Rand. Der vom Rand geschätzte Verlauf
 * trifft die Mitte darum nicht, und das knappe Füllen bleibt dort stehen. Darum vom Grund aus weiterfüllen, solange
 * es ganz glatt weitergeht (kein Sprung von Pixel zu Pixel – eine Kante des Teils ist nie so sanft) und die Farbe
 * farblos und nah am Grund bleibt. Nur wenn danach ein klar andersfarbiges Teil übrig bleibt: bei einem weißen Teil
 * auf hellem Grund bleibt alles wie vorher (Regel 6c).
 */
function growSpotlight(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array, diff: Float64Array, once: Blur): void {
  const n = w * h;
  // zweimal glätten (5×5): JPEG-Rauschen im Grund verschwindet, ein echter Sprung bleibt
  const rounded = new Uint8Array(n * 4);
  const { px: soft, need } = lazyBlur(rounded, w, h, (i) => {
    once.need(i);
    for (let at = i * 4; at < i * 4 + 3; at++) rounded[at] = Math.round(once.px[at]);
  });
  const ok = (i: number) => {
    const dr = soft[i * 4] - plane[i * 3];
    const dg = soft[i * 4 + 1] - plane[i * 3 + 1];
    const db = soft[i * 4 + 2] - plane[i * 3 + 2];
    const m = (dr + dg + db) / 3;
    return (
      m <= SPOT_LIGHTER &&
      m >= -SPOT_DARKER &&
      within(dr - m, SPOT_TONE) &&
      within(dg - m, SPOT_TONE) &&
      within(db - m, SPOT_TONE)
    );
  };
  const grown = new Uint8Array(isBg);
  const stack = new Int32Array(n);
  let size = border(isBg, 1, w, h, stack);
  let added = 0;
  while (size) {
    const i = stack[--size];
    const x = i % w;
    for (let side = 0; side < 4; side++) {
      const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
      if (to < 0 || to >= n || grown[to]) continue;
      need(i);
      need(to);
      const a = i * 4;
      const b = to * 4;
      if (
        !within(soft[a] - soft[b], SPOT_STEP) ||
        !within(soft[a + 1] - soft[b + 1], SPOT_STEP) ||
        !within(soft[a + 2] - soft[b + 2], SPOT_STEP) ||
        !ok(to)
      )
        continue;
      grown[to] = 1;
      added++;
      stack[size++] = to;
    }
  }
  if (!added || itemContrast(n, grown, diff) < CLEAR_CONTRAST) return;
  isBg.set(grown);
}

/** So viel vom Teil darf beim Abtragen der Kante ganz verschwinden (dünne Schnüre einer Tasche), sonst hängt sie in der Luft. */
const STRAPS_MAX = 0.005;

function losesStraps(isBg: Uint8Array, w: number, h: number): boolean {
  const kept = morph(morph(isBg, w, h, EDGE_PEEL, false), w, h, EDGE_PEEL + 1, true);
  let lost = 0;
  for (let i = 0; i < isBg.length; i++) if (!isBg[i] && kept[i]) lost++;
  return lost > countItem(isBg) * STRAPS_MAX;
}

/** so weit vom Loch liegt das Leder einer Schlaufe, die beim Abtragen der Kante ganz verschwinden kann (Pixel) */
const LOOP_REACH = 12;

/**
 * Ohne den Grund in der Mitte ist von einer Schlaufe an der Ferse nur ein dünner Strich übrig, und das Abtragen der Kante
 * nimmt ihn von beiden Seiten ganz weg. Hier kommt er zurück: in der Farbe seiner Mitte und so durchsichtig, wie sich dort
 * der Grund hineinmischt. So bleibt die Schlaufe ganz, ohne hellen Saum.
 */
function keepLoops(
  data: Uint8Array,
  out: Uint8Array,
  w: number,
  h: number,
  isBg: Uint8Array,
  bg: Float32Array,
  loops: number[],
  box: { minX: number; maxX: number; minY: number; maxY: number },
): void {
  // was vom Teil wirklich noch da ist, ohne lose Krümel
  const gone = new Uint8Array(w * h);
  for (let i = 0; i < gone.length; i++) gone[i] = out[i * 4 + 3] < 128 ? 1 : 0;
  const kept = morph(morph(gone, w, h, 1, false), w, h, EDGE_PEEL + 2, true);
  /** vom Start aus so viele Schritte weit durch das Teil */
  const spread = (from: number[], steps: number) => {
    const seen = new Set(from);
    let edge = from;
    for (let step = 0; step < steps; step++) {
      const next: number[] = [];
      for (const i of edge)
        for (const to of [i % w > 0 ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w])
          if (to >= 0 && to < w * h && !isBg[to] && !seen.has(to)) {
            seen.add(to);
            next.push(to);
          }
      edge = next;
    }
    return seen;
  };
  const lost = [...spread(loops, LOOP_REACH)].filter((i) => !isBg[i] && kept[i]);
  const far = (i: number) =>
    Math.abs(data[i * 4] - bg[i * 3]) + Math.abs(data[i * 4 + 1] - bg[i * 3 + 1]) + Math.abs(data[i * 4 + 2] - bg[i * 3 + 2]);
  // samt dem Übergang zum Schuh, sonst hängt die Schlaufe in der Luft
  for (const i of spread(lost, EDGE_PEEL + 1)) {
    const x = i % w;
    const y = (i - x) / w;
    let core = i;
    for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++)
      for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) {
        const j = yy * w + xx;
        if (!isBg[j] && far(j) > far(core)) core = j;
      }
    const alpha = Math.round((255 * far(i)) / Math.max(1, far(core)));
    if (alpha <= out[i * 4 + 3]) continue;
    out.set(data.subarray(core * 4, core * 4 + 3), i * 4);
    out[i * 4 + 3] = alpha;
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minY = Math.min(box.minY, y);
    box.maxY = Math.max(box.maxY, y);
  }
}

/** Kante weich machen, Saum entfernen und auf das Teil zuschneiden (gemeinsam für beide Freisteller) */
function finish(
  data: Uint8Array,
  w: number,
  h: number,
  isBg: Uint8Array,
  bgPlane: Float32Array,
  light: boolean,
  loops: number[],
): Rgba | null {
  // Kante 2 Pixel nach innen: dort mischt sich die Teil-Farbe mit dem hellen Grund → sonst heller Saum (Regel 6c)
  const mask = morph(isBg, w, h, EDGE_PEEL, false);
  // helles Teil: was jetzt lose daneben liegt, war nur ein Rest vom Grund (Davin 24.12.)
  if (light) dropSpecks(mask, w, h);

  // Alpha setzen, Kante glatt ziehen, Rahmen des Teils merken
  const out = new Uint8Array(data);
  const box = smoothEdge(out, w, h, mask);
  defringe(data, out, w, h, mask, bgPlane);
  if (loops.length) keepLoops(data, out, w, h, isBg, bgPlane, loops, box);
  const { minX: left, maxX: right, minY: top, maxY: bottom, count } = box;
  if (!count || w * h - count < w * h * 0.05) return null;
  if ((right - left + 1) * (bottom - top + 1) < w * h * 0.02) return null;

  // auf das Teil zuschneiden (2 px Rand)
  const minX = Math.max(0, left - 2);
  const minY = Math.max(0, top - 2);
  const maxX = Math.min(w - 1, right + 2);
  const maxY = Math.min(h - 1, bottom + 2);
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const cropped = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const from = ((minY + y) * w + minX) * 4;
    cropped.set(out.subarray(from, from + cw * 4), y * cw * 4);
  }
  return { data: cropped, width: cw, height: ch };
}

/**
 * Davin 24.12.: ausgefranste Kanten an Jacke und Hose. Die Maske kennt nur „Teil“ oder „Grund“, das gibt Zacken.
 * Darum zählt am Rand, wie viel vom kleinen Kreis um das Pixel zum Teil gehört: Zacken verschwinden, die Kante läuft weich aus.
 */
function smoothEdge(out: Uint8Array, w: number, h: number, isBg: Uint8Array) {
  const n = w * h;
  const box = { minX: w, maxX: -1, minY: h, maxY: -1, count: 0 };
  const reach = (x: number, y: number) => {
    if (x < box.minX) box.minX = x;
    if (x > box.maxX) box.maxX = x;
    if (y < box.minY) box.minY = y;
    if (y > box.maxY) box.maxY = y;
  };
  for (let y = 0, i = 0; y < h; y++) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < w; x++, i++) {
      if (isBg[i]) {
        out[i * 4 + 3] = 0;
        continue;
      }
      out[i * 4 + 3] = 255;
      if (first < 0) first = x;
      last = x;
      box.count++;
    }
    if (first < 0) continue;
    reach(first, y);
    reach(last, y);
  }
  // nur die Pixel höchstens 2 neben der Kante
  const list = new Int32Array(n);
  const near = new Uint8Array(n);
  let end = border(isBg, 0, w, h, list);
  for (let k = 0; k < end; k++) near[list[k]] = 1;
  for (let round = 0, from = 0; round < 2; round++) {
    const last = end;
    for (; from < last; from++) {
      const i = list[from];
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (to < 0 || to >= n || near[to]) continue;
        near[to] = 1;
        list[end++] = to;
      }
    }
  }
  const R = EDGE_WIDTHS.length - 1;
  for (let k = 0; k < end; k++) {
    const i = list[k];
    const x = i % w;
    const y = (i - x) / w;
    let all = 0;
    let part = 0;
    for (let dy = -R; dy <= R; dy++) {
      if (y + dy < 0 || y + dy >= h) continue;
      const wide = EDGE_WIDTHS[dy < 0 ? -dy : dy];
      const last = i + dy * w + (x + wide < w ? wide : w - 1 - x);
      for (let j = i + dy * w - (x < wide ? x : wide); j <= last; j++) {
        all++;
        if (!isBg[j]) part++;
      }
    }
    let alpha = (part / all - EDGE_FROM) / (1 - 2 * EDGE_FROM);
    // dünner Riemen, Schnürsenkel: geht auf zwei gegenüberliegenden Seiten weiter → bleibt stehen
    if (!isBg[i] && alpha < EDGE_THIN && x >= R && x < w - R && y >= R && y < h - R) {
      const goes = (d: number) => !isBg[i - d] && !isBg[i + d];
      if (goes(R) || goes(R * w) || goes(2 * w + 2) || goes(2 * w - 2)) alpha = EDGE_THIN;
    }
    out[i * 4 + 3] = alpha <= 0 ? 0 : alpha >= 1 ? 255 : Math.round(alpha * 255);
  }
  // der weiche Auslauf gehört jetzt zum Teil
  for (let k = 0; k < end; k++) {
    const i = list[k];
    const gone = out[i * 4 + 3] ? 0 : 1;
    if (gone === isBg[i]) continue;
    isBg[i] = gone;
    box.count += gone ? -1 : 1;
    if (!gone) reach(i % w, Math.floor(i / w));
  }
  return box;
}

/**
 * Heller/dunkler Saum an der Kante (Regel 6c: keine weißen Ränder): In den 2 äußersten Pixel-Ringen des Teils ist die
 * Teil-Farbe mit dem Grund gemischt. Für jedes Kanten-Pixel wird die echte Teil-Farbe aus den Pixeln weiter innen
 * geschätzt und der Grund-Anteil herausgerechnet: die Farbe wird wieder die des Teils, der Grund-Anteil wird durchsichtig.
 * Nichts vom Teil wird weggeschnitten.
 */
function defringe(data: Uint8Array, out: Uint8Array, w: number, h: number, isBg: Uint8Array, bg: Float32Array): void {
  const n = w * h;
  // 0 = Grund, 1 = äußerster Ring, 2 = zweiter Ring, 3 = innen
  const ring = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (!isBg[i]) ring[i] = 3;
  const list = new Int32Array(n);
  const first = border(isBg, 0, w, h, list);
  for (let k = 0; k < first; k++) ring[list[k]] = 1;
  let all = first;
  for (let k = 0; k < first; k++) {
    const i = list[k];
    const x = i % w;
    for (let side = 0; side < 4; side++) {
      const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
      if (to < 0 || to >= n || ring[to] !== 3) continue;
      ring[to] = 2;
      list[all++] = to;
    }
  }
  const R = 3;
  for (let p = 0; p < all; p++) {
    const i = list[p];
    const x = i % w;
    const y = (i - x) / w;
    // Teil-Farbe: Mittel der inneren Pixel in der Nähe
    let fr = 0;
    let fg = 0;
    let fb = 0;
    let count = 0;
    const lastX = x + R < w ? x + R : w - 1;
    const lastY = y + R < h ? y + R : h - 1;
    for (let yy = y > R ? y - R : 0; yy <= lastY; yy++)
      for (let j = yy * w + (x > R ? x - R : 0); j <= yy * w + lastX; j++) {
        if (ring[j] !== 3) continue;
        fr += data[j * 4];
        fg += data[j * 4 + 1];
        fb += data[j * 4 + 2];
        count++;
      }
    if (count < 3) continue;
    fr /= count;
    fg /= count;
    fb /= count;
    const vr = bg[i * 3] - fr;
    const vg = bg[i * 3 + 1] - fg;
    const vb = bg[i * 3 + 2] - fb;
    const len2 = vr * vr + vg * vg + vb * vb;
    if (len2 < 400) continue; // Teil und Grund fast gleich: kein sichtbarer Saum
    const cr = data[i * 4];
    const cg = data[i * 4 + 1];
    const cb = data[i * 4 + 2];
    const t = Math.min(1, Math.max(0, ((cr - fr) * vr + (cg - fg) * vg + (cb - fb) * vb) / len2));
    if (t < 0.05) continue;
    const a = out[i * 4 + 3];
    out[i * 4 + 3] = Math.round(a * (1 - t));
    const mix = (c: number, b: number, f: number) =>
      t > 0.9 ? f : Math.min(255, Math.max(0, Math.round((c - t * b) / (1 - t))));
    out[i * 4] = mix(cr, bg[i * 3], fr);
    out[i * 4 + 1] = mix(cg, bg[i * 3 + 1], fg);
    out[i * 4 + 2] = mix(cb, bg[i * 3 + 2], fb);
  }
}

/** Anteil der Kante, an dem innen und außen fast gleich aussehen (keine echte Kante des Teils) */
function weakEdgeShare(data: Uint8Array, w: number, h: number, isBg: Uint8Array, weakStep: number): number {
  let all = 0;
  let weak = 0;
  const list = new Int32Array(w * h);
  const size = border(isBg, 0, w, h, list);
  for (let k = 0; k < size; k++) {
    const i = list[k];
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of WEAK_DIRS) {
      const ox = x + dx;
      const oy = y + dy;
      if (ox < 0 || oy < 0 || ox >= w || oy >= h || !isBg[oy * w + ox]) continue;
      // 4 px draußen gegen 3 px drinnen vergleichen
      const ax = x + dx * 4;
      const ay = y + dy * 4;
      const bx = x - dx * 3;
      const by = y - dy * 3;
      if (ax < 0 || ay < 0 || ax >= w || ay >= h || bx < 0 || by < 0 || bx >= w || by >= h) break;
      const a = ay * w + ax;
      const b = by * w + bx;
      if (!isBg[a] || isBg[b]) break;
      const step = Math.max(
        Math.abs(data[a * 4] - data[b * 4]),
        Math.abs(data[a * 4 + 1] - data[b * 4 + 1]),
        Math.abs(data[a * 4 + 2] - data[b * 4 + 2]),
      );
      all++;
      if (step < weakStep) weak++;
      break;
    }
  }
  return all ? weak / all : 0;
}

/** ab diesem Farbton-Unterschied (Median übers Teil) gilt ein helles Teil als farbig (hellblau, rosa, salbei …) */
const TONED_ITEM = 18;

/** Farbton-Unterschied Teil ↔ Grund (Median über das Teil, wie PEEL_TONE gemessen) */
function itemTone(n: number, data: Uint8Array, isBg: Uint8Array, plane: Float32Array): number {
  const values = new Float64Array(Math.ceil(n / 7));
  let size = 0;
  for (let i = 0; i < n; i += 7) {
    if (isBg[i]) continue;
    const dr = data[i * 4] - plane[i * 3];
    const dg = data[i * 4 + 1] - plane[i * 3 + 1];
    const db = data[i * 4 + 2] - plane[i * 3 + 2];
    const m = (dr + dg + db) / 3;
    values[size++] = Math.max(Math.abs(dr - m), Math.abs(dg - m), Math.abs(db - m));
  }
  return middle(values, size);
}

/** wie verschieden ist das Teil vom Grund (Median über das Teil) */
function itemContrast(n: number, isBg: Uint8Array, diff: Float64Array): number {
  const values = new Float64Array(Math.ceil(n / 7));
  let size = 0;
  for (let i = 0; i < n; i += 7) if (!isBg[i]) values[size++] = diff[i];
  return middle(values, size);
}

/** Glätten der Abweichung vom Grund: so groß ist das Fenster (Pixel in jede Richtung) */
const SOFT_RADIUS = 3;
/** so viel über dem Rauschen des Grunds muss ein Pixel liegen, um zum Teil zu zählen */
const SOFT_NOISE_FACTOR = 1.6;
const SOFT_MIN_STEP = 3;
/** dunkleres Teil: Schwelle bis 20 % seines Unterschieds zum Grund (heller Schatten-Rest fällt weg) */
const SOFT_CONTRAST_SHARE = 0.2;
/** Grund noch unruhiger (Szene, Nahaufnahme)? Dann kein Freisteller */
const SOFT_MAX_NOISE = 12;
/** Plausibel: Teil bedeckt 4–92 % des Bildes und berührt höchstens 30 % des Bildrands */
const SOFT_MIN_AREA = 0.04;
const SOFT_MAX_AREA = 0.92;
const SOFT_MAX_BORDER = 0.3;

/** so viele Ringe darf das Abtragen höchstens wegnehmen */
const PEEL_MAX = 10;
/** so viel heller als der Grund ist sicher Stoff (leicht geglättet, Stein-Struktur mittelt sich weg) */
const PEEL_LIGHTER = 8;
/** so viel Farbton-Unterschied ist sicher Stoff/Muster */
const PEEL_TONE = 10;
/** höchstens so viel vom Teil darf das Abtragen wegnehmen (Saum + Taschen), sonst bleibt es weg */
const PEEL_MAX_LOSS = 0.12;
/** Grund-Tasche: mindestens so groß (Anteil am Bild) und höchstens so weit (px) von der Außenkante */
const POCKET_MIN = 0.001;
const POCKET_REACH = 6;

function peelToItem(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array, { px: soft, need }: Blur): void {
  const n = w * h;
  /** 0 = noch nicht angesehen, 1 = sicher Stoff, 2 = sieht aus wie Grund */
  const known = new Uint8Array(n);
  const keep = (i: number) => {
    if (known[i]) return known[i] === 1;
    need(i);
    const dr = soft[i * 4] - plane[i * 3];
    const dg = soft[i * 4 + 1] - plane[i * 3 + 1];
    const db = soft[i * 4 + 2] - plane[i * 3 + 2];
    const m = (dr + dg + db) / 3;
    const tone = Math.max(Math.abs(dr - m), Math.abs(dg - m), Math.abs(db - m));
    const cloth = m >= PEEL_LIGHTER || tone >= PEEL_TONE;
    known[i] = cloth ? 1 : 2;
    return cloth;
  };
  // Ring für Ring von außen: nach dem ersten Ring können nur Nachbarn der eben entfernten Pixel dazukommen
  const list = new Int32Array(n);
  let end = 0;
  const outer = border(isBg, 0, w, h, list);
  for (let k = 0; k < outer; k++) if (!keep(list[k])) list[end++] = list[k];
  for (let k = 0; k < end; k++) isBg[list[k]] = 1;
  for (let round = 1, from = 0; round < PEEL_MAX && from < end; round++) {
    const last = end;
    for (; from < last; from++) {
      const i = list[from];
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (to < 0 || to >= n || isBg[to] || keep(to)) continue;
        isBg[to] = 1;
        list[end++] = to;
      }
    }
  }
  // Grund-Taschen zwischen Ärmel und Körper (ringsum Stoff, darum vom Rand nicht erreichbar): zusammenhängende
  // Flächen, die wie der Grund aussehen, nah an der Außenkante liegen und nicht winzig sind → auch Grund
  const pocket = new Uint8Array(n);
  const dist = outsideDistance(w, h, isBg, POCKET_REACH);
  for (let start = 0; start < n; start++) {
    if (isBg[start] || pocket[start] || keep(start)) continue;
    let size = 1;
    let close = false;
    list[0] = start;
    pocket[start] = 1;
    for (let k = 0; k < size; k++) {
      const i = list[k];
      if (dist[i] >= 0) close = true;
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (to < 0 || to >= n || isBg[to] || pocket[to] || keep(to)) continue;
        pocket[to] = 1;
        list[size++] = to;
      }
    }
    if (size < n * POCKET_MIN || !close) continue;
    for (let k = 0; k < size; k++) isBg[list[k]] = 1;
  }
  // ausgefranste Kante (Stein-Struktur) glätten: einzelne abstehende Pixel weg
  const smooth = morph(morph(isBg, w, h, 1, false), w, h, 1, true);
  isBg.set(smooth);
  dropSpecks(isBg, w, h);
}

/** Abstand (in Pixeln, bis `reach`) jedes Teil-Pixels zum äußeren Grund; -1 = weiter weg */
function outsideDistance(w: number, h: number, isBg: Uint8Array, reach: number): Int32Array {
  const n = w * h;
  const dist = new Int32Array(n);
  for (let i = 0; i < n; i++) if (!isBg[i]) dist[i] = -1;
  const list = new Int32Array(n);
  let from = 0;
  let end = border(isBg, 1, w, h, list);
  for (let d = 1; d <= reach && from < end; d++) {
    const last = end;
    for (; from < last; from++) {
      const i = list[from];
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (to < 0 || to >= n || dist[to] >= 0) continue;
        dist[to] = d;
        list[end++] = to;
      }
    }
  }
  return dist;
}

/**
 * Zweiter Versuch, wenn das genaue Freistellen nicht klappt (helles Teil auf hellem oder unruhigem Grund,
 * z. B. weiße Bluse auf Stein-Optik). Davin 17.12.: immer freistellen, nie ein eckiges Foto.
 * Die Abweichung vom Grund wird geglättet: Struktur im Grund (Stein, Papier, Rauschen) mittelt sich weg,
 * der echte Unterschied Teil ↔ Grund (Farbton, Helligkeit) bleibt. Dann wie oben vom Rand aus füllen.
 * Unplausibles Ergebnis (fast nichts / fast alles / klebt am Bildrand) → null (dann normales Foto).
 */
function softKey(data: Uint8Array, w: number, h: number, edge: number[], plane: Float32Array, blur: Blur): Uint8Array | null {
  const n = w * h;
  // signed: wie viel heller als der Grund (Mittel der Kanäle)
  const signed = new Float32Array(n);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const dr = data[i * 4] - plane[i * 3];
    const dg = data[i * 4 + 1] - plane[i * 3 + 1];
    const db = data[i * 4 + 2] - plane[i * 3 + 2];
    const m = (dr + dg + db) / 3;
    signed[i] = m;
    d[i] = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db));
  }
  // Mitte des Bildes = meist das Teil: heller oder dunkler als der Grund, wie deutlich?
  const inner = new Float64Array(n);
  const innerSigned = new Float64Array(n);
  let size = 0;
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y += 2)
    for (let x = Math.floor(w * 0.3); x < w * 0.7; x += 2) {
      inner[size] = d[y * w + x];
      innerSigned[size++] = signed[y * w + x];
    }
  const contrast = middle(inner, size);
  const lighter = middle(innerSigned, size) > 0;
  const ds = blurField(d, w, h, SOFT_RADIUS);
  const edgeVals = edge.map((i) => ds[i]).sort((a, b) => a - b);
  const noise = edgeVals[Math.floor(edgeVals.length * 0.8)] ?? 0;
  if (noise > SOFT_MAX_NOISE) return null;
  const thr = Math.max(SOFT_MIN_STEP, noise * SOFT_NOISE_FACTOR, lighter ? 0 : contrast * SOFT_CONTRAST_SHARE);
  let isBg = floodBackground(w, h, edge, ds, thr);
  dropSpecks(isBg, w, h);
  // Kante glätten: kleine Zacken weg, kleine Kerben zu
  isBg = morph(morph(isBg, w, h, 2, true), w, h, 2, false);
  isBg = morph(morph(isBg, w, h, 2, false), w, h, 2, true);
  dropSpecks(isBg, w, h);
  // Das Glätten schiebt die Kante ein paar Pixel nach außen (Schatten-/Grund-Saum, Davin 17.12.: „nicht alles
  // ausgeschnitten“). Helles Teil: von außen Pixel für Pixel abtragen, solange sie nicht heller als der Grund und
  // farblos sind (Grund, Stein-Struktur, Schatten) – farbige Muster-Punkte und der helle Stoff bleiben.
  if (lighter) {
    const before = countItem(isBg);
    const peeled = new Uint8Array(isBg);
    peelToItem(data, w, h, peeled, plane, blur);
    // frisst das Abtragen ein Stück vom Teil (weißer Stoff so hell wie der Grund)? Dann ohne Abtragen
    if (countItem(peeled) >= before * (1 - PEEL_MAX_LOSS)) isBg = peeled;
  }
  const area = countItem(isBg) / n;
  const onEdge = edge.filter((i) => !isBg[i]).length / edge.length;
  if (area < SOFT_MIN_AREA || area > SOFT_MAX_AREA || onEdge > SOFT_MAX_BORDER) return null;
  return isBg;
}

/** Bilder, die so freigestellt werden (Live-Shopfotos). */
export function needsKeying(source?: string): boolean {
  return source === 'channel3' || source === 'affiliate';
}

/** Größte Kante beim Freistellen (schnell genug fürs Handy, scharf genug für die Übersicht). */
export const KEY_MAX_SIZE = 640;
