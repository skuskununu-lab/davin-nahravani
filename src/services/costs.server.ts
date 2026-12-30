/**
 * Echte KI-Kosten und Notbremse (Davin 29.12. und 30.12.). Einheit: Tausendstel US-Cent (ganze Zahlen).
 *
 * Bevor etwas kostet, merkt der Server den geschätzten Höchstbetrag vor (hold), nach der Antwort bucht er auf den echten
 * Betrag um (saveCosts). So sehen gleichzeitige Anfragen einander, und wer die App mittendrin schließt, zählt trotzdem.
 *  cost:<Tag>:all    Zähler der Notbremse für alle zusammen, samt Vorgemerktem
 *  cost:<Monat>      je Konto (angemeldet) oder Gerät der Verbrauch für den Kostendeckel, dazu Google- und Channel3-Suchen
 *  costs:<Tag>       Tabelle für den Posteingang (inbox+api.ts), ohne Personendaten
 * Lehnt Upstash einen Befehl ab, trägt ihn der Server später nach. Kommt gar keine Antwort, ist offen, ob er angekommen ist:
 * dann schickt der Server ihn nicht noch einmal, sondern vergleicht später mit der Tabelle, die nie doppelt zählt.
 */
import { centsFor, CHANNEL3_CENTS, CHANNEL3_FREE, SEARCH_CENTS, SEARCHES_FREE } from '@/services/ai/aiCost';
import { hashOf } from '@/services/inbox.server';
import { AI_DAY_CENTS, OUTAGE_CENTS, quotaMonth, RESERVE_CENTS } from '@/services/limits';
import { scope, type RequestScope } from '@/services/requestScope.server';
import { serverMemory } from '@/services/serverMemory.server';
import { STAT_DAYS_KEPT } from '@/services/stats.shared';
import { expireOnce, hasUpstash, upstash, type UpstashAnswer } from '@/services/upstash.server';

const DAY_S = 24 * 60 * 60;
const TIMEOUT_MS = 3_000;

export const costDayKey = (now: Date) => `costs:${now.toISOString().slice(0, 10)}`;
const monthKey = (now: Date) => `cost:${quotaMonth(now)}`;
/** Zähler heißen „Schlüssel“ oder „Schlüssel Feld“ */
export const dayId = (now: Date) => `cost:${now.toISOString().slice(0, 10)}:all`;

/** Cent → Tausendstel Cent */
const milli = (cents: number) => Math.round(cents * 1000);

/** Suchen, die erst nach einem Gratis-Kontingent im Monat Geld kosten: Feld → [frei, danach Cent je Suche] */
const METERED: Record<string, [free: number, cents: number]> = {
  google: [SEARCHES_FREE, SEARCH_CENTS],
  channel3: [CHANNEL3_FREE, CHANNEL3_CENTS],
};

const put = (map: Map<string, number>, id: string, n: number) => {
  const sum = (map.get(id) ?? 0) + n;
  if (sum) map.set(id, sum);
  else map.delete(id);
};

const memory = serverMemory('costs', () => ({
  /** noch nicht im gemeinsamen Zähler; ohne Upstash: alles, was dieser Server gesehen hat */
  own: new Map<string, number>(),
  /** gerade unterwegs zum gemeinsamen Zähler */
  away: new Map<string, number>(),
  /** Notbremse, ohne Antwort geblieben: vorgemerkt für laufende Anfragen … */
  doubtful: new Map<string, number>(),
  /** … und echte Beträge fertiger Anfragen, die noch mit der Tabelle verglichen werden */
  unproven: new Map<string, number>(),
  /** letzter bekannter Stand der gemeinsamen Notbremse */
  known: { id: '', total: 0 },
  /**
   * Tabelle: „Tag Feld“ → Summe dieses Servers. Geschickt wird immer die ganze Summe mit einer Kennung des Servers, und
   * ZADD GT behält die größte. Darum darf dieselbe Meldung mehrmals ankommen, auch in falscher Reihenfolge.
   */
  table: new Map<string, number>(),
  unsaved: new Set<string>(),
  serverId: '',
}));
const { own, away, doubtful, unproven, table, unsaved } = memory;

/** Abzüge, die unterwegs sind, können schon angekommen sein: nicht noch einmal abziehen */
const waiting = (id: string) =>
  (own.get(id) ?? 0) + Math.max(0, away.get(id) ?? 0) + (doubtful.get(id) ?? 0) + (unproven.get(id) ?? 0);
const note = (day: string, field: string, n: number) => {
  const id = `${day} ${field}`;
  table.set(id, (table.get(id) ?? 0) + n);
  unsaved.add(id);
};

export function resetCostMemory(): void {
  [own, away, doubtful, unproven, table, unsaved].forEach((m) => m.clear());
  memory.known = { id: '', total: 0 };
  memory.serverId = '';
}

