/**
 * Spiel-Logik für „Zik rennt“ (Davin 22.12., schneller und mit Auf und Ab seit 24.12.): laufen, springen, Punkte.
 * Nur Rechnen, keine Bilder: läuft auf dem Grafik-Thread (Worklets), damit das Suchen der Outfits nichts bremst.
 *
 * Die Strecke besteht aus kurzen Abschnitten im Takt der Sprünge (Treppen, Säulen, Sprungfeder, Kristalle).
 * Alle Abstände wachsen mit dem Tempo mit. Dass jeder Abschnitt bei jedem Tempo zu schaffen ist und wie viel
 * Zeit für den Tipp bleibt, prüft src/__tests__/alien-game.test.ts.
 *
 * Maße in Punkten (pt). x = Strecke, y = Höhe über dem Boden.
 */

/** Zik steht immer an dieser Stelle im Spielfeld */
export const HERO_X = 74;
/** Trefferfläche von Zik: etwas kleiner als das Bild, damit knappe Sprünge fair sind */
const HERO_BACK = 10;
const HERO_FRONT = 11;

const GRAVITY = 1984;
const JUMP = 496;
/** ein Sprung auf gleicher Höhe dauert genau so lange (Sekunden) */
export const AIR = (2 * JUMP) / GRAVITY;
/** Sprungfeder: hoch genug für drei Ebenen */
const SPRING = 700;
const SPEED_START = 230;
const SPEED_END = 320;
/** so viel schneller wird Zik mit jedem geschafften Hindernis */
const SPEED_UP = 2;
/** so lange zählt ein etwas zu früher bzw. zu später Tipp noch (Sekunden) */
const EARLY = 0.1;
const LATE = 0.05;
/** so knapp unter einer Kante rutscht Zik noch hinauf */
const LIP = 9;
const SUBSTEP = 1 / 120;

/** Kristall klein/groß/doppelt, Block, Säule in der Schlucht, Stufe hinauf, Sprungfeder */
export type Kind = 'spike' | 'tall' | 'pair' | 'block' | 'pillar' | 'step' | 'spring';

/** so viel höher liegt die nächste Ebene */
export const RISE = 30;
export const SIZE: Record<Kind, { w: number; h: number }> = {
  spike: { w: 22, h: 26 },
  tall: { w: 22, h: 38 },
  pair: { w: 46, h: 26 },
  block: { w: 34, h: 28 },
  pillar: { w: 56, h: 0 },
  step: { w: 0, h: RISE },
  spring: { w: 34, h: 8 },
};
const HIGHEST = 4;

/** wie viele Bilder je Sorte bereitliegen (mehr sind nie gleichzeitig zu sehen) */
const POOL: Record<Kind, number> = { spike: 8, tall: 5, pair: 5, block: 4, pillar: 7, step: 8, spring: 3 };

/** Boden aus gleich breiten Stücken */
export const LAND_W = 100;
const LAND_POOL = 26;
/** so weit voraus ist die Strecke immer fertig */
const AHEAD = 520;

/** freie Teile liegen weit weg */
export const FREE = -9999;

export interface Item {
  kind: Kind;
  /** linke Kante auf der Strecke */
  at: number;
  /** Boden unter dem Hindernis; bei einer Säule ihre Oberkante */
  y: number;
  done: boolean;
}

export interface World {
  time: number;
  dist: number;
  speed: number;
  y: number;
  vy: number;
  grounded: boolean;
  /** Finger liegt noch auf: Zik springt nach jeder Landung gleich weiter */
  holding: boolean;
  /** Sekunden seit dem letzten Tipp / seit Zik zuletzt stand / seit der Landung */
  sinceTap: number;
  sinceGround: number;
  sinceLand: number;
  /** Sekunden seit der Sprungfeder; -1 = gerade kein Flug (dabei gibt es einen Salto) */
  flight: number;
  /** Laufbewegung: ganze Zahlen = ein Doppelschritt */
  stride: number;
  crash: boolean;
  sinceCrash: number;
  items: Item[];
  land: { at: number; y: number }[];
  /** bis hierhin gibt es Boden, und auf welcher Ebene er dort liegt */
  landEnd: number;
  level: number;
  /** Höhe, der die Kamera weich folgt */
  view: number;
  /** Strecke, ab der der nächste Abschnitt kommt */
  nextAt: number;
  /** Abschnitte bisher und welcher es zuletzt war */
  placed: number;
  last: string;
  score: number;
  /** erster Sprung: das Spiel hält vor dem Kristall an und wartet auf den Tipp */
  teach: boolean;
  waiting: boolean;
  seed: number;
}

