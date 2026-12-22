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

/** Boden aus Stücken: eben, bergauf, bergab, Schlucht (schmal/breit) */
export type Land = 'flat' | 'up' | 'down' | 'pit' | 'wide';
export const LAND_W: Record<Land, number> = { flat: 120, up: 96, down: 96, pit: 62, wide: 88 };
/** so viel höher oder tiefer liegt die nächste Ebene */
export const RISE = 32;
/** tiefste und höchste Ebene */
const LOWEST = -2;
const HIGHEST = 2;
const LAND_POOL: Record<Land, number> = { flat: 20, up: 4, down: 4, pit: 4, wide: 3 };

export interface Seg {
  land: Land;
  at: number;
  /** Höhe am linken Rand */
  y: number;
}

export interface Slot {
  kind: Kind;
  /** linke Kante auf der Strecke; -1 = gerade frei */
  at: number;
  /** Unterkante über dem Boden (Kristall auf einem Fels) */
  base: number;
}

/** Stufe hinauf (springen) und Kante hinunter (fallen lassen) haben keine eigene Breite */
type Ground = 'up' | 'down' | 'pit' | 'wide' | 'ledge' | 'drop';

/** freie Boden-Stücke liegen weit weg */
const FREE = -9999;

/** [Sorte, Abstand zum Teil davor in Sekunden, steht oben auf dem letzten Fels] */
type Piece = [kind: Kind | Ground, gap: number, onTop?: boolean];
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
  { level: 0, pieces: [['pit', 0]] },
  // Stufe 1: Höhen und der erste Flieger
  { level: 1, pieces: [['tall', 0]] },
  { level: 1, pieces: [['flyer', 0]] },
  { level: 1, pieces: [['rock', 0], ['spike', 0.42]] },
  { level: 1, pieces: [['high', 0]] },
  { level: 1, pieces: [['wide', 0]] },
  { level: 1, pieces: [['ledge', 0]] },
  { level: 1, pieces: [['pit', 0], ['spike', 0.6]] },
  // Stufe 2: Treppen, Kristalle oben auf dem Fels
  { level: 2, pieces: [['rock', 0], ['high', 0.12]] },
  { level: 2, pieces: [['spike', 0], ['spike', 0], ['spike', 0]] },
  { level: 2, pieces: [['spike', 0], ['flyer', 0.5]] },
  { level: 2, pieces: [['tall', 0], ['spike', 0.62]] },
  { level: 2, pieces: [['high', 0], ['rock', 0.2]] },
  { level: 2, pieces: [['ledge', 0], ['ledge', 0.6]] },
  { level: 2, pieces: [['pit', 0], ['pit', 0.6]] },
  { level: 2, pieces: [['ledge', 0], ['spike', 0.6], ['drop', 0.45]] },
  { level: 2, pieces: [['spike', 0], ['drop', 0.5], ['pit', 0.6]] },
  // Stufe 3: schnelle Folgen
  { level: 3, pieces: [['rock', 0], ['rock', 0], ['spike', 0, true], ['spike', 0.55]] },
  { level: 3, pieces: [['rock', 0], ['high', 0.12], ['high', 0.22]] },
  { level: 3, pieces: [['spike', 0], ['tall', 0.6], ['spike', 0.6]] },
  { level: 3, pieces: [['tall', 0], ['flyer', 0.45], ['spike', 0.55], ['spike', 0]] },
  { level: 3, pieces: [['wide', 0], ['spike', 0.6], ['pit', 0.6]] },
  { level: 3, pieces: [['ledge', 0], ['pit', 0.6], ['ledge', 0.6]] },
  { level: 3, pieces: [['pit', 0], ['flyer', 0.5], ['wide', 0.6]] },
  { level: 3, pieces: [['ledge', 0], ['tall', 0.6], ['drop', 0.5], ['spike', 0.6]] },
];

/** Bleibt die Folge zwischen der tiefsten und der höchsten Ebene? */
export function fits(level: number, pieces: Piece[]): boolean {
  'worklet';
  let now = level;
  for (const [kind] of pieces) {
    if (kind === 'up' || kind === 'ledge') now++;
    if (kind === 'down' || kind === 'drop') now--;
    if (now < LOWEST || now > HIGHEST) return false;
  }
  return true;
}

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
  land: Seg[];
  /** bis hierhin gibt es Boden, und auf welcher Ebene er dort liegt */
  landEnd: number;
  level: number;
  /** Höhe, der die Kamera weich folgt */
  view: number;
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
  const land: Seg[] = [];
  for (const kind of Object.keys(LAND_POOL) as Land[]) {
    for (let i = 0; i < LAND_POOL[kind]; i++) land.push({ land: kind, at: FREE, y: 0 });
  }
  const w: World = {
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
    land,
    landEnd: -240,
    level: 0,
    view: 0,
    nextAt: 480,
    last: -1,
    seed: (Math.abs(Math.floor(seed)) % 2147483646) + 1,
  };
  fill(w, w.nextAt);
  return w;
}

export function scoreOf(w: World): number {
  'worklet';
  return Math.floor(w.dist / 20);
}

/** Unterkante eines Fliegers; er schwebt leicht auf und ab */
export function flyerY(at: number, base: number, time: number): number {
  'worklet';
  return base + FLYER_Y + Math.sin(time * 3 + at) * 4;
}

function random(w: World): number {
  'worklet';
  w.seed = (w.seed * 16807) % 2147483647;
  return w.seed / 2147483647;
}

