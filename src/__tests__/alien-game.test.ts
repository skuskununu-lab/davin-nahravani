/** Spiel „Zik rennt“: jeder Abschnitt ist bei jedem Tempo zu schaffen, mit genug Zeit für den Tipp. */
import {
  FREE,
  LAND_W,
  newWorld,
  PARTS,
  place,
  press,
  release,
  RISE,
  SIZE,
  speedAt,
  step,
  type Kind,
  type Part,
  type World,
} from '@/components/game/engine';

const FRAME = 1 / 60;

const copy = (w: World): World => ({ ...w, items: w.items.map((i) => ({ ...i })), land: w.land.map((l) => ({ ...l })) });

/** Tippen und wieder loslassen; läuft bis Zik wieder steht. null = Zusammenstoß */
function jump(from: World): World | null {
  const w = copy(from);
  press(w);
  release(w);
  do {
    if (step(w, FRAME)) return null;
  } while (!w.grounded);
  return w;
}

/**
 * Sucht wie ein Mensch: Ein Tipp zählt nur, wenn auch jeder andere Tipp im selben Zeitfenster von `room` Bildern gut
 * geht. Gibt zurück, nach wie vielen Bildern Laufen getippt wird (Mitte des Fensters), 9999 = es reicht zu laufen,
 * -1 = nicht zu schaffen.
 */
function solver(room: number, ahead: number) {
  const known = new Map<string, number>();
  return function plan(start: World, end = start.dist + ahead): number {
    if (start.dist >= end) return 9999;
    const key = `${Math.round(start.dist)}/${Math.round(start.y)}/${start.score}/${Math.round(end / 40)}`;
    const before = known.get(key);
    if (before !== undefined) return before;
    const w = copy(start);
    // ein Tipp kurz vor der Landung zählt auch schon
    let good = start.sinceLand < FRAME ? 5 : 0;
    let answer = -1;
    for (let frame = 0; answer < 0; frame++) {
      if (w.dist >= end) answer = 9999;
      else if (w.grounded) {
        const after = jump(w);
        good = after && plan(after, end) >= 0 ? good + 1 : 0;
        if (good >= room) answer = Math.max(0, frame - Math.floor(room / 2));
        else if (step(w, FRAME)) break;
      } else {
        good = 0;
        if (step(w, FRAME)) break;
      }
    }
    known.set(key, answer);
    return answer;
  };
}

/** Eine Strecke nur mit diesem Abschnitt, Zik läuft schon mit dem Tempo nach `done` Hindernissen */
function only(part: Part, level: number, done: number, seed: number): World {
  const w = newWorld(seed);
  for (const i of w.items) i.at = FREE;
  for (const l of w.land) l.at = FREE;
  Object.assign(w, { landEnd: -240, nextAt: 400, level, y: level * RISE, view: level * RISE, score: done, speed: speedAt(done), placed: done });
  for (let at = -240; at < 400; at += LAND_W) Object.assign(w.land.find((l) => l.at === FREE)!, { at: Math.min(at, 400 - LAND_W), y: w.y });
  w.landEnd = 400;
  place(w, part);
  // nur was gebraucht wird, dann geht das Ausprobieren schnell
  return { ...w, items: w.items.filter((i) => i.at !== FREE), land: w.land.filter((l) => l.at !== FREE) };
}

const LEVELS: Record<Part, number[]> = {
  one: [0, 4], two: [0, 4], stairs: [0, 2], pillars: [0, 4], climb: [0, 2], spring: [0, 1], down: [1, 2, 3, 4],
};

test.each(PARTS)('Abschnitt %s ist bei jedem Tempo zu schaffen', (part) => {
  for (const done of [0, 10, 45])
    for (const level of LEVELS[part])
      for (let seed = 1; seed <= 3; seed++) {
        const w = only(part, level, done, seed * 7919);
        const end = w.nextAt - 5;
        w.nextAt = Infinity;
        // sechs Bilder = ein Zehntel einer Sekunde Spielraum für jeden Tipp, am Anfang doppelt so viel
        const room = done < 5 ? 10 : 6;
        expect([part, done, level, seed, solver(room, 0)(w, end) >= 0]).toEqual([part, done, level, seed, true]);
      }
});

