/**
 * Auf dem Handy läuft das Spiel in einer eigenen Umgebung: Von jedem Worklet kommen nur sein Quelltext und die Werte
 * aus `__closure` an. Im Browser und in den anderen Tests laufen dieselben Funktionen ganz normal, darum fiel dort nicht
 * auf, dass das Spiel auf dem iPhone nach etwa einer Sekunde die ganze App beendet hat (Davin 25.12.).
 */
import { runInThisContext } from 'vm';

import { newWorld, PARTS, place, press, release, step } from '@/components/game/engine';

type Worklet = { __initData?: { code: string }; __closure?: unknown };

/** so packt react-native-worklets einen Wert auf dem Handy aus (valueUnpacker) */
function unpack(value: unknown): unknown {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return value;
  const { __initData: source, __closure: known } = value as Worklet;
  if (source) return runInThisContext(source.code).bind({ __closure: unpack(known) });
  if (typeof value === 'function') throw new Error(`${value.name} ist kein Worklet`);
  const entries = Object.entries(value).map(([key, part]) => [key, unpack(part)]);
  return Array.isArray(value) ? entries.map(([, part]) => part) : Object.fromEntries(entries);
}

const game = { place, step, press, release };
const phone = unpack(game) as typeof game;

test.each(PARTS)('Abschnitt „%s“ entsteht auf dem Handy genau wie in den anderen Tests', (part) => {
  const [here, there] = [newWorld(5), newWorld(5)];
  place(here, part);
  phone.place(there, part);
  expect(there).toEqual(here);
});

test('eine ganze Runde läuft auf dem Handy genauso', () => {
  const [here, there] = [newWorld(3), newWorld(3)];
  for (let frame = 0; frame < 3600; frame++) {
    if (frame % 40 === 0) {
      press(here);
      phone.press(there);
    }
    if (frame % 40 === 5) {
      release(here);
      phone.release(there);
    }
    // nach einem Zusammenstoß einfach weiter, damit die Strecke lang genug wird
    here.crash = there.crash = false;
    step(here, 1 / 60);
    phone.step(there, 1 / 60);
  }
  expect(here.placed).toBeGreaterThan(20);
  expect(there).toEqual(here);
});
