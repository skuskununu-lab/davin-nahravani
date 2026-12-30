/**
 * Davin 27.12.: schwarze Amiri-Schuhe mit einem großen graubeigen Fetzen drumherum. Der Shop fotografiert vor einer Leinwand,
 * die in der Mitte heller ist als an den Seiten.
 */
import { keyOutBackground } from '@/utils/keyCutout';

type Colour = [number, number, number];
const W = 480;
const H = 640;

/** Leinwand wie bei Amiri: breite helle Mitte, an beiden Seiten dunkler und brauner, dazu leichtes Korn */
const canvas = (x: number, y: number): Colour => {
  const side = Math.max(0, 1 - Math.min(x, W - 1 - x) / 110) ** 1.3;
  const grain = ((x * 7 + y * 13) % 3) - 1;
  return [198 - 30 * side + grain, 187 - 37 * side + grain, 183 - 43 * side + grain];
};

function photo(item: (x: number, y: number) => Colour | null, ground = canvas) {
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...(item(x, y) ?? ground(x, y)), 255], (y * W + x) * 4);
  return { data, width: W, height: H };
}

const shoe = (colour: Colour) => (x: number, y: number) => (x >= 120 && x < 360 && y >= 400 && y < 500 ? colour : null);

describe('Foto vor einer Studio-Leinwand', () => {
  it.each<[string, Colour]>([
    ['schwarzer Schuh', [25, 25, 30]],
    ['cremefarbener Schuh', [232, 226, 214]],
  ])('%s: die Leinwand kommt ganz weg, der Schuh bleibt ganz', (_, colour) => {
    const cut = keyOutBackground(photo(shoe(colour)), undefined, true)!;
    // Schuh 240 × 100, die Kante wird wie immer 2 px nach innen gesetzt, dazu 1 px weicher Auslauf und 2 px Rand
    // (beim dunklen Schuh nimmt die Schatten-Regel unten manchmal eine Zeile mit)
    expect(cut.width).toBe(242);
    expect([101, 102]).toContain(cut.height);
    expect(cut.cropped).toBeUndefined();
    expect(cut.data[(51 * cut.width + 121) * 4 + 3]).toBe(255);
  });

  it('heller Schuh ohne klare Kante zur Leinwand: es wird nichts angeglichen, damit kein Stoff verschwindet', () => {
    // rechte Hälfte des Schuhs läuft weich in die helle Mitte aus
    const soft = (x: number, y: number): Colour | null => {
      const base = shoe([222, 212, 206])(x, y);
      if (!base || x < 200) return base;
      const [r, g, b] = canvas(x, y);
      const k = (360 - x) / 160;
      return [r + (base[0] - r) * k, g + (base[1] - g) * k, b + (base[2] - b) * k];
    };
    const cut = keyOutBackground(photo(soft), undefined, true)!;
    expect(cut.width).toBeGreaterThanOrEqual(240);
  });

  it('Tasche mit hauchdünnen Schnüren: gilt als nicht sauber, damit sie nicht zerrissen gezeigt wird', () => {
    const bag = (x: number, y: number): Colour | null => {
      if (y >= 400 && y < 560 && x >= 160 && x < 320) return [20, 25, 35];
      if (y >= 80 && y < 120 && x >= 200 && x < 280) return [20, 25, 35];
      return y >= 120 && y < 400 && (Math.abs(x - 202) < 2 || Math.abs(x - 276) < 2) ? [20, 25, 35] : null;
    };
    expect(keyOutBackground(photo(bag))?.cropped).toBe(true);
  });
});
