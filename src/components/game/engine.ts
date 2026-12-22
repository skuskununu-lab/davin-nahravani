/**
 * Spiel-Logik für „Zik rennt“ (Davin 22.12.): laufen, springen, Hindernisse, Punkte.
 * Nur Rechnen, keine Bilder: läuft auf dem Grafik-Thread (Worklets), damit das Suchen der Outfits nichts bremst.
 *
 * Eine einzige Regel: bei Orange springen. Zu jedem Hindernis gehört eine Sprung-Zone auf der Strecke
 * (Davin: „man erkennt nicht, wo man springen muss“). Ein Tipp in der Zone klappt immer, das prüft
 * src/__tests__/alien-game.test.ts bei jedem Tempo.
 *
 * Maße in Punkten (pt). x = Strecke, y = Höhe über dem Boden.
 */

/** Zik steht immer an dieser Stelle im Spielfeld */
export const HERO_X = 74;
/** Trefferfläche von Zik: etwas kleiner als das Bild, damit knappe Sprünge fair sind */
const HERO_BACK = 10;
const HERO_FRONT = 11;

const GRAVITY = 1100;
const JUMP = 430;
const SPEED_START = 165;
const SPEED_END = 265;
/** so viel schneller wird Zik mit jedem geschafften Hindernis */
const SPEED_UP = 4;
/** so lange zählt ein etwas zu früher bzw. zu später Tipp noch (Sekunden) */
const EARLY = 0.12;
const LATE = 0.06;
/** Luft zwischen Zone und Zusammenstoß */
const MARGIN = 5;
const SUBSTEP = 1 / 120;

/** Kristall klein/groß/doppelt, Block, Schlucht, Stufe hinauf */
export type Kind = 'spike' | 'tall' | 'pair' | 'block' | 'gap' | 'step';

/** so viel höher liegt die nächste Ebene */
export const RISE = 30;
export const SIZE: Record<Kind, { w: number; h: number }> = {
  spike: { w: 22, h: 26 },
  tall: { w: 22, h: 41 },
  pair: { w: 46, h: 26 },
  block: { w: 30, h: 28 },
  gap: { w: 64, h: 0 },
  step: { w: 0, h: RISE },
};
const HIGHEST = 2;

/** wie viele Bilder je Sorte bereitliegen (mehr sind nie gleichzeitig zu sehen) */
const POOL: Record<Kind, number> = { spike: 5, tall: 4, pair: 3, block: 4, gap: 4, step: 3 };

/** Boden aus gleich breiten Stücken */
export const LAND_W = 120;
const LAND_POOL = 20;
/** so weit voraus ist die Strecke immer fertig */
const AHEAD = 600;

/** freie Teile liegen weit weg */
export const FREE = -9999;

export interface Item {
  kind: Kind;
  /** linke Kante auf der Strecke */
  at: number;
  /** Boden unter dem Hindernis */
  y: number;
  /** Sprung-Zone: so weit vor dem Hindernis klappt der Tipp (frühester und spätester Abstand) */
  early: number;
  late: number;
  /** Abstand beim Absprung; -1 = noch nicht gesprungen */
  jumpedAt: number;
  done: boolean;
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
  crash: '' | 'early' | 'late';
  sinceCrash: number;
  items: Item[];
  land: { at: number; y: number }[];
  /** bis hierhin gibt es Boden, und auf welcher Ebene er dort liegt */
  landEnd: number;
  level: number;
  /** Höhe, der die Kamera weich folgt */
  view: number;
  /** Strecke, ab der das nächste Hindernis kommt */
  nextAt: number;
  /** gestellte und geschaffte Hindernisse */
  placed: number;
  score: number;
  /** erster Sprung: das Spiel hält in der Zone an und wartet auf den Tipp */
  teach: boolean;
  waiting: boolean;
  seed: number;
}

/** Tempo, wenn so viele Hindernisse geschafft sind */
export function speedAt(done: number): number {
  'worklet';
  return Math.min(SPEED_END, SPEED_START + Math.max(0, done - 2) * SPEED_UP);
}

/** Abstand Zik–Hindernis, in dem ein Tipp sicher klappt: [frühester, spätester] */
export function zone(kind: Kind, speed: number): [number, number] {
  'worklet';
  const { w, h } = SIZE[kind];
  if (kind === 'gap') return [(speed * 2 * JUMP) / GRAVITY - w - MARGIN, MARGIN];
  // Zeit, bis Zik über bzw. wieder unter der Höhe des Hindernisses ist
  const root = Math.sqrt(JUMP * JUMP - 2 * GRAVITY * h);
  const up = (JUMP - root) / GRAVITY;
  const down = (JUMP + root) / GRAVITY;
  const late = HERO_FRONT + speed * up + MARGIN;
  if (kind === 'step') return [speed * down + HERO_FRONT - 14, late];
  return [speed * down - w - HERO_BACK - MARGIN, late];
}

