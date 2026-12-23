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

/** so lange kein weiteres Bild rechnen: gerade geht eine Seite auf */
export function holdTurns(ms: number): void {
  last = last.then(() => pause(ms));
}