/** Tempo, wenn so viele Hindernisse geschafft sind */
export function speedAt(done: number): number {
  'worklet';
  return Math.min(SPEED_END, SPEED_START + done * SPEED_UP);
}

export function newWorld(seed: number, teach = false): World {
  const items: Item[] = [];
  for (const kind of Object.keys(POOL) as Kind[]) {
    for (let i = 0; i < POOL[kind]; i++) items.push({ kind, at: FREE, y: 0, done: false });
  }
  const w: World = {
    time: 0,
    dist: 0,
    speed: SPEED_START,
    y: 0,
    vy: 0,
    grounded: true,
    holding: false,
    sinceTap: 9,
    sinceGround: 0,
    sinceLand: 9,
    flight: -1,
    stride: 0,
    crash: false,
    sinceCrash: 0,
    items,
    land: Array.from({ length: LAND_POOL }, () => ({ at: FREE, y: 0 })),
    landEnd: -240,
    level: 0,
    view: 0,
    nextAt: 400,
    placed: 0,
    last: '',
    score: 0,
    teach,
    waiting: false,
    seed: (Math.abs(Math.floor(seed)) % 2147483646) + 1,
  };
  fill(w, w.nextAt);
  while (w.nextAt < AHEAD) add(w);
  return w;
}

function random(w: World): number {
  'worklet';
  w.seed = (w.seed * 16807) % 2147483647;
  return w.seed / 2147483647;
}

/** ebenen Boden bis `to` legen; das letzte Stück überlappt, damit die Kante genau stimmt (darum mindestens LAND_W) */
function fill(w: World, to: number) {
  'worklet';
  while (w.landEnd < to) {
    const free = w.land.find((l) => l.at === FREE);
    if (!free) return;
    free.at = Math.min(w.landEnd, to - LAND_W);
    free.y = w.level * RISE;
    w.landEnd = free.at + LAND_W;
  }
}

// kein `y = w.level * RISE` in der Klammer: dort kennt ein Worklet RISE auf dem Handy noch nicht, und die App stürzt ab
function put(w: World, kind: Kind, at: number, y?: number) {
  'worklet';
  const item = w.items.find((i) => i.kind === kind && i.at === FREE);
  if (!item) return;
  item.at = at;
  item.y = y ?? w.level * RISE;
  item.done = false;
}

/** die Abschnitte: erst kennenlernen, dann mischen */
export const PARTS = ['one', 'two', 'stairs', 'pillars', 'climb', 'spring', 'down'] as const;
export type Part = (typeof PARTS)[number];

export function partsAt(placed: number): Part[] {
  'worklet';
  if (placed < 2) return ['one'];
  if (placed < 4) return ['stairs', 'two'];
  if (placed < 7) return ['spring', 'pillars', 'stairs'];
  return ['one', 'two', 'two', 'stairs', 'pillars', 'pillars', 'climb', 'climb', 'spring', 'spring'];
}

