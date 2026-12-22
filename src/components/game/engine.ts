/**
 * Spiel-Logik für „Zik rennt“ (Davin 22.12.): laufen, springen, Hindernisse, Punkte.
 * Nur Rechnen, keine Bilder: läuft auf dem Grafik-Thread (Worklets), damit das Suchen der Outfits nichts bremst.
 *
 * Maße in Punkten (pt). x = Strecke, y = Höhe über dem Boden.
 */

/** Zik steht immer an dieser Stelle im Spielfeld */
export const HERO_X = 66;
/** Trefferfläche von Zik: etwas kleiner als das Bild, damit knappe Sprünge fair sind */
const HERO_BACK = 10;
const HERO_FRONT = 11;
const HERO_TALL = 42;

const GRAVITY = 1700;
const JUMP = 470;
const SPEED_START = 195;
const SPEED_END = 325;
/** so lange zählt ein etwas zu früher bzw. zu später Tipp noch (Sekunden) */
const EARLY = 0.11;
const LATE = 0.06;
const SUBSTEP = 1 / 120;

/** Kristall (klein/groß) = nicht berühren, Fels (flach/hoch) = darauf landen, Flieger = darunter durchlaufen */
export type Kind = 'spike' | 'tall' | 'rock' | 'high' | 'flyer';

export const SIZE: Record<Kind, { w: number; h: number }> = {
  spike: { w: 20, h: 24 },
  tall: { w: 24, h: 38 },
  rock: { w: 92, h: 24 },
  high: { w: 96, h: 44 },
  flyer: { w: 34, h: 24 },
};
/** Unterkante des Fliegers über dem Boden: Zik passt gerade darunter durch */
const FLYER_Y = 60;

/** wie viele Bilder je Sorte bereitliegen (mehr sind nie gleichzeitig zu sehen) */
const POOL: Record<Kind, number> = { spike: 7, tall: 3, rock: 3, high: 3, flyer: 3 };

export interface Slot {
  kind: Kind;
  /** linke Kante auf der Strecke; -1 = gerade frei */
  at: number;
  /** Unterkante über dem Boden (Kristall auf einem Fels) */
  base: number;
}

/** [Sorte, Abstand zum Teil davor in Sekunden, steht oben auf dem letzten Fels] */
type Piece = [kind: Kind, gap: number, onTop?: boolean];
interface Pattern {
  level: number;
  pieces: Piece[];
}

/** Jede Folge ist zu schaffen: das prüft src/__tests__/alien-game.test.ts bei jedem Tempo. */
export const PATTERNS: Pattern[] = [
  // Stufe 0: kennenlernen
  { level: 0, pieces: [['spike', 0]] },
  { level: 0, pieces: [['spike', 0], ['spike', 0]] },
  { level: 0, pieces: [['rock', 0]] },
  { level: 0, pieces: [['spike', 0], ['spike', 0.75]] },
  // Stufe 1: Höhen und der erste Flieger
  { level: 1, pieces: [['tall', 0]] },
  { level: 1, pieces: [['flyer', 0]] },
  { level: 1, pieces: [['rock', 0], ['spike', 0.42]] },
  { level: 1, pieces: [['high', 0]] },
  // Stufe 2: Treppen, Kristalle oben auf dem Fels
  { level: 2, pieces: [['rock', 0], ['high', 0.12]] },
  { level: 2, pieces: [['spike', 0], ['spike', 0], ['spike', 0]] },
  { level: 2, pieces: [['spike', 0], ['flyer', 0.5]] },
  { level: 2, pieces: [['tall', 0], ['spike', 0.62]] },
  { level: 2, pieces: [['high', 0], ['rock', 0.2]] },
  // Stufe 3: schnelle Folgen
  { level: 3, pieces: [['rock', 0], ['rock', 0], ['spike', 0, true], ['spike', 0.55]] },
  { level: 3, pieces: [['rock', 0], ['high', 0.12], ['high', 0.22]] },
  { level: 3, pieces: [['spike', 0], ['tall', 0.6], ['spike', 0.6]] },
  { level: 3, pieces: [['tall', 0], ['flyer', 0.45], ['spike', 0.55], ['spike', 0]] },
];

export interface World {
  time: number;
  dist: number;
  speed: number;
  y: number;
  vy: number;
  grounded: boolean;
  /** Sekunden seit dem letzten Tipp / seit Zik zuletzt stand / seit der Landung */
  sinceTap: number;
  sinceGround: number;
  sinceLand: number;
  /** Laufbewegung: ganze Zahlen = ein Doppelschritt */
  stride: number;
  crashed: boolean;
  sinceCrash: number;
  slots: Slot[];
  /** Strecke, ab der die nächste Folge kommt */
  nextAt: number;
  last: number;
  seed: number;
}

export function newWorld(seed: number): World {
  const slots: Slot[] = [];
  for (const kind of Object.keys(POOL) as Kind[]) {
    for (let i = 0; i < POOL[kind]; i++) slots.push({ kind, at: -1, base: 0 });
  }
  return {
    time: 0,
    dist: 0,
    speed: SPEED_START,
    y: 0,
    vy: 0,
    grounded: true,
    sinceTap: 9,
    sinceGround: 0,
    sinceLand: 9,
    stride: 0,
    crashed: false,
    sinceCrash: 0,
    slots,
    nextAt: 520,
    last: -1,
    seed: (Math.abs(Math.floor(seed)) % 2147483646) + 1,
  };
}

