/** Look 2 und 3 rechnen erst weiter, wenn Look 1 zu sehen ist (Davin 24.12.: Tempo nach den 100 %) */
import { holdTurns, inTurn, releaseTurns } from '@/utils/inTurn';

const pause = (ms: number) => new Promise((go) => setTimeout(go, ms));

test('angehalten, bis die Fläche fertig ist', async () => {
  let ran = false;
  holdTurns(5_000);
  const job = inTurn(() => (ran = true));
  await pause(100);
  expect(ran).toBe(false);
  releaseTurns();
  await job;
  expect(ran).toBe(true);
});

test('meldet sich keine Fläche, geht es nach der Höchstzeit weiter', async () => {
  holdTurns(100);
  const started = Date.now();
  await inTurn(() => null);
  expect(Date.now() - started).toBeGreaterThanOrEqual(95);
});

test('hat die App gerade anderes zu tun (Foto-Prüfung für Look 3), kommt das zuerst dran', async () => {
  const order: string[] = [];
  const busy = (ms: number) => {
    for (const end = Date.now() + ms; Date.now() < end; );
  };
  const job = inTurn(() => order.push('Bild'));
  setTimeout(() => {
    busy(90);
    setTimeout(() => {
      busy(90);
      order.push('Prüfung');
    }, 0);
  }, 0);
  await job;
  expect(order).toEqual(['Prüfung', 'Bild']);
});
