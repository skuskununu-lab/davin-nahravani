/**
 * „Weitere Schuhe prüfen“ / „Weitere Teile prüfen“ (Davin 23.12.: „dass dann immer 3 neue Schuhe kommen“, bei allen Teilen):
 * sucht pro Tipp weiter, bis 3 neue Teile mit passendem Foto da sind oder nichts mehr übrig ist.
 * Sind es weniger, kommen stark gedrehte Paare dazu (Davin 24.12.: nur als Notlösung; beide Schuhe sind zu sehen).
 */
import type { Product } from '@/services/types';

import { needsRefresh } from './fresh';
import { photoMissing } from './photoData';
import { knownVerdict, turnedPhoto } from './photoVerdicts';
import { remoteProvider } from './remote';
import type { SizeWish } from './sizes';

const NEW_PER_TAP = 3;
/** Teile pro Prüf-Paket */
const PACK = 4;
/**
 * Kosten-Deckel pro Tipp: höchstens so viele Teile sieht die KI an (Schuhe: im Schnitt unter 1 ct).
 * 36 statt 24, weil Gemini Decision 2 mehr schräge Paare ablehnt (23.12.)
 */
export const MAX_PER_TAP = 36;
/** danach beginnt keine neue Runde mehr (die KI ist dann gerade sehr langsam) */
const NO_NEW_ROUND_AFTER_MS = 30_000;

/** Teile, zu denen die KI gerade nichts gesagt hat: kommen beim nächsten Tipp zuletzt dran */
const unanswered = new Set<string>();

export interface MoreOptions {
  /** neue Teile mit passendem Foto */
  found: number;
  /** angesehen und nicht passend (Foto passt nicht oder ausverkauft) */
  refused: number;
  /** ausverkauft (auch: in der gewünschten Größe) oder das Foto lädt nicht: gar nicht mehr anbieten */
  gone: string[];
  /** die KI hat zu keinem Teil geantwortet (Prüfung gerade nicht erreichbar) */
  down: boolean;
}

/** open = noch ungeprüfte Teile einer Art (und stark gedrehte Paare), beste zuerst. onFound meldet jedes neue Teil sofort. */
export async function findMoreOptions(
  open: Product[],
  wish: SizeWish,
  onFound: (ids: string[]) => void,
  max = MAX_PER_TAP,
): Promise<MoreOptions> {
  const provider = remoteProvider();
  const line = open
    .filter((p) => knownVerdict(p) === undefined)
    .sort((a, b) => Number(unanswered.has(a.id)) - Number(unanswered.has(b.id)));
  const gone: string[] = [];
  const answers = new Map<string, boolean>();
  const hits = () => [...answers.values()].filter(Boolean).length;
  let enough = () => {};
  const done = new Promise<void>((r) => (enough = r));
  const note = (part: Map<string, string | null>) => {
    // schon fertig gemeldet: die Liste nicht mehr verschieben, das Teil kommt beim nächsten Tipp
    if (hits() >= NEW_PER_TAP) return;
    const fresh = [...part].filter(([id, url]) => url && !answers.has(id)).map(([id]) => id);
    part.forEach((url, id) => answers.set(id, !!url));
    if (fresh.length) onFound(fresh);
    if (hits() >= NEW_PER_TAP) enough();
  };
  // beim letzten Tipp noch im Hintergrund fertig geworden: sofort da, ohne KI
  note(new Map(open.map((p) => [p.id, knownVerdict(p)] as const).filter((e): e is [string, string] => typeof e[1] === 'string')));
  let asked = 0;
  let silent = 0;
  const checkPack = async () => {
    const pack: Product[] = [];
    const known = new Set<string>();
    // erst nachsehen, was es noch gibt (kostenlos), dann erst die KI fragen
    while (pack.length < PACK && line.length) {
      const part = line.splice(0, PACK - pack.length);
      const stock = await provider.stock!(needsRefresh(part), wish);
      part.forEach((p) => (stock.get(p.id) === null ? gone.push(p.id) : pack.push(p)));
      stock.forEach((p, id) => p && known.add(id));
    }
    if (hits() >= NEW_PER_TAP) return;
    asked += pack.length;
    await provider.pickPhotos!(pack, note);
    pack.forEach((p) => {
      if (knownVerdict(p) !== undefined) return;
      // der Server antwortet, aber das Foto lädt nicht → es liegt am Teil, nicht am Netz
      if (known.has(p.id) && photoMissing(p)) return gone.push(p.id);
      unanswered.add(p.id);
      silent++;
    });
  };
  // Pakete einer Runde laufen gleichzeitig. Von 10 Schuhen bestehen etwa 4 die Prüfung, von 10 anderen Teilen etwa 6
  const packs = Math.min(max / PACK, open[0]?.slot === 'shoes' ? 3 : 2);
  const started = Date.now();
  while (line.length && hits() < NEW_PER_TAP && asked < max && Date.now() - started < NO_NEW_ROUND_AFTER_MS) {
    // genug gefunden → sofort fertig; was dann noch läuft, wird gespeichert und ist beim nächsten Tipp schon da
    await Promise.race([done, Promise.all(Array.from({ length: packs }, checkPack))]);
  }
  let found = hits();
  let refused = answers.size - found + gone.length;
  // (max kleiner = die App sieht nur kurz von selbst nach, niemand hat getippt)
  if (max === MAX_PER_TAP && found < NEW_PER_TAP) {
    const turned = open.filter((p) => turnedPhoto(p) && !gone.includes(p.id)).slice(0, PACK);
    const stock = await provider.stock!(needsRefresh(turned), wish);
    gone.push(...turned.filter((p) => stock.get(p.id) === null).map((p) => p.id));
    const last = turned.filter((p) => stock.get(p.id) !== null).slice(0, NEW_PER_TAP - found);
    if (last.length) onFound(last.map((p) => p.id));
    found += last.length;
    refused -= last.filter((p) => answers.has(p.id)).length;
  }
  return { found, refused, gone, down: !answers.size && silent > 0 };
}
