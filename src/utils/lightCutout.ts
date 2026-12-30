/**
 * Helle Teile auf hellem Grund (Davin 24.12.: ausgefranstes weißes T-Shirt). Nur an der Farbe lässt sich weißer Stoff
 * nicht von hellgrauem Grund trennen: das Füllen vom Rand aus (keyCutout.ts) läuft durch eine kaum sichtbare Kante ins
 * Teil hinein. Darum wird hier zuerst geprüft, ob ein Freisteller gelungen ist. Nur wenn nicht, wird neu geschnitten,
 * und zwar entlang der Linie, die insgesamt am besten auf echten Kanten liegt und das Teil ganz umschließt.
 */
import { blurField, dropSpecks, morph } from './maskTools';

/*
 * Gerechnet wird auf dem halb so großen Bild (je 2×2 Pixel gemittelt): viermal weniger Arbeit, solange die App still
 * steht, und das Rauschen ist schon geglättet. Alle Abstände hier sind darum halbe Pixel des Fotos.
 */

/** ab diesem Unterschied je Farbkanal gibt es überhaupt eine Kante */
const EDGE_MIN = 1.2;
/** …und so viel stärker als das Rauschen des Grunds muss sie sein */
const EDGE_NOISE = 1.5;
const EDGE_STRONG = 5;
/** so weit darf der Umriss neben der echten Kante liegen */
const EDGE_NEAR = 2;

/** misslungen: so viel vom Umriss liegt auf keiner Kante, oder so viel davon ist zackig */
const BAD_WEAK = 0.13;
const BAD_JAG = 0.06;
/** ein Umriss-Pixel ist zackig, wenn in den 7×7 Pixeln rundherum mehr oder weniger Grund liegt */
const JAG_MAX = 28;
const JAG_MIN = 12;
/** der neue Schnitt zählt nur, wenn höchstens so viel ohne Kante ist und links und rechts so gut zusammenpassen */
const GOOD_WEAK = 0.45;
const GOOD_UNEVEN = 0.06;
/** ein zweiter Versuch muss besser passen; ist mehr als das vom Umriss geraten, ist auch der erste nicht sicher */
const SURE_WEAK = 0.3;
/** so schmale Streifen (halbe Breite), die der neue Schnitt wegnimmt, sind nur der Schattensaum */
const SEAM = 3;
/** so viel heller als der Grund (Summe der Farbkanäle) ist kein Schatten mehr */
const LIGHTER = 12;

/** Zellengröße für die grobe Suche */
const CELL = 2;

interface Small {
  w: number;
  h: number;
  /** Farbkanäle */
  color: Float32Array[];
  /** wie stark sich das Bild an diesem Pixel ändert */
  step: Float32Array;
  /** so stark ändert sich höchstens der Grund */
  noise: number;
  /** 1 = nah an einer deutlichen Kante */
  near: Uint8Array;
}

function shrink(data: Uint8Array, fullW: number, fullH: number): Small {
  const w = fullW >> 1;
  const h = fullH >> 1;
  const n = w * h;
  const step = new Float32Array(n);
  const color: Float32Array[] = [];
  for (let c = 0; c < 3; c++) {
    const v = new Float32Array(n);
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0, at = y * 2 * fullW * 4 + c; x < w; x++, i++, at += 8)
        v[i] = (data[at] + data[at + 4] + data[at + fullW * 4] + data[at + fullW * 4 + 4]) / 4;
    for (let y = 0, i = 0; y < h; y++) {
      const up = y > 0 ? w : 0;
      const down = y < h - 1 ? w : 0;
      for (let x = 0; x < w; x++, i++) {
        const dx = v[x > 0 ? i - 1 : i] - v[x < w - 1 ? i + 1 : i];
        const dy = v[i - up] - v[i + down];
        const d = dx * dx + dy * dy;
        if (d > step[i]) step[i] = d;
      }
    }
    color.push(v);
  }
  for (let i = 0; i < n; i++) step[i] = Math.sqrt(step[i]);
  // Rauschen: ein paar Pixel innen am Bildrand entlang
  const rim: number[] = [];
  for (let x = 3; x < w - 3; x++) rim.push(step[3 * w + x], step[(h - 4) * w + x]);
  for (let y = 3; y < h - 3; y++) rim.push(step[y * w + 3], step[y * w + w - 4]);
  const noise = Math.max(EDGE_MIN, share(rim, 0.8) * EDGE_NOISE);
  const strong = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (step[i] > EDGE_STRONG * noise) strong[i] = 1;
  return { w, h, color, step, noise, near: morph(strong, w, h, EDGE_NEAR, false) };
}

