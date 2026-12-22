/** Spiel „Zik rennt“: jeder Tipp in der angezeigten Sprung-Zone klappt, bei jedem Tempo. */
import {
  FREE,
  inZone,
  landAt,
  newWorld,
  press,
  SIZE,
  speedAt,
  step,
  zone,
  type Item,
  type Kind,
  type World,
} from '@/components/game/engine';

const FRAME = 1 / 60;
const KINDS = Object.keys(SIZE) as Kind[];

const next = (w: World): Item | undefined =>
  w.items.filter((i) => i.at !== FREE && i.at + SIZE[i.kind].w > w.dist).sort((a, b) => a.at - b.at)[0];

/** Spielt und tippt immer an derselben Stelle der Zone: 0 = so früh wie erlaubt, 1 = so spät wie erlaubt */
function play(seed: number, where: number, seconds: number, dt = FRAME): World {
  const w = newWorld(seed);
  while (w.time < seconds && !w.crash) {
    const item = next(w);
    if (item && w.grounded && item.jumpedAt < 0) {
      const goal = item.early + (item.late - item.early) * where;
      if (item.at - w.dist <= goal && inZone(w, item)) press(w);
    }
    step(w, dt);
  }
  return w;
}

test.each([0.02, 0.5, 0.9])('Tippen an der Stelle %f der Zone klappt drei Minuten lang', (where) => {
  for (let seed = 1; seed <= 25; seed++) {
    const w = play(seed * 7919, where, 180, 1 / 120);
    expect([seed, w.crash, Math.round(w.dist)]).toEqual([seed, '', expect.any(Number)]);
    expect(w.score).toBeGreaterThan(80);
  }
});

test('Die Zone ist lang genug zum Treffen, auch am Ende', () => {
  for (const kind of KINDS)
    for (const done of [0, 5, 10, 100]) {
      // doppelte Kristalle kommen erst nach acht Hindernissen
      if (kind === 'pair' && done < 8) continue;
      const v = speedAt(done);
      const [early, late] = zone(kind, v);
      expect([kind, done, (early - late) / v > 0.2]).toEqual([kind, done, true]);
    }
});

test('Strecke: am rechten Rand ist immer Boden oder eine Schlucht, es geht hinauf und hinunter, alle Hindernisse kommen vor', () => {
  const kinds = new Set<Kind>();
  const levels = new Set<number>();
  for (let seed = 1; seed <= 6; seed++) {
    const w = newWorld(seed * 999);
    while (w.time < 90) {
      const item = next(w);
      if (item && w.grounded && item.at - w.dist <= (item.early + item.late) / 2 && inZone(w, item)) press(w);
      if (step(w, FRAME)) throw new Error(`Zusammenstoß nach ${w.time.toFixed(1)} s`);
      for (const i of w.items) if (i.at !== FREE) kinds.add(i.kind);
      levels.add(w.level);
      // es liegen immer genug Boden-Stücke bereit
      expect(w.landEnd).toBeGreaterThanOrEqual(w.nextAt - 0.01);
      for (const x of [w.dist - 74, w.dist + 316, w.dist + 566]) {
        const pit = w.items.some((i) => i.kind === 'gap' && x >= i.at && x <= i.at + SIZE.gap.w);
        if (!pit && landAt(w, x) === FREE) throw new Error(`Loch im Boden nach ${w.time.toFixed(1)} s`);
      }
    }
  }
  expect([...kinds].sort()).toEqual([...KINDS].sort());
  expect(levels.size).toBe(3);
});

test('Zu früh und zu spät werden erkannt', () => {
  const late = newWorld(3);
  while (!late.crash) step(late, FRAME);
  expect(late.crash).toBe('late');
  const early = newWorld(3);
  const first = next(early)!;
  while (!early.crash) {
    if (first.jumpedAt < 0 && first.at - early.dist <= first.early + 45) press(early);
    step(early, FRAME);
  }
  expect(early.crash).toBe('early');
});

test('Beim allerersten Sprung wartet das Spiel in der Zone auf den Tipp', () => {
  const w = newWorld(5, true);
  for (let i = 0; i < 600; i++) step(w, FRAME);
  expect(w.waiting).toBe(true);
  expect(w.crash).toBe('');
  const first = next(w)!;
  expect(inZone(w, first)).toBe(true);
  press(w);
  for (let i = 0; i < 50; i++) step(w, FRAME);
  expect(w.waiting).toBe(false);
  expect(w.teach).toBe(false);
  expect(w.score).toBe(1);
});
