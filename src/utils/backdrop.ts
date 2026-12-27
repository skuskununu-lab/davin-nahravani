/**
 * Fotos vor einer gemalten oder ausgeleuchteten Studio-Leinwand (Davin 27.12.: schwarze Amiri-Schuhe mit einem großen
 * graubeigen Fetzen drumherum). keyCutout schätzt den Grund aus dem Bildrand als einfachen Bogen. Ist die Leinwand in der
 * Mitte hell und an den Seiten dunkel, passt der Bogen dort nicht: die Mitte galt als Teil und blieb stehen.
 * Hier wird der Grund stattdessen aus dem Rand hineingerechnet und dann Stück für Stück an das Foto angeglichen, soweit man
 * vom Rand aus ohne Kante kommt. Das passiert nur, wenn der Bogen schlecht passt und die Leinwand danach klar besser erklärt
 * ist; alle anderen Fotos bleiben Bit für Bit wie vorher.
 */

/** gerechnet wird auf Kästchen von so vielen Pixeln */
const CELL = 4;
/** passt der Bogen am Rand auf so viele Pixel fast genau, bleibt er */
const FITS = 0.8;
/** am Bildrand liegt nur Leinwand: von Kästchen zu Kästchen ändert sie sich höchstens so viel (sonst läuft das Teil hinaus) */
const EDGE_STEP = 5;
/** vom Rand aus weiter, solange es keine Kante gibt … */
const STEP = 2.5;
/** … und die Farbe nicht weiter weg ist als das vom hineingerechneten Grund */
const REACH = 16;
/** so groß sind die Flächen, über die gemittelt wird (in Kästchen), von grob nach fein */
const RADII = [40, 20, 10, 5, 2];
/** so nah heißt „erklärt“, und so viel mehr vom Bild muss danach erklärt sein */
const NEAR = 8;
const GAIN = 0.08;
/**
 * Ein helles Teil (hebt sich weniger ab als CONTRAST) braucht ringsum eine echte Kante: höchstens SOFT_RIM seines Umrisses
 * darf sich weniger als RIM abheben. Sonst ist das Angleichen in den Stoff gelaufen, und es bleibt wie vorher (Regel 6c).
 */
const CONTRAST = 45;
const RIM = 12;
const SOFT_RIM = 0.08;

interface Fit {
  residuals: Float64Array;
  plane: Float32Array;
  diff: Float64Array;
}

/** Mittel über ein Quadrat mit Radius r, mit Summen-Tabelle */
function boxSum(values: Float32Array, w: number, h: number, r: number): Float32Array {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0, row = 0; x < w; x++) {
      row += values[y * w + x];
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
    }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r) * (w + 1);
    const y1 = Math.min(h, y + r + 1) * (w + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      out[y * w + x] = sum[y1 + x1] - sum[y0 + x1] - sum[y1 + x0] + sum[y0 + x0];
    }
  }
  return out;
}

/** Anteil des Umrisses, an dem sich das Teil auch zwei Kästchen weiter innen kaum vom Grund abhebt */
function softRim(small: Float32Array[], ground: Float32Array[], reached: Float32Array, sw: number, sh: number): number {
  let rim = 0;
  let soft = 0;
  for (let y = 2; y < sh - 2; y++)
    for (let x = 2; x < sw - 2; x++) {
      const i = y * sw + x;
      if (reached[i] || !(reached[i - 1] || reached[i + 1] || reached[i - sw] || reached[i + sw])) continue;
      rim++;
      let most = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let j = i + dy * sw - 2; j <= i + dy * sw + 2; j++)
          if (!reached[j]) most = Math.max(most, ...small.map((s, c) => Math.abs(s[j] - ground[c][j])));
      if (most < RIM) soft++;
    }
  return rim ? soft / rim : 1;
}

