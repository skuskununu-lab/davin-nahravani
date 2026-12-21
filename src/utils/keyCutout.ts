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
function dropShadows(data: Uint8Array, w: number, h: number, isBg: Uint8Array, bg: Float32Array, nearOk: boolean): void {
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
  const fill = (px: ArrayLike<number>, maxStep: number): number[] => {
    const step = (a: number, b: number) =>
      Math.max(Math.abs(px[a * 4] - px[b * 4]), Math.abs(px[a * 4 + 1] - px[b * 4 + 1]), Math.abs(px[a * 4 + 2] - px[b * 4 + 2]));
    const added: number[] = [];
    const stack: number[] = [];
    for (let i = 0; i < w * h; i++) if (isBg[i]) stack.push(i);
    const seen = new Uint8Array(isBg);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const n of next) {
        if (n >= 0 && n < w * h && !seen[n] && step(i, n) <= maxStep && shadowish(n)) {
          seen[n] = 1;
          added.push(n);
          stack.push(n);
        }
      }
    }
    return added;
  };
  const item = countItem(isBg);
  // wie bisher: Schritt ≤ 3 auf dem echten Bild
  const added = fill(data, SHADOW_STEP);
  const careful = added.length <= item * SHADOW_MAX_SHARE ? added : [];
  // Gründlicher (Schritt auf leicht geglättetem Bild – sonst stoppt JPEG-Rauschen den Schatten gleich am Anfang):
  // nur, wenn das Teil selbst kaum „schattenartige“ Stellen hat (dunkle oder farbige Teile). Bei weißen/grauen
  // Teilen sehen beschattete Stellen IM Teil (Ferse eines weißen Schuhs) wie Schatten aus → dort vorsichtig bleiben.
  const thorough = fill(boxBlur(data, w, h), SHADOW_STEP_SOFT);
  if (thorough.length <= item * SHADOW_MAX_SHARE) {
    const removed = new Uint8Array(w * h);
    thorough.forEach((i) => (removed[i] = 1));
    careful.forEach((i) => (removed[i] = 1));
    let rest = 0;
    let look = 0;
    for (let i = 0; i < w * h; i += 3) {
      if (isBg[i] || removed[i]) continue;
      rest++;
      if (shadowish(i)) look++;
    }
    if (look <= rest * SHADOW_LOOKALIKE) thorough.forEach((i) => (isBg[i] = 1));
  }
  careful.forEach((i) => (isBg[i] = 1));
}

/** 3×3-Mittelwert (nur RGB), in zwei Durchgängen (schnell genug fürs Handy) */
function boxBlur(data: Uint8Array, w: number, h: number): Float32Array {
  const tmp = new Float32Array(w * h * 4);
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = 1 + (x > 0 ? 1 : 0) + (x < w - 1 ? 1 : 0);
      for (let c = 0; c < 3; c++)
        tmp[i + c] = (data[i + c] + (x > 0 ? data[i - 4 + c] : 0) + (x < w - 1 ? data[i + 4 + c] : 0)) / n;
    }
  const row = w * 4;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = 1 + (y > 0 ? 1 : 0) + (y < h - 1 ? 1 : 0);
      for (let c = 0; c < 3; c++)
        out[i + c] = (tmp[i + c] + (y > 0 ? tmp[i - row + c] : 0) + (y < h - 1 ? tmp[i + row + c] : 0)) / n;
    }
  return out;
}

/** Löcher: Grund, der ganz vom Teil umschlossen ist (im Taschen-Henkel, zwischen den Hosenbeinen) */
const HOLE_MIN = 0.0015;
/** …und nur, wenn rundherum bloß ein schmaler Streifen ist (Henkel, Riemen): höchstens 8 % der Bildgröße bis zum Grund.
 * Ein heller Druck mitten auf einem dunklen Pullover bleibt so immer ganz (Regel 6c). */
