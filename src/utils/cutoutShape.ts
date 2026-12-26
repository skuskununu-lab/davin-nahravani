/**
 * Umriss einer freigestellten Jacke, damit sie sich in der Übersicht richtig öffnen lässt (bodyLayout.ts, Davin 24.12.:
 * Kapuze senkrecht durchgeschnitten, Pulli stand eckig hinter der Kapuze heraus). Wird beim Freistellen einmal gemessen.
 * Vom Oberteil darunter zählt nur der Saum.
 */
export interface CutoutShape {
  /** Mitte von Kragen oder Kapuze (Anteil der Breite) */
  mid: number;
  /** so hoch ist der Kragen oder die Kapuze (Anteil der Höhe) */
  neck: number;
  /** halbe Breite von Kragen oder Kapuze (Anteil der Breite) */
  collar: number;
  /** so weit reicht der Stoff überall mindestens von der Mitte nach links und rechts (Anteil der Breite) */
  side: number;
  /** Saum in der Mitte (Anteil der Höhe); hängen die Ärmel tiefer, liegt er über der Unterkante des Bilds */
  hem: number;
}

/** Kragen oder Kapuze enden dort, wo das Teil so viel breiter wird als knapp unter der Oberkante */
const WIDER = 1.35;
const ROWS = 80;

export function shapeOf(img: { data: Uint8Array; width: number; height: number }): CutoutShape | null {
  const { data, width: w, height: h } = img;
  const solid = (x: number, y: number) => data[(y * w + x) * 4 + 3] > 127;
  const rowAt = (r: number) => Math.min(h - 1, Math.floor(((r + 0.5) / ROWS) * h));
  const span = (r: number) => {
    const y = rowAt(r);
    let left = 0;
    let right = w - 1;
    while (left < w && !solid(left, y)) left++;
    while (right > left && !solid(right, y)) right--;
    return { left, right, width: right - left };
  };
  // 3 % unter der Oberkante (ganz oben ist oft nur eine Spitze)
  const top = span(2);
  if (top.width <= 0) return null;
  let neck = 3;
  while (neck < ROWS / 2 && span(neck).width <= top.width * WIDER) neck++;
  if (neck >= ROWS / 2) return null;
  const above = span(Math.floor(neck / 2) + 1);
  const mid = (above.left + above.right) / 2 / w;
  const collar = above.width / 2 / w;
  let side = 1;
  const at = Math.round(mid * w);
  for (let r = Math.floor(neck / 2); r < ROWS * 0.95; r++) {
    const y = rowAt(r);
    if (!solid(at, y)) continue;
    let left = at;
    let right = at;
    while (left > 0 && solid(left - 1, y)) left--;
    while (right < w - 1 && solid(right + 1, y)) right++;
    side = Math.min(side, (at - left) / w, (right - at) / w);
  }
  let hem = h - 1;
  while (hem > 0 && !solid(at, hem)) hem--;
  return { mid, neck: neck / ROWS, collar, side, hem: (hem + 1) / h };
}

const shapes = new Map<string, CutoutShape>();

export function noteShape(key: string, shape: CutoutShape | null): void {
  if (shape) shapes.set(key, shape);
}

/** Umriss zum freigestellten Bild (cutoutKey), sobald es fertig ist */
export function cutoutShape(key: string): CutoutShape | undefined {
  return shapes.get(key);
}
