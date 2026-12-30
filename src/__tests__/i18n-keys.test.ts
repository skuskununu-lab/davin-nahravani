/** Jeder Text gibt es auf Deutsch UND Englisch (gleiche Schlüssel). */
import de from '@/i18n/de';
import en from '@/i18n/en';

const keys = (o: object, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));

test('Deutsch und Englisch haben dieselben Texte', () => {
  expect(keys(en).sort()).toEqual(keys(de).sort());
});