const HOLE_RIM = 0.08;
/** so viel Rauschen darf beim Füllen des Lochs sein; so tief im Teil wird der Kontrast gemessen; so viel vom Rand muss schmal sein */
const HOLE_NOISE = 12;
const HOLE_DEPTH = 3;
const HOLE_THIN = 0.25;
/** echter Grund im Loch ist glatt; weiße Sohlen, Schnürsenkel und Stoff haben Struktur und Schattierung (Regel 6c) */
const HOLE_CLEAN = 0.05;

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
  // JPEG-Rauschen mitten im Loch darf das Loch nicht in Stücke teilen (sonst zählen die Rausch-Punkte als „Rand“)
  const grow = Math.max(tol * 2, HOLE_NOISE);
  const owner = new Int32Array(w * h).fill(-1);
  const near = (i: number) => {
    const x = i % w;
    return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].filter((n) => n >= 0 && n < w * h);
  };
  for (let start = 0; start < w * h; start++) {
    if (isBg[start] || owner[start] >= 0 || diff(start) > tol) continue;
    const region: number[] = [];
    const ring = new Set<number>();
    const stack = [start];
    owner[start] = start;
    while (stack.length) {
      const i = stack.pop()!;
      region.push(i);
      for (const n of near(i)) {
        if (isBg[n]) continue;
        if (diff(n) <= grow) {
          if (owner[n] < 0) {
            owner[n] = start;
            stack.push(n);
          }
        } else if (owner[n] !== start) ring.add(n);
      }
    }
    if (region.length < w * h * HOLE_MIN || !ring.size) continue;
    if (region.filter((i) => diff(i) > tol).length > region.length * HOLE_CLEAN) continue;
    // Kontrast ein paar Pixel tiefer im Teil messen: direkt am Loch liegen nur weiche Übergangs-Pixel
    let layer = [...ring];
    const visited = new Set(ring);
    for (let step = 0; step < HOLE_DEPTH; step++) {
      const next: number[] = [];
      for (const i of layer)
        for (const n of near(i))
          if (!isBg[n] && owner[n] !== start && !visited.has(n)) {
            visited.add(n);
            next.push(n);
          }
      if (!next.length) break;
      layer = next;
    }
    const depthDiffs = layer.map(diff).sort((a, b) => a - b);
    if (depthDiffs[Math.floor(depthDiffs.length / 2)] < CLEAR_CONTRAST) continue;
    // schmaler Riemen auf wenigstens einem Teil des Randes (Henkel); ein Druck mitten im Pullover hat keinen
    const thin = [...ring].filter((i) => dist[i] >= 0).length;
    if (thin < ring.size * HOLE_THIN) continue;
    region.forEach((i) => (isBg[i] = 1));
  }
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
  // Abstand jedes Teil-Pixels vom Grund (bis maxDepth)
  const dist = new Int16Array(w * h).fill(-1);
  let front: number[] = [];
  for (let i = 0; i < w * h; i++)
    if (isBg[i]) {
      dist[i] = 0;
      front.push(i);
    }
  for (let d = 1; d <= maxDepth && front.length; d++) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (n >= 0 && n < w * h && dist[n] < 0) {
          dist[n] = d;
          next.push(n);
        }
    }
    front = next;
  }
  let deep = 0;
  let deepLight = 0;
  for (let i = 0; i < w * h; i += 3) {
    if (dist[i] >= 0) continue;
    deep++;
    if (light(i)) deepLight++;
  }
  if (!deep || deepLight > deep * HALO_LOOKALIKE) return;
  // vom Grund aus nur durch helle graue Pixel, höchstens maxDepth tief
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) if (isBg[i]) stack.push(i);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (n < 0 || n >= w * h || isBg[n] || dist[n] < 0 || !light(n)) continue;
      isBg[n] = 1;
      stack.push(n);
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

