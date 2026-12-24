/**
 * Freistellen rechnet im selben Strang wie die ganze App. Laufen viele Bilder direkt hintereinander, steht die App
 * so lange still: kein Seitenwechsel, kein Tippen (Davin 24.12.: „auf der Startseite nochmal wartet“).
 * Darum immer nur ein Bild auf einmal, und dazwischen kommt die App kurz dran.
 */
const BREATH_MS = 16;

const pause = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));
let last: Promise<unknown> = Promise.resolve();

export function inTurn<T>(job: () => T): Promise<T> {
  const mine = last.then(() => pause(BREATH_MS)).then(job);
  last = mine.catch(() => {});
  return mine;
}

let release = () => {};

/** Kein weiteres Bild rechnen, bis die neue Seite ihre Bilder zeigt (releaseTurns), höchstens so lange */
export function holdTurns(ms: number): void {
  const shown = new Promise<void>((go) => {
    release = go;
    setTimeout(go, ms);
  });
  last = last.then(() => shown);
}

/** eine Ausgelegt-Fläche ist komplett zu sehen: weiterrechnen */
export function releaseTurns(): void {
  release();
}