function addLand(w: World, land: Land, at: number) {
  'worklet';
  const seg = w.land.find((l) => l.land === land && l.at === FREE);
  if (!seg) return;
  seg.at = at;
  seg.y = w.level * RISE;
  w.landEnd = at + LAND_W[land];
}

/** ebenen Boden bis `to` legen; das letzte Stück überlappt, damit die Kante genau stimmt */
function fill(w: World, to: number) {
  'worklet';
  while (w.landEnd < to) addLand(w, 'flat', Math.min(w.landEnd, to - LAND_W.flat));
}

/** Eine Folge auf die Strecke stellen; gibt zurück, wo sie endet */
export function place(w: World, pieces: Piece[], start: number): number {
  'worklet';
  let end = start;
  let rockAt = start;
  let rockTop = 0;
  for (const [kind, gap, onTop] of pieces) {
    const at = end + gap * w.speed;
    if (kind === 'up' || kind === 'down' || kind === 'pit' || kind === 'wide' || kind === 'ledge' || kind === 'drop') {
      // zwischen zwei Boden-Stücken liegt mindestens eine Platte
      const from = Math.max(at, w.landEnd + LAND_W.flat);
      fill(w, from);
      end = from;
      if (kind === 'ledge') w.level++;
      else if (kind === 'drop') w.level--;
      else {
        addLand(w, kind, from);
        end = w.landEnd;
        if (kind === 'up') w.level++;
        if (kind === 'down') w.level--;
      }
      continue;
    }
    const slot = w.slots.find((s) => s.kind === kind && s.at < 0);
    if (!slot) continue;
    const base = w.level * RISE;
    if (onTop) {
      // in der Mitte vom letzten Fels: vorher landen, dann noch einmal springen
      slot.at = rockAt + SIZE.rock.w / 2;
      slot.base = base + rockTop;
      continue;
    }
    slot.at = at;
    slot.base = base;
    end = at + SIZE[kind].w;
    fill(w, end);
    if (kind === 'rock' || kind === 'high') {
      rockAt = slot.at;
      rockTop = SIZE[kind].h;
    }
  }
  return end;
}

/** Höhe des Bodens an einer Stelle; über einer Schlucht sehr tief */
export function landAt(w: World, x: number): number {
  'worklet';
  let y = FREE;
  for (const l of w.land) {
    if (x < l.at || x > l.at + LAND_W[l.land] || l.land === 'pit' || l.land === 'wide') continue;
    const part = (x - l.at) / LAND_W[l.land];
    y = Math.max(y, l.land === 'up' ? l.y + part * RISE : l.land === 'down' ? l.y - part * RISE : l.y);
  }
  return y;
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
  // Boden: in der Mitte unter Zik; am Rand einer Schlucht reicht noch die Ferse oder die Zehe
  let floor = landAt(w, w.dist);
  const ahead = landAt(w, right);
  if (ahead > Math.max(wasY, w.y) + 9) w.crashed = true;
  else if (floor === FREE) floor = Math.max(landAt(w, left), ahead);
  for (const s of w.slots) {
    if (s.at < 0) continue;
    const { w: width, h } = SIZE[s.kind];
    if (s.at + width < left || s.at > right) continue;
    if (s.kind === 'rock' || s.kind === 'high') {
      // oben drauf (auch bei knappen Landungen) oder dagegen gelaufen
      const top = s.base + h;
      if (wasY >= top - 7 && w.vy <= 0) floor = Math.max(floor, top);
      else if (w.y < top - 7) w.crashed = true;
    } else if (s.kind === 'flyer') {
      const under = flyerY(s.at, s.base, w.time);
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
    // bergab bleiben die Füße am Boden, an einer Kante fällt Zik
    if (w.y - floor < 6) w.y = floor;
    else w.grounded = false;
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
    // in der Schlucht fällt Zik einfach weiter
    w.y = Math.max(landAt(w, w.dist), w.y + w.vy * rest);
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
  // die Kamera schaut ein Stück voraus und folgt weich
  const goal = landAt(w, w.dist + 110);
  if (goal !== FREE) w.view += (goal - w.view) * Math.min(1, seconds * 3.5);
  for (const s of w.slots) if (s.at >= 0 && s.at + SIZE[s.kind].w < w.dist - 120) s.at = -1;
  for (const l of w.land) if (l.at !== FREE && l.at + LAND_W[l.land] < w.dist - 120) l.at = FREE;
  // die nächste Folge steht immer schon außerhalb des Bildes bereit
  if (spawn && w.nextAt - w.dist < 640) {
    // zwischen den Hindernissen geht es oft bergauf, bergab oder eine Kante hinunter
    if (random(w) < 0.6) {
      const ways: Piece[][] = [[['up', 0]], [['down', 0]], [['drop', 0]]];
      const open = ways.filter((p) => fits(w.level, p));
      w.nextAt = place(w, open[Math.floor(random(w) * open.length)], w.nextAt) + w.speed * 0.5;
    }
    const stage = Math.min(3, Math.floor(w.time / 13));
    const open = PATTERNS.map((p, i) =>
      p.level <= stage && p.level >= stage - 2 && i !== w.last && fits(w.level, p.pieces) ? i : -1,
    ).filter((i) => i >= 0);
    const pick = open[Math.floor(random(w) * open.length)];
    const end = place(w, PATTERNS[pick].pieces, w.nextAt);
    w.last = pick;
    // Pause zum Luftholen, wird mit der Zeit kürzer
    w.nextAt = end + w.speed * (1.05 - 0.35 * Math.min(1, w.time / 70) + random(w) * 0.35);
    fill(w, w.nextAt);
  }
  return false;
}