/**
 * Schuhe (Davin 17.12.: keine Hintergrundreste, nichts abgeschnitten): Der Schatten direkt unter der Sohle ist oft
 * hart und dunkel (zu dunkel für dropShadows). Spaltenweise von unten: graue Pixel, die nach oben gleichmäßig dunkler
 * werden, gehören zum Schatten, bis eine echte Kante kommt (dunkle Sohle, hellere Sohle, Farbe).
 * Reicht der „Schatten“ höher als ein Schatten sein kann, ist es der Schuh selbst → die Spalte bleibt.
 * Stößt er oben wieder an den Grund (schmaler Streifen), zählt er nur, wenn er klar dunkler ist (weiße Sohlen-Spitze bleibt).
 */
function peelShoeShadow(data: Uint8Array, w: number, h: number, isBg: Uint8Array, bg: Float32Array): void {
  let top = h;
  let bottom = -1;
  for (let i = 0; i < w * h; i++)
    if (!isBg[i]) {
      const y = Math.floor(i / w);
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  if (bottom < 0) return;
  const px = boxBlur(data, w, h);
  const kOf = (i: number) => (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] + 1) / (bg[i * 3] + bg[i * 3 + 1] + bg[i * 3 + 2] + 1);
  const grey = (i: number) => {
    const k = kOf(i);
    if (k < SOLE_SHADOW_MIN_K || k > 1.01) return false;
    return (
      Math.abs(px[i * 4] / k - bg[i * 3]) <= SHADOW_CHROMA &&
      Math.abs(px[i * 4 + 1] / k - bg[i * 3 + 1]) <= SHADOW_CHROMA &&
      Math.abs(px[i * 4 + 2] / k - bg[i * 3 + 2]) <= SHADOW_CHROMA
    );
  };
  const lum = (i: number) => (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3;
  /** eine Linie von außen nach innen (Pixel-Indizes ab dem ersten Teil-Pixel) abtragen, solange es Schatten ist */
  const peelLine = (line: number[], maxRun: number) => {
    let k0 = 0;
    while (k0 < line.length && isBg[line[k0]]) k0++;
    const run: number[] = [];
    let prev = -1;
    let edge = false;
    let reachedBg = false;
    let kSum = 0;
    for (let k = k0; k < line.length && run.length <= maxRun; k++) {
      const i = line[k];
      if (isBg[i]) {
        reachedBg = true;
        break;
      }
      const ok = grey(i) && (prev < 0 || (lum(i) <= lum(prev) + SOLE_SHADOW_RISE && lum(prev) - lum(i) <= SOLE_SHADOW_STEP));
      if (!ok) {
        edge = true;
        break;
      }
      run.push(i);
      kSum += kOf(i);
      prev = i;
    }
    if (!run.length) return;
    if (edge || (reachedBg && kSum / run.length <= SOLE_SLIVER_K)) run.forEach((i) => (isBg[i] = 1));
  };
  // von unten (Schatten unter der Sohle)
  const maxUp = Math.max(3, Math.round((bottom - top + 1) * SOLE_SHADOW_MAX));
  for (let x = 0; x < w; x++) {
    const line: number[] = [];
    for (let y = bottom; y >= top; y--) line.push(y * w + x);
    peelLine(line, maxUp);
  }
  const low = Math.round(bottom - (bottom - top + 1) * SOLE_SPUR_ZONE);
  // schmale Schatten-Zipfel, die zwischen den Spalten stehen bleiben: Öffnen mit Radius 6 im unteren Drittel, aber nur graue
  // Schatten-Pixel gehen weg (dünne Schnürsenkel, Farbe, dunkles Leder bleiben)
  const opened = morph(morph(isBg, w, h, SOLE_SPUR, false), w, h, SOLE_SPUR, true);
  for (let i = low * w; i < w * h; i++) if (opened[i] && !isBg[i] && grey(i)) isBg[i] = 1;
}

export function keyOutBackground(img: Rgba, tol = TOLERANCE, shoes = false): Rgba | null {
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
  // Schuhe: knapp freistellen, sonst läuft der Grund durch weiße Sohlen/Kragen ins Innere (Logo-Etikett fiel weg)
  const used =
    uniform >= 0.95 || (shoes && uniform >= 0.8)
      ? TIGHT
      : uniform >= 0.8
        ? MEDIUM
        : Math.min(tol, Math.max(MEDIUM, Math.ceil(noise * 2.5)));
  const isBg = floodBackground(w, h, edge, diff, used);
  growSpotlight(data, w, h, isBg, bgPlane, diff);
  const clearItem = itemContrast(w * h, isBg, diff) >= CLEAR_CONTRAST;
  // Schuhe ohne den schwachen Rest-Schatten: weiße Sohlen im Halbschatten sehen genauso aus (die Schuh-Regel unten
  // nimmt den Schatten unter der Sohle stattdessen spaltenweise weg)
  dropShadows(data, w, h, isBg, bgPlane, clearItem && !shoes);
  if (used > MEDIUM) {
    // Unruhiger Hintergrund: frisst das normale Freistellen sichtbar vom Teil weg (helles Teil auf hellem Grund)?
    // Dann lieber kein Freisteller (die App zeigt das normale Foto) als ein zerschnittenes Teil.
    // (Schatten zählen bei beiden Varianten nicht zum Teil)
    const careful = floodBackground(w, h, edge, diff, 6);
    dropShadows(data, w, h, careful, bgPlane, clearItem);
    // Deutlich andersfarbiges Teil (z. B. brauner Mantel auf hellem Verlauf)? Dann geht nichts vom Teil verloren.
    const itemDiffs: number[] = [];
    for (let i = 0; i < w * h; i += 7) if (!careful[i]) itemDiffs.push(diff(i));
    itemDiffs.sort((a, b) => a - b);
    const contrast = itemDiffs[Math.floor(itemDiffs.length / 2)] ?? 0;
    const lost = countItem(careful) - countItem(isBg);
    if (contrast < CLEAR_CONTRAST && lost > countItem(careful) * 0.01) return softKey(data, w, h, edge, bgPlane);
  }
  dropHoles(w, h, isBg, diff, used);
  if (clearItem) dropHalo(data, w, h, isBg, bgPlane);
  else if (!shoes && itemTone(w * h, data, isBg, bgPlane) >= TONED_ITEM) {
    // Farbiges, aber helles Teil auf ähnlich hellem Grund (hellblaues Hemd auf Creme): der weiche Schatten-Saum
    // daneben ist farblos und bleibt sonst als Creme-Rand stehen (Live-Test 19.12.) → wie beim zweiten Freisteller
    // von außen abtragen, was farblos und nicht heller als der Grund ist. Frisst das zu viel, bleibt es wie vorher.
    const peeled = new Uint8Array(isBg);
    peelToItem(data, w, h, peeled, bgPlane);
    if (countItem(peeled) >= countItem(isBg) * (1 - PEEL_MAX_LOSS)) isBg.set(peeled);
  }
  if (shoes) peelShoeShadow(data, w, h, isBg, bgPlane);
  dropSpecks(isBg, w, h);
  // Helles Teil auf hellem Grund, und an der neuen Kante ist meist gar keine echte Kante (nur Grund-Verlauf oder
  // mitten im Stoff abgeschnitten)? Dann lieber das normale Foto als ein angefressenes Teil oder ein Schattenrand (Regel 6c).
  if (
    weakEdgeShare(data, w, h, isBg, used <= TIGHT ? WEAK_STEP_TIGHT : WEAK_STEP) > WEAK_EDGE_MAX &&
    itemContrast(w * h, isBg, diff) < CLEAR_CONTRAST
  )
    return softKey(data, w, h, edge, bgPlane);
  return finish(data, w, h, isBg, bgPlane);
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
function growSpotlight(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array, diff: (i: number) => number): void {
  // zweimal glätten (5×5): JPEG-Rauschen im Grund verschwindet, ein echter Sprung bleibt
  const blur1 = boxBlur(data, w, h);
  const soft = boxBlur(Uint8Array.from(blur1, (v) => Math.round(v)), w, h);
  const ok = (i: number) => {
    const dr = soft[i * 4] - plane[i * 3];
    const dg = soft[i * 4 + 1] - plane[i * 3 + 1];
    const db = soft[i * 4 + 2] - plane[i * 3 + 2];
    const m = (dr + dg + db) / 3;
    const tone = Math.max(Math.abs(dr - m), Math.abs(dg - m), Math.abs(db - m));
    return tone <= SPOT_TONE && m <= SPOT_LIGHTER && m >= -SPOT_DARKER;
  };
  const step = (a: number, b: number) =>
    Math.max(
      Math.abs(soft[a * 4] - soft[b * 4]),
      Math.abs(soft[a * 4 + 1] - soft[b * 4 + 1]),
      Math.abs(soft[a * 4 + 2] - soft[b * 4 + 2]),
    );
  const grown = new Uint8Array(isBg);
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) if (isBg[i]) stack.push(i);
  let added = 0;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (n < 0 || n >= w * h || grown[n] || step(i, n) > SPOT_STEP || !ok(n)) continue;
      grown[n] = 1;
      added++;
      stack.push(n);
    }
  }
  if (!added || itemContrast(w * h, grown, diff) < CLEAR_CONTRAST) return;
  isBg.set(grown);
}

