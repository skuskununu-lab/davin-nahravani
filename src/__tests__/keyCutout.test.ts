/**
 * Freistellen der Live-Shopfotos (grauer Grund weg, auf das Teil zuschneiden).
 */
import { keyOutBackground } from '@/utils/keyCutout';

function image(w: number, h: number, paint: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y);
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  return { data, width: w, height: h };
}

describe('keyOutBackground', () => {
  it('entfernt den grauen Grund und schneidet auf das Teil zu', () => {
    // 100×100, grauer Grund, dunkles Teil von 30..69 × 20..79 mit hellem Fleck in der Mitte
    const img = image(100, 100, (x, y) => {
      const inside = x >= 30 && x < 70 && y >= 20 && y < 80;
      if (!inside) return [240, 240, 240];
      if (x >= 45 && x < 55 && y >= 45 && y < 55) return [240, 240, 240]; // heller Druck auf dem Teil bleibt
      return [20, 25, 40];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.width).toBe(44); // 40 + 2×2 Rand
    expect(cut.height).toBe(64);
    const alphaAt = (x: number, y: number) => cut.data[(y * cut.width + x) * 4 + 3];
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(10, 10)).toBe(255);
    expect(alphaAt(22, 32)).toBe(255); // Fleck in der Mitte ist nicht vom Rand erreichbar
  });

  it('gibt bei Fotos ohne einfarbigen Rand null zurück (z. B. Szene mit Model)', () => {
    const img = image(60, 60, (x, y) => [(x * 37) % 255, (y * 53) % 255, ((x + y) * 11) % 255]);
    expect(keyOutBackground(img)).toBeNull();
  });
});
