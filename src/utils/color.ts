function clamp(v: number) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parse(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('')}`;
}

/** amount > 0 heller, < 0 dunkler (-1 … 1) */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = parse(hex);
  const target = amount >= 0 ? 255 : 0;
  const a = Math.abs(amount);
  return toHex([r + (target - r) * a, g + (target - g) * a, b + (target - b) * a]);
}

export function luminance(hex: string): number {
  const [r, g, b] = parse(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Farbe für Nähte/Details: auf dunklem Stoff heller, auf hellem dunkler. */
export function detailColor(hex: string): string {
  return luminance(hex) < 0.35 ? shade(hex, 0.28) : shade(hex, -0.22);
}

/** Gut lesbare Textfarbe auf dieser Hintergrundfarbe. */
export function readableOn(hex: string): string {
  return luminance(hex) < 0.55 ? '#FFFFFF' : '#16151A';
}
