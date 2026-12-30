/**
 * Fotos für den Kleiderschrank prüfen und Farben messen (Davin 26.12., Kleiderschrank-Scan): ohne KI, nur Rechnen auf
 * dem Gerät. Läuft vor dem Freistellen, damit ein unbrauchbares Foto gar nicht erst zur KI geht.
 */

/** verkleinerte Graustufen: reicht für Licht und Schärfe */
function grey(rgba, w, h) {
  const step = Math.max(1, Math.floor(Math.max(w, h) / 480));
  const gw = Math.floor(w / step);
  const gh = Math.floor(h / step);
  const out = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = (y * step * w + x * step) * 4;
      out[y * gw + x] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    }
  }
  return { out, gw, gh };
}

/** wie stark verschwimmt das Bild, wenn man es noch einmal weichzeichnet? 0 = scharf … 1 = schon ganz verschwommen */
function blurOf(g, w, h, step, size, pos) {
  const R = 4;
  let sharp = 0;
  let lost = 0;
  const soft = (i, p) => {
    let v = 0;
    for (let d = -R; d <= R; d++) v += g[i + (Math.min(size - 1, Math.max(0, p + d)) - p) * step];
    return v / (2 * R + 1);
  };
  for (let i = 0; i < w * h; i++) {
    const p = pos(i);
    if (!p) continue;
    const before = Math.abs(g[i] - g[i - step]);
    if (before < 2) continue;
    const after = Math.abs(soft(i, p) - soft(i - step, p - 1));
    sharp += before;
    lost += Math.max(0, before - after);
  }
  return sharp ? 1 - lost / sharp : 1;
}

/** light = so hell sind die hellen Stellen (0 … 255), blur = Unschärfe (0 … 1) */
export function quality(rgba, w, h) {
  const { out, gw, gh } = grey(rgba, w, h);
  const sorted = Float32Array.from(out).sort();
  return {
    light: Math.round(sorted[Math.floor(sorted.length * 0.9)]),
    blur:
      Math.round(
        1000 *
          Math.max(
            blurOf(out, gw, gh, 1, gw, (i) => i % gw),
            blurOf(out, gw, gh, gw, gh, (i) => Math.floor(i / gw)),
          ),
      ) / 1000,
  };
}

/** sRGB → OKLab: Abstände darin entsprechen dem, was Menschen als „ähnlich“ sehen (wie src/data/colorId.ts) */
function oklab(r, g, b) {
  const [x, y, z] = [r, g, b].map((v) => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z);
  const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z);
  const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** nur Licht und Falten auf derselben Farbe? */
const isShade = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2]) < 0.035 && Math.abs(a[0] - b[0]) < 0.17;

/** Farben des freigestellten Teils, die größte zuerst: { hex, share } (share = Anteil an der Fläche, 0 … 1) */
export function shades(rgba) {
  const all = [];
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] >= 250) all.push(i);
  const step = Math.max(1, Math.floor(all.length / 4000));
  const dots = all
    .filter((_, i) => i % step === 0)
    .map((i) => ({ rgb: [rgba[i], rgba[i + 1], rgba[i + 2]], lab: oklab(rgba[i], rgba[i + 1], rgba[i + 2]) }));
  if (dots.length < 50) return [];
  // Start: die Mitte, dann immer der Punkt, der am weitesten von allen bisherigen weg ist (ohne Zufall)
  let middles = [
    dots
      .map((d) => d.lab)
      .reduce((a, b) => a.map((v, i) => v + b[i]))
      .map((v) => v / dots.length),
  ];
  const far = dots.map((d) => gap(d.lab, middles[0]));
  while (middles.length < 7) {
    const next = far.reduce((best, v, i) => (v > far[best] ? i : best), 0);
    middles.push(dots[next].lab);
    dots.forEach((d, i) => (far[i] = Math.min(far[i], gap(d.lab, dots[next].lab))));
  }
  let groups = [];
  for (let round = 0; round < 8; round++) {
    groups = middles.map(() => []);
    for (const d of dots)
      groups[middles.reduce((best, m, i) => (gap(d.lab, m) < gap(d.lab, middles[best]) ? i : best), 0)].push(d);
    middles = groups.map((g, i) =>
      g.length ? [0, 1, 2].map((c) => g.reduce((sum, d) => sum + d.lab[c], 0) / g.length) : middles[i],
    );
  }
  // Schatten und Falten gehören zur selben Farbe
  const parts = groups
    .map((list, i) => ({ list, lab: middles[i] }))
    .filter((g) => g.list.length)
    .sort((a, b) => b.list.length - a.list.length);
  const colors = [];
  for (const part of parts) {
    const same = colors.find((c) => isShade(c.lab, part.lab));
    if (same) same.list.push(...part.list);
    else colors.push(part);
  }
  return colors
    .sort((a, b) => b.list.length - a.list.length)
    .map(({ list }) => ({
      hex: `#${[0, 1, 2]
        .map((c) =>
          list
            .map((d) => d.rgb[c])
            .sort((a, b) => a - b)
            [list.length >> 1].toString(16)
            .padStart(2, '0'),
        )
        .join('')}`,
      share: Math.round((100 * list.length) / dots.length) / 100,
    }))
    .filter((c) => c.share >= 0.04);
}