export function newWorld(seed: number, teach = false): World {
  const items: Item[] = [];
  for (const kind of Object.keys(POOL) as Kind[]) {
    for (let i = 0; i < POOL[kind]; i++) items.push({ kind, at: FREE, y: 0, early: 0, late: 0, jumpedAt: -1, done: false });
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
    crash: '',
    sinceCrash: 0,
    items,
    land: Array.from({ length: LAND_POOL }, () => ({ at: FREE, y: 0 })),
    landEnd: -240,
    level: 0,
    view: 0,
    nextAt: 420,
    placed: 0,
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

/** ebenen Boden bis `to` legen; das letzte Stück überlappt, damit die Kante genau stimmt */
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

/** welche Hindernisse nach so vielen Sprüngen vorkommen: erst kennenlernen, dann mischen */
export function kindsAt(placed: number): Kind[] {
  'worklet';
  if (placed < 2) return ['spike'];
  if (placed < 4) return ['spike', 'block', 'gap'];
  if (placed < 8) return ['spike', 'tall', 'block', 'gap', 'step'];
  return ['spike', 'tall', 'tall', 'block', 'gap', 'step', 'step', 'pair', 'pair'];
}

/** Ein Hindernis samt Boden auf die Strecke stellen; gibt false zurück, wenn gerade keines frei ist */
export function place(w: World, kind: Kind): boolean {
  'worklet';
  const item = w.items.find((i) => i.kind === kind && i.at === FREE);
  if (!item) return false;
  const speed = speedAt(w.placed);
  const [early, late] = zone(kind, speed);
  item.at = w.nextAt;
  item.y = w.level * RISE;
  item.early = early;
  item.late = late;
  item.jumpedAt = -1;
  item.done = false;
  w.placed++;
  if (kind === 'step') w.level++;
  let end = w.nextAt + SIZE[kind].w;
  if (kind === 'gap') w.landEnd = end;
  // von oben geht es irgendwann von allein wieder hinunter, dafür muss man nichts tun
  if (w.level > 0 && kind !== 'step' && random(w) < 0.55) {
    end += speed * 0.75;
    fill(w, end);
    w.level--;
  }
  // Pause zum Luftholen, wird mit der Zeit kürzer; später kommen manche direkt hintereinander
  const quick = w.placed > 10 && random(w) < 0.35;
  const pause = quick ? 0.98 : Math.max(1.05, 1.75 - w.placed * 0.03) + random(w) * 0.5;
  w.nextAt = end + speed * pause;
  fill(w, w.nextAt);
  return true;
}

function add(w: World) {
  'worklet';
  const kinds = kindsAt(w.placed);
  let kind = kinds[Math.floor(random(w) * kinds.length)];
  if (kind === 'step' && w.level >= HIGHEST) kind = 'tall';
  if (!place(w, kind)) place(w, 'spike');
}

/** Höhe des Bodens an einer Stelle; über einer Schlucht sehr tief */
export function landAt(w: World, x: number): number {
  'worklet';
  let y = FREE;
  for (const l of w.land) if (x >= l.at && x <= l.at + LAND_W) y = Math.max(y, l.y);
  return y;
}

/** das Hindernis, das als nächstes kommt */
function nextItem(w: World): Item | undefined {
  'worklet';
  let next: Item | undefined;
  for (const i of w.items) {
    if (i.at !== FREE && i.at + SIZE[i.kind].w > w.dist && (!next || i.at < next.at)) next = i;
  }
  return next;
}

/** Ist Zik gerade in der Sprung-Zone von diesem Hindernis? */
export function inZone(w: World, item: Item): boolean {
  'worklet';
  const gap = item.at - w.dist;
  return item.at !== FREE && item.jumpedAt < 0 && gap <= item.early && gap >= item.late;
}

/** Tipp: wird beim nächsten Schritt zum Sprung */
export function press(w: World) {
  'worklet';
  w.sinceTap = 0;
}

function hit(w: World, item: Item | undefined) {
  'worklet';
  w.crash = item && item.jumpedAt > item.early ? 'early' : 'late';
}

function substep(w: World, dt: number) {
  'worklet';
  const next = nextItem(w);
  if (w.teach && next && w.grounded && w.sinceTap > EARLY && next.at - w.dist <= (next.early + next.late) / 2) {
    w.waiting = true;
    return;
  }
  const wasY = w.y;
  w.time += dt;
  w.sinceTap += dt;
  w.sinceGround = w.grounded ? 0 : w.sinceGround + dt;
  w.sinceLand += dt;

  if (w.sinceTap <= EARLY && (w.grounded || w.sinceGround <= LATE)) {
    w.vy = JUMP;
    w.grounded = false;
    w.sinceTap = 9;
    w.sinceGround = 9;
    if (next && next.jumpedAt < 0) {
      next.jumpedAt = next.at - w.dist;
      // der erste Sprung über ein Hindernis ist geschafft, ab jetzt läuft es ohne Halt
      if (next.jumpedAt <= next.early) w.teach = false;
    }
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
  if (ahead > Math.max(wasY, w.y) + 9) return hit(w, next);
  if (floor === FREE) floor = Math.max(landAt(w, left), ahead);
  for (const i of w.items) {
    const { w: width, h } = SIZE[i.kind];
    if (i.at === FREE || i.kind === 'gap' || i.kind === 'step' || i.at + width < left || i.at > right) continue;
    if (i.kind === 'block') {
      // oben drauf (auch bei knappen Landungen) oder dagegen gelaufen
      const top = i.y + h;
      if (wasY >= top - 7 && w.vy <= 0) floor = Math.max(floor, top);
      else if (w.y < top - 7) return hit(w, i);
      continue;
    }
    // Kristall ist ein Dreieck: außen niedrig, nur die Mitte ist hoch
    for (const mid of i.kind === 'pair' ? [i.at + 11, i.at + 35] : [i.at + width / 2]) {
      const off = Math.max(0, left - mid, mid - right);
      if (off < 9 && w.y < i.y + h * 0.9 * (1 - off / 11)) return hit(w, i);
    }
  }
  for (const i of w.items) {
    if (i.at !== FREE && !i.done && i.at + SIZE[i.kind].w < left) {
      i.done = true;
      w.score++;
      w.speed = speedAt(w.score);
    }
  }
  if (w.vy <= 0 && w.y <= floor && w.y > floor - 24) {
    if (!w.grounded) {
      w.sinceLand = 0;
      // viel zu früh gesprungen und schon wieder gelandet: die Zone kommt erst noch
      if (next && next.jumpedAt >= 0 && next.at - w.dist > next.late) next.jumpedAt = -1;
    }
    w.y = floor;
    w.vy = 0;
    w.grounded = true;
  } else if (w.grounded && w.y > floor) {
    w.grounded = false;
  }
  // in die Schlucht gefallen
  if (w.y < w.view - 44) {
    let pit: Item | undefined;
    for (const i of w.items) if (i.kind === 'gap' && i.at !== FREE && i.at - 12 < w.dist && (!pit || i.at > pit.at)) pit = i;
    return hit(w, pit);
  }
  if (w.grounded) w.stride += (w.speed * dt) / 62;
}

/** Ein Bild weiter. Gibt true zurück, wenn Zik gerade gegen etwas gelaufen ist. */
export function step(w: World, seconds: number): boolean {
  'worklet';
  // nach einem Hänger nicht springen, sondern langsam weiter
  let rest = Math.min(seconds, 0.05);
  if (w.crash) {
    w.sinceCrash += rest;
    // kleiner Hopser nach hinten, dann liegt Zik am Boden; in der Schlucht fällt Zik einfach weiter
    w.vy -= GRAVITY * rest;
    w.y = Math.max(landAt(w, w.dist), w.y + w.vy * rest);
    return false;
  }
  while (rest > 0 && !w.crash) {
    substep(w, Math.min(SUBSTEP, rest));
    rest -= SUBSTEP;
  }
  // TypeScript merkt nicht, dass substep den Wert ändert
  if (w.crash as string) {
    w.vy = 200;
    w.grounded = false;
    w.waiting = false;
    w.sinceCrash = 0;
    return true;
  }
  // die Kamera schaut ein Stück voraus und folgt weich
  const goal = landAt(w, w.dist + 90);
  if (goal !== FREE) w.view += (goal - w.view) * Math.min(1, seconds * 3.5);
  for (const i of w.items) if (i.at !== FREE && i.at + SIZE[i.kind].w < w.dist - 140) i.at = FREE;
  for (const l of w.land) if (l.at !== FREE && l.at + LAND_W < w.dist - 140) l.at = FREE;
  while (w.nextAt < w.dist + AHEAD) add(w);
  return false;
}
