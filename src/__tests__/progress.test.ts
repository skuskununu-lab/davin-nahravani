import { emptySteps, progressOf, startProgress, STEPS, currentProgress } from '@/state/progress';

let current = progressOf(emptySteps());
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const read = () => (current = currentProgress());

describe('Fortschritt aus echten Schritten', () => {
  it('fängt bei 0 an und ist erst bei 100, wenn wirklich alles fertig ist', () => {
    const report = startProgress();
    expect(read()).toMatchObject({ active: true, step: 'style', percent: 0 });
    report.finish('style');
    report.step('search', 12, 12);
    report.step('check', 12, 12);
    report.step('build', 3, 3);
    expect(read().percent).toBe(95);
    expect(current.step).toBe('images');
    report.finish('images');
    expect(read()).toMatchObject({ step: 'done', percent: 100, limit: 100 });
    // „fertig“ ist kurz zu sehen, dann verschwindet der Balken
    jest.runAllTimers();
    expect(read().active).toBe(false);
  });

  it('läuft nie rückwärts und nie über den laufenden Teilschritt hinaus', () => {
    const report = startProgress();
    let before = read();
    const go = (f: () => void) => {
      f();
      const next = read();
      expect(next.percent).toBeGreaterThanOrEqual(before.percent);
      // so weit durfte der Balken laufen: höchstens bis zur nächsten echten Meldung
      expect(next.percent).toBeGreaterThanOrEqual(before.limit - 0.001);
      before = next;
    };
    go(() => report.finish('style'));
    for (let i = 1; i <= 6; i++) go(() => report.step('search', i, 12));
    // geprüft wird schon, während noch gesucht wird
    go(() => report.step('check', 1, 12));
    for (let i = 7; i <= 12; i++) go(() => report.step('search', i, 12));
    for (let i = 2; i <= 12; i++) go(() => report.step('check', i, 12));
    for (let i = 1; i <= 3; i++) go(() => report.step('build', i, 3));
    report.step('check', 2, 12);
    expect(read().percent).toBe(before.percent);
  });

  it('eine alte Anfrage ändert den Balken der neuen nicht', () => {
    const old = startProgress();
    old.finish('style');
    const next = startProgress();
    expect(read().percent).toBe(0);
    old.step('search', 5, 5);
    old.stop();
    expect(read()).toMatchObject({ active: true, percent: 0 });
    next.stop();
    expect(read().active).toBe(false);
  });

  it('die Anteile ergeben zusammen 100', () => {
    const steps = emptySteps();
    STEPS.forEach((s) => (steps[s].done = 1));
    expect(progressOf(steps).percent).toBe(100);
  });
});
