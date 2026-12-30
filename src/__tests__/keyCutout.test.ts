/**
 * Freistellen der Live-Shopfotos (grauer Grund weg, auf das Teil zuschneiden).
 */
import { keyOutBackground } from '@/utils/keyCutout';
import { closeCracks } from '@/utils/lightCutout';
import { border } from '@/utils/maskTools';

function image(w: number, h: number, paint: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y);
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  return { data, width: w, height: h };
}

/** Pixel, die mehr als halb zu sehen sind (daneben liegt nur noch der weiche Auslauf der Kante) */
const opaque = (cut: { data: Uint8Array }) => {
  let n = 0;
  for (let i = 3; i < cut.data.length; i += 4) if (cut.data[i] > 127) n++;
  return n;
};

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
    // Teil 40×60, Kante 2 px nach innen (gegen hellen Saum), 1 px weicher Auslauf, plus 2 px Rand
    expect(cut.width).toBe(42);
    expect(cut.height).toBe(62);
    const alphaAt = (x: number, y: number) => cut.data[(y * cut.width + x) * 4 + 3];
    expect(alphaAt(0, 0)).toBe(0);
    expect(alphaAt(10, 10)).toBe(255);
    expect(alphaAt(22, 32)).toBe(255); // Fleck in der Mitte ist nicht vom Rand erreichbar
  });

  it('gibt bei Fotos ohne einfarbigen Rand null zurück (z. B. Szene mit Model)', () => {
    const img = image(60, 60, (x, y) => [(x * 37) % 255, (y * 53) % 255, ((x + y) * 11) % 255]);
    expect(keyOutBackground(img)).toBeNull();
  });

  /** das ganze Teil ist da; nur seine spitzen Ecken sind leicht rund (höchstens 3 px je Ecke) */
  const whole = (cut: { data: Uint8Array }, pixels: number, corners = 4) => {
    expect(opaque(cut)).toBeLessThanOrEqual(pixels);
    expect(opaque(cut)).toBeGreaterThanOrEqual(pixels - corners * 3);
  };

  it('entfernt den hellen Spot-Licht-Fleck hinter einer grauen Hose (Davin 21.12.: weißes Oval)', () => {
    // Grund am Rand 228, in der Mitte bis 242 heller (Spot-Licht); graue Hose 30..69 × 10..89
    const img = image(100, 100, (x, y) => {
      if (x >= 30 && x < 70 && y >= 10 && y < 90) return [95, 95, 95];
      const r2 = ((x - 50) / 42) ** 2 + ((y - 50) / 45) ** 2;
      const v = Math.round(228 + 14 * Math.exp(-r2 * 1.6));
      return [v, v, v - 1];
    });
    const cut = keyOutBackground(img)!;
    expect(cut).not.toBeNull();
    // nur die Hose bleibt (36×76 nach der 2-px-Kante), kein heller Rest daneben
    expect(cut.width).toBeLessThanOrEqual(42);
    whole(cut, 36 * 76);
  });

  it('schneidet eine fast weiße Hose auf gleichmäßigem Hellgrau nicht an (Regel 6c)', () => {
    // Hose (221,215,211) auf (219,217,216) – so wie die Off-White-Chino im Test
    const img = image(100, 100, (x, y) => (x >= 30 && x < 70 && y >= 10 && y < 90 ? [221, 215, 211] : [219, 217, 216]));
    const cut = keyOutBackground(img)!;
    expect(cut).not.toBeNull();
    whole(cut, 36 * 76); // ganz, nur die 2-px-Kante (Saum) ist weg
  });

  it('stellt ein helles Teil auf unruhigem Grund trotzdem frei, ohne es zu zerschneiden (Davin 17.12.: immer freistellen)', () => {
    // Grund mit leichtem Verlauf (nicht gleichmäßig), Teil nur knapp heller als der Grund
    const img = image(100, 100, (x, y) => {
      const g = 226 + ((x * 7 + y * 3) % 9);
      return x >= 30 && x < 70 && y >= 10 && y < 90 ? [g + 12, g + 12, g + 12] : [g, g, g];
    });
    const cut = keyOutBackground(img)!;
    expect(cut).not.toBeNull();
    // ganzes Teil (40 × 80), höchstens die weiche Kante fehlt; kein Grund mehr drumherum
    expect(cut.width).toBeLessThanOrEqual(48);
    expect(cut.height).toBeLessThanOrEqual(88);
    expect(opaque(cut)).toBeGreaterThan(40 * 80 * 0.85);
  });

  it('behält beide Schuhe eines Paars und entfernt kleine Reste', () => {
    const img = image(100, 60, (x, y) => {
      if (y >= 20 && y < 40 && ((x >= 10 && x < 45) || (x >= 55 && x < 90))) return [90, 60, 40]; // zwei Schuhe
      if (x >= 2 && x < 4 && y >= 50 && y < 52) return [120, 120, 120]; // kleiner Fleck
      return [240, 240, 240];
    });
    const cut = keyOutBackground(img)!;
    whole(cut, 2 * 31 * 16, 8); // beide Schuhe (ohne 2-px-Saum), Fleck weg
  });
  it('stellt auch auf einem Farbverlauf frei (oben hell, unten dunkler), ohne vom Teil etwas abzuschneiden', () => {
    const img = image(100, 100, (x, y) => {
      if (x >= 30 && x < 70 && y >= 20 && y < 80) return [110, 80, 50]; // brauner Mantel
      const g = 245 - Math.round(y * 0.4) - Math.round(Math.abs(x - 50) * 0.2);
      return [g, g, g + 4];
    });
    const cut = keyOutBackground(img)!;
    expect(cut).not.toBeNull();
    expect(cut.width).toBe(42);
    expect(cut.height).toBe(62);
    whole(cut, 36 * 56);
  });

  it('entfernt einen weichen Schatten neben dem Teil', () => {
    const img = image(100, 100, (x, y) => {
      if (x >= 30 && x < 70 && y >= 20 && y < 80) return [20, 25, 40]; // dunkles Sakko
      // Schatten rechts unten: wird zum Rand hin sanft heller (2 Stufen pro Pixel)
      const d = Math.max(x - 69, y - 79);
      if (x >= 34 && y >= 24 && x < 82 && y < 92 && d > 0) {
        const v = 240 - Math.max(0, 21 - d * 2);
        return [v, v, v];
      }
      // Fotogrund mit leichtem Rauschen (wie echte Shopfotos)
      const g = 240 - ((x * 7 + y * 3) % 5);
      return [g, g, g];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.width).toBe(42);
    expect(cut.height).toBe(62);
  });

  it('lässt eine weiße Hose auf hellgrauem Grund ganz (kein „Schatten“)', () => {
    const img = image(400, 400, (x, y) => (x >= 140 && x < 260 && y >= 40 && y < 360 ? [250, 250, 250] : [236, 236, 236]));
    const cut = keyOutBackground(img)!;
    expect(cut.width).toBe(122);
    expect(cut.height).toBe(322);
    whole(cut, 116 * 316);
    expect(cut.cropped).toBeFalsy();
  });
});