/** Spielt mit etwas Voraussicht */
function play(seed: number, seconds: number, each?: (w: World) => void): World {
  const w = newWorld(seed);
  const plan = solver(4, 640);
  const run = (frames: number) => {
    for (; frames > 0 && !w.crash; frames--) {
      step(w, FRAME);
      each?.(w);
    }
  };
  while (w.time < seconds && !w.crash) {
    const wait = w.grounded ? plan(w) : 9999;
    run(w.grounded ? Math.min(wait, 20) : 1);
    if (wait > 20) continue;
    press(w);
    release(w);
    run(1);
  }
  return w;
}

test('Strecke: ganz spielbar, geht hinauf und hinunter, alles kommt vor, nirgends fehlt Boden', () => {
  const kinds = new Set<Kind>();
  for (let seed = 1; seed <= 2; seed++) {
    let highest = 0;
    let back = 0;
    let level = 0;
    const w = play(seed * 999, 60, (now) => {
      for (const i of now.items) if (i.at !== FREE) kinds.add(i.kind);
      highest = Math.max(highest, now.level);
      if (now.level === 0 && level > 0) back++;
      level = now.level;
      // es liegen immer genug Boden-Stücke bereit
      expect(now.landEnd).toBeGreaterThanOrEqual(now.nextAt - 0.01);
    });
    expect([seed, w.crash, Math.round(w.time)]).toEqual([seed, false, 60]);
    expect(w.score).toBeGreaterThan(40);
    expect(highest).toBeGreaterThanOrEqual(3);
    expect(back).toBeGreaterThanOrEqual(3);
  }
  expect([...kinds].sort()).toEqual((Object.keys(SIZE) as Kind[]).sort());
});

test('Das Spiel wird schneller und ist schon am Anfang flotter als früher', () => {
  expect(speedAt(0)).toBeGreaterThan(165 * 1.3);
  expect(speedAt(20)).toBeGreaterThan(speedAt(0));
  expect(speedAt(1000)).toBe(speedAt(500));
});

test('Finger liegen lassen: Zik springt nach jeder Landung weiter', () => {
  const w = newWorld(3);
  for (const i of w.items) i.at = FREE;
  press(w);
  let jumps = 0;
  for (let i = 0; i < 90; i++) {
    const stood = w.grounded;
    step(w, FRAME);
    if (stood && !w.grounded) jumps++;
  }
  expect(jumps).toBeGreaterThanOrEqual(2);
  release(w);
  for (let i = 0; i < 40; i++) step(w, FRAME);
  expect(w.grounded).toBe(true);
});

test('Ohne Tippen läuft Zik gegen das erste Hindernis', () => {
  const w = newWorld(3);
  while (!w.crash && w.time < 10) step(w, FRAME);
  expect(w.crash).toBe(true);
  expect(w.score).toBe(0);
});

test('Beim allerersten Sprung wartet das Spiel vor dem Kristall auf den Tipp', () => {
  const w = newWorld(5, true);
  for (let i = 0; i < 600; i++) step(w, FRAME);
  expect(w.waiting).toBe(true);
  expect(w.crash).toBe(false);
  press(w);
  release(w);
  for (let i = 0; i < 40; i++) step(w, FRAME);
  expect(w.waiting).toBe(false);
  expect(w.teach).toBe(false);
  expect(w.crash).toBe(false);
  expect(w.score).toBe(1);
});

test('Zu frühe Tipps beim allerersten Sprung: Zik bleibt nie in der Luft stehen und kommt immer über den Kristall', () => {
  for (let tap = 0; tap < 100; tap++) {
    for (const held of [0, 6, 40]) {
      const w = newWorld(7, true);
      const past = Math.min(...w.items.filter((i) => i.at !== FREE).map((i) => i.at)) + SIZE.spike.w + 20;
      for (let frame = 0; w.dist < past && !(w.waiting && frame > tap + held); frame++) {
        if (frame === tap) press(w);
        if (frame === tap + held) release(w);
        const crash = step(w, FRAME);
        expect({ tap, held, frame, crash, stuck: w.waiting && !w.grounded }).toMatchObject({ crash: false, stuck: false });
      }
      // hat der frühe Tipp nicht gezählt, steht jetzt „Jetzt tippen“ da, und der nächste Tipp klappt
      if (w.waiting) press(w);
      release(w);
      while (w.dist < past) expect({ tap, held, crash: step(w, FRAME) }).toEqual({ tap, held, crash: false });
      expect(w.teach).toBe(false);
    }
  }
});