/** Rechnung einer Anfrage */
export interface Bill {
  now: Date;
  /** wo gezählt wird: Notbremse, dazu Konto oder Gerät */
  ids: string[];
  /** so viel ist vorgemerkt */
  held: number;
  /** so viel vielleicht: Upstash hat nicht geantwortet */
  doubtful: number;
  /** ab so viel Cent am Tag ist Pause; der Admin wird nie gebremst */
  limit: number;
}

/** person = „u:<Konto>“ oder „d:<Gerät>“, null = nur die Notbremse zählt mit; extra = Cent über der Notbremse */
export const newBill = (person: string | null, extra: number, now: Date): Bill => ({
  now,
  ids: [dayId(now), ...(person ? [`${monthKey(now)} ${person}`] : [])],
  held: 0,
  doubtful: 0,
  limit: AI_DAY_CENTS + extra,
});

const increase = (id: string, n: number): string[] => {
  const [key, field] = id.split(' ');
  return field ? ['HINCRBY', key, field, String(n)] : ['INCRBY', key, String(n)];
};
const expiry = (ids: string[]) => [...new Set(ids.map((id) => id.split(' ')[0]))].flatMap((key) => expireOnce(key, 35 * DAY_S));

/** Betrag vormerken: diese Befehle mitschicken … */
export const holdCommands = (bill: Bill, cents: number): string[][] => [
  ...bill.ids.map((id) => increase(id, milli(cents))),
  ...expiry(bill.ids),
];

/** … und mit den Antworten darauf nachsehen, wie viel jetzt gebucht ist (samt diesem Betrag, in Cent) */
export function holdResult(bill: Bill, cents: number, answers: UpstashAnswer[]): { tooMuch: boolean; person: number } {
  const amount = milli(cents);
  const lost = hasUpstash() && !answers.length;
  bill[lost ? 'doubtful' : 'held'] += amount;
  if (lost) put(doubtful, bill.ids[0], amount);
  let alone = false;
  const [all, person = 0] = bill.ids.map((id, i) => {
    const shared = Number(answers[i]?.result ?? NaN);
    const isDay = i === 0;
    if (Number.isFinite(shared)) {
      if (isDay) memory.known = { id, total: shared };
      return shared + waiting(id);
    }
    if (!lost) put(own, id, amount);
    if (isDay) alone = hasUpstash();
    return waiting(id) + (isDay && memory.known.id === id ? memory.known.total : 0);
  });
  // ohne den gemeinsamen Zähler darf jeder Server nur noch einen kleinen Rest ausgeben
  const rest = OUTAGE_CENTS + bill.limit - AI_DAY_CENTS;
  const tooMuch = all > bill.limit * 1000 || (alone && waiting(bill.ids[0]) > rest * 1000);
  if (tooMuch)
    console.error(`[kosten] Notbremse: ${Math.round(all / 1000)} US-Cent gebucht${alone ? ', Upstash antwortet nicht' : ''}`);
  return { tooMuch, person: person / 1000 };
}

/** mitten in einer Anfrage: vor einer Channel3-Suche. false = die Notbremse ist zu */
export async function holdChannel3(): Promise<boolean> {
  const s = scope();
  if (s.bill && Number.isFinite(s.bill.limit)) {
    const answers = await upstash(holdCommands(s.bill, CHANNEL3_CENTS), TIMEOUT_MS);
    if (holdResult(s.bill, CHANNEL3_CENTS, answers ?? []).tooMuch) return false;
  }
  s.channel3++;
  return true;
}

/** nach der Antwort: vom vorgemerkten auf den echten Betrag umbuchen */
export async function saveCosts(s: RequestScope, route: string): Promise<void> {
  const { bill } = s;
  if (!bill || !(bill.held || bill.doubtful || s.calls.length || s.channel3)) return;
  const { now } = bill;
  const day = costDayKey(now);
  let cents = 0;
  let unsure = false;
  s.calls.forEach((call) => {
    // Fehlermeldungen berechnet Google nicht
    if (call.status && call.status >= 400) return;
    const ct = centsFor([call], now);
    if (ct === null) console.warn(`[kosten] kein Preis für ${call.model} hinterlegt (aiCost.ts)`);
    // abgebrochen oder ohne Verbrauchsangabe: kann trotzdem etwas gekostet haben
    if (ct === null || !call.in) unsure = true;
    cents += ct ?? 0;
  });
  const real = milli(cents);
  const guess = unsure ? Math.max(0, milli(RESERVE_CENTS[route] ?? 0) - real) : 0;
  if (s.calls.length) {
    note(day, route, real);
    // eine Outfit-Runde braucht viele Foto-Pakete: deren Anzahl sagt nichts
    if (route !== 'photo-check') note(day, `${route}:n`, 1);
  }
  if (guess) note(day, 'unsure', guess);
  if (bill.doubtful) {
    // das Vormerken blieb ohne Antwort: der echte Betrag kommt über die Tabelle in die Notbremse
    put(doubtful, dayId(now), -bill.doubtful);
    put(unproven, dayId(now), real + guess);
    bill.ids.forEach((id) => put(own, id, -bill.held));
  } else bill.ids.forEach((id) => put(own, id, real + guess - bill.held));
  bill.held = bill.doubtful = 0;
  for (const [name, n] of [
    ['google', s.searches],
    ['channel3', s.channel3],
  ] as const) {
    if (!n) continue;
    note(day, `${name}:n`, n);
    put(own, `${monthKey(now)} ${name}`, n);
    if (!hasUpstash()) metered(`${monthKey(now)} ${name}`, n, own.get(`${monthKey(now)} ${name}`)!, now);
  }
  if (hasUpstash()) return flush(now);
  // die Tabelle gibt es nur mit Upstash, vergangene Tage und Monate braucht niemand mehr
  table.clear();
  unsaved.clear();
  own.forEach((_, id) => id >= dayId(now) || id.startsWith(`${monthKey(now)} `) || own.delete(id));
}

