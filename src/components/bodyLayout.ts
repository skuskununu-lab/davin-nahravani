/**
 * "Unsichtbarer Körper" für die Outfit-Übersicht (wie bei Kleiderschrank-Apps):
 * Jedes Teil bekommt seine echte Größe in Zentimetern und einen festen Platz am Körper.
 *   Mütze oben · Oberteil an den Schultern · Jacke offen darüber (in der Mitte geteilt, das Oberteil schaut
 *   heraus; Davin 16.12. 22:47) · Hose ganz zu sehen darunter · Schuhe unter den Hosenbeinen
 *   · Tasche/Schal seitlich daneben.
 * Am Ende wird alles zusammen in die Fläche eingepasst – so ist keine Hose riesig
 * und kein Pullover winzig, und nichts liegt wild übereinander.
 */
import type { GarmentType, Product, Slot } from '@/services/types';
import type { CutoutShape } from '@/utils/cutoutShape';

/**
 * Größte Höhe × Breite in cm, in die das Teil passt (flach ausgelegt).
 * Kleine Teile (Schuhe, Mützen, Taschen) etwas größer als echt, damit man sie gut erkennt.
 */
const SIZE_CM: Record<GarmentType, [number, number]> = {
  cap: [20, 32],
  beanie: [26, 28],
  bucket: [22, 38],
  tshirt: [72, 78],
  shirt: [78, 84],
  sweater: [68, 88],
  hoodie: [70, 88],
  jacket: [70, 92],
  blazer: [76, 92],
  coat: [104, 98],
  trousers: [104, 52],
  jeans: [104, 52],
  shorts: [50, 58],
  skirt: [62, 56],
  sneakers: [22, 46],
  boots: [32, 44],
  loafers: [20, 46],
  heels: [24, 42],
  bag: [38, 42],
  scarf: [60, 30],
  watch: [26, 18],
  belt: [22, 34],
  sunglasses: [14, 28],
  jewelry: [26, 22],
};

const GAP_CM = 4;
/** Wie viel vom Oberteil neben der Jacke herausschaut (Anteil seiner Breite) */
const TOP_PEEK = 0.4;
/** offene Jacke endet so viele cm unter dem Oberteil (sonst hängt das Oberteil unten heraus, V2) */
const HEM_CM = 2;
/** so viel größer darf ein Teil höchstens werden, damit Jacke und Oberteil gleich lang wirken */
const MATCH_MAX = 1.5;
/** Oberteil unter offener Jacke: sichtbar ist der offene Spalt plus so viel (Anteil der Jackenbreite) unter den Hälften */
const TOP_WINDOW = 0.5;
/** ab dieser Höhe (Anteil der Jacke) ist es Kapuze oder Stehkragen: das Oberteil beginnt dann erst am Hals, nicht oben daneben */
const HOOD = 0.1;
/** …so viel überlappt der Halsansatz */
const NECK_LAP = 0.04;
/** knapp neben der Mitte geteilt: Knopfleiste und Reißverschluss bleiben ganz auf einer Hälfte */
const PLACKET = 0.02;

export interface PlacedPiece {
  product: Product;
  /** Position und Größe in Pixeln auf der Fläche */
  x: number;
  y: number;
  w: number;
  h: number;
  /** offene Jacke: Hälften so weit (px) nach außen schieben, dass das Oberteil sichtbar ist */
  open: number;
  /** Oberteil unter offener Jacke: nur so breit (px, mittig) zeigen, der Rest liegt unter der Jacke; 0 = ganz */
  clip: number;
  /** Oberteil unter offener Jacke: nur bis hier (px ab Oberkante) zeigen, längere Ärmel enden am Jackensaum; 0 = ganz */
  low: number;
  /** offene Jacke: hier (px vom linken Bildrand) wird sie geteilt */
  cut: number;
  /** offene Jacke: Rückseite von Kragen oder Kapuze, die im Spalt hinter dem Oberteil weitergeht (px); 0 = keine */
  neckHalf: number;
  neckH: number;
  /** Zeichen-Reihenfolge: kleiner = weiter unten */
  z: number;
}

const Z: Record<Slot, number> = { bottom: 0, shoes: 1, top: 2, outer: 3, accessory: 4, head: 5 };

/**
 * @param aspects Seitenverhältnis (Höhe / Breite) der freigestellten Bilder, sobald bekannt
 * @param shapes Umriss von freigestellter Jacke und Oberteil, sobald bekannt (cutoutShape.ts)
 */
