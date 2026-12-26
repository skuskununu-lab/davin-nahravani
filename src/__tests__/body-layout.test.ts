import { bodyLayout } from '@/components/bodyLayout';
import { CATALOG } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import type { GarmentType, Product, Slot } from '@/services/types';
import { shapeOf, type CutoutShape } from '@/utils/cutoutShape';

const pick = (slot: Slot, type?: string): Product => CATALOG.find((p) => p.slot === slot && (!type || p.type === type))!;
const board = { width: 360, height: 468 };

/** sichtbarer Teil eines Stücks (Oberteil unter offener Jacke wird seitlich und am Jackensaum abgeschnitten) */
const visible = <T extends { x: number; w: number; h: number; clip: number; low: number }>(p: T): T => ({
  ...p,
  ...(p.clip > 0 && p.clip < p.w ? { x: p.x + (p.w - p.clip) / 2, w: p.clip } : {}),
  h: p.low || p.h,
});

describe('Outfit-Übersicht (unsichtbarer Körper)', () => {
  const items = [
    pick('head'),
    pick('outer', 'jacket'),
    pick('top', 'tshirt'),
    pick('bottom', 'jeans'),
    pick('shoes'),
    pick('accessory', 'bag'),
  ];
  const placed = bodyLayout(items, board);
  const by = (slot: Slot) => placed.find((p) => p.product.slot === slot)!;

  it('alles liegt auf der Fläche', () => {
    placed.forEach((p) => {
      expect(p.x - p.open).toBeGreaterThanOrEqual(-0.5);
      expect(p.y).toBeGreaterThanOrEqual(-0.5);
      expect(p.x + p.w + p.open).toBeLessThanOrEqual(board.width + 0.5);
      expect(p.y + p.h).toBeLessThanOrEqual(board.height + 0.5);
    });
  });

  it('von Kopf bis Fuß: Mütze, Oberteil, Hose, Schuhe – Schuhe überlappen die Hose nicht', () => {
    expect(by('head').y + by('head').h).toBeLessThanOrEqual(by('top').y);
    expect(by('bottom').y).toBeGreaterThan(by('top').y);
    expect(by('shoes').y).toBeGreaterThanOrEqual(by('bottom').y + by('bottom').h);
  });

  it('Hose ist ganz zu sehen: nichts liegt auf dem Hosenbund (Davin, 16.12. 22:31)', () => {
    expect(by('bottom').y).toBeGreaterThanOrEqual(by('top').y + by('top').h);
    expect(by('bottom').y).toBeGreaterThanOrEqual(by('outer').y + by('outer').h);
  });

  it('Tasche liegt neben dem Körper, nicht darauf', () => {
    expect(by('accessory').x).toBeGreaterThanOrEqual(by('bottom').x + by('bottom').w);
  });

  it('gleicher Maßstab: Jeans sind höher als das T-Shirt, Schuhe kleiner', () => {
    expect(by('bottom').h).toBeGreaterThan(by('top').h);
    expect(by('shoes').h).toBeLessThan(by('top').h / 2);
  });

  it('freigestellte Jacke liegt offen über dem Oberteil: in der Mitte geteilt, das Oberteil schaut heraus (Davin 22:47)', () => {
    const o = by('outer');
    const t = by('top');
    expect(o.open).toBeGreaterThan(0);
    expect(o.z).toBeGreaterThan(t.z);
    // Mitte der Jacke = Mitte des Oberteils
    expect(Math.abs(o.x + o.w / 2 - (t.x + t.w / 2))).toBeLessThan(1);
    // Jacke und Oberteil enden unten fast gleich (Davin 22:52)
    expect(Math.abs(o.y + o.h - (t.y + t.h))).toBeLessThan(t.h * 0.1);
  });

  it('Jacke nur als normales Foto: ganz, über dem Oberteil, nach links versetzt', () => {
    const outer = items.find((p) => p.slot === 'outer')!;
    const placedPhoto = bodyLayout(items, board, {}, new Set([outer.id]));
    const o = placedPhoto.find((p) => p.product.slot === 'outer')!;
    const t = placedPhoto.find((p) => p.product.slot === 'top')!;
    expect(o.open).toBe(0);
    expect(t.x + t.w - (o.x + o.w)).toBeGreaterThan(t.w * 0.3);
  });

  it('kurze Jacke über langem Polo / lange Jacke über kurzem Pulli: das kürzere Teil wächst mit (Davin 22:52)', () => {
    const outer = items.find((p) => p.slot === 'outer')!;
    const top = items.find((p) => p.slot === 'top')!;
    [
      { [outer.id]: 0.6, [top.id]: 1.3 },
      // (lange Jacke über sehr breitem, kurzem Oberteil: dort gewinnt „nie breiter als die Jacke“, siehe unten)
      { [outer.id]: 1.3, [top.id]: 1.0 },
    ].forEach((aspects) => {
      const placed2 = bodyLayout(items, board, aspects);
      const o = placed2.find((p) => p.product.slot === 'outer')!;
      const t = placed2.find((p) => p.product.slot === 'top')!;
      const diff = Math.abs(o.y + o.h - (t.y + t.h));
      expect(diff).toBeLessThan(Math.max(o.h, t.h) * 0.25);
    });
  });

  it('Oberteil ragt nie seitlich unter der offenen Jacke heraus (Davin 17.12.: Bluse/Shirt unter langem Mantel)', () => {
    const outer = items.find((p) => p.slot === 'outer')!;
    const top = items.find((p) => p.slot === 'top')!;
    [
      { [outer.id]: 1.7, [top.id]: 0.62 }, // langer Mantel + weites, kurzes Oversize-Shirt
      { [outer.id]: 1.4, [top.id]: 0.8 }, // Trench + Bluse mit Puffärmeln
      { [outer.id]: 1.0, [top.id]: 1.0 },
    ].forEach((aspects) => {
      const placed2 = bodyLayout(items, board, aspects);
      const o = placed2.find((p) => p.product.slot === 'outer')!;
      const t = visible(placed2.find((p) => p.product.slot === 'top')!);
      expect(t.x).toBeGreaterThanOrEqual(o.x - 0.5);
      expect(t.x + t.w).toBeLessThanOrEqual(o.x + o.w + 0.5);
    });
  });

  it('Oberteil unter offener Jacke reicht bei jedem Outfit bis knapp über den Saum und ist nie breiter (Davin 17.12. 11:30)', () => {
    const outerKinds = Object.keys(GARMENTS).filter((k) => GARMENTS[k as GarmentType].slot === 'outer');
    const topKinds = Object.keys(GARMENTS).filter((k) => GARMENTS[k as GarmentType].slot === 'top');
    const problems: string[] = [];
    outerKinds.forEach((ok) =>
      topKinds.forEach((tk) => {
        for (let a = 0.6; a <= 2.0; a += 0.1)
          for (let b = 0.5; b <= 1.6; b += 0.1) {
            const outer = { ...pick('outer'), id: 'o', type: ok as GarmentType };
            const top = { ...pick('top'), id: 't', type: tk as GarmentType };
            const placed2 = bodyLayout([top, outer], board, { o: a, t: b });
            const o = placed2.find((p) => p.product.slot === 'outer')!;
            const t = visible(placed2.find((p) => p.product.slot === 'top')!);
            const tag = `${ok}/${tk} ${a.toFixed(1)}/${b.toFixed(1)}`;
            if (t.x < o.x - 0.5 || t.x + t.w > o.x + o.w + 0.5) problems.push(`breiter: ${tag}`);
            // Oberteil endet über dem Jackensaum und nicht viel höher (kein „Crop-Top“ mehr)
            const gap = o.y + o.h - (t.y + t.h);
            if (gap < 0) problems.push(`hängt unten raus: ${tag}`);
            if (gap > o.h * 0.12) problems.push(`zu kurz (${Math.round((gap / o.h) * 100)} %): ${tag}`);
          }
      }),
    );
    expect(problems).toEqual([]);
  });

  it('Schuhe sind immer etwa gleich groß, auch bei quadratischem Foto (Davin 22:47)', () => {
    const shoes = items.find((p) => p.slot === 'shoes')!;
    const wide = bodyLayout(items, board, { [shoes.id]: 0.45 }).find((p) => p.product.slot === 'shoes')!;
    const square = bodyLayout(items, board, { [shoes.id]: 1 }).find((p) => p.product.slot === 'shoes')!;
    const jeansWide = bodyLayout(items, board, { [shoes.id]: 0.45 }).find((p) => p.product.slot === 'bottom')!;
    // relativ zur Hose (gleicher Maßstab): das quadratische Paar ist nicht viel schmaler als das breite
    const rel = (x: { w: number }, j: { w: number }) => x.w / j.w;
    const jeansSquare = bodyLayout(items, board, { [shoes.id]: 1 }).find((p) => p.product.slot === 'bottom')!;
    expect(rel(square, jeansSquare)).toBeGreaterThan(0.6 * rel(wide, jeansWide));
  });
});