/** Kante weich machen, Saum entfernen und auf das Teil zuschneiden (gemeinsam für beide Freisteller) */
function finish(data: Uint8Array, w: number, h: number, isBg: Uint8Array, bgPlane: Float32Array): Rgba | null {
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
  defringe(data, out, w, h, isBg, bgPlane);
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

/**
 * Heller/dunkler Saum an der Kante (Regel 6c: keine weißen Ränder): In den 2 äußersten Pixel-Ringen des Teils ist die
 * Teil-Farbe mit dem Grund gemischt. Für jedes Kanten-Pixel wird die echte Teil-Farbe aus den Pixeln weiter innen
 * geschätzt und der Grund-Anteil herausgerechnet: die Farbe wird wieder die des Teils, der Grund-Anteil wird durchsichtig.
 * Nichts vom Teil wird weggeschnitten.
 */
function defringe(data: Uint8Array, out: Uint8Array, w: number, h: number, isBg: Uint8Array, bg: Float32Array): void {
  const ring = new Uint8Array(w * h); // 1 = äußerster Ring, 2 = zweiter Ring, 0 = innen / Grund
  const touches = (i: number, test: (n: number) => boolean) => {
    const x = i % w;
    const y = (i - x) / w;
    return (x > 0 && test(i - 1)) || (x < w - 1 && test(i + 1)) || (y > 0 && test(i - w)) || (y < h - 1 && test(i + w));
  };
  for (let i = 0; i < w * h; i++) if (!isBg[i] && touches(i, (n) => isBg[n] === 1)) ring[i] = 1;
  for (let i = 0; i < w * h; i++) if (!isBg[i] && !ring[i] && touches(i, (n) => ring[n] === 1)) ring[i] = 2;
  const R = 3;
  for (let i = 0; i < w * h; i++) {
    if (!ring[i]) continue;
    const x = i % w;
    const y = (i - x) / w;
    // Teil-Farbe: Mittel der inneren Pixel in der Nähe
    let fr = 0;
    let fg = 0;
    let fb = 0;
    let n = 0;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (isBg[j] || ring[j]) continue;
        fr += data[j * 4];
        fg += data[j * 4 + 1];
        fb += data[j * 4 + 2];
        n++;
      }
    if (n < 3) continue;
    fr /= n;
    fg /= n;
    fb /= n;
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
  for (let i = 0; i < w * h; i++) {
    if (isBg[i]) continue;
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
  const values: number[] = [];
  for (let i = 0; i < n; i += 7) {
    if (isBg[i]) continue;
    const dr = data[i * 4] - plane[i * 3];
    const dg = data[i * 4 + 1] - plane[i * 3 + 1];
    const db = data[i * 4 + 2] - plane[i * 3 + 2];
    const m = (dr + dg + db) / 3;
    values.push(Math.max(Math.abs(dr - m), Math.abs(dg - m), Math.abs(db - m)));
  }
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? 0;
}

/** wie verschieden ist das Teil vom Grund (Median über das Teil) */
function itemContrast(n: number, isBg: Uint8Array, diff: (i: number) => number): number {
  const values: number[] = [];
  for (let i = 0; i < n; i += 7) if (!isBg[i]) values.push(diff(i));
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? 0;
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

/** Mittelwert über ein (2r+1)×(2r+1)-Fenster (zwei Durchgänge = weiches Fenster) */
function blurField(v: Float32Array, w: number, h: number, r: number): Float32Array {
  let cur = v;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let sum = 0;
      let n = 0;
      for (let x = -r; x < w; x++) {
        if (x + r < w) {
          sum += cur[y * w + x + r];
          n++;
        }
        if (x - r - 1 >= 0) {
          sum -= cur[y * w + x - r - 1];
          n--;
        }
        if (x >= 0) tmp[y * w + x] = sum / n;
      }
    }
    const out = new Float32Array(w * h);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let y = -r; y < h; y++) {
        if (y + r < h) {
          sum += tmp[(y + r) * w + x];
          n++;
        }
        if (y - r - 1 >= 0) {
          sum -= tmp[(y - r - 1) * w + x];
          n--;
        }
        if (y >= 0) out[y * w + x] = sum / n;
      }
    }
    cur = out;
  }
  return cur;
}