export function bodyLayout(
  items: Product[],
  board: { width: number; height: number; padding?: number },
  aspects: Record<string, number> = {},
  photos: Set<string> = new Set(),
  shapes: Record<string, CutoutShape | undefined> = {},
): PlacedPiece[] {
  // 1) echte Größe in cm (Bild passt in den Kasten des Teils)
  const size = (p: Product) => {
    const [maxH, maxW] = SIZE_CM[p.type] ?? [60, 60];
    const aspect = aspects[p.id] ?? maxH / maxW;
    // Schuhe immer etwa gleich groß (Davin 22:47: „manchmal viel zu klein“): ein Paar ist immer gleich breit,
    // nur sehr hohe Fotos werden etwas schmaler, damit der Schuh nicht riesig wird
    if (p.slot === 'shoes') {
      const w = Math.min(maxW, (maxH * 1.6) / aspect);
      return { w, h: w * aspect };
    }
    const w = Math.min(maxW, maxH / aspect);
    return { w, h: w * aspect };
  };
  const one = (slot: Slot) => items.find((p) => p.slot === slot);
  const head = one('head');
  const top = one('top');
  const outer = one('outer');
  const bottom = one('bottom');
  const shoes = one('shoes');
  const extras = items.filter((p) => p.slot === 'accessory');

  // 2) Plätze am Körper (cm, x = Mitte des Teils, y = Oberkante)
  type Spot = { p: Product; cx: number; y: number; w: number; h: number; open: number; clip?: number; low?: number; shape?: CutoutShape; cut?: number };
  const spots: Spot[] = [];
  let y = 0;
  if (head) {
    const s = size(head);
    spots.push({ p: head, cx: 0, y, ...s, open: 0 });
    y += s.h + GAP_CM;
  }
  const shoulder = y;
  let torsoEnd = shoulder;
  let torsoHalf = 0;
  if (top) {
    const s = size(top);
    spots.push({ p: top, cx: 0, y: shoulder, ...s, open: 0 });
    torsoEnd = shoulder + s.h;
    torsoHalf = s.w / 2;
  }
  if (outer && top && !photos.has(outer.id)) {
    // Offene Jacke über dem Oberteil (Davin 16.12. 22:47): in der Mitte geteilt, die Hälften gehen so weit auf,
    // dass ein Streifen des Oberteils sichtbar ist
    const s = size(outer);
    const t = spots[spots.length - 1];
    // Längen passend (Davin 22:52): das Oberteil endet knapp über dem Saum der Jacke – bei jedem Outfit.
    // Das kürzere Teil wird gleichmäßig größer (nicht verzerrt), höchstens um MATCH_MAX; reicht das nicht,
    // wird das längere Teil etwas kleiner (ebenfalls höchstens um MATCH_MAX).
    const shape = shapes[outer.id];
    // Kapuze oder Stehkragen: das Oberteil liegt darunter (Davin 24.12.: Pulli stand eckig hinter der Kapuze heraus)
    const drop = shape && shape.neck > HOOD ? shape.neck - NECK_LAP : 0;
    const body = (shape ? shape.hem : 1) - drop;
    // Ärmel, die tiefer hängen als der Saum, zählen auch beim Oberteil nicht mit (Davin 24.12.: es endete im Spalt zu früh)
    const long = Math.max(0.75, shapes[top.id]?.hem ?? 1);
    const need = (s.h * body - HEM_CM) / (t.h * long);
    if (need > 1) {
      const grow = Math.min(MATCH_MAX, need);
      t.w *= grow;
      t.h *= grow;
      const shrink = Math.min(MATCH_MAX, (s.h * body - HEM_CM) / (t.h * long));
      if (shrink > 1) {
        s.w /= shrink;
        s.h /= shrink;
      }
      // sehr kurzes, weites Shirt unter langem Mantel: trotzdem bis zum Saum (seitlich liegt es ja unter der Jacke)
      const rest = (s.h * body - HEM_CM) / (t.h * long);
      if (rest > 1) {
        t.w *= rest;
        t.h *= rest;
      }
    } else if (need < 1) {
      const grow = Math.min(MATCH_MAX, (t.h * long + HEM_CM) / (s.h * body));
      s.w *= grow;
      s.h *= grow;
      const shrink = Math.min(MATCH_MAX, (t.h * long + HEM_CM) / (s.h * body));
      if (shrink > 1) {
        t.w /= shrink;
        t.h /= shrink;
      }
    }
    t.y = shoulder + s.h * drop;
    // die Jacke liegt 1 cm höher als das Oberteil
    const low = s.h * body - 1;
    if (long < 1 && t.h > low) t.low = low;
    torsoEnd = t.y + (t.low ?? t.h);
    // Sichtbar ist nur der Streifen zwischen den Jackenhälften (plus etwas darunter). Was seitlich weiter geht
    // (Ärmel eines weiten Shirts), liegt unter der Jacke und wird nicht gezeigt – sonst schaut es neben dem
    // schmaleren Jacken-Saum heraus (Davin 17.12.). Das Oberteil bleibt dabei ganz lang.
    const open = Math.min(s.w * 0.16, Math.max(6, Math.min(t.w, s.w) * 0.18));
    // Nie weiter, als die Jacke an ihrer schmalsten Stelle reicht (Kragen, Kapuze, Lücke unter dem Arm)
    const under = Math.min(TOP_WINDOW, shape ? shape.side * 1.9 : TOP_WINDOW);
    const window = 2 * open + s.w * under;
    if (t.w > window) t.clip = window;
    const visibleW = t.clip || t.w;
    const cut = shape ? Math.min(0.6, Math.max(0.4, shape.mid)) - PLACKET : 0.5;
    // der Spalt liegt genau in der Mitte des Oberteils
    const cx = (0.5 - cut) * s.w;
    spots.push({ p: outer, cx, y: shoulder - 1, ...s, open, shape, cut });
    torsoEnd = Math.max(torsoEnd, shoulder - 1 + s.h);
    torsoHalf = Math.max(visibleW / 2, s.w / 2 + open + Math.abs(cx));
  } else if (outer && top) {
    // Jacke nur als normales Foto (nicht freigestellt): lässt sich nicht teilen → ganz darüber, nach links versetzt,
    // rechts schaut das Oberteil hervor
    const s = size(outer);
    const t = spots[spots.length - 1];
    const shift = Math.max(4, (TOP_PEEK * t.w - (t.w - s.w) / 2) / 2);
    t.cx = shift;
    spots.push({ p: outer, cx: -shift, y: shoulder, ...s, open: 0 });
    torsoEnd = Math.max(torsoEnd, shoulder + s.h);
    torsoHalf = shift + Math.max(t.w, s.w) / 2;
  } else if (outer) {
    // kein Oberteil: die Jacke liegt an seinem Platz; Hose und Schuhe darunter bleiben ganz zu sehen
    // (Davin 22:31: jedes Teil ganz sichtbar – vorher lag ein langer Mantel auf dem Hosenbund bzw. auf den Schuhen)
    const s = size(outer);
    spots.push({ p: outer, cx: 0, y: shoulder - 1, ...s, open: 0 });
    torsoEnd = shoulder - 1 + s.h;
    torsoHalf = Math.max(torsoHalf, s.w / 2);
  }
  let legsEnd = torsoEnd;
  let legsHalf = 0;
  if (bottom) {
    const s = size(bottom);
    // jedes Teil ganz zu sehen (Davin, 16.12. 22:31): die Hose liegt UNTER Oberteil und Jacke, nicht darunter versteckt
    const by = torsoEnd + GAP_CM;
    spots.push({ p: bottom, cx: 0, y: by, ...s, open: 0 });
    legsEnd = by + s.h;
    legsHalf = s.w / 2;
  }
  if (shoes) {
    const s = size(shoes);
    spots.push({ p: shoes, cx: 0, y: legsEnd + GAP_CM / 2, ...s, open: 0 });
  }
  // Accessoires rechts neben dem Körper, auf Hüfthöhe, untereinander
  let ay = shoulder + 24;
  const shoeSpot = spots.find((sp) => sp.p.slot === 'shoes');
  extras.forEach((p) => {
    const s = size(p);
    // reicht das Accessoire bis neben die Schuhe (kurzes Outfit), auch an den Schuhen vorbei legen
    const besideShoes = shoeSpot && ay + s.h > shoeSpot.y ? shoeSpot.w / 2 : 0;
    const side = Math.max(torsoHalf, legsHalf, besideShoes) + GAP_CM;
    spots.push({ p, cx: side + s.w / 2, y: ay, ...s, open: 0 });
    ay += s.h + GAP_CM;
  });
  if (!spots.length) return [];

  // 3) alles zusammen einpassen und mittig ausrichten
  const left = Math.min(...spots.map((s) => s.cx - (s.clip || s.w) / 2 - s.open));
  const right = Math.max(...spots.map((s) => s.cx + (s.clip || s.w) / 2 + s.open));
  const topY = Math.min(...spots.map((s) => s.y));
  const bottomY = Math.max(...spots.map((s) => s.y + (s.low ?? s.h)));
  const pad = board.padding ?? Math.round(Math.min(board.width, board.height) * 0.07);
  const scale = Math.min((board.width - pad * 2) / (right - left), (board.height - pad * 2) / (bottomY - topY));
  const offX = (board.width - (right - left) * scale) / 2 - left * scale;
  const offY = (board.height - (bottomY - topY) * scale) / 2 - topY * scale;

  return spots
    .map((s) => ({
      product: s.p,
      x: offX + (s.cx - s.w / 2) * scale,
      y: offY + s.y * scale,
      w: s.w * scale,
      h: s.h * scale,
      open: s.open * scale,
      clip: (s.clip ?? 0) * scale,
      low: (s.low ?? 0) * scale,
      cut: (s.cut ?? 0.5) * s.w * scale,
      neckHalf: (s.shape ? s.shape.collar * 0.8 : 0) * s.w * scale,
      neckH: (s.shape ? s.shape.neck + 0.1 : 0) * s.h * scale,
      z: Z[s.p.slot],
    }))
    .sort((a, b) => a.z - b.z);
}