describe('keyOutBackground – Löcher (Davin 16.12. 23:09: weiße Fläche im Taschen-Henkel)', () => {
  const alpha = (cut: { data: Uint8Array; width: number }, x: number, y: number) => cut.data[(y * cut.width + x) * 4 + 3];

  it('entfernt den Grund im Henkel einer Tasche', () => {
    // 200×200, weißer Grund, schwarze Tasche unten (y 120..189), Henkel als schmaler Bogen darüber (6 px = 3 % breit)
    const img = image(200, 200, (x, y) => {
      const body = x >= 40 && x < 160 && y >= 120 && y < 190;
      const handle = x >= 60 && x < 140 && y >= 30 && y < 120 && (x < 66 || x >= 134 || y < 36);
      return body || handle ? [15, 15, 15] : [255, 255, 255];
    });
    const cut = keyOutBackground(img)!;
    // Ausschnitt beginnt bei x=40, y=30 (Kante 2 px nach innen, dann 2 px Rand)
    expect(alpha(cut, 100 - 40, 80 - 30)).toBe(0); // mitten im Henkel: durchsichtig
    expect(alpha(cut, 100 - 40, 160 - 30)).toBe(255); // Tasche selbst bleibt
    expect(alpha(cut, 63 - 40, 80 - 30)).toBeGreaterThan(0); // Henkel selbst bleibt
  });

  it('entfernt den Grund im Henkel auch mit JPEG-Rauschen, weichen Kanten und breitem Riemen (Davin 17.12.)', () => {
    const noise = (x: number, y: number) => ((x * 13 + y * 7) % 5) - 2;
    const img = image(200, 200, (x, y) => {
      const body = x >= 30 && x < 170 && y >= 120 && y < 190;
      // Riemen 12 px breit (6 % der Bildgröße), mit 2 px weicher Kante zum Grund
      const outer = x >= 50 && x < 150 && y >= 20 && y < 120;
      const inner = x >= 62 && x < 138 && y >= 32;
      const strap = outer && !inner;
      const soft = outer && !strap && (x < 64 || x >= 136 || y < 34);
      if (body || strap) return [20, 20, 22];
      const g = 250 + noise(x, y);
      if (soft) return [140, 140, 141];
      return [g, g, g];
    });
    const cut = keyOutBackground(img)!;
    // Ausschnitt beginnt bei x=30, y=20
    expect(alpha(cut, 100 - 30, 80 - 20)).toBe(0); // mitten im Henkel: durchsichtig
    expect(alpha(cut, 100 - 30, 160 - 20)).toBe(255); // Tasche bleibt
  });

  it('macht den kurzen Spalt zwischen zwei Hosenbeinen leer, die sich am Saum kreuzen', () => {
    // dunkle Hose, 6 px breiter Spalt nur in der unteren Hälfte (22 % der Bildhöhe), unten geschlossen
    const gap = (y0: number, y1: number) =>
      image(300, 300, (x, y) => {
        const trousers = x >= 90 && x < 210 && y >= 15 && y < 285;
        const open = x >= 147 && x < 153 && y >= y0 && y < y1;
        return trousers && !open ? [70, 68, 60] : [235, 237, 238];
      });
    expect(alpha(keyOutBackground(gap(170, 236))!, 150 - 90, 200 - 15)).toBe(0);
    // gleich großer heller Streifen oben (Reißverschluss, Kordel) bleibt (Regel 6c)
    expect(alpha(keyOutBackground(gap(40, 106))!, 150 - 90, 70 - 15)).toBe(255);
  });

  it('lässt eine weiße, schattierte Sohle zwischen dunklen Teilen stehen (Regel 6c)', () => {
    const img = image(200, 200, (x, y) => {
      const shoe = x >= 30 && x < 170 && y >= 40 && y < 160;
      if (!shoe) return [255, 255, 255];
      // weiße Sohle mit leichter Schattierung, ringsum vom dunklen Schuh umschlossen
      if (x >= 50 && x < 150 && y >= 120 && y < 145) {
        const v = 255 - ((x + y) % 9);
        return [v, v, v];
      }
      return [30, 35, 45];
    });
    const cut = keyOutBackground(img)!;
    expect(alpha(cut, 100 - 30, 130 - 40)).toBe(255);
  });

  it('lässt einen hellen Druck mitten auf einem dunklen Pullover stehen (Regel 6c)', () => {
    const img = image(200, 200, (x, y) => {
      const inside = x >= 40 && x < 160 && y >= 30 && y < 170;
      if (!inside) return [255, 255, 255];
      if (x >= 85 && x < 115 && y >= 85 && y < 115) return [255, 255, 255];
      return [20, 25, 40];
    });
    const cut = keyOutBackground(img)!;
    expect(alpha(cut, 100 - 40, 100 - 30)).toBe(255);
  });
});