describe('nichts überlappt (Davin 23:45: alle Teile ganz zu sehen)', () => {
  it('4000 zufällige Outfits: nur die Jacke liegt (gewollt) auf dem Oberteil, sonst berührt sich nichts', () => {
    const kinds = (slot: Slot) => Object.keys(GARMENTS).filter((t) => GARMENTS[t as GarmentType].slot === slot);
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const problems: string[] = [];
    for (let k = 0; k < 4000; k++) {
      const items: Product[] = [];
      const aspects: Record<string, number> = {};
      const photos = new Set<string>();
      (['head', 'top', 'outer', 'bottom', 'shoes', 'accessory', 'accessory'] as Slot[]).forEach((slot, i) => {
        if (rnd() >= (slot === 'accessory' ? 0.35 : 0.75)) return;
        const list = kinds(slot);
        const p = { ...pick(slot), id: `${slot}${i}`, type: list[Math.floor(rnd() * list.length)] as GarmentType };
        items.push(p);
        aspects[p.id] = 0.4 + rnd() * 2;
        if (rnd() < 0.2) photos.add(p.id);
      });
      // Umriss von Jacke und Oberteil bei der Hälfte schon bekannt (mal Kapuze, mal Ärmel länger als der Saum)
      const shapes: Record<string, CutoutShape> = {};
      items.forEach((p) => {
        if ((p.slot === 'outer' || p.slot === 'top') && k % 2)
          shapes[p.id] = { mid: 0.35 + rnd() * 0.3, neck: rnd() * 0.35, collar: 0.05 + rnd() * 0.2, side: rnd() * 0.4, hem: 0.7 + rnd() * 0.3 };
      });
      const placed = bodyLayout(items, board, aspects, photos, shapes);
      placed.map(visible).forEach((a, i, all) =>
        all.slice(i + 1).forEach((b) => {
          const pair = [a.product.slot, b.product.slot].sort().join('+');
          if (pair === 'outer+top') return;
          const ox = Math.min(a.x + a.w + a.open, b.x + b.w + b.open) - Math.max(a.x - a.open, b.x - b.open);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (ox > 1 && oy > 1) problems.push(`${pair}: ${items.map((p) => p.type).join(',')}`);
        }),
      );
    }
    expect(problems).toEqual([]);
  });
});

