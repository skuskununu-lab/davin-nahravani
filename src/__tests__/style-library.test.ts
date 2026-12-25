/**
 * Stil-Sammlung für Fotos und eigene Worte (Davin 24.12.: „Auch ausgefallene Stile muss die kennen“).
 * @jest-environment node
 */
import { STYLES } from '@/data/options';
import { STYLE_GUIDE } from '@/data/styleGuide';
import { chipsNamed, researchedStyle, STYLE_LIBRARY, STYLE_NAMES, styleGuideFor, stylesNamed } from '@/data/styleLibrary';
import { buildSystemPrompt, buildUserText, guideFor } from '@/services/ai/claude-stylist.server';
import { defaultRequest } from '@/services/types';

const first = (text: string) => stylesNamed(text)[0]?.name ?? '';
const request = { ...defaultRequest(), gender: 'men' as const };
const images = [{ base64: 'AAAA', mimeType: 'image/png' }];

it('jeder Stil der Sammlung findet sich über seinen eigenen Namen', () => {
  expect(STYLE_LIBRARY.length).toBeGreaterThan(70);
  STYLE_LIBRARY.forEach((s) =>
    expect([s.name, stylesNamed(s.name).map((f) => f.name)]).toEqual([s.name, expect.arrayContaining([s.name])]),
  );
  STYLE_LIBRARY.forEach((s) => s.chips.forEach((c) => expect(STYLES).toContain(c)));
  expect(new Set(STYLE_LIBRARY.map((s) => s.name)).size).toBe(STYLE_LIBRARY.length);
});

it('erkennt ausgefallene Stile auf Deutsch und Englisch', () => {
  const cases: [string, RegExp][] = [
    ['STYLE: Goth', /goth/i],
    ['Punk mit Nieten', /punk/i],
    ['Opium style wie Playboi Carti', /opium/i],
    ['Steampunk', /steampunk/i],
    ['Cottagecore', /cottage/i],
    ['Western mit Cowboystiefeln', /western/i],
    ['Y2K', /y2k/i],
    ['Harajuku', /harajuku|decora/i],
    ['Lolita', /lolita/i],
    ['Rave Outfit für Techno', /techno|rave/i],
    ['Old Money', /old money/i],
    ['German rap streetwear', /german rap/i],
    ['Gorpcore', /gorpcore/i],
  ];
  cases.forEach(([text, name]) => expect([text, first(text)]).toEqual([text, expect.stringMatching(name)]));
});

it('normale Wünsche lösen keinen falschen Stil aus', () => {
  [
    'etwas wärmer bitte',
    'nur schwarze Sachen',
    'Outfit für die Schule',
    'eine breite Hose',
    'bitte ohne Mütze',
    'für ein Date',
  ].forEach((t) => expect([t, stylesNamed(t).map((s) => s.name)]).toEqual([t, []]));
});

it('Namen von Promis sind kein Stil (Regel 9)', () => {
  ['wie Kylie Jenner', 'Kim Kardashian', 'Kanye West', 'Hailey Bieber', 'Kendall', 'Steve Jobs', 'Haftbefehl'].forEach((t) =>
    expect([t, stylesNamed(t).map((s) => s.name)]).toEqual([t, []]),
  );
});

it('liest den Stil aus der Recherche, auch aus älteren Notizen ohne feste Zeile', () => {
  expect(researchedStyle('**STYLE:** Goth; Western\nPalette: black')).toMatch(/^Goth; Western/);
  expect(researchedStyle('Style name: Gorpcore\nPalette: …')).toBe('Gorpcore');
  expect(first(researchedStyle('German rap street style: Tech Fleece, track pants.'))).toMatch(/german rap/i);
  expect(researchedStyle(undefined)).toBe('');
  expect(chipsNamed('open')).toEqual([]);
});

it('die Anweisung für Fotos ist kürzer als vorher (nicht teurer) und nennt nur die passenden Stile', () => {
  const old = buildSystemPrompt('de');
  const guide = guideFor({ locale: 'de', request, images }, request, 'STYLE: Goth; Western');
  const now = buildSystemPrompt('de', guide);
  expect(now.length).toBeLessThan(old.length);
  expect(now).toMatch(/- Goth/);
  expect(now).toMatch(/- Western/);
  expect(now).not.toContain('- Old money');
  // Regeln, die immer gelten, bleiben in beiden gleich
  ['Always top, bottom and shoes', 'Shoes are chosen for each outfit on their own', 'Women-only garment types'].forEach(
    (rule) => {
      expect(old).toContain(rule);
      expect(now).toContain(rule);
    },
  );
  // ein Stil, den die Sammlung nicht kennt: die ganze Liste bleibt da
  expect(styleGuideFor('Astronauten Look', true, true)).toContain('Other styles you know');
});

it('nur Knöpfe getippt: genau die Anweisung von vorher', () => {
  expect(guideFor({ locale: 'de', request }, request)).toBeNull();
  expect(guideFor({ locale: 'de', request, message: 'etwas wärmer' }, request)).toBeNull();
  expect(buildSystemPrompt('de')).toContain(STYLE_GUIDE);
});

it('Fotos: gleiche Bildsprache statt Kopie (Davin 25.12.), verschiedene Fotos bekommen je ein Outfit', () => {
  const text = buildUserText({ locale: 'de', request, images }, request);
  expect(text).toContain('never rebuild a photographed outfit piece by piece');
  expect(text).toContain('What repeats across the photos is the core');
  expect(text).toContain('give each photo its own outfit');
  expect(STYLE_NAMES.length).toBeLessThan(1700);
});