/** Wert, unter dem dieser Anteil der Liste liegt */
function share(values: number[], part: number): number {
  return Float32Array.from(values).sort()[Math.floor(values.length * part)] ?? 0;
}

function half(isBg: Uint8Array, fullW: number, { w, h }: Small): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) out[i] = isBg[(y * fullW + x) * 2];
  return out;
}

/** Wie gut ist ein Freisteller? weak = Umriss ohne echte Kante, jag = zackiger Umriss, uneven = links und rechts verschieden */
function judge(isBg: Uint8Array, { w, h, near }: Small) {
  let all = 0;
  let weak = 0;
  let jag = 0;
  for (let y = 3; y < h - 3; y++)
    for (let x = 3, i = y * w + 3; x < w - 3; x++, i++) {
      if (isBg[i] || !(isBg[i - 1] || isBg[i + 1] || isBg[i - w] || isBg[i + w])) continue;
      all++;
      if (!near[i]) weak++;
      // Grund rund um das Pixel (7×7): an einer ruhigen Linie etwas weniger als die Hälfte
      let ground = 0;
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) ground += isBg[i + v * w + u];
      if (ground > JAG_MAX || ground < JAG_MIN) jag++;
    }
  return { weak: weak / (all || 1), jag: jag / (all || 1), ...mirror(isBg, w, h) };
}

/** Anteil des Teils ohne Gegenstück auf der anderen Seite (an der besten senkrechten Mitte gespiegelt) */
function mirror(isBg: Uint8Array, w: number, h: number) {
  let left = w;
  let right = 0;
  let count = 0;
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 2) {
      if (isBg[y * w + x]) continue;
      count++;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  let best = 0;
  let middle = left + right;
  const room = Math.round((right - left) * 0.08) * 2;
  for (let sum = left + right - room; sum <= left + right + room; sum += 2) {
    let both = 0;
    for (let y = 0; y < h; y += 4)
      for (let x = Math.max(left, sum - right); x <= Math.min(right, sum - left); x += 2)
        if (!isBg[y * w + x] && !isBg[y * w + sum - x]) both++;
    if (both > best) {
      best = both;
      middle = sum;
    }
  }
  return { uneven: 1 - best / (count || 1), middle, left, right, count };
}

/**
 * Prüft den Freisteller eines hellen Teils. null = gelungen, alles bleibt, wie es ist. Sonst kommt der bessere von
 * altem und neuem Schnitt zurück; bad = auch der ist nicht gut (dann nimmt die App lieber ein anderes geprüftes Teil).
 * Der neue Schnitt nimmt nie Stoff weg, den der alte noch hatte (Regel 6c). peel trägt den Schattensaum ab.
 */
