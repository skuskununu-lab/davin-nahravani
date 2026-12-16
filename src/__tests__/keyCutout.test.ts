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
    // Teil 40×60, Kante 2 px nach innen (gegen hellen Saum), plus 2 px Rand
    expect(cut.width).toBe(40);
    expect(cut.height).toBe(60);
    const alphaAt = (x: number, y: number) => cut.data[(y * cut.width + x) * 4 + 3];
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(10, 10)).toBe(255);
    expect(alphaAt(22, 32)).toBe(255); // Fleck in der Mitte ist nicht vom Rand erreichbar
  });

  it('gibt bei Fotos ohne einfarbigen Rand null zurück (z. B. Szene mit Model)', () => {
    const img = image(60, 60, (x, y) => [(x * 37) % 255, (y * 53) % 255, ((x + y) * 11) % 255]);
    expect(keyOutBackground(img)).toBeNull();
  });

  const opaque = (cut: { data: Uint8Array }) => {
    let n = 0;
    for (let i = 3; i < cut.data.length; i += 4) if (cut.data[i] > 0) n++;
    return n;
  };

  it('schneidet eine fast weiße Hose auf gleichmäßigem Hellgrau nicht an (Regel 6c)', () => {
    // Hose (221,215,211) auf (219,217,216) – so wie die Off-White-Chino im Test
    const img = image(100, 100, (x, y) => (x >= 30 && x < 70 && y >= 10 && y < 90 ? [221, 215, 211] : [219, 217, 216]));
    const cut = keyOutBackground(img)!;
    expect(cut).not.toBeNull();
    expect(opaque(cut)).toBe(36 * 76); // ganz, nur die 2-px-Kante (Saum) ist weg
  });

  it('zeigt bei hellem Teil auf unruhigem Grund lieber das normale Foto als ein zerschnittenes Teil', () => {
    // Grund mit leichtem Verlauf (nicht gleichmäßig), Teil nur knapp heller als der Grund
    const img = image(100, 100, (x, y) => {
      const g = 226 + ((x * 7 + y * 3) % 9);
      return x >= 30 && x < 70 && y >= 10 && y < 90 ? [g + 12, g + 12, g + 12] : [g, g, g];
    });
    expect(keyOutBackground(img)).toBeNull();
  });

  it('behält beide Schuhe eines Paars und entfernt kleine Reste', () => {
    const img = image(100, 60, (x, y) => {
      if (y >= 20 && y < 40 && ((x >= 10 && x < 45) || (x >= 55 && x < 90))) return [90, 60, 40]; // zwei Schuhe
      if (x >= 2 && x < 4 && y >= 50 && y < 52) return [120, 120, 120]; // kleiner Fleck
      return [240, 240, 240];
    });
    const cut = keyOutBackground(img)!;
    expect(opaque(cut)).toBe(2 * 31 * 16); // beide Schuhe (ohne 2-px-Saum), Fleck weg
  });
});
