/**
 * Freistellen rechnet im selben Strang wie die ganze App. Laufen viele Bilder direkt hintereinander, steht die App
 * so lange still: kein Seitenwechsel, kein Tippen (Davin 24.12.: „auf der Startseite nochmal wartet“).
 * Darum immer nur ein Bild auf einmal, und dazwischen kommt die App kurz dran.
 */
const BREATH_MS = 16;
/**
 * Kommt die Pause so viel zu spät zurück, hatte die App noch anderes zu tun: dann noch eine, zusammen höchstens
 * YIELD_MS. Sonst warteten die Foto-Prüfungen für Look 2 und 3, bis alle Bilder von Look 1 gerechnet sind (24.12.).
 */
const LATE_MS = 40;
const YIELD_MS = 400;

const pause = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));
let last: Promise<unknown> = Promise.resolve();

async function breathe(): Promise<void> {
  const started = Date.now();
  let at = started;
  do {
    at = Date.now();
    await pause(BREATH_MS);
  } while (Date.now() - at > BREATH_MS + LATE_MS && Date.now() - started < YIELD_MS);
}

export function inTurn<T>(job: () => T): Promise<T> {
  const mine = last.then(breathe).then(job);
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