export function redoLight(
  data: Uint8Array, w: number, h: number, plane: Float32Array, isBg: Uint8Array, peel: (isBg: Uint8Array) => void,
): { isBg: Uint8Array; bad: boolean } | null {
  const small = shrink(data, w, h);
  const before = half(isBg, w, small);
  const old = judge(before, small);
  const calm = old.weak < BAD_WEAK && old.jag < BAD_JAG;
  if (calm && old.uneven < GOOD_UNEVEN) return null;
  const recut = (item?: Uint8Array) => {
    const cut = bestCut(small, plane, w, item);
    const after = Uint8Array.from(cut, (v) => (v > 0.5 ? 1 : 0));
    dropSpecks(after, small.w, small.h);
    const now = judge(after, small);
    return { cut, after, now, bad: now.weak >= (item ? SURE_WEAK : GOOD_WEAK) || now.uneven >= GOOD_UNEVEN };
  };
  let next = recut();
  // zweiter Versuch: Stoff, der jetzt fehlt, gehört sicher dazu
  if (next.bad) {
    const item = lostFabric(before, next.after, small, plane, w, old.weak < BAD_WEAK);
    for (let i = 0; i < item.length; i++) if (!next.after[i]) item[i] = 1;
    next = recut(item);
  }
  // dritter Versuch: alles, was einer der Schnitte hatte (ganzer Ärmel, halbe Vorderseite)
  if (next.bad) next = recut(wholeItem(before, next.after, small));
  const { cut, now, bad } = next;
  // links und rechts verschieden, aber ruhig: ein Ärmel fehlte, oder das Teil liegt nur schräg
  if (calm && bad) return null;
  const score = (j: typeof old) => j.weak + j.jag + 3 * j.uneven;
  if (bad && score(old) < score(now)) return { isBg, bad };
  // zurück auf die volle Größe, zwischen den Pixeln gemittelt
  const full = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    const v = Math.min(small.h - 1, Math.max(0, (y - 0.5) / 2));
    const top = Math.min(small.h - 2, Math.floor(v));
    for (let x = 0; x < w; x++, i++) {
      const u = Math.min(small.w - 1, Math.max(0, (x - 0.5) / 2));
      const c = top * small.w + Math.min(small.w - 2, Math.floor(u));
      const fx = u - (c - top * small.w);
      const up = cut[c] * (1 - fx) + cut[c + 1] * fx;
      const down = cut[c + small.w] * (1 - fx) + cut[c + small.w + 1] * fx;
      full[i] = up * (1 - v + top) + down * (v - top) > 0.5 ? 1 : 0;
    }
  }
  dropSpecks(full, w, h);
  peel(full);
  // nicht sauber: lieber ein heller Rand als ein Loch
  const lost = lostFabric(before, half(full, w, small), small, plane, w, bad || old.weak < BAD_WEAK);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++)
      if (!isBg[i] && lost[Math.min(small.h - 1, y >> 1) * small.w + Math.min(small.w - 1, x >> 1)]) full[i] = 0;
  return { isBg: full, bad: bad || now.weak >= SURE_WEAK };
}

/**
 * 1 = Stoff, den nur der alte Schnitt hatte: dort hat der neue eine Falte oder einen Streifen für den Umriss gehalten.
 * Lag der alte Umriss überall auf echten Kanten (sure), ist es immer Stoff. Sonst kann es auch Schatten sein: Grund und
 * Teil wachsen aufeinander zu, was das Teil zuerst erreicht, gehört dazu (eine Falte läuft irgendwo aus, der Schatten
 * läuft in den Grund aus).
 */
function lostFabric(
  before: Uint8Array, after: Uint8Array, { w, h, step, color }: Small, plane: Float32Array, fullW: number, sure: boolean,
): Uint8Array {
  const n = w * h;
  const isBg = after.slice();
  const known = new Uint8Array(n).fill(1);
  const lost = new Uint8Array(n);
  // schmale Risse im alten Schnitt sind kein sicherer Grund: dort liefe der Grund in den Stoff
  const ground = morph(morph(before, w, h, SEAM, true), w, h, SEAM + 1, false);
  for (let y = 1; y < h - 1; y++)
    // was bis an den Bildrand reicht, gehört zum Grund
    for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      if (!after[i] || (before[i] && ground[i])) continue;
      known[i] = 0;
      if (before[i]) continue;
      lost[i] = 1;
      // heller als der Grund ist kein Schatten
      const at = (y * fullW + x) * 6;
      if (sure || color[0][i] + color[1][i] + color[2][i] - plane[at] - plane[at + 1] - plane[at + 2] > LIGHTER) {
        isBg[i] = 0;
        known[i] = 1;
      }
    }
  if (!sure) growToEdge(step, isBg, known, w, h);
  for (let i = 0; i < n; i++) if (!lost[i]) isBg[i] = 1;
  const wide = morph(morph(isBg, w, h, SEAM, false), w, h, SEAM + 2, true);
  for (let i = 0; i < n; i++) if (wide[i]) lost[i] = 0;
  return lost;
}

