/**
 * Idee 3 (Davin 24.12.: „mehr personalisierte Sachen“): den auf Fotos erkannten Stil merken – nur den Namen, nie das Foto.
 * @jest-environment node
 */
import { buildUserText, finishPlan } from '@/services/ai/claude-stylist.server';
import { demoProvider } from '@/services/products';
import { hintFor } from '@/data/styleReading';
import { byStyle } from '@/services/products/styleScore';
import { learnFromLooks, learnFromSave, learnFromText, topPreferences } from '@/services/taste';
import { defaultRequest, emptyTaste, type Product } from '@/services/types';

const request = { ...defaultRequest(), gender: 'men' as const, temperature: null };
const answer = (style: string, photos: number) =>
  finishPlan(
    { style, outfits: [{ title: 'Look', description: '', pieces: [{ type: 'jacket', query: 'Herren Jacke', maxPrice: null }] }] } as never,
    { locale: 'de', request, images: Array(photos).fill({ base64: 'AAAA', mimeType: 'image/png' }) },
    request,
    { ...demoProvider, defer: true },
    'gemini',
  );

it('der Server nennt nur Namen aus der Stil-Sammlung, je Foto höchstens einen', async () => {
  expect((await answer('Goth: black lace top, formal trousers', 1)).seenStyles).toEqual(['Goth']);
  expect((await answer('Photo 1: Goth. Photo 2: Western, suede jacket', 2)).seenStyles).toEqual(['Goth', 'Western']);
  expect(await answer('something nobody knows', 1)).not.toHaveProperty('seenStyles');
});

it('zählt ab dem zweiten Mal und steht dann als Vorliebe bei der KI, höchstens drei Namen', () => {
  const goth = { styles: { Goth: 1 }, traits: {}, colors: {} };
  const once = learnFromLooks(emptyTaste(), goth);
  expect(topPreferences(once).looks).toEqual([]);
  let taste = learnFromLooks(once, goth);
  expect(topPreferences(taste).looks).toEqual(['Goth']);
  const line = (request_: object = {}) =>
    /niche styles: ([^;]*);/.exec(buildUserText({ locale: 'de', request, taste, ...request_ }, { ...request, ...request_ }))![1];
  expect(line()).toBe('Goth');
  ['gorpcore', 'workwear', 'vintage'].forEach((n) => (taste = learnFromText(taste, n)));
  expect(line().split(', ')).toHaveLength(3);
  expect(line()).toMatch(/^Goth, /);
  // was jetzt gewählt ist, geht vor
  expect(buildUserText({ locale: 'de', request, taste, styleText: 'Western' } as never, { ...request, styleText: 'Western' })).not.toContain(
    'Learned taste',
  );
  // alles andere Gelernte bleibt, auch umgekehrt
  expect(learnFromSave(taste, []).looks).toEqual(taste.looks);
});

it('alte Stil-Profile ohne das neue Feld funktionieren weiter', () => {
  const old = { ...emptyTaste(), events: 5 };
  expect(topPreferences(old).looks).toEqual([]);
  expect(learnFromSave(old, [])).not.toHaveProperty('looks');
});

it('gelernte Richtung entscheidet bei gleich guten Treffern, aber nie gegen den gewählten Stil', () => {
  const piece = (name: string) =>
    ({
      id: name,
      slot: 'outer',
      type: 'jacket',
      name: { de: name, en: name },
      brand: 'Marke',
      colorHex: '#111111',
      colorName: { de: 'Schwarz', en: 'Black' },
      fabrics: [],
      price: 100,
      source: 'channel3',
    }) as unknown as Product;
  let taste = emptyTaste();
  for (let i = 0; i < 3; i++) taste = learnFromText(taste, 'workwear');
  const list = [piece('Jacke schwarz'), piece('Worker Jacke schwarz')];
  const wanted = { type: 'jacket' as const, query: 'Herren Jacke schwarz' };
  expect(byStyle(list, wanted, request)[0]).toBe(list[0]);
  expect(byStyle(list, wanted, request, taste)[0]).toBe(list[1]);
  expect(byStyle(list, { ...wanted, style: hintFor({ words: 'Goth' }) }, request, taste)[0]).toBe(list[0]);
});
