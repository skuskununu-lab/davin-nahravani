/**
 * „Danke“, „Hallo“, „Ok“ im Chat sind kein Outfit-Wunsch (Davin 23.12.: günstiger ohne schlechtere Qualität):
 * Die App antwortet selbst. Vorher kamen 3 neue Outfits, die alten waren weg und eine Tagesrunde verbraucht.
 * Bewusst nur ganze Nachrichten aus diesen Wörtern; alles andere geht wie immer an die KI.
 */
const WORDS = {
  hello: 'hallo hi hey hello moin servus',
  thanks: 'danke dankeschön dank thanks thank thx merci',
  ok: 'ok okay super perfekt perfect great toll klasse 👍 🙏',
};
/** dürfen dabeistehen: „vielen lieben Dank“, „thank you so much“ */
const FILLER = 'vielen lieben sehr schön dir you so very much'.split(' ');

export type SmallTalk = keyof typeof WORDS;

export function smallTalk(text: string): SmallTalk | null {
  const words = text
    .toLowerCase()
    .replace(/[\u{1f3fb}-\u{1f3ff}\ufe0f]/gu, '')
    .replace(/(👍|🙏)/gu, ' $1 ')
    .split(/[\s.,!;:–-]+/)
    .filter(Boolean);
  const kinds = words.map((w) => (Object.keys(WORDS) as SmallTalk[]).find((k) => WORDS[k].split(' ').includes(w)));
  if (words.some((w, i) => !kinds[i] && !FILLER.includes(w))) return null;
  return (['thanks', 'ok', 'hello'] as const).find((k) => kinds.includes(k)) ?? null;
}