/** 1 = gehört in einem der beiden Schnitte zum Teil (ohne schmale Fransen), 2 = nur auf der anderen Seite, also wohl auch hier */
function wholeItem(before: Uint8Array, after: Uint8Array, { w, h }: Small): Uint8Array {
  const isBg = morph(morph(before, w, h, SEAM, false), w, h, SEAM, true);
  for (let i = 0; i < isBg.length; i++) if (!after[i]) isBg[i] = 0;
  const { middle } = mirror(isBg, w, h);
  return isBg.map((v, i) => {
    const x = i % w;
    const other = middle - x;
    return !v ? 1 : other >= 0 && other < w && !isBg[i - x + other] ? 2 : 0;
  });
}

/** ein Riss oder eine Kerbe ist höchstens doppelt so breit (Anteil der Breite des Teils)… */
const CRACK_WIDTH = 0.04;
/** …und auf so viel davon hat die andere Seite Stoff; eine echte Lücke am Ärmel gibt es links und rechts */
const CRACK_FABRIC = 0.6;
/** kleiner ist es nur eine Ecke im Umriss */
const CRACK_MIN = 10;
/** ein Riss entsteht nur, wo der Stoff daneben fast wie der Grund aussieht; so weit (Zellen) neben dem Riss wird nachgesehen */
const CRACK_LIKE = 26;
const CRACK_BESIDE = 5;
/** ab dieser Größe (Anteil am Teil) fehlt wohl noch mehr */
const CRACK_BAD = 0.005;

/**
 * Schließt Risse und Kerben in der oberen Hälfte eines hellen Teils: Dort hielt der Schnitt eine Falte an Schulter
 * oder Kragen für den Umriss (Regel 6c). Gibt true zurück, wenn so viel fehlte, dass das Teil nicht sauber ist.
 */
export function closeCracks(isBg: Uint8Array, diff: Float64Array, fullW: number, fullH: number): boolean {
  const w = fullW >> 1;
  const h = fullH >> 1;
  // Grund, sobald eines der vier Pixel Grund ist: sonst bliebe vom Riss eine Reihe Pixel stehen
  const small = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0, at = y * 2 * fullW; x < w; x++, i++, at += 2)
      small[i] = isBg[at] | isBg[at + 1] | isBg[at + fullW] | isBg[at + fullW + 1];
  const { middle, left, right, count } = mirror(small, w, h);
  const top = Math.floor(small.indexOf(0) / w);
  const bottom = Math.floor(small.lastIndexOf(0) / w);
  const r = Math.round((right - left) * CRACK_WIDTH);
  const closed = morph(morph(small, w, h, r, true), w, h, r, false);
  const cracks = small.map((v, i) => (v && !closed[i] ? 1 : 0));
  let bad = false;
  fillGaps(cracks, w, h, (list) => {
    if (list.length < CRACK_MIN) return false;
    let fabric = 0;
    let y = 0;
    let beside = 0;
    let like = 0;
    for (const i of list) {
      const other = middle - (i % w);
      if (other >= 0 && other < w && !small[i - (i % w) + other]) fabric++;
      y += Math.floor(i / w);
      for (const k of [i - CRACK_BESIDE, i + CRACK_BESIDE, i - CRACK_BESIDE * w, i + CRACK_BESIDE * w]) {
        if (small[k] !== 0) continue;
        beside++;
        if (diff[(Math.floor(k / w) * fullW + (k % w)) * 2] < CRACK_LIKE) like++;
      }
    }
    if (y / list.length > (top + bottom) / 2 || fabric < list.length * CRACK_FABRIC || like < beside / 2) return false;
    // gezählt wurde nur jedes achte Pixel
    if (list.length > count * 8 * CRACK_BAD) bad = true;
    return true;
  });
  for (let y = 0, i = 0; y < fullH; y++)
    for (let x = 0; x < fullW; x++, i++) {
      const k = Math.min(h - 1, y >> 1) * w + Math.min(w - 1, x >> 1);
      if (small[k] && !closed[k] && !cracks[k]) isBg[i] = 0;
    }
  return bad;
}