export function scoreOf(w: World): number {
  'worklet';
  return Math.floor(w.dist / 20);
}

/** Unterkante eines Fliegers; er schwebt leicht auf und ab */
export function flyerY(at: number, time: number): number {
  'worklet';
  return FLYER_Y + Math.sin(time * 3 + at) * 4;
}

function random(w: World): number {
  'worklet';
  w.seed = (w.seed * 16807) % 2147483647;
  return w.seed / 2147483647;
}

/** Eine Folge auf die Strecke stellen; gibt zurück, wo sie endet */
export function place(w: World, pattern: Pattern, start: number): number {
  'worklet';
  let end = start;
  let rockAt = start;
  let rockTop = 0;
  for (const [kind, gap, onTop] of pattern.pieces) {
    const slot = w.slots.find((s) => s.kind === kind && s.at < 0);
    if (!slot) continue;
    if (onTop) {
      // in der Mitte vom letzten Fels: vorher landen, dann noch einmal springen
      slot.at = rockAt + SIZE.rock.w / 2;
      slot.base = rockTop;
      continue;
    }
    slot.at = end + gap * w.speed;
    slot.base = 0;
    end = slot.at + SIZE[kind].w;
    if (kind === 'rock' || kind === 'high') {
      rockAt = slot.at;
      rockTop = SIZE[kind].h;
    }
  }
  return end;
}

/** Tipp: wird beim nächsten Schritt zum Sprung */
export function press(w: World) {
  'worklet';
  w.sinceTap = 0;
}

function substep(w: World, dt: number) {
  'worklet';
  const wasY = w.y;
  w.time += dt;
  w.sinceTap += dt;
  w.sinceGround = w.grounded ? 0 : w.sinceGround + dt;
  w.sinceLand += dt;
  w.dist += w.speed * dt;

  if (w.sinceTap <= EARLY && (w.grounded || w.sinceGround <= LATE)) {
    w.vy = JUMP;
    w.grounded = false;
    w.sinceTap = 9;
    w.sinceGround = 9;
  }
  if (!w.grounded) {
    w.vy -= GRAVITY * dt;
    w.y += w.vy * dt;
  }

  const left = w.dist - HERO_BACK;
  const right = w.dist + HERO_FRONT;
  let floor = 0;
  for (const s of w.slots) {
    if (s.at < 0) continue;
    const { w: width, h } = SIZE[s.kind];
    if (s.at + width < left || s.at > right) continue;
    if (s.kind === 'rock' || s.kind === 'high') {
      // oben drauf (auch bei knappen Landungen) oder dagegen gelaufen
      if (wasY >= h - 7 && w.vy <= 0) floor = Math.max(floor, h);
      else if (w.y < h - 7) w.crashed = true;
    } else if (s.kind === 'flyer') {
      const under = flyerY(s.at, w.time);
      if (s.at + 6 < right && s.at + width - 6 > left && w.y + HERO_TALL > under + 4 && w.y < under + h) w.crashed = true;
    } else {
      // Kristall ist ein Dreieck: außen niedrig, nur die Mitte ist hoch
      const mid = s.at + width / 2;
      const off = Math.max(0, left - mid, mid - right);
      const top = s.base + h * 0.88 * (1 - off / (width / 2));
      if (off < width * 0.4 && w.y < top) w.crashed = true;
    }
  }
  if (w.vy <= 0 && w.y <= floor) {
    if (!w.grounded) w.sinceLand = 0;
    w.y = floor;
    w.vy = 0;
    w.grounded = true;
  } else if (w.grounded && w.y > floor) {
    // von der Kante gelaufen
    w.grounded = false;
  }
  if (w.grounded) w.stride += (w.speed * dt) / 74;
}

/** Ein Bild weiter. Gibt true zurück, wenn Zik gerade gegen etwas gelaufen ist. */
export function step(w: World, seconds: number, spawn = true): boolean {
  'worklet';
  // nach einem Hänger nicht springen, sondern langsam weiter
  let rest = Math.min(seconds, 0.05);
  if (w.crashed) {
    w.sinceCrash += rest;
    // kleiner Hopser nach hinten, dann liegt Zik am Boden
    w.vy -= GRAVITY * rest;
    w.y = Math.max(0, w.y + w.vy * rest);
    return false;
  }
  w.speed = SPEED_END - (SPEED_END - SPEED_START) * Math.exp(-w.time / 50);
  while (rest > 0 && !w.crashed) {
    substep(w, Math.min(SUBSTEP, rest));
    rest -= SUBSTEP;
  }
  if (w.crashed) {
    w.vy = 260;
    w.grounded = false;
    w.sinceCrash = 0;
    return true;
  }
  for (const s of w.slots) if (s.at >= 0 && s.at + SIZE[s.kind].w < w.dist - 120) s.at = -1;
  // die nächste Folge steht immer schon außerhalb des Bildes bereit
  if (spawn && w.nextAt - w.dist < 760) {
    const level = Math.min(3, Math.floor(w.time / 13));
    const open = PATTERNS.map((p, i) => (p.level <= level && p.level >= level - 2 && i !== w.last ? i : -1)).filter((i) => i >= 0);
    const pick = open[Math.floor(random(w) * open.length)];
    const end = place(w, PATTERNS[pick], w.nextAt);
    w.last = pick;
    // Pause zum Luftholen, wird mit der Zeit kürzer
    w.nextAt = end + w.speed * (1.05 - 0.35 * Math.min(1, w.time / 70) + random(w) * 0.35);
  }
  return false;
}