describe('Umriss der Jacke (Davin 24.12.: Kapuze durchgeschnitten, Pulli steht eckig dahinter heraus)', () => {
  const outer = pick('outer', 'jacket');
  const top = pick('top', 'tshirt');
  const place = (shape: CutoutShape) => {
    const placed = bodyLayout([outer, top, pick('bottom', 'jeans')], board, { [outer.id]: 1.2, [top.id]: 1 }, new Set(), { [outer.id]: shape });
    return { o: placed.find((p) => p.product.slot === 'outer')!, t: visible(placed.find((p) => p.product.slot === 'top')!) };
  };
  const plain: CutoutShape = { mid: 0.5, neck: 0.05, collar: 0.12, side: 0.3, hem: 1 };

  it('Kapuze: das Oberteil beginnt erst am Hals und endet trotzdem am Saum', () => {
    const { o, t } = place({ ...plain, neck: 0.25 });
    expect(t.y).toBeGreaterThan(o.y + o.h * 0.18);
    expect(t.y).toBeLessThan(o.y + o.h * 0.25);
    expect(Math.abs(o.y + o.h - (t.y + t.h))).toBeLessThan(o.h * 0.1);
    // ohne Kapuze liegt es wie bisher auf Höhe der Schultern
    expect(place(plain).t.y).toBeLessThan(o.y + o.h * 0.05);
  });

  it('Ärmel hängen tiefer als der Saum: das Oberteil schaut unten nicht heraus', () => {
    const { o, t } = place({ ...plain, hem: 0.8 });
    expect(t.y + t.h).toBeLessThanOrEqual(o.y + o.h * 0.8 + 0.5);
  });

  it('Ärmel des Oberteils hängen tiefer als sein Saum: der Saum endet trotzdem knapp über dem Jackensaum (Davin 24.12.)', () => {
    [0.85, 0.92, 1].forEach((hem) => {
      const shapes = { [outer.id]: plain, [top.id]: { ...plain, hem } };
      const placed = bodyLayout([outer, top, pick('bottom', 'jeans')], board, { [outer.id]: 1.2, [top.id]: 1 }, new Set(), shapes);
      const o = placed.find((p) => p.product.slot === 'outer')!;
      const t = placed.find((p) => p.product.slot === 'top')!;
      const gap = o.y + o.h - (t.y + t.h * hem);
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(o.h * 0.05);
      // die längeren Ärmel schauen nicht unter der Jacke heraus
      expect(visible(t).y + visible(t).h).toBeLessThanOrEqual(o.y + o.h + 0.5);
    });
  });

  it('schmaler Kragen: das Oberteil ist nie breiter zu sehen, als die Jacke es verdeckt', () => {
    const { o, t } = place({ ...plain, side: 0.1 });
    expect(t.w).toBeLessThanOrEqual(2 * (o.open + 0.1 * o.w));
  });

  it('schief fotografierte Jacke: geteilt wird neben ihrer Mitte, der Spalt liegt mitten auf dem Oberteil', () => {
    const { o, t } = place({ ...plain, mid: 0.46 });
    expect(o.cut).toBeCloseTo(0.44 * o.w);
    expect(o.x + o.cut).toBeCloseTo(t.x + t.w / 2);
  });

  it('misst Kragen, Mitte und Saum am freigestellten Bild', () => {
    const width = 100;
    const height = 100;
    const data = new Uint8Array(width * height * 4);
    const fill = (x0: number, x1: number, y0: number, y1: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * width + x) * 4 + 3] = 255;
    };
    fill(38, 58, 0, 20); // Kapuze, etwas links der Mitte
    fill(15, 85, 20, 80); // Körper
    fill(0, 15, 20, 100); // Ärmel hängen tiefer
    fill(85, 100, 20, 100);
    const shape = shapeOf({ data, width, height })!;
    expect(shape.mid).toBeCloseTo(0.48, 1);
    expect(shape.neck).toBeCloseTo(0.2, 1);
    expect(shape.collar).toBeCloseTo(0.1, 1);
    expect(shape.side).toBeCloseTo(0.1, 1);
    expect(shape.hem).toBeCloseTo(0.8);
    // Teil ohne erkennbaren Kragen (gleichmäßig breit): lieber gar kein Umriss
    expect(shapeOf({ data: new Uint8Array(width * height * 4).fill(255), width, height })).toBeNull();
  });
});