export function studioBackdrop(data: Uint8Array, w: number, h: number, edge: number[], fit: Fit): Fit | null {
  if (fit.residuals.filter((r) => r <= 2).length / edge.length >= FITS) return null;
  const sw = Math.floor(w / CELL);
  const sh = Math.floor(h / CELL);
  if (sw < 20 || sh < 20) return null;
  // Foto in Kästchen
  const small = [0, 1, 2].map((c) => {
    const out = new Float32Array(sw * sh);
    for (let y = 0; y < sh * CELL; y++)
      for (let x = 0; x < sw * CELL; x++)
        out[((y / CELL) | 0) * sw + ((x / CELL) | 0)] += data[(y * w + x) * 4 + c] / (CELL * CELL);
    return out;
  });
  const apart = (i: number, j: number) => Math.max(...small.map((s) => Math.abs(s[i] - s[j])));
  for (let x = 1; x < sw; x++)
    if (apart(x, x - 1) > EDGE_STEP || apart((sh - 1) * sw + x, (sh - 1) * sw + x - 1) > EDGE_STEP) return null;
  for (let y = 1; y < sh; y++)
    if (apart(y * sw, (y - 1) * sw) > EDGE_STEP || apart(y * sw + sw - 1, y * sw - 1) > EDGE_STEP) return null;

  // Grund aus allen vier Rändern hineinrechnen (Coons-Fläche)
  const ground = small.map((s) => {
    const at = (x: number, y: number) => s[y * sw + x];
    const [right, low] = [sw - 1, sh - 1];
    const out = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++) {
      const v = y / low;
      for (let x = 0; x < sw; x++) {
        const u = x / right;
        const corners =
          (1 - u) * (1 - v) * at(0, 0) + u * (1 - v) * at(right, 0) + (1 - u) * v * at(0, low) + u * v * at(right, low);
        out[y * sw + x] = (1 - v) * at(x, 0) + v * at(x, low) + (1 - u) * at(0, y) + u * at(right, y) - corners;
      }
    }
    return out;
  });
  // vom Rand aus alles, was ohne Kante dazugehört
  const reached = new Float32Array(sw * sh);
  const queue: number[] = [];
  const visit = (i: number) => {
    reached[i] = 1;
    queue.push(i);
  };
  for (let i = 0; i < sw * sh; i++) if (i < sw || i >= sw * (sh - 1) || i % sw === 0 || i % sw === sw - 1) visit(i);
  for (let at = 0; at < queue.length; at++) {
    const i = queue[at];
    const x = i % sw;
    for (const j of [x > 0 ? i - 1 : -1, x < sw - 1 ? i + 1 : -1, i - sw, i + sw])
      if (
        j >= 0 &&
        j < sw * sh &&
        !reached[j] &&
        apart(i, j) <= STEP &&
        small.every((s, c) => Math.abs(s[j] - ground[c][j]) <= REACH)
      )
        visit(j);
  }
  // dort an das Foto angleichen, unter dem Teil weich ergänzen
  small.forEach((s, c) => {
    const off = s.map((v, i) => (reached[i] ? v - ground[c][i] : 0));
    const add = new Float32Array(sw * sh);
    for (const r of RADII) {
      const count = boxSum(reached, sw, sh, r);
      const total = boxSum(off, sw, sh, r);
      const full = (2 * r + 1) ** 2;
      for (let i = 0; i < add.length; i++) {
        const weight = Math.min(1, (3 * count[i]) / full);
        if (count[i]) add[i] += weight * (total[i] / count[i] - add[i]);
      }
    }
    for (let i = 0; i < add.length; i++) ground[c][i] += add[i];
  });

  // zurück auf die volle Größe
  const plane = new Float32Array(w * h * 3);
  const diff = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / CELL - 0.5));
    const y0 = Math.min(sh - 2, fy | 0) * sw;
    const ky = fy - y0 / sw;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / CELL - 0.5));
      const x0 = Math.min(sw - 2, fx | 0);
      const kx = fx - x0;
      const i = y * w + x;
      for (let c = 0; c < 3; c++) {
        const g = ground[c];
        const j = y0 + x0;
        const v = (1 - ky) * ((1 - kx) * g[j] + kx * g[j + 1]) + ky * ((1 - kx) * g[j + sw] + kx * g[j + sw + 1]);
        plane[i * 3 + c] = v;
        diff[i] = Math.max(diff[i], Math.abs(data[i * 4 + c] - v));
      }
    }
  }
  const explained = (d: Float64Array) => d.reduce((n, v) => (v <= NEAR ? n + 1 : n), 0) / d.length;
  if (explained(diff) < explained(fit.diff) + GAIN) return null;
  const item = diff.filter((v) => v > NEAR).sort();
  if (!item.length || (item[item.length >> 1] < CONTRAST && softRim(small, ground, reached, sw, sh) > SOFT_RIM)) return null;
  return { residuals: Float64Array.from(edge, (i) => diff[i]), plane, diff };
}
