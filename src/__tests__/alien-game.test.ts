/** Spiel „Zik rennt“: jede Hindernis-Folge ist bei jedem Tempo mit fairem Spielraum zu schaffen. */
import { newWorld, PATTERNS, place, press, scoreOf, step, type World } from '@/components/game/engine';

const FRAME = 1 / 60;
const copy = (w: World): World => ({ ...w, slots: w.slots.map((s) => ({ ...s })) });

/** Spielt ein Stück mit festen Tipp-Zeiten (in Bildern) und ohne neue Hindernisse; true = heil angekommen */
function survives(start: World, taps: number[], frames: number): boolean {
  const w = copy(start);
  for (let f = 0; f < frames; f++) {
    if (taps.includes(f)) press(w);
    if (step(w, FRAME, false)) return false;
  }
  return true;
}

/** Sucht Tipp-Zeiten, bei denen jeder einzelne Tipp auch `slack` Bilder früher oder später noch klappt */
function fairSolution(start: World, frames: number, slack: number, taps: number[] = [], from = 0): number[] | null {
  const ok = taps.every((_, i) =>
    [-slack, slack].every((d) => survives(start, taps.map((t, j) => (j === i ? t + d : t)), Math.min(frames, taps[i] + 40))),
  );
  if (!ok) return null;
  if (survives(start, taps, frames)) {
    const fair = taps.every((_, i) => [-slack, slack].every((d) => survives(start, taps.map((t, j) => (j === i ? t + d : t)), frames)));
    return fair ? taps : null;
  }
  if (taps.length >= 5) return null;
  // der nächste Tipp muss vor dem Zusammenstoß kommen
  const w = copy(start);
  let crash = 0;
  for (; crash < frames; crash++) {
    if (taps.includes(crash)) press(w);
    if (step(w, FRAME, false)) break;
  }
  for (let t = crash - 1; t >= from; t -= 2) {
    const found = fairSolution(start, frames, slack, [...taps, t], t + 12);
    if (found) return found;
  }
  return null;
}

describe('Hindernisse', () => {
  // Tempo am Anfang, nach etwa 20 s, 1 min und ganz am Ende
  const times = [0, 20, 60, 600];
  PATTERNS.forEach((p, i) => {
    test(`Folge ${i} (${p.pieces.map(([k]) => k).join(', ')}) ist fair`, () => {
      // eine Stufe kommt erst ab einer bestimmten Zeit
      for (const time of times.filter((t) => t >= p.level * 13)) {
        const w = newWorld(1);
        w.time = time;
        step(w, FRAME, false);
        const end = place(w, p, w.dist + w.speed * 0.7);
        const frames = Math.ceil((end - w.dist) / w.speed / FRAME) + 20;
        expect([time, fairSolution(w, frames, 3)]).toEqual([time, expect.any(Array)]);
      }
    });
  });
});

/** Schaut `ahead` Bilder voraus: gibt die Bilder zurück, in denen getippt werden muss (null = kein Weg) */
function plan(from: World, depth: number, ahead: number): number[] | null {
  const w = copy(from);
  const spots: [number, World][] = [];
  let f = 0;
  for (; f < ahead; f++) {
    if (w.grounded) spots.push([f, copy(w)]);
    if (step(w, FRAME, false)) break;
  }
  if (f === ahead) return [];
  if (depth === 0) return null;
  // ein Sprung dauert gut 30 Bilder: früher zu springen hilft nicht
  for (const [at, spot] of spots.filter(([n]) => n >= f - 45).reverse()) {
    press(spot);
    if (step(spot, FRAME, false)) continue;
    const next = plan(spot, depth - 1, 60);
    if (next) return [at, ...next.map((n) => at + 1 + n)];
  }
  return null;
}

test.each([1, 2, 3, 4])('Zufalls-Strecke %i ist zwei Minuten lang zu schaffen', (seed) => {
  const w = newWorld(seed * 999);
  let taps: number[] = [];
  for (let f = 0; f < 60 * 120; f++) {
    if (!taps.length && w.grounded && f % 4 === 0) taps = (plan(w, 4, 50) ?? []).map((n) => f + n);
    if (taps[0] === f) {
      press(w);
      taps.shift();
    }
    if (step(w, FRAME)) throw new Error(`Zusammenstoß nach ${w.time.toFixed(1)} s`);
  }
  expect(scoreOf(w)).toBeGreaterThan(1200);
});

test('Ohne Tipp endet das Spiel am ersten Hindernis, ein Tipp springt', () => {
  const w = newWorld(3);
  let hit = false;
  for (let f = 0; f < 900 && !hit; f++) hit = step(w, FRAME);
  expect(hit).toBe(true);
  const j = newWorld(3);
  press(j);
  for (let f = 0; f < 12; f++) step(j, FRAME);
  expect(j.y).toBeGreaterThan(40);
});