/** so stark zieht die Mitte zum Teil und der Rand zum Grund */
const PULL = 0.012;
/** eine Kante, die so viel stärker als das Rauschen ist, kostet beim Schneiden fast nichts */
const EDGE_CHEAP = 3;
/** eingeschlossene Grundstücke bis zu dieser Größe (px) sind keine echten Lücken */
const GAP_MIN = 125;
/** halbe Breite (Zellen) des Streifens, in dem die genaue Kante gesucht wird */
const BAND = 2;
/** Hinweis für Zellen, die nur auf der anderen Seite zum Teil gehören */
const MIRROR = 0.02;

/** Neuer Schnitt; zurück kommt je Pixel, wie sicher es Grund ist (0 bis 1). item: 1 = sicher Teil, 2 = wahrscheinlich */
function bestCut({ w, h, color, step, noise, near }: Small, plane: Float32Array, fullW: number, item?: Uint8Array): Float32Array {
  const cw = Math.floor(w / CELL);
  const ch = Math.floor(h / CELL);
  const n = cw * ch;
  // je Zelle: Grund, Abstand dazu (Farbkanäle) und stärkste Kante
  const base = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const off = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const edge = new Float32Array(n);
  for (let y = 0, c = 0; y < ch; y++)
    for (let x = 0; x < cw; x++, c++) {
      const i = (y * w + x) * CELL;
      const at = (y * fullW + x) * CELL * 2 + fullW + 1;
      for (let k = 0; k < 3; k++) {
        base[k][c] = plane[at * 3 + k];
        off[k][c] = (color[k][i] + color[k][i + 1] + color[k][i + w] + color[k][i + w + 1]) / 4 - base[k][c];
      }
      edge[c] = Math.max(step[i], step[i + 1], step[i + w], step[i + w + 1]);
    }
  const rim: number[] = [];
  for (let x = 0; x < cw; x++) rim.push(x, (ch - 1) * cw + x);
  for (let y = 1; y < ch - 1; y++) rim.push(y * cw, y * cw + cw - 1);
  const far = (c: number) => Math.max(Math.abs(off[0][c]), Math.abs(off[1][c]), Math.abs(off[2][c]));
  const ground = Math.max(1, share(rim.map(far), 0.8));

  // light = heller/dunkler als der Grund; tone = Farbstich (ein Schatten hat keinen, er ist nur dunkler)
  const light = new Float32Array(n);
  const tone = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < n; c++) {
    light[c] = (off[0][c] + off[1][c] + off[2][c]) / 3;
    const k = (light[c] * 3) / (base[0][c] + base[1][c] + base[2][c]);
    for (let q = 0; q < 3; q++) tone[q][c] = off[q][c] - base[q][c] * k;
  }
  const size = (r: number, g: number, b: number) => Math.sqrt(r * r + g * g + b * b);
  const toneOf = (c: number) => size(tone[0][c], tone[1][c], tone[2][c]);
  const toneNoise = Math.max(1.2, share(rim.map(toneOf), 0.8));

  // Kasten um alles, was sich vom Grund abhebt; die Mitte davon ist das Teil
  const inCol = new Int32Array(cw);
  const inRow = new Int32Array(ch);
  for (let y = 2; y < ch - 2; y++)
    for (let x = 2; x < cw - 2; x++)
      if (edge[y * cw + x] > 3 * noise || far(y * cw + x) > 5 * ground) {
        inCol[x]++;
        inRow[y]++;
      }
  const from = (counts: Int32Array) => Math.max(0, counts.findIndex((k) => k > 2));
  const x0 = from(inCol);
  const y0 = from(inRow);
  const bw = cw - from(inCol.slice().reverse()) - x0;
  const bh = ch - from(inRow.slice().reverse()) - y0;
  const inside = (left: number, right: number, top: number, bottom: number, visit: (c: number) => void) => {
    for (let y = Math.round(y0 + bh * top); y < y0 + bh * bottom; y++)
      for (let x = Math.round(x0 + bw * left); x < x0 + bw * right; x++) visit(y * cw + x);
  };
  const middle = [tone[0], tone[1], tone[2], light].map((values) => {
    const list: number[] = [];
    inside(0.3, 0.7, 0.25, 0.7, (c) => list.push(values[c]));
    return share(list, 0.5);
  });
  const itemTone = size(middle[0], middle[1], middle[2]);
  const itemLight = middle[3];

  // Hinweise je Zelle: > 0 spricht für das Teil, < 0 für den Grund
  const hint = new Float32Array(n);
  for (let y = 0, c = 0; y < ch; y++)
    for (let x = 0; x < cw; x++, c++) {
      const out = Math.max(Math.abs((x - x0) / bw - 0.5), Math.abs((y - y0) / bh - 0.5)) * 2;
      if (out > 1.04) {
        hint[c] = -5;
        continue;
      }
      let t = PULL * (1 - out);
      const e = toneOf(c);
      if (itemTone > toneNoise * 1.5) {
        // gleicher Farbstich wie die Mitte des Teils?
        const along = (tone[0][c] * middle[0] + tone[1][c] * middle[1] + tone[2][c] * middle[2]) / itemTone;
        t += Math.max(-0.4, Math.min(0.4, ((along - itemTone / 3) / toneNoise) * 0.02));
      }
      // ganz andere Farbe: Aufdruck, Etikett
      if (e > 4 * toneNoise && size(tone[0][c] - middle[0], tone[1][c] - middle[1], tone[2][c] - middle[2]) > itemTone)
        t += Math.min(0.5, (e / toneNoise - 4) * 0.1);
      const m = light[c];
      if (m > 1.2 * ground) t += Math.min(1, (m / ground - 1.2) * 0.2); // heller als der Grund ist kein Schatten
      else if (m < -70) t += 0.5;
      else if (itemLight < -12 * Math.max(1, ground / 2)) t += m / itemLight > 0.6 ? 0.1 : m / itemLight < 0.4 ? -0.05 : 0;
      else if (itemLight > 6 && m < itemLight / 4) t -= 0.05;
      hint[c] = t;
    }
  inside(0.42, 0.58, 0.28, 0.4, (c) => (hint[c] = 5));
  for (const c of rim) if (far(c) <= 4 * ground) hint[c] = -5;
  if (item)
    for (let c = 0; c < n; c++) {
      const known = item[Math.floor(c / cw) * CELL * w + (c % cw) * CELL];
      if (known) hint[c] = known === 1 ? 5 : hint[c] + MIRROR;
    }

  const coarse = minCut(cw, ch, hint, (a, b) => {
    const q = Math.max(edge[a], edge[b]) / (EDGE_CHEAP * noise);
    return Math.max(0.01, Math.exp(-q * q));
  });
  fillGaps(coarse, cw, ch, (list) => {
    let sum = 0;
    for (const c of list) sum += far(c);
    return sum / list.length > 2 * ground || list.length * CELL * CELL < GAP_MIN;
  });

  // genau: neben der groben Grenze von beiden Seiten zur stärksten Kante wachsen
  const deep = morph(coarse, cw, ch, BAND, false);
  const wide = morph(coarse, cw, ch, BAND, true);
  const isBg = new Uint8Array(w * h);
  const known = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const c = Math.min(ch - 1, Math.floor(y / CELL)) * cw + Math.min(cw - 1, Math.floor(x / CELL));
      isBg[i] = coarse[c];
      known[i] = !deep[c] || wide[c] ? 1 : 0;
    }
  growToEdge(step, isBg, known, w, h);

  // Kante beruhigen; wo keine zu sehen ist, eine ruhige Linie statt Zacken
  const raw = Float32Array.from(isBg);
  const fine = blurField(raw, w, h, 1);
  const calm = blurField(raw, w, h, 4);
  const sure = blurField(Float32Array.from(near), w, h, 2);
  for (let i = 0; i < raw.length; i++) raw[i] = fine[i] * sure[i] + calm[i] * (1 - sure[i]);
  return raw;
}