/** Einen Abschnitt samt Boden ab `nextAt` auf die Strecke stellen. Längen in Sekunden mal Tempo. */
export function place(w: World, part: Part) {
  'worklet';
  const v = speedAt(w.score + 6);
  let x = w.nextAt;
  const first = w.placed < 2;
  const crystal = (): Kind => {
    'worklet';
    const r = random(w);
    return first || r < 0.3 ? 'spike' : r < 0.6 ? 'pair' : r < 0.85 ? 'tall' : 'block';
  };
  if (part === 'one') {
    const kind = crystal();
    put(w, kind, x);
    x += SIZE[kind].w;
  } else if (part === 'two') {
    // zwei oder drei hintereinander im Takt
    const count = w.placed > 6 && random(w) < 0.5 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      put(w, i % 2 ? 'spike' : crystal(), x);
      x += v * 0.7;
    }
    x -= v * 0.5;
  } else if (part === 'stairs') {
    const count = Math.min(HIGHEST - w.level, 2 + Math.floor(random(w) * 2));
    for (let i = 0; i < count; i++) {
      fill(w, x);
      put(w, 'step', x);
      w.level++;
      x += v * AIR;
    }
  } else if (part === 'pillars' || part === 'climb') {
    // Schlucht mit Säulen: von einer zur nächsten, bei „climb“ jede eine Ebene höher
    const up = part === 'climb' ? 1 : 0;
    const count = up ? Math.min(HIGHEST - w.level, 2 + Math.floor(random(w) * 2)) : 1 + Math.floor(random(w) * 3);
    const hop = v * (up ? 0.45 : AIR);
    const half = SIZE.pillar.w / 2;
    fill(w, x);
    x += hop - 18;
    for (let i = 0; i < count; i++) {
      w.level += up;
      put(w, 'pillar', x - half);
      x += hop;
    }
    x -= half;
    w.landEnd = x;
  } else if (part === 'spring') {
    // von allein hoch auf die Hochebene, über die Kristalle davor
    fill(w, x);
    put(w, 'spring', x);
    put(w, 'pair', x + v * 0.17);
    x += v * 0.17 + SIZE.pair.w + 8;
    fill(w, x);
    w.level += 3;
    put(w, 'step', x, (w.level - 1) * RISE);
    x += v * 0.4;
  } else {
    // hinunter, Ebene für Ebene; auf jeder zweiten steht ein Kristall
    for (let i = 0; w.level > 0; i++) {
      fill(w, x);
      w.level--;
      if (i % 2) put(w, 'spike', x + v * 0.5);
      x += v * (i % 2 ? 0.95 : 0.45);
    }
    x -= v * 0.2;
  }
  w.placed++;
  w.last = part;
  // Pause zum Luftholen, wird mit der Zeit kürzer
  w.nextAt = x + v * (Math.max(0.6, 0.95 - w.placed * 0.012) + random(w) * 0.25);
  fill(w, w.nextAt);
}

function add(w: World) {
  'worklet';
  const fits = partsAt(w.placed).filter((p) =>
    p === 'stairs' || p === 'climb' ? w.level <= HIGHEST - 2 : p === 'spring' ? w.level <= HIGHEST - 3 : true,
  );
  // oben angekommen geht es bald wieder hinunter
  const down = w.level > 0 && w.last !== 'down' && random(w) < w.level * 0.3;
  const other = fits.filter((p) => p !== w.last);
  const from = other.length ? other : fits;
  place(w, down || !from.length ? 'down' : from[Math.floor(random(w) * from.length)]);
}

/** Höhe des Bodens an einer Stelle, Säulen und Blöcke zählen mit; über einer Schlucht sehr tief */
export function landAt(w: World, x: number): number {
  'worklet';
  let y = FREE;
  for (const l of w.land) if (x >= l.at && x <= l.at + LAND_W) y = Math.max(y, l.y);
  for (const i of w.items) {
    if ((i.kind === 'pillar' || i.kind === 'block') && x >= i.at && x <= i.at + SIZE[i.kind].w) y = Math.max(y, i.y + SIZE[i.kind].h);
  }
  return y;
}

/** Tipp: wird beim nächsten Schritt zum Sprung */
export function press(w: World) {
  'worklet';
  w.sinceTap = 0;
  w.holding = true;
}

export function release(w: World) {
  'worklet';
  w.holding = false;
}