/** Teil-Maske um r Pixel wachsen (grow) oder schrumpfen lassen */
function morph(isBg: Uint8Array, w: number, h: number, r: number, grow: boolean): Uint8Array {
  let cur = isBg;
  for (let k = 0; k < r; k++) {
    const next = new Uint8Array(cur);
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      const y = (i - x) / w;
      const ns = [x > 0 ? i - 1 : i, x < w - 1 ? i + 1 : i, y > 0 ? i - w : i, y < h - 1 ? i + w : i];
      if (grow && cur[i] && ns.some((n) => !cur[n])) next[i] = 0;
      if (!grow && !cur[i] && ns.some((n) => cur[n])) next[i] = 1;
    }
    cur = next;
  }
  return cur;
}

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

function peelToItem(data: Uint8Array, w: number, h: number, isBg: Uint8Array, plane: Float32Array): void {
  const soft = boxBlur(data, w, h);
  const keep = (i: number) => {
    const dr = soft[i * 4] - plane[i * 3];
    const dg = soft[i * 4 + 1] - plane[i * 3 + 1];
    const db = soft[i * 4 + 2] - plane[i * 3 + 2];
    const m = (dr + dg + db) / 3;
    const tone = Math.max(Math.abs(dr - m), Math.abs(dg - m), Math.abs(db - m));
    return m >= PEEL_LIGHTER || tone >= PEEL_TONE;
  };
  for (let round = 0; round < PEEL_MAX; round++) {
    const peel: number[] = [];
    for (let i = 0; i < w * h; i++) {
      if (isBg[i] || keep(i)) continue;
      const x = i % w;
      const y = (i - x) / w;
      if ((x > 0 && isBg[i - 1]) || (x < w - 1 && isBg[i + 1]) || (y > 0 && isBg[i - w]) || (y < h - 1 && isBg[i + w]))
        peel.push(i);
    }
    if (!peel.length) break;
    peel.forEach((i) => (isBg[i] = 1));
  }
  // Grund-Taschen zwischen Ärmel und Körper (ringsum Stoff, darum vom Rand nicht erreichbar): zusammenhängende
  // Flächen, die wie der Grund aussehen, nah an der Außenkante liegen und nicht winzig sind → auch Grund
  const pocket = new Int32Array(w * h).fill(-1);
  const near = (i: number) => {
    const x = i % w;
    return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].filter((n) => n >= 0 && n < w * h);
  };
  const dist = outsideDistance(w, h, isBg, POCKET_REACH);
  for (let start = 0; start < w * h; start++) {
    if (isBg[start] || pocket[start] >= 0 || keep(start)) continue;
    const region = [start];
    pocket[start] = start;
    for (let k = 0; k < region.length; k++)
      for (const n of near(region[k]))
        if (!isBg[n] && pocket[n] < 0 && !keep(n)) {
          pocket[n] = start;
          region.push(n);
        }
    if (region.length < w * h * POCKET_MIN) continue;
    if (!region.some((i) => dist[i] >= 0)) continue;
    region.forEach((i) => (isBg[i] = 1));
  }
  // ausgefranste Kante (Stein-Struktur) glätten: einzelne abstehende Pixel weg
  const smooth = morph(morph(isBg, w, h, 1, false), w, h, 1, true);
  isBg.set(smooth);
  dropSpecks(isBg, w, h);
}

