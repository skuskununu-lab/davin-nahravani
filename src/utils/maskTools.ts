/** Bausteine für die Freisteller (keyCutout.ts, lightCutout.ts). Eine Maske hat 1 = Grund, 0 = Teil. */

/** Je Zeile die Stücke mit mark = value: von, bis, von, bis … (indexOf ist eingebaut und viel schneller als jedes Pixel anzusehen) */
function runs(mark: Uint8Array, value: number, w: number, h: number): number[][] {
  const rows: number[][] = Array.from({ length: h }, () => []);
  for (let from = mark.indexOf(value), to = 0; from >= 0; from = mark.indexOf(value, to)) {
    to = mark.indexOf(1 - value, from);
    if (to < 0) to = w * h;
    for (let y = Math.floor(from / w); y * w < to; y++) rows[y].push(Math.max(from, y * w), Math.min(to, y * w + w));
  }
  return rows;
}

/** Pixel mit mark = value, die an ein Pixel mit anderem Wert grenzen (nur dort kann das Füllen weitergehen) */
export function border(mark: Uint8Array, value: number, w: number, h: number, into: Int32Array): number {
  const rows = runs(mark, value, w, h);
  let size = 0;
  for (let y = 0; y < h; y++) {
    const start = y * w;
    const row = rows[y];
    const up = y > 0 ? rows[y - 1] : null;
    const down = y < h - 1 ? rows[y + 1] : null;
    let u = 0;
    let d = 0;
    for (let r = 0; r < row.length; r += 2) {
      let i = row[r];
      const end = row[r + 1];
      // links und rechts vom Stück liegt der andere Wert (außer am Bildrand)
      if (i > start) into[size++] = i++;
      const last = end < start + w ? end - 1 : end;
      while (i < last) {
        // so weit geht es darüber und darunter genauso weiter: dazwischen grenzt nichts an
        let same = last;
        if (up) {
          while (u < up.length && up[u + 1] + w <= i) u += 2;
          same = u < up.length && up[u] + w <= i ? Math.min(same, up[u + 1] + w) : i;
        }
        if (down) {
          while (d < down.length && down[d + 1] - w <= i) d += 2;
          same = d < down.length && down[d] - w <= i ? Math.min(same, down[d + 1] - w) : i;
        }
        if (same > i) i = same;
        else into[size++] = i++;
      }
      if (i < end) into[size++] = i;
    }
  }
  return size;
}

export function countItem(isBg: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < isBg.length; i++) if (!isBg[i]) count++;
  return count;
}

/** kleine Reste neben dem Teil (unter 8 % des größten Stücks) fliegen raus */
const MIN_PIECE = 0.08;

/** Kleine abgetrennte Reste (Schatten, Ränder) zum Hintergrund zählen – zwei Schuhe bleiben beide */
export function dropSpecks(isBg: Uint8Array, w: number, h: number): void {
  const n = w * h;
  /** Nummer des Stücks + 1, 0 = noch keins */
  const label = new Int32Array(n);
  const stack = new Int32Array(n);
  const sizes: number[] = [];
  let biggest = 0;
  for (let start = 0; start < n; start++) {
    if (isBg[start] || label[start]) continue;
    const id = sizes.length + 1;
    let count = 0;
    let size = 1;
    stack[0] = start;
    label[start] = id;
    while (size) {
      const i = stack[--size];
      count++;
      const x = i % w;
      if (x > 0 && !isBg[i - 1] && !label[i - 1]) {
        label[i - 1] = id;
        stack[size++] = i - 1;
      }
      if (x < w - 1 && !isBg[i + 1] && !label[i + 1]) {
        label[i + 1] = id;
        stack[size++] = i + 1;
      }
      if (i >= w && !isBg[i - w] && !label[i - w]) {
        label[i - w] = id;
        stack[size++] = i - w;
      }
      if (i + w < n && !isBg[i + w] && !label[i + w]) {
        label[i + w] = id;
        stack[size++] = i + w;
      }
    }
    sizes.push(count);
    if (count > biggest) biggest = count;
  }
  if (sizes.length < 2) return;
  for (let i = 0; i < n; i++) if (label[i] && sizes[label[i] - 1] < biggest * MIN_PIECE) isBg[i] = 1;
}
/** Mittelwert über ein (2r+1)×(2r+1)-Fenster (zwei Durchgänge = weiches Fenster) */
export function blurField(v: Float32Array, w: number, h: number, r: number): Float32Array {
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
export function morph(isBg: Uint8Array, w: number, h: number, r: number, grow: boolean): Uint8Array {
  const n = w * h;
  const out = new Uint8Array(isBg);
  const to = grow ? 0 : 1;
  // Ring für Ring: nur die Pixel am Rand ändern sich, danach ihre Nachbarn
  const list = new Int32Array(n);
  let from = 0;
  let end = border(out, 1 - to, w, h, list);
  for (let k = 0; k < end; k++) out[list[k]] = to;
  for (let round = 1; round < r; round++) {
    const last = end;
    for (; from < last; from++) {
      const i = list[from];
      const x = i % w;
      for (let side = 0; side < 4; side++) {
        const next = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
        if (next < 0 || next >= n || out[next] === to) continue;
        out[next] = to;
        list[end++] = next;
      }
    }
  }
  return out;
}