function substep(w: World, dt: number) {
  'worklet';
  let canJump = true;
  if (w.teach) {
    let first = Infinity;
    for (const i of w.items) if (i.kind === 'spike' && i.at !== FREE) first = Math.min(first, i.at);
    const left = first - w.dist - w.speed * AIR * 0.4;
    w.waiting = left <= 0;
    if (w.waiting && w.sinceTap > EARLY && !w.holding) return;
    // ein früherer Tipp zählt nur, wenn Zik vor dem Anhalten wieder landet (sonst hinge Zik in der Luft)
    canJump = w.waiting || left > w.speed * AIR;
  }
  const wasY = w.y;
  w.time += dt;
  w.sinceTap += dt;
  w.sinceGround = w.grounded ? 0 : w.sinceGround + dt;
  w.sinceLand += dt;
  if (w.flight >= 0) w.flight += dt;

  if (canJump && ((w.sinceTap <= EARLY && w.sinceGround <= LATE) || (w.holding && w.grounded))) {
    w.vy = JUMP;
    w.grounded = false;
    w.sinceTap = 9;
    w.sinceGround = 9;
    if (w.waiting) w.teach = false;
    w.waiting = false;
  }
  w.dist += w.speed * dt;
  if (!w.grounded) {
    w.vy -= GRAVITY * dt;
    w.y += w.vy * dt;
  }

  const left = w.dist - HERO_BACK;
  const right = w.dist + HERO_FRONT;
  // Boden: in der Mitte unter Zik; am Rand einer Schlucht reicht noch die Ferse oder die Zehe
  let floor = landAt(w, w.dist);
  const ahead = landAt(w, right);
  if (ahead > Math.max(wasY, w.y) + LIP) {
    w.crash = true;
    return;
  }
  if (floor === FREE) floor = Math.max(landAt(w, left), ahead);
  for (const i of w.items) {
    const { w: width, h } = SIZE[i.kind];
    if (i.at === FREE || i.at > right) continue;
    if (!i.done && i.at + width < left) {
      i.done = true;
      w.score++;
      w.speed = speedAt(w.score);
    }
    if (i.at + width < left) continue;
    if (i.kind === 'spring' && w.grounded && w.dist >= i.at + 8 && w.dist <= i.at + width) {
      w.vy = SPRING;
      w.grounded = false;
      w.sinceGround = 9;
      w.flight = 0;
      return;
    }
    // Kristall ist ein Dreieck: außen niedrig, nur die Mitte ist hoch
    if (i.kind !== 'spike' && i.kind !== 'tall' && i.kind !== 'pair') continue;
    for (const mid of i.kind === 'pair' ? [i.at + 11, i.at + 35] : [i.at + width / 2]) {
      const off = Math.max(0, left - mid, mid - right);
      if (off < 9 && w.y < i.y + h * 0.9 * (1 - off / 11)) {
        w.crash = true;
        return;
      }
    }
  }
  if (w.vy <= 0 && w.y <= floor && w.y > floor - 24) {
    if (!w.grounded) w.sinceLand = 0;
    w.y = floor;
    w.vy = 0;
    w.grounded = true;
    w.flight = -1;
  } else if (w.grounded && w.y > floor) {
    w.grounded = false;
  }
  if (w.grounded) w.stride += (w.speed * dt) / 76;
}

/** Ein Bild weiter. Gibt true zurück, wenn Zik gerade gegen etwas gelaufen ist. */
export function step(w: World, seconds: number): boolean {
  'worklet';
  // nach einem Hänger nicht springen, sondern langsam weiter
  let rest = Math.min(seconds, 0.05);
  if (w.crash) {
    w.sinceCrash += rest;
    // kleiner Hopser nach hinten, dann liegt Zik am Boden; in der Schlucht fällt Zik einfach weiter
    w.vy -= GRAVITY * 0.55 * rest;
    w.y = Math.max(landAt(w, w.dist), w.y + w.vy * rest);
    return false;
  }
  while (rest > 0 && !w.crash) {
    substep(w, Math.min(SUBSTEP, rest));
    rest -= SUBSTEP;
  }
  if (w.crash) {
    w.vy = 200;
    w.grounded = false;
    w.waiting = false;
    w.sinceCrash = 0;
    return true;
  }
  // die Kamera schaut ein Stück voraus und folgt weich
  const goal = landAt(w, w.dist + 80);
  if (goal !== FREE) w.view += (goal - w.view) * Math.min(1, seconds * 4.5);
  for (const i of w.items) if (i.at !== FREE && i.at + SIZE[i.kind].w < w.dist - 140) i.at = FREE;
  for (const l of w.land) if (l.at !== FREE && l.at + LAND_W < w.dist - 140) l.at = FREE;
  while (w.nextAt < w.dist + AHEAD) add(w);
  return false;
}