/** Eingeschlossene Stücke Grund zum Teil zählen, wenn `isItem` für ihre Zellen zustimmt */
function fillGaps(isBg: Uint8Array, w: number, h: number, isItem: (list: number[]) => boolean): void {
  const seen = new Uint8Array(isBg.length);
  for (let start = 0; start < isBg.length; start++) {
    if (!isBg[start] || seen[start]) continue;
    const list = [start];
    seen[start] = 1;
    let open = false;
    for (let at = 0; at < list.length; at++) {
      const c = list[at];
      const x = c % w;
      if (x === 0 || x === w - 1 || c < w || c >= w * (h - 1)) open = true;
      for (const to of [x > 0 ? c - 1 : c, x < w - 1 ? c + 1 : c, c >= w ? c - w : c, c < w * (h - 1) ? c + w : c]) {
        if (seen[to] || !isBg[to]) continue;
        seen[to] = 1;
        list.push(to);
      }
    }
    if (!open && isItem(list)) for (const c of list) isBg[c] = 0;
  }
}

/** Wasserscheide: Grund und Teil wachsen Pixel für Pixel aufeinander zu, über schwache Änderungen zuerst */
function growToEdge(step: Float32Array, isBg: Uint8Array, known: Uint8Array, w: number, h: number): void {
  const LEVELS = 512;
  const n = w * h;
  const head = new Int32Array(LEVELS).fill(-1);
  const tail = new Int32Array(LEVELS);
  const next = new Int32Array(n);
  const push = (i: number, level: number) => {
    known[i] = 1;
    next[i] = -1;
    if (head[level] < 0) head[level] = i;
    else next[tail[level]] = i;
    tail[level] = i;
  };
  for (let i = 0; i < n; i++) {
    const x = i % w;
    // nur neben offenen Pixeln gibt es etwas zu tun
    if (known[i] && !((x > 0 ? known[i - 1] : 1) && (x < w - 1 ? known[i + 1] : 1) && (i >= w ? known[i - w] : 1) && (i + w < n ? known[i + w] : 1)))
      push(i, 0);
  }
  for (let level = 0; level < LEVELS; ) {
    const i = head[level];
    if (i < 0) {
      level++;
      continue;
    }
    head[level] = next[i];
    const x = i % w;
    for (let side = 0; side < 4; side++) {
      const to = side === 0 ? (x > 0 ? i - 1 : -1) : side === 1 ? (x < w - 1 ? i + 1 : -1) : side === 2 ? i - w : i + w;
      if (to < 0 || to >= n || known[to]) continue;
      isBg[to] = isBg[i];
      push(to, Math.max(level, Math.min(LEVELS - 1, Math.round(step[to] * 8))));
    }
  }
}