describe('Nacht-Session 16./17.12.: Schatten und Kanten', () => {
  it('entfernt auch einen verrauschten Schatten unter einem dunklen Teil (wie bei echten JPEG-Fotos)', () => {
    const noise = (x: number, y: number) => ((x * 13 + y * 7) % 9) - 4; // ±4 wie JPEG-Rauschen
    const img = image(120, 120, (x, y) => {
      if (x >= 30 && x < 90 && y >= 20 && y < 80) return [70, 40, 35]; // dunkelbraune Jacke
      // Schatten unter der Jacke: wird nach unten langsam heller (2,5 Stufen pro Pixel)
      if (x >= 30 && x < 94 && y >= 80 && y < 104) {
        const v = 236 - Math.round(60 - (y - 80) * 2.5) + noise(x, y);
        return [v, v, v];
      }
      const g = 236 + noise(x, y);
      return [g, g, g];
    });
    const cut = keyOutBackground(img)!;
    expect(cut).not.toBeNull();
    // nur die Jacke (60×60 + 2 px Rand), kein Schattenstreifen darunter
    expect(cut.height).toBeLessThanOrEqual(62);
  });

  it('entfernt auch den ganz schwachen Schatten-Rest unter einem dunklen Teil (Davin 17.12.: weißer Streifen unter Hut/Hose)', () => {
    const img = image(120, 120, (x, y) => {
      if (x >= 30 && x < 90 && y >= 20 && y < 80) return [30, 18, 15]; // dunkelbrauner Hut
      // Schatten darunter: 240 → 248, Grund 249 (der helle Teil liegt knapp über der Füll-Toleranz)
      if (x >= 30 && x < 90 && y >= 80 && y < 100) {
        const v = 240 + Math.floor((y - 80) / 2.5);
        return [v, v, v];
      }
      return [249, 249, 249];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.height).toBeLessThanOrEqual(62);
  });

  it('entfernt einen hellgrauen Rand mit harter Kante neben einer dunklen Hose (Davin 17.12. 11:30)', () => {
    const img = image(300, 300, (x, y) => {
      if (x >= 100 && x < 200 && y >= 20 && y < 280) return [20, 20, 24]; // schwarze Hose
      if (x >= 200 && x < 206 && y >= 26 && y < 284) return [215, 215, 215]; // harter Schatten rechts daneben (2 %)
      return [250, 250, 250];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.width).toBeLessThanOrEqual(102);
  });

  it('entfernt den dunklen Schatten neben einem dunklen Teil: wird weich dunkler und bricht am Teil hart ab (Davin 24.12.)', () => {
    const img = image(400, 400, (x, y) => {
      if (x >= 150 && x < 300 && y >= 40 && y < 360) return [48, 46, 45]; // dunkles Polo
      // Schatten links, wie auf den Fotos von H&M: außen ganz schwach, am Teil nur noch halb so hell und leicht warm
      if (x >= 105 && x < 150 && y >= 50 && y < 360) {
        const v = x < 130 ? 246 - (x - 105) * 3 : Math.max(126, 171 - (x - 130) * 8);
        return v > 150 ? [v, v, v] : [v + 4, v, v - 6];
      }
      return [246, 246, 246];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.width).toBeGreaterThanOrEqual(149);
    expect(cut.width).toBeLessThanOrEqual(153);
  });

  it('lässt graue Borten und Fassungen um ein dunkles Teil stehen (harte Kante zum Grund, Regel 6c)', () => {
    [190, 160, 100].forEach((v) => {
      const img = image(400, 400, (x, y) => {
        if (x >= 150 && x < 250 && y >= 60 && y < 340) return [40, 40, 44];
        if (x >= 130 && x < 270 && y >= 40 && y < 360) return [v, v, v]; // 20 px graue Borte ringsum
        return [246, 246, 246];
      });
      expect(keyOutBackground(img)!.width).toBeGreaterThanOrEqual(138);
    });
  });

  it('lässt die weiße Sohle unten am dunklen Stiefel stehen (Regel 6c)', () => {
    const img = image(120, 120, (x, y) => {
      if (x >= 30 && x < 90 && y >= 20 && y < 90) return [20, 20, 24]; // schwarzer Stiefel
      if (x >= 28 && x < 92 && y >= 90 && y < 104) return [232, 232, 232]; // hellgraue/weiße Sohle (unten am Rand)
      return [250, 250, 250];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.height).toBeGreaterThanOrEqual(80);
  });

  it('kein heller Saum: die Kanten-Pixel bekommen die Farbe des Teils statt Grau/Weiß', () => {
    const img = image(100, 100, (x, y) => {
      const inside = x >= 30 && x < 70 && y >= 20 && y < 80;
      // weiche Kante wie im Foto: 5 px Mischung aus Schwarz und hellem Grund
      const d = Math.min(x - 30, 69 - x, y - 20, 79 - y);
      if (inside && d >= 5) return [15, 15, 15];
      if (inside) {
        const t = (d + 1) / 6;
        const v = Math.round(15 * t + 240 * (1 - t));
        return [v, v, v];
      }
      return [240, 240, 240];
    });
    const cut = keyOutBackground(img)!;
    // jedes sichtbare Pixel ist dunkel (kein heller Rand mehr), durchsichtige Kante statt grauem Saum
    let brightVisible = 0;
    for (let i = 0; i < cut.width * cut.height; i++) {
      const a = cut.data[i * 4 + 3];
      if (a > 40 && cut.data[i * 4] > 80) brightVisible++;
    }
    expect(brightVisible).toBe(0);
  });

  it('helles Teil, das beim Freistellen angefressen würde (heller Grund mit Verlauf): gilt als nicht sauber, die App tauscht es', () => {
    const img = image(120, 120, (x, y) => {
      const g = 246 - Math.round(y * 0.08) + (((x * 7 + y * 3) % 5) - 2);
      // weiße Shorts, kaum heller als der Grund, mit weicher Kante
      if (x >= 30 && x < 90 && y >= 20 && y < 90) return [Math.min(255, g + 6), Math.min(255, g + 6), Math.min(255, g + 4)];
      return [g, g, g];
    });
    const cut = keyOutBackground(img);
    expect(!cut || cut.cropped).toBe(true);
  });
});

describe('Live-Test 19.12.: farbiges helles Teil auf Creme', () => {
  it('entfernt den farblosen Schatten-Saum neben einem hellblauen Hemd (kein Creme-Rand)', () => {
    // Creme-Grund, hellblaues Hemd 30..69, links daneben 5 px harter, etwas dunklerer Schatten (farblos)
    const img = image(100, 100, (x, y) => {
      if (y < 20 || y >= 80) return [215, 210, 200];
      if (x >= 30 && x < 70) return [200, 211, 228];
      if (x >= 25 && x < 30) return [205, 200, 190];
      return [215, 210, 200];
    });
    const cut = keyOutBackground(img)!;
    expect(cut).not.toBeNull();
    // ohne den Saum: Teil 42 breit (Kante 2 px nach innen, 1 px weich, 2 px Rand) – mit Saum wären es 47
    expect(cut.width).toBeLessThanOrEqual(43);
    // das Hemd selbst bleibt ganz
    const alphaAt = (x: number, y: number) => cut.data[(y * cut.width + x) * 4 + 3];
    expect(alphaAt(Math.floor(cut.width / 2), Math.floor(cut.height / 2))).toBe(255);
  });
});

describe('Schuhe (Davin 17.12.: saubere Konturen, keine Hintergrundreste, nichts abgeschnitten)', () => {
  const rows = (cut: { data: Uint8Array; width: number; height: number }) => {
    let last = -1;
    for (let y = 0; y < cut.height; y++)
      for (let x = 0; x < cut.width; x++) if (cut.data[(y * cut.width + x) * 4 + 3] > 0) last = y;
    return last + 1;
  };

  it('entfernt den harten, dunklen Schatten direkt unter der Sohle', () => {
    // dunkler Schuh 20..79 × 15..94, darunter 8 px harter grauer Schatten (k ≈ 0.55 → 0.83), Grund (220,219,212)
    const img = image(100, 120, (x, y) => {
      if (x >= 20 && x < 80 && y >= 15 && y < 95) return [30, 28, 26];
      if (x >= 18 && x < 82 && y >= 95 && y < 103) {
        const k = 0.55 + (y - 95) * 0.04;
        return [Math.round(220 * k), Math.round(219 * k), Math.round(212 * k)];
      }
      return [220, 219, 212];
    });
    const normal = keyOutBackground(img)!;
    const shoe = keyOutBackground(img, undefined, true)!;
    // das Bild endet an der Sohle (80 px, minus Kante, plus Rand), seit dem 24.12. auch ohne Schuh-Regel
    expect(rows(normal)).toBeLessThanOrEqual(82);
    expect(rows(shoe)).toBeLessThanOrEqual(82);
    expect(shoe.height).toBeLessThanOrEqual(83);
    expect(shoe.width).toBeLessThanOrEqual(62);
  });

  it('lässt eine weiße Sohle im Halbschatten ganz (kaum dunkler als der Grund)', () => {
    // farbiger Schuh 20..79 × 20..49, darunter weiße Sohle 50..59, leicht dunkler als der Grund (k ≈ 0.97)
    const img = image(100, 100, (x, y) => {
      if (x >= 20 && x < 80 && y >= 20 && y < 50) return [110, 120, 70];
      if (x >= 20 && x < 80 && y >= 50 && y < 60) return [208, 207, 201];
      if (x >= 20 && x < 80 && y >= 60 && y < 62) return [40, 45, 55]; // dunkle Laufsohle
      return [220, 219, 212];
    });
    const shoe = keyOutBackground(img, undefined, true)!;
    expect(shoe).not.toBeNull();
    // Sohle und Laufsohle bleiben: Höhe 42 px minus 2 px Kante + 2 px Rand
    expect(shoe.height).toBeGreaterThanOrEqual(40);
  });

  it('ändert an anderen Teilen nichts (nur Schuhe bekommen die Schatten-Regel)', () => {
    const img = image(80, 80, (x, y) => (x >= 20 && x < 60 && y >= 15 && y < 65 ? [40, 50, 90] : [230, 230, 230]));
    expect(keyOutBackground(img)).toEqual(keyOutBackground(img, undefined, false));
  });
});

describe('Davin 24.12.: Schuh schon auf dem Shop-Foto abgeschnitten („nur zur Hälfte zu sehen“)', () => {
  /** zwei ovale Schuhe nebeneinander, der linke geht von x = 10 bis 90, der rechte von 105 bis 185 */
  const pair = (x: number, y: number): [number, number, number] =>
    [50, 145].some((cx) => ((x - cx) / 40) ** 2 + ((y - 100) / 70) ** 2 < 1) ? [40, 60, 50] : [236, 236, 234];
  const cropped = (paint: typeof pair, shoes = true) => keyOutBackground(image(200, 200, paint), undefined, shoes)!.cropped;

  it('ein ganzes Paar ist in Ordnung, auch wenn das Foto links und rechts verbreitert wurde', () => {
    expect(cropped(pair)).toBeFalsy();
    expect(cropped((x, y) => (x < 6 || x > 189 ? [222, 222, 219] : pair(x, y)))).toBeFalsy();
  });
  it('das Foto hört mitten im Schuh auf und wurde mit einem Streifen verbreitert (Sneaker aus dem Vergleichsbild)', () => {
    expect(cropped((x, y) => (x < 30 ? [222, 222, 219] : pair(x, y)))).toBe(true);
    expect(cropped((x, y) => (x >= 160 ? [222, 222, 219] : pair(x, y)))).toBe(true);
  });
  it('der Schuh läuft aus dem Bild heraus', () => {
    expect(cropped((x, y) => pair(x + 13, y))).toBe(true);
  });
  it('gilt nur für Schuhe und ändert am Bild nichts', () => {
    const half = image(200, 200, (x, y) => (x < 30 ? [222, 222, 219] : pair(x, y)));
    expect(keyOutBackground(half)!.cropped).toBeUndefined();
    const { cropped: _, ...cut } = keyOutBackground(half, undefined, true)!;
    expect(cut.data).toHaveLength(cut.width * cut.height * 4);
  });
  it('gerade Schäfte von Stiefeln sind keine Schnittkante', () => {
    // so groß wie in der App (640 px): hoher Schaft, der nach unten nur 16 px breiter wird
    const boots = image(640, 640, (x, y) =>
      y >= 64 && y < 576 && Math.abs(x - 320) < 128 + (y - 64) / 32 ? [60, 40, 30] : [240, 240, 240],
    );
    expect(keyOutBackground(boots, undefined, true)!.cropped).toBeFalsy();
  });
});

describe('Davin 27.12.: „dass immer so alles ausgeschnitten wird, dass kein Rand mehr übrig bleibt“', () => {
  const GROUND = 238;
  type Paint = (x: number, y: number) => number | null;
  /** schwarzer Schuh auf hellem Grund, 400×400; paint: Helligkeit an dieser Stelle, null = Grund */
  const photo = (paint: Paint) =>
    image(400, 400, (x, y) => {
      const v = paint(x, y) ?? GROUND;
      return [v, v, v];
    });
  /** Deckkraft an einer Stelle des Fotos; das Teil fängt bei left/top an (Kante 2 px nach innen, 1 px Auslauf, 2 px Rand) */
  const see = (paint: Paint, left: number, top: number, shoes: boolean) => {
    const cut = keyOutBackground(photo(paint), undefined, shoes)!;
    return (x: number, y: number) => cut.data[((y - top + 1) * cut.width + (x - left + 1)) * 4 + 3];
  };
  const box = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x < x1 && y >= y0 && y < y1;
  /** ovaler Ring: 1 = Band, 0 = Loch in der Mitte, null = daneben */
  const ring = (x: number, y: number, cx: number, cy: number, rx: number, ry: number, band: number) =>
    ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1 ? null : ((x - cx) / (rx - band)) ** 2 + ((y - cy) / (ry - band)) ** 2 > 1 ? 1 : 0;

  it('hoher Absatz: der Grund zwischen Absatz und Sohle kommt weg, auch wenn ihn unten der Bodenschatten abschließt', () => {
    const alpha = see(
      (x, y) => {
        if (box(x, y, 80, 150, 320, 200) || box(x, y, 80, 200, 100, 300) || box(x, y, 240, 200, 320, 300)) return 25;
        return box(x, y, 80, 290, 320, 300) ? 190 : null;
      },
      80,
      150,
      true,
    );
    expect(alpha(170, 250)).toBe(0);
    expect(alpha(170, 294)).toBe(0); // der Schatten darunter auch
    expect(alpha(90, 250)).toBe(255); // der Absatz bleibt
    expect(alpha(280, 250)).toBe(255);
  });

  it('flacher Absatz: auch über dem schwarzen Schattenstrich auf dem Boden', () => {
    const alpha = see(
      (x, y) => {
        if (box(x, y, 80, 180, 320, 260) || box(x, y, 80, 260, 130, 292) || box(x, y, 220, 260, 320, 292)) return 25;
        if (!box(x, y, 130, 260, 220, 292)) return null;
        return y >= 286 ? 25 : y < 270 ? null : GROUND - (y - 269) * 10;
      },
      80,
      180,
      true,
    );
    expect(alpha(170, 265)).toBe(0);
    expect(alpha(170, 280)).toBe(0);
    expect(alpha(105, 280)).toBe(255);
  });

  it('eine weiße Zwischensohle mit Laufsohle darunter und ein weißes Logo bleiben', () => {
    const alpha = see(
      (x, y) => {
        if (box(x, y, 100, 268, 300, 288)) return 232 - (y - 268) * 1.5; // Sohle fast so hell wie der Grund, leicht schattiert
        if (box(x, y, 180, 200, 220, 222)) return GROUND;
        return box(x, y, 80, 150, 320, 296) ? 25 : null;
      },
      80,
      150,
      true,
    );
    expect(alpha(200, 278)).toBe(255);
    expect(alpha(200, 211)).toBe(255);
  });

  it('Schlaufe an der Ferse: innen leer, und das dünne Band bleibt ringsum stehen', () => {
    const alpha = see(
      (x, y) => (box(x, y, 100, 200, 300, 300) || ring(x, y, 125, 183, 13, 23, 3) ? 25 : null),
      100,
      160,
      true,
    );
    expect(alpha(125, 183)).toBe(0);
    for (const [x, y] of [[125, 161], [113, 183], [136, 183]]) expect(alpha(x, y)).toBeGreaterThan(200);
  });

  /** schwarzer Schuh 80..319 × 90..289, die Spitze geht rechts hoch; under: was zwischen Sohle und Boden liegt */
  const toe = (x: number) => (x < 220 ? 290 : 290 - Math.round((x - 220) * 0.2));
  const lifted =
    (under: (y: number) => number | null, side?: Paint): Paint =>
    (x, y) => {
      if (!box(x, y, 80, 90, 320, 294)) return null;
      return y < toe(x) ? (side?.(x, y) ?? 25) : under(y);
    };

  it('hochgezogene Spitze: der helle Keil zwischen dunkler Sohle und Bodenschatten kommt weg', () => {
    // der Schatten ist unten am dunkelsten und wird zur Sohle hin wieder hell
    const alpha = see(
      lifted((y) => 110 + (y < 290 ? (290 - y) * 7 : (y - 290) * 30)),
      80,
      90,
      true,
    );
    for (const x of [290, 300, 310]) {
      expect(alpha(x, toe(x) + 3)).toBe(0);
      expect(alpha(x, toe(x) - 8)).toBe(255); // die Sohle selbst bleibt
    }
  });

  it('glänzender Slipper mit flachem Absatz: der Keil davor wird nach oben langsam hell und kommt trotzdem weg', () => {
    const alpha = see(
      (x, y) => {
        if (!box(x, y, 80, 150, 320, 292)) return null;
        if (box(x, y, 150, 170, 210, 200)) return 200; // Glanzlicht auf dem Leder
        return box(x, y, 130, 262, 210, 292) ? (y > 289 ? 140 + (y - 290) * 40 : Math.min(230, 95 + (289 - y) * 9)) : 25;
      },
      80,
      150,
      true,
    );
    expect(alpha(170, 285)).toBe(0);
    expect(alpha(170, 268)).toBe(0);
    expect(alpha(105, 280)).toBe(255); // Absatz
    expect(alpha(180, 185)).toBe(255); // Glanzlicht
  });

  it('heller Fleck hinter dem dunklen Absatz kommt weg, die weiße Sohlenspitze am hellen Schuh bleibt', () => {
    // gleiches Stück links neben dem Schuh (60..79), einmal an dunklem, einmal an weißem Material
    const width = (heel: number) =>
      keyOutBackground(
        photo((x, y) => {
          if (box(x, y, 60, 264, 80, 284)) return 205 + ((x + y) % 2);
          if (!box(x, y, 80, 150, 320, 292)) return null;
          if (box(x, y, 100, 170, 220, 215)) return 205; // viel Glanz oder helles Leder
          return x < 110 && y >= 250 && y < 288 ? heel : 25;
        }),
        undefined,
        true,
      )!.width;
    expect(width(25)).toBeLessThan(245);
    expect(width(206)).toBeGreaterThan(258);
  });

  it('eine graue, beleuchtete Sohlenkante und eine weiße Zwischensohle über dunkler Laufsohle bleiben', () => {
    const grey = see(
      lifted((y) => (y < 291 ? 150 + (y % 2) : null)),
      80,
      90,
      true,
    );
    expect(grey(300, 282)).toBe(255);
    const white = see(
      lifted(
        () => null,
        (x, y) => (y >= toe(x) - 26 && y < toe(x) - 6 ? 222 : null),
      ),
      80,
      90,
      true,
    );
    for (const x of [100, 200, 290]) expect(white(x, toe(x) - 16)).toBe(255);
  });

  // Nachgebaut nach zwei Originalfotos in voller Größe (die Fotos selbst gehören dem Shop und liegen nicht im Projekt)
  type Rgb = [number, number, number];
  const seeColour = (paint: (x: number, y: number) => Rgb | null, left: number, top: number) => {
    const cut = keyOutBackground(image(400, 400, (x, y) => paint(x, y) ?? [GROUND, GROUND, GROUND]), undefined, true)!;
    return { cut, alpha: (x: number, y: number) => cut.data[((y - top + 1) * cut.width + (x - left + 1)) * 4 + 3] };
  };

  it('cremefarbener Pumps auf unruhigem Verlauf: kein heller Rand, die Fläche am Absatz ist leer, der Schuh ganz', () => {
    // wellige Helligkeit im Grund, rund um den Schuh etwas dunkler, unten schließt der Schatten die Fläche ab
    const ground = (x: number, y: number) => {
      const near = Math.max(0, 1 - Math.hypot(Math.max(60 - x, 0, x - 340), Math.max(120 - y, 0, y - 320)) / 40);
      return Math.round(232 + 8 * Math.sin((x + y) / 28) * (1 - near) - 10 * near);
    };
    const { cut, alpha } = seeColour(
      (x, y) => {
        const g = ground(x, y);
        if (box(x, y, 60, 318, 345, 324)) return [g - 45, g - 45, g - 45];
        if (box(x, y, 60, 300, 80, 320) || box(x, y, 200, 296, 340, 320)) return [30, 30, 30];
        return box(x, y, 60, 120, 82, 320) || box(x, y, 60, 120, 260, 200) || box(x, y, 200, 190, 340, 320) ? [222, 216, 202] : [g, g, g];
      },
      60,
      120,
    );
    expect([cut.width, cut.height]).toEqual([282, 201]);
    expect(alpha(140, 270)).toBe(0);
    for (const [x, y] of [[70, 250], [150, 160], [250, 225], [330, 225], [280, 308]]) expect(alpha(x, y)).toBe(255);
  });

  it('eine leicht getönte graue Sohle über einer dunklen Kante bleibt (sie ist kein Durchblick auf den Boden)', () => {
    const { alpha } = seeColour(
      (x, y) => {
        if (!box(x, y, 80, 180, 320, 292)) return null;
        if (!box(x, y, 130, 260, 220, 286)) return [25, 25, 25];
        const fade = Math.max(0, y - 272) * 7;
        return [186 - fade, 178 - fade, 172 - fade];
      },
      80,
      180,
    );
    expect(alpha(170, 268)).toBe(255);
    expect(alpha(170, 280)).toBe(255);
  });

  it('eine helle, leicht fliederfarbene Sohlenkante unter der hochgezogenen Spitze bleibt', () => {
    const { alpha } = seeColour(
      (x, y) => {
        if (!box(x, y, 80, 90, 320, 292)) return null;
        if (y < toe(x)) return [25, 25, 25];
        const v = 172 + ((x >> 2) % 3) * 9;
        return y >= 289 ? [125, 125, 125] : [v + 2, v - 6, v + 8];
      },
      80,
      90,
    );
    for (const x of [300, 310]) expect(alpha(x, 281)).toBe(255);
  });

  it('Kleidung: der kleine Aufhänger am Bund ist innen leer, das weiße Etikett darunter bleibt', () => {
    const alpha = see(
      (x, y) => {
        if (box(x, y, 185, 66, 215, 80)) return x % 4 < 2 ? GROUND : 215; // Etikett mit Schrift
        return box(x, y, 120, 60, 280, 390) || ring(x, y, 200, 54, 13, 11, 4) ? 25 : null;
      },
      120,
      43,
      false,
    );
    expect(alpha(200, 53)).toBe(0);
    expect(alpha(200, 45)).toBeGreaterThan(200);
    expect(alpha(200, 73)).toBe(255);
  });
});

describe('Davin 24.12.: weiße Reste, Taschen-Henkel, ausgefranste Kanten', () => {
  const alphaIn = (cut: { data: Uint8Array; width: number }, x: number, y: number) => cut.data[(y * cut.width + x) * 4 + 3];
  /** wie viele fast weiße Pixel sind im Bild noch zu sehen? */
  const white = (cut: { data: Uint8Array }) => {
    let n = 0;
    for (let i = 0; i < cut.data.length; i += 4) if (cut.data[i + 3] > 60 && Math.min(cut.data[i], cut.data[i + 1], cut.data[i + 2]) > 190) n++;
    return n;
  };

  it('lässt keinen Grund stehen, den ein heller Schatten-Ring vom Rand trennt (weiße Streifen neben Loafern)', () => {
    // schwarzer Schuh 70..129 × 60..139; ringsum ein weicher Ring (k ≈ 0.97) und dahinter wieder heller Grund
    const img = image(200, 200, (x, y) => {
      if (x >= 70 && x < 130 && y >= 60 && y < 140) return [25, 25, 28];
      const d = Math.hypot(x - 100, y - 100);
      const v = Math.round(240 - Math.max(0, 7 - Math.abs(d - 78)));
      return [v, v, v];
    });
    const cut = keyOutBackground(img, undefined, true)!;
    expect(white(cut)).toBe(0);
    expect(cut.width).toBeLessThanOrEqual(62);
    expect(cut.height).toBeLessThanOrEqual(82);
  });

  it('lässt eine breite weiße Sohle ganz, auch wenn sie glatt und fast so hell wie der Grund ist', () => {
    const img = image(200, 160, (x, y) => {
      if (x >= 40 && x < 160 && y >= 40 && y < 100) return [40, 60, 120];
      if (x >= 40 && x < 160 && y >= 100 && y < 118) return [226, 223, 214]; // weiße Sohle, leicht warm
      if (x >= 40 && x < 160 && y >= 118 && y < 121) return [70, 60, 50];
      return [240, 240, 240];
    });
    const cut = keyOutBackground(img, undefined, true)!;
    expect(white(cut)).toBeGreaterThan(110 * 15);
  });

  it('macht auch zwei Henkel hintereinander leer', () => {
    // Tasche unten, zwei Bögen (Henkel) darüber: zwei umschlossene Flächen, die zweite erst hinter der ersten
    const img = image(200, 200, (x, y) => {
      if (x >= 40 && x < 160 && y >= 110 && y < 180) return [90, 50, 30];
      const frame = (l: number, r: number, t: number) => x >= l && x < r && y >= t && y < 110 && (x < l + 8 || x >= r - 8 || y < t + 8);
      if (frame(60, 140, 30) || frame(75, 125, 55)) return [90, 50, 30];
      return [240, 240, 240];
    });
    expect(white(keyOutBackground(img)!)).toBe(0);
  });

  it('lässt weiße Streifen am Rand eines Pullovers ganz', () => {
    const img = image(160, 160, (x, y) => {
      if (x < 40 || x >= 120 || y < 30 || y >= 130) return [240, 240, 240];
      return Math.floor((y - 30) / 20) % 2 ? [236, 230, 214] : [30, 40, 70];
    });
    const cut = keyOutBackground(img)!;
    expect(white(cut)).toBeGreaterThan(76 * 20 * 2 * 0.9);
  });

  it('zieht Zacken glatt: die Kante läuft weich aus', () => {
    // schräge Kante mit Zacken (jede zweite Zeile 2 px weiter)
    const img = image(120, 120, (x, y) => (x >= 30 + (y % 2) * 2 && x < 90 && y >= 20 && y < 100 ? [60, 70, 50] : [240, 240, 240]));
    const cut = keyOutBackground(img)!;
    const y = Math.floor(cut.height / 2);
    const first = (row: number) => {
      let x = 0;
      while (alphaIn(cut, x, row) < 128) x++;
      return x;
    };
    expect(Math.abs(first(y) - first(y + 1))).toBeLessThanOrEqual(1);
    const steps = new Set<number>();
    for (let x = 0; x < 10; x++) steps.add(alphaIn(cut, x, y));
    expect(steps.size).toBeGreaterThanOrEqual(3);
  });
});

describe('Davin 24.12. abends: weißes T-Shirt auf hellem Grund zerfranst, heller Keil zwischen den Hosenbeinen', () => {
  const [W, H] = [480, 480];
  /** Rauschen wie bei JPEG, bei jedem Lauf gleich */
  const noise = (x: number, y: number) => ((x * 7919 + y * 104729 + ((x * y) % 13) * 31) % 5) - 2;
  /** Umriss eines T-Shirts: Bauch und zwei schräge Ärmel */
  const shirt = (x: number, y: number) => {
    const dx = Math.abs(x - 240);
    return y >= 80 && y < 420 && (dx < 100 || (dx < 170 && y >= 80 + (dx - 100) * 0.4 && y < 220 - (dx - 100) * 0.4));
  };
  const edge = (x: number, y: number) => shirt(x, y) && ![-3, 3].every((d) => shirt(x + d, y) && shirt(x, y + d));
  /** Anteil vom T-Shirt, der sichtbar ist, und wie viel daneben noch sichtbar ist (im Verhältnis zum T-Shirt) */
  const shares = (cut: { data: Uint8Array; width: number; height: number }) => {
    let item = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (shirt(x, y)) item++;
    let seen = 0;
    for (let i = 3; i < cut.data.length; i += 4) if (cut.data[i] >= 128) seen++;
    return { seen: seen / item, width: cut.width, height: cut.height };
  };

  it('weißer Stoff fast wie der Grund: das T-Shirt bleibt ganz', () => {
    // der Stoff ist so hell wie der Grund, die dunklere Naht am Rand hat Lücken: dort lief der Grund ins T-Shirt
    const img = image(W, H, (x, y) => {
      const n = noise(x, y);
      if (!shirt(x, y)) return [240 + n, 239 + n, 238 + n];
      if (edge(x, y) && y % 170 >= 80) return [222 + n, 222 + n, 224 + n];
      const v = 242 + Math.round(4 * Math.sin(x / 23 + y / 41)) + n;
      return [v, v, v + 1];
    });
    const cut = keyOutBackground(img)!;
    const { seen, width, height } = shares(cut);
    // mehr als ein Drittel vom Umriss ist nicht zu sehen: ganz, aber zur Sicherheit wird das Teil lieber getauscht
    expect(cut.cropped).toBe(true);
    expect(seen).toBeGreaterThan(0.93);
    expect(seen).toBeLessThan(1.02);
    expect(Math.abs(width - 340)).toBeLessThanOrEqual(10);
    expect(Math.abs(height - 340)).toBeLessThanOrEqual(10);
  });

  it('Nahaufnahme ohne erkennbaren Rand: gilt als nicht sauber freigestellt, damit das Teil getauscht wird', () => {
    const img = image(W, H, (x, y) => {
      const n = noise(x, y);
      const v = shirt(x, y) ? 244 + Math.round(9 * Math.sin(x / 17 + y / 29)) : 240;
      return [v + n, v + n, v + n];
    });
    const cut = keyOutBackground(img);
    expect(!cut || cut.cropped).toBe(true);
  });

  it('weißes Hemd mit einer Falte: der Stoff neben der Falte bleibt dran (Davin 24.12.: rechte Hälfte fehlte)', () => {
    // rechts unten liegt der Stoff im Halbschatten und läuft weich in den Grund aus; die Falte ist die stärkere Kante
    const img = image(W, H, (x, y) => {
      const n = noise(x, y);
      if (!shirt(x, y)) return [240 + n, 239 + n, 238 + n];
      if (edge(x, y) && (x < 240 || y < 230)) return [218 + n, 218 + n, 220 + n];
      const v = (y > 228 && x > 270 ? 234 + Math.max(0, x - 334) : 243) + n;
      return [v, v, v + 1];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.cropped).toBeFalsy();
    expect(shares(cut).seen).toBeGreaterThan(0.93);
    expect(shares(cut).seen).toBeLessThan(1.02);
  });

  it('ein Ärmel so hell wie der Grund: er bleibt dran, obwohl der Umriss ohne ihn sauber aussieht', () => {
    const img = image(W, H, (x, y) => {
      const n = noise(x, y);
      if (!shirt(x, y)) return [240 + n, 239 + n, 238 + n];
      // die Kante am linken Ärmel ist nur ein Hauch dunkler, die Naht zum Bauch ist kräftig
      if (x <= 140) return edge(x, y) ? [231 + n, 230 + n, 229 + n] : [243 + n, 242 + n, 238 + n];
      return [232 + n, 224 + n, 208 + n];
    });
    const cut = keyOutBackground(img)!;
    expect(cut.cropped).toBeFalsy();
    expect(shares(cut).seen).toBeGreaterThan(0.95);
    expect(shares(cut).seen).toBeLessThan(1.03);
  });

  describe('Risse in hellen Teilen', () => {
    /** Maske vom T-Shirt (0 = Stoff), dazu ein Riss oder eine Lücke */
    const mask = (gap: (x: number, y: number) => boolean) =>
      Uint8Array.from({ length: W * H }, (_, i) => (shirt(i % W, Math.floor(i / W)) && !gap(i % W, Math.floor(i / W)) ? 0 : 1));
    const fabric = (isBg: Uint8Array) => isBg.reduce((sum, v) => sum + 1 - v, 0);
    const whole = fabric(mask(() => false));
    /** Abstand der Farbe zum Grund: weißer Stoff, kaum anders als der Grund */
    const white = new Float64Array(W * H).fill(6);

    it.each([320, 321])('ein Riss an der Schulter wird ganz geschlossen (bei x = %i)', (at) => {
      const torn = mask((x, y) => y < 130 && Math.abs(x - at) < 3);
      expect(fabric(torn)).toBeLessThan(whole - 200);
      expect(closeCracks(torn, white, W, H)).toBe(false);
      expect(fabric(torn)).toBeGreaterThan(whole - 20);
    });

    it('fehlt mehr, gilt das Teil als nicht sauber', () => {
      expect(closeCracks(mask((x, y) => y < 220 && Math.abs(x - 330) < 8), white, W, H)).toBe(true);
    });

    it('der Halsausschnitt, die Lücken an den Ärmeln und ein Schlitz unten bleiben offen', () => {
      const open = mask((x, y) => (y < 100 && Math.abs(x - 240) < 10) || (y > 130 && Math.abs(Math.abs(x - 240) - 105) < 5) || (y > 340 && Math.abs(x - 300) < 6));
      const before = open.slice();
      expect(closeCracks(open, white, W, H)).toBe(false);
      expect(open).toEqual(before);
    });

    it('hebt sich der Stoff vom Grund ab, ist es eine echte Lücke, wie im Schritt einer Hose', () => {
      const open = mask((x, y) => y < 130 && Math.abs(x - 320) < 3);
      const before = open.slice();
      expect(closeCracks(open, new Float64Array(W * H).fill(90), W, H)).toBe(false);
      expect(open).toEqual(before);
    });
  });

  it('helles Teil: ein Rest vom Grund, der nur noch an einem dünnen Faden hängt, kommt weg', () => {
    const rest = (x: number, y: number) => (x >= 428 && x < 446 && y >= 330 && y < 348) || (y >= 337 && y < 340 && x >= 340 && x < 428);
    const cut = keyOutBackground(
      image(W, H, (x, y) => {
        const n = noise(x, y);
        return shirt(x, y) || rest(x, y) ? [214 + n, 206 + n, 190 + n] : [244 + n, 243 + n, 242 + n];
      }),
    )!;
    // das T-Shirt selbst ist 340 breit
    expect(cut.width).toBeLessThan(345);
  });

  it('weiße Streifen links und rechts am Foto: der Schatten auf dem cremefarbenen Grund kommt trotzdem weg', () => {
    const leg = (x: number, y: number) => y >= 60 && y < 420 && Math.abs(x - 240) < 70 && Math.abs(x - 240) >= (y - 160) * 0.12;
    const paint = (strip: number) => (x: number, y: number): [number, number, number] => {
      if (x < strip || x >= W - strip) return [255, 255, 255];
      if (leg(x, y)) return [38, 40, 56];
      // Schatten rechts neben der Hose und zwischen den Beinen, weich auslaufend
      let d = 40;
      for (let k = 1; k < d; k++) if (leg(x - k, y - (k >> 2))) d = k;
      const k = 1 - 0.3 * (1 - d / 40);
      const n = noise(x, y);
      return [Math.round(226 * k) + n, Math.round(212 * k) + n, Math.round(194 * k) + n];
    };
    const plain = keyOutBackground(image(W, H, paint(0)))!;
    const strips = keyOutBackground(image(W, H, paint(30)))!;
    expect(plain.width).toBeLessThan(150);
    expect([strips.width, strips.height]).toEqual([plain.width, plain.height]);
    expect(Math.abs(opaque(strips) - opaque(plain))).toBeLessThan(100);
  });

  it('dunkle Hose: der Schatten zwischen den Beinen kommt ganz weg, weiße Streifen an der Seite bleiben', () => {
    // wie bei H&M: vom Grund aus erst weich dunkler, dann ein gleichmäßig grauer Streifen direkt neben dem rechten Bein
    const ramp = [138, 156, 170, 182, 191, 198, 204, 210, 215, 219, 223, 227, 230, 233, 236, 238, 240, 242, 243, 244, 245];
    const paint = (stripe: boolean) => (x: number, y: number): [number, number, number] => {
      const gap = (y - 160) * 0.15;
      const off = Math.abs(x - 240);
      if (y < 60 || y >= 420 || off >= 90) return [246, 246, 246];
      if (off > gap) return stripe && off >= 70 && off < 78 ? [236, 236, 236] : [40, 38, 40];
      const d = Math.ceil(240 + gap - x) - 1;
      const core = Math.max(0, y < 300 ? 12 : 12 - (y - 300) / 4);
      const v = Math.min(246, (d < core ? 118 : ramp[Math.min(20, Math.floor(d - core))]) + Math.max(0, y - 330));
      return [v, v - 1, v - 2];
    };
    const light = (cut: { data: Uint8Array }) => {
      let n = 0;
      for (let i = 0; i < cut.data.length; i += 4) if (cut.data[i + 3] > 60 && cut.data[i] > 80) n++;
      return n;
    };
    expect(light(keyOutBackground(image(W, H, paint(false)))!)).toBeLessThan(20);
    expect(light(keyOutBackground(image(W, H, paint(true)))!)).toBeGreaterThan(2 * 6 * 340);
  });

  it('border findet genau die Pixel, die an ein anderes Pixel grenzen', () => {
    for (let t = 0; t < 300; t++) {
      const [w, h] = [1 + (t % 9), 1 + ((t * 5) % 8)];
      const mask = Uint8Array.from({ length: w * h }, (_, i) => (((i + 3) * (t + 7) * 2654435761) >>> 0) % 7 < 1 + (t % 6) ? 1 : 0);
      for (const value of [0, 1]) {
        const next = (i: number) => [i % w ? i - 1 : i, i % w < w - 1 ? i + 1 : i, i >= w ? i - w : i, i + w < w * h ? i + w : i];
        const expected = [...mask.keys()].filter((i) => mask[i] === value && next(i).some((j) => mask[j] !== value));
        const into = new Int32Array(w * h);
        const size = border(mask, value, w, h, into);
        expect([...into.subarray(0, size)]).toEqual(expected);
      }
    }
  });
});
