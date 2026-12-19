import { bodyLayout } from '@/components/bodyLayout';
import { CATALOG } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import type { GarmentType, Product, Slot } from '@/services/types';

const pick = (slot: Slot, type?: string): Product => CATALOG.find((p) => p.slot === slot && (!type || p.type === type))!;
const board = { width: 360, height: 468 };

/** sichtbarer Teil eines Stücks (Oberteil unter offener Jacke wird seitlich abgeschnitten) */
const visible = <T extends { x: number; w: number; clip: number }>(p: T): T =>
  p.clip > 0 && p.clip < p.w ? { ...p, x: p.x + (p.w - p.clip) / 2, w: p.clip } : p;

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
      const placed = bodyLayout(items, board, aspects, photos);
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