/**
 * Günstigster Schnitt durch das Gitter (Verfahren von Boykov und Kolmogorov): zwei Bäume wachsen vom Teil (hint > 0)
 * und vom Grund (hint < 0) aus aufeinander zu; wo sie sich treffen, wird so viel „Fluss“ abgezogen, wie der Weg hergibt.
 * Am Ende trennt sie genau die Linie, deren Kanten zusammen am wenigsten kosten.
 */
function minCut(w: number, h: number, hint: Float32Array, cost: (a: number, b: number) => number): Uint8Array {
  const n = w * h;
  const EMPTY = 1e-6;
  /** Richtungen: 0 links, 1 rechts, 2 oben, 3 unten; die Gegenrichtung ist dir ^ 1 */
  const move = [-1, 1, -w, w];
  /** Durchlass je Richtung; über den Rand hinaus 0 oder nichts, darum wird unten immer nach „> EMPTY“ gefragt */
  const cap = [new Float32Array(n), new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < n; c++) {
    if (c % w < w - 1) cap[1][c] = cap[0][c + 1] = cost(c, c + 1);
    if (c + w < n) cap[3][c] = cap[2][c + w] = cost(c, c + w);
  }
  /** 1 = Baum des Teils, -1 = Baum des Grunds */
  const tree = new Int8Array(n);
  /** Richtung zum Elternknoten, ROOT = hängt direkt am Hinweis, NONE = lose */
  const ROOT = 4;
  const NONE = -1;
  const parent = new Int8Array(n).fill(NONE);
  /** so viel passt vom Elternknoten p (in Richtung dir von c aus) nach c bzw. beim Grund von c nach p */
  const room = (c: number, dir: number, side: number) => (side > 0 ? cap[dir ^ 1][c + move[dir]] : cap[dir][c]);

  const queue = new Int32Array(n);
  const queued = new Uint8Array(n);
  let first = 0;
  let count = 0;
  const activate = (c: number) => {
    if (queued[c]) return;
    queued[c] = 1;
    queue[(first + count++) % n] = c;
  };
  for (let c = 0; c < n; c++) {
    if (!hint[c]) continue;
    tree[c] = hint[c] > 0 ? 1 : -1;
    parent[c] = ROOT;
    activate(c);
  }

  const loose: number[] = [];
  const cutOff = (c: number) => {
    parent[c] = NONE;
    loose.push(c);
  };
  const rooted = (c: number) => {
    while (parent[c] >= 0 && parent[c] !== ROOT) c += move[parent[c]];
    return parent[c] === ROOT;
  };
  /** kleinster Durchlass von c bis zur Wurzel */
  const narrowest = (c: number, side: number) => {
    let least = Infinity;
    for (; parent[c] !== ROOT; c += move[parent[c]]) least = Math.min(least, room(c, parent[c], side));
    return Math.min(least, Math.abs(hint[c]));
  };
  /** Fluss von c bis zur Wurzel abziehen; was voll ist, wird lose */
  const drain = (c: number, side: number, flow: number) => {
    while (parent[c] !== ROOT) {
      const dir = parent[c];
      const p = c + move[dir];
      if (side > 0) {
        cap[dir ^ 1][p] -= flow;
        cap[dir][c] += flow;
      } else {
        cap[dir][c] -= flow;
        cap[dir ^ 1][p] += flow;
      }
      if (room(c, dir, side) <= EMPTY) cutOff(c);
      c = p;
    }
    hint[c] -= side * flow;
    if (side * hint[c] <= EMPTY) {
      hint[c] = 0;
      cutOff(c);
    }
  };

  while (count) {
    const c = queue[first];
    const side = tree[c];
    let met = NONE;
    for (let dir = 0; side && dir < 4; dir++) {
      const to = c + move[dir];
      if (!((side > 0 ? cap[dir][c] : cap[dir ^ 1][to]) > EMPTY)) continue;
      if (!tree[to]) {
        tree[to] = side;
        parent[to] = dir ^ 1;
        activate(to);
      } else if (tree[to] !== side) {
        met = dir;
        break;
      }
    }
    if (met === NONE) {
      first = (first + 1) % n;
      count--;
      queued[c] = 0;
      continue;
    }
    // ein Weg vom Teil (a) zum Grund (b)
    const a = side > 0 ? c : c + move[met];
    const b = side > 0 ? c + move[met] : c;
    const dir = side > 0 ? met : met ^ 1;
    const flow = Math.min(cap[dir][a], narrowest(a, 1), narrowest(b, -1));
    cap[dir][a] -= flow;
    cap[dir ^ 1][b] += flow;
    drain(a, 1, flow);
    drain(b, -1, flow);
    // lose Knoten neu anhängen oder freigeben
    while (loose.length) {
      const o = loose.pop()!;
      const own = tree[o];
      if (!own || parent[o] !== NONE) continue;
      for (let k = 0; k < 4 && parent[o] === NONE; k++)
        if (tree[o + move[k]] === own && room(o, k, own) > EMPTY && rooted(o + move[k])) parent[o] = k;
      if (parent[o] !== NONE) continue;
      for (let k = 0; k < 4; k++) {
        const p = o + move[k];
        if (tree[p] !== own) continue;
        if (room(o, k, own) > EMPTY) activate(p);
        if (parent[p] === (k ^ 1)) cutOff(p);
      }
      tree[o] = 0;
    }
  }
  return Uint8Array.from(tree, (t) => (t > 0 ? 0 : 1));
}