/** Suchen über dem Gratis-Kontingent kosten Geld. total = Stand im Monat, n = davon gerade dazugekommen */
function metered(id: string, n: number, total: number, now: Date): boolean {
  const name = id.split(' ')[1];
  if (!METERED[name]) return false;
  const [free, cents] = METERED[name];
  const paid = milli(Math.min(n, Math.max(0, total - free)) * cents);
  if (!paid) return false;
  note(costDayKey(now), name, paid);
  put(own, dayId(now), paid);
  return true;
}

/** alles, was dieser Server noch schuldet, in den gemeinsamen Zähler und in die Tabelle */
async function flush(now: Date): Promise<void> {
  const today = dayId(now);
  // die Notbremse eines vergangenen Tages braucht niemand mehr
  for (const map of [own, unproven]) map.forEach((_, id) => id < today && !id.includes(' ') && map.delete(id));
  const batch = [...own];
  own.clear();
  batch.forEach(([id, n]) => put(away, id, n));
  // Zufallszahlen gibt es auf dem Server erst während einer Anfrage
  memory.serverId ||= Math.random().toString(36).slice(2, 10);
  const rows = new Map<string, [field: string, sum: number][]>();
  unsaved.forEach((id) => {
    const [day, field] = id.split(' ');
    rows.set(day, [...(rows.get(day) ?? []), [field, table.get(id)!]]);
  });
  const days = [...rows];
  const commands = [
    ...batch.map(([id, n]) => increase(id, n)),
    ...days.map(([day, fields]) => [
      'ZADD',
      day,
      'GT',
      ...fields.flatMap(([f, sum]) => [String(sum), `${f}@${memory.serverId}`]),
    ]),
  ];
  const debt = unproven.get(today) ?? 0;
  if (debt) commands.push(['ZRANGE', costDayKey(now), '0', '-1', 'WITHSCORES'], ['GET', today]);
  if (!commands.length) return;
  const answers = await upstash(
    [...commands, ...expiry(batch.map(([id]) => id)), ...days.flatMap(([day]) => expireOnce(day, STAT_DAYS_KEPT * DAY_S))],
    TIMEOUT_MS,
  );
  let more = false;
  batch.forEach(([id, n], i) => {
    put(away, id, -n);
    const answer = answers?.[i];
    if (answer && !answer.error) more = metered(id, n, Number(answer.result), now) || more;
    else if (answer) put(own, id, n);
    else if (id === today && n > 0) put(unproven, id, n);
  });
  days.forEach(([day, fields], i) => {
    if (!answers || answers[batch.length + i]?.error) return;
    fields.forEach(([field, sum]) => {
      const id = `${day} ${field}`;
      if (table.get(id) !== sum) return;
      unsaved.delete(id);
      if (day < costDayKey(now)) table.delete(id);
    });
  });
  const [sums, brake] = debt && answers ? answers.slice(commands.length - 2) : [];
  if (sums?.result && brake && !brake.error) {
    // fehlt in der Notbremse etwas, das in der Tabelle steht? Höchstens den eigenen Teil nachtragen
    const missing = milli(dayCents(costTable(sums.result))) - Number(brake.result);
    put(unproven, today, -debt);
    if (missing > 0) put(own, today, Math.min(missing, debt));
    more = more || missing > 0;
  }
  if (more) await flush(now);
}

/** Antwort auf ZRANGE costs:<Tag> … WITHSCORES: Feld → Summe über alle Server */
export function costTable(result: unknown): Record<string, number> {
  const sums: Record<string, number> = {};
  Object.entries(hashOf(result)).forEach(([member, sum]) => {
    const field = member.split('@')[0];
    sums[field] = (sums[field] ?? 0) + (Number(sum) || 0);
  });
  return sums;
}

/** Kosten eines Tages in Cent, aus den Feldern der Tabelle („:n“ sind Anzahlen) */
export const dayCents = (fields: Record<string, number>): number =>
  Object.entries(fields).reduce((sum, [name, n]) => sum + (name.endsWith(':n') ? 0 : n), 0) / 1000;