/** Abstand (in Pixeln, bis `reach`) jedes Teil-Pixels zum äußeren Grund; -1 = weiter weg */
function outsideDistance(w: number, h: number, isBg: Uint8Array, reach: number): Int32Array {
  const dist = new Int32Array(w * h).fill(-1);
  let front: number[] = [];
  for (let i = 0; i < w * h; i++)
    if (isBg[i]) {
      dist[i] = 0;
      front.push(i);
    }
  for (let d = 1; d <= reach && front.length; d++) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (n >= 0 && n < w * h && dist[n] < 0) {
          dist[n] = d;
          next.push(n);
        }
    }
    front = next;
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
function softKey(data: Uint8Array, w: number, h: number, edge: number[], plane: Float32Array): Rgba | null {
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
  const inner: number[] = [];
  const innerSigned: number[] = [];
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y += 2)
    for (let x = Math.floor(w * 0.3); x < w * 0.7; x += 2) {
      inner.push(d[y * w + x]);
      innerSigned.push(signed[y * w + x]);
    }
  const median = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
  const contrast = median(inner);
  const lighter = median(innerSigned) > 0;
  const ds = blurField(d, w, h, SOFT_RADIUS);
  const edgeVals = edge.map((i) => ds[i]).sort((a, b) => a - b);
  const noise = edgeVals[Math.floor(edgeVals.length * 0.8)] ?? 0;
  if (noise > SOFT_MAX_NOISE) return null;
  const thr = Math.max(SOFT_MIN_STEP, noise * SOFT_NOISE_FACTOR, lighter ? 0 : contrast * SOFT_CONTRAST_SHARE);
  let isBg = floodBackground(w, h, edge, (i) => ds[i], thr);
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
    peelToItem(data, w, h, peeled, plane);
    // frisst das Abtragen ein Stück vom Teil (weißer Stoff so hell wie der Grund)? Dann ohne Abtragen
    if (countItem(peeled) >= before * (1 - PEEL_MAX_LOSS)) isBg = peeled;
  }
  const area = countItem(isBg) / n;
  const border = edge.filter((i) => !isBg[i]).length / edge.length;
  if (area < SOFT_MIN_AREA || area > SOFT_MAX_AREA || border > SOFT_MAX_BORDER) return null;
  return finish(data, w, h, isBg, plane);
}

/** Bilder, die so freigestellt werden (Live-Shopfotos). */
export function needsKeying(source?: string): boolean {
  return source === 'channel3' || source === 'affiliate';
}

/** Größte Kante beim Freistellen (schnell genug fürs Handy, scharf genug für die Übersicht). */
export const KEY_MAX_SIZE = 640;
