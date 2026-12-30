/**
 * Aus Foto und Maske das freigestellte Kleidungsstück machen (ohne KI, nur Rechnen).
 * Die Maske kommt aus dem Modell (freisteller.js): 0 = Hintergrund, 255 = Kleidungsstück.
 */

/** Abstand jedes Bildpunkts zum nächsten Punkt aus `set` (in Schritten nach oben/unten/links/rechts) und welcher das ist */
function nearest(set, w, h) {
  const dist = new Int32Array(w * h).fill(w + h);
  const from = new Int32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    from[i] = i;
    if (set[i]) dist[i] = 0;
  }
  const look = (i, j) => {
    if (dist[j] + 1 < dist[i]) {
      dist[i] = dist[j] + 1;
      from[i] = from[j];
    }
  };
  for (let i = 0; i < w * h; i++) {
    if (i % w) look(i, i - 1);
    if (i >= w) look(i, i - w);
  }
  for (let i = w * h - 1; i >= 0; i--) {
    if (i % w < w - 1) look(i, i + 1);
    if (i < w * (h - 1)) look(i, i + w);
  }
  return { dist, from };
}

/** nur das Teil selbst behalten: kleine einzelne Flecken (unter 8 % des größten Stücks) sind Reste vom Hintergrund */
function bigParts(mask, w, h) {
  const part = new Int32Array(w * h);
  const sizes = [0];
  for (let start = 0; start < w * h; start++) {
    if (mask[start] <= 127 || part[start]) continue;
    const id = sizes.length;
    const open = [start];
    let size = 0;
    part[start] = id;
    while (open.length) {
      const i = open.pop();
      size++;
      const next = [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w];
      for (const j of next) {
        if (j < 0 || j >= w * h || part[j] || mask[j] <= 127) continue;
        part[j] = id;
        open.push(j);
      }
    }
    sizes.push(size);
  }
  const biggest = sizes.reduce((a, b) => Math.max(a, b));
  return { solid: part.map((id) => (id && sizes[id] >= biggest * 0.08 ? 1 : 0)), biggest };
}

/** ganz leicht weichzeichnen, damit die Kante nicht gezackt ist */
function soften(set, w, h) {
  const weights = [0, 1, 2, 3].map((d) => Math.exp((-d * d) / (2 * 0.8 * 0.8)));
  const sum = weights[0] + 2 * (weights[1] + weights[2] + weights[3]);
  const pass = (src, step, pos, size) => {
    const out = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = pos(i);
      let v = 0;
      for (let d = -3; d <= 3; d++) v += src[i + (Math.min(size - 1, Math.max(0, p + d)) - p) * step] * weights[Math.abs(d)];
      out[i] = v / sum;
    }
    return out;
  };
  const rows = pass(set, 1, (i) => i % w, w);
  return pass(rows, w, (i) => Math.floor(i / w), h);
}

/** Ausschnitt mit etwas Rand um das Teil (für den zweiten, genaueren Blick des Modells); null = nichts gefunden */
export function boxAround(mask, w, h) {
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < w * h; i++) {
    if (mask[i] <= 100) continue;
    const x = i % w;
    const y = Math.floor(i / w);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 <= x0 || y1 <= y0) return null;
  const px = Math.round((x1 - x0) * 0.12) + 8;
  const py = Math.round((y1 - y0) * 0.12) + 8;
  x0 = Math.max(0, x0 - px);
  y0 = Math.max(0, y0 - py);
  return { x: x0, y: y0, w: Math.min(w - 1, x1 + px) - x0 + 1, h: Math.min(h - 1, y1 + py) - y0 + 1 };
}

/** Freigestelltes Bild (RGBA), auf das Teil zugeschnitten; null = kein Teil zu erkennen (weniger als 2 % des Fotos) */
export function cutOut(rgba, mask, w, h) {
  const { solid, biggest } = bigParts(mask, w, h);
  if (biggest < w * h * 0.02) return null;
  const outside = nearest(solid, w, h).dist;
  const inside = nearest(
    solid.map((v) => 1 - v),
    w,
    h,
  ).dist;
  const soft = soften(
    inside.map((d) => (d > 1 ? 1 : 0)),
    w,
    h,
  );
  // Farbe am Rand von weiter innen nehmen: kein heller oder dunkler Saum
  const core = nearest(
    inside.map((d) => (d > 3 ? 1 : 0)),
    w,
    h,
  );
  const out = new Uint8ClampedArray(w * h * 4);
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < w * h; i++) {
    if (outside[i] > 3) continue;
    const alpha = Math.min(1, Math.max(0, (mask[i] - 110) / 60), soft[i] * 1.6);
    if (alpha <= 0) continue;
    const c = core.from[i] * 4;
    out[i * 4] = rgba[c];
    out[i * 4 + 1] = rgba[c + 1];
    out[i * 4 + 2] = rgba[c + 2];
    out[i * 4 + 3] = alpha * 255;
    if (alpha <= 0.1) continue;
    x0 = Math.min(x0, i % w);
    x1 = Math.max(x1, i % w);
    y0 = Math.min(y0, Math.floor(i / w));
    y1 = Math.max(y1, Math.floor(i / w));
  }
  const width = x1 - x0 + 1;
  const height = y1 - y0 + 1;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) data.set(out.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x1 + 1) * 4), y * width * 4);
  return { data, width, height };
}
