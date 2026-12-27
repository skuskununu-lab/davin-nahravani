/** Neue Startseite (Davin 26.12.): Pflichtangaben, Stil-Sammlung, ausgeschlossene Teile, Wetter für Reisen. */
import * as Location from 'expo-location';

import { findStyles, homeStyles, isPicked, MORE_STYLES, togglePick } from '@/data/moreStyles';
import { pieceGroups } from '@/data/pieceGroups';
import { stylesNamed } from '@/data/styleLibrary';
import type { OutfitPlan, PlanPiece } from '@/services/ai/plan';
import { chatWishes } from '@/services/ai/wishes';
import { closedSlots, isExcluded, withoutExcluded } from '@/services/exclude';
import { withStyleWords } from '@/services/niches';
import { lookUpTrip, summarizeDays, summarizeMonth } from '@/services/tripWeather';
import {
  defaultRequest,
  emptyPreferences,
  missingFields,
  normalizeRequest,
  type GarmentType,
  type OutfitRequest,
} from '@/services/types';
import { seasonTemperature, withWeather } from '@/services/weather';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-location', () => ({
  geocodeAsync: jest.fn(),
  reverseGeocodeAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
}));

const req = (patch: Partial<OutfitRequest> = {}): OutfitRequest => ({ ...defaultRequest(), ...patch });
const group = (id: string, gender: 'women' | 'men' = 'women') => pieceGroups(gender).find((g) => g.id === id)!;

describe('Pflichtangaben', () => {
  it('nur Stil und Budget müssen da sein, alles andere darf leer bleiben', () => {
    expect(missingFields(req(), false)).toEqual(['style', 'budget']);
    expect(missingFields(req({ styles: ['oldmoney'], maxBudget: 300 }), false)).toEqual([]);
    expect(missingFields(req({ looks: ['Y2K'] }), false)).toEqual(['budget']);
    expect(missingFields(req({ styleText: '  ', maxBudget: 300 }), false)).toEqual(['style']);
  });

  it('Stil geht auch als Foto oder in eigenen Worten, „Kein Limit“ zählt nur bewusst gewählt', () => {
    expect(missingFields(req({ noLimit: true }), true)).toEqual([]);
    expect(missingFields(req({ noLimit: true, styleText: 'Goth' }), false)).toEqual([]);
    expect(missingFields(req({ styleText: 'Goth', maxBudget: null }), false)).toEqual(['budget']);
  });
});

describe('Weitere Stile', () => {
  const all = MORE_STYLES.flatMap((g) => g.styles);
  it('jeder Name führt zu Wissen in der Stil-Sammlung, keiner steht doppelt da', () => {
    expect(all.filter((s) => !stylesNamed(s.name).length).map((s) => s.name)).toEqual([]);
    expect(new Set(all.map((s) => s.name)).size).toBe(all.length);
  });

  it('enthält alle Stile, die Davin genannt hat', () => {
    const wanted =
      'Goth, Romantic Goth, Cyber Goth, Emo, Punk, Grunge, Dark Academia, Metal, Indie Sleaze, Scene, Streetwear, Skatewear, Hypebeast, Techwear, Gorpcore, Blokecore, Tracksuit, Sportswear, Athleisure, Retro Sportswear, Football Casual, Motorsport, Old Money, Quiet Luxury, Preppy, Smart Casual, Italian Chic, French Chic, Y2K, McBling, Coquette, Balletcore, Clean Girl, Mob Wife, Office Siren, Avant-Garde, Vintage, Boho, Western, Cottagecore, Fairycore, Workwear, Military, Normcore, Korean Fashion';
    expect(wanted.split(', ').filter((name) => !all.some((s) => s.name === name))).toEqual([]);
  });

  it('findet über Name, deutsches Wort und Stilwissen', () => {
    const names = (q: string) => findStyles(q).map((s) => s.name);
    expect(names('goth')).toEqual(expect.arrayContaining(['Goth', 'Romantic Goth', 'Cyber Goth']));
    expect(names('avant garde')).toContain('Avant-Garde');
    expect(names('sportlich')).toContain('Sporty');
    expect(names('qqqq')).toEqual([]);
  });

  it('mischt höchstens drei, die fünf Hauptstile stehen immer vorn', () => {
    const pick = (names: string[]) =>
      names.reduce(
        (p, name) =>
          togglePick(
            p,
            all.find((s) => s.name === name)!,
          ),
        { styles: [], looks: [] } as ReturnType<typeof togglePick>,
      );
    expect(homeStyles({ styles: [] }).map((s) => s.name)).toEqual(['Y2K', 'Old Money', 'Streetwear', 'Sporty', 'Smart Casual']);
    const four = pick(['Y2K', 'Old Money', 'Goth', 'Punk']);
    expect(four.styles.length + four.looks!.length).toBe(3);
    expect(
      isPicked(
        four,
        all.find((s) => s.name === 'Punk')!,
      ),
    ).toBe(true);
    expect(pick(['Goth', 'Goth'])).toEqual({ styles: [], looks: [] });
    expect(homeStyles(pick(['Goth'])).map((s) => s.name)).toContain('Goth');
  });

  it('gewählte Stile gehen als Worte an die KI', () => {
    expect(withStyleWords(req({ looks: ['Y2K', 'Goth'], styleText: 'viel Spitze' }), String).styleText).toMatch(
      /Y2K.*Goth.*viel Spitze|viel Spitze.*Y2K.*Goth/,
    );
  });
});

describe('Teile ausschließen', () => {
  const jackets = group('jackets').types;
  const piece = (type: GarmentType, slot: PlanPiece['slot'], query: string, extra: Partial<PlanPiece> = {}): PlanPiece => ({
    type,
    slot,
    query,
    maxPrice: 100,
    ...extra,
  });
  const plan = (...pieces: PlanPiece[]): OutfitPlan[] => [{ title: 'Look', description: '', pieces }];

  it('Röcke gibt es nur bei Damen, Kleider noch gar nicht', () => {
    expect(pieceGroups('men').map((g) => g.id)).not.toContain('skirts');
    expect(pieceGroups('women').map((g) => g.id)).toContain('skirts');
    expect(pieceGroups('women').map((g) => g.label)).toContain('exclude.blouses');
    expect(pieceGroups('men').map((g) => g.label)).toContain('exclude.shirts');
    expect(JSON.stringify(pieceGroups('women'))).not.toMatch(/dress/);
  });

  it('ganze Bereiche fallen weg, einzelne Arten werden ersetzt', () => {
    expect(closedSlots(req({ exclude: jackets }))).toEqual(['outer']);
    expect(closedSlots(req({ exclude: ['jeans'] }))).toEqual([]);
    // Hosen ausgeschlossen: Shorts sind im Winter kein Ersatz
    expect(closedSlots(req({ gender: 'men', temperature: 3, exclude: ['trousers', 'jeans'] }))).toEqual(['bottom']);
    expect(closedSlots(req({ gender: 'men', temperature: 26, exclude: ['trousers', 'jeans'] }))).toEqual([]);

    const pieces = withoutExcluded(
      plan(piece('jacket', 'outer', "men's black jacket"), piece('jeans', 'bottom', "men's blue jeans")),
      req({ gender: 'men', exclude: [...jackets, 'jeans'] }),
    )[0].pieces;
    expect(pieces.map((p) => p.type)).toEqual(['trousers']);
    expect(pieces[0].query).toContain('blue');
    expect(pieces[0].query).not.toContain('jeans');
  });

  it('eigene und im Chat verlangte Teile bleiben', () => {
    const own = piece('jacket', 'outer', 'x', { ownItemId: 'mein-teil' });
    const must = piece('coat', 'outer', 'x', {
      must: { slot: 'outer', fabrics: [], colors: [], traits: [], said: 'Mantel' },
    } as never);
    expect(withoutExcluded(plan(own, must), req({ exclude: jackets }))[0].pieces).toEqual([own, must]);
  });

  it('„trage ich nie“ aus den Einstellungen gilt, lässt aber keinen Bereich verschwinden', () => {
    const never = (avoidTypes: GarmentType[]) => req({ preferences: { ...emptyPreferences(), avoidTypes } });
    expect(isExcluded('hoodie', never(['hoodie']))).toBe(true);
    expect(isExcluded('sneakers', never(group('shoes').types))).toBe(false);
    expect(closedSlots(never(group('shoes').types))).toEqual([]);
  });

  it('alte gespeicherte Auswahl „Welche Teile“ wird übernommen', () => {
    const old = normalizeRequest({ slots: ['top', 'bottom', 'shoes'] });
    expect(closedSlots(old)).toEqual(['head', 'outer', 'accessory']);
    expect(normalizeRequest({ slots: [] }).exclude).toEqual([]);
    // schon umgestellt: die neue Auswahl gilt
    expect(normalizeRequest({ slots: ['top'], exclude: ['jeans'] }).exclude).toEqual(['jeans']);
  });
});

describe('Weitere Wünsche', () => {
  const said = (extra: string) =>
    chatWishes({ locale: 'de', request: req({ extra }) } as never, req({ extra })).map((w) => w.said);
  it('ein genanntes Teil kommt in jedes Outfit, Verneintes nicht', () => {
    expect(said('eine schwarze Lederjacke')).toHaveLength(1);
    expect(said('nichts Bauchfreies, bitte keine Röcke')).toEqual([]);
  });
});

describe('Wetter', () => {
  it('selbst eingestellt geht vor, dann die Reise', async () => {
    const trip = { place: 'Rom', month: 7, temperature: 30, rain: false };
    expect(await withWeather(req({ temperature: 5, rain: true, trip }))).toMatchObject({ temperature: 5, rain: true });
    expect(await withWeather(req({ trip }))).toMatchObject({ temperature: 30, rain: false });
    // ohne Standort gilt die Jahreszeit (Davin 26.12.: im Winter kam sonst keine Jacke)
    expect(await withWeather(req())).toMatchObject({ temperature: seasonTemperature(), rain: false });
  });

  const hours = (day: string, temperature: number, wet: boolean) =>
    Array.from({ length: 24 }, (_, h) => ({
      timestamp: `${day}T${String(h).padStart(2, '0')}:00:00+00:00`,
      temperature: h >= 9 && h <= 20 ? temperature : -20,
      precipitation: wet ? 1 : 0,
      condition: wet ? 'rain' : 'dry',
    }));

  it('nächste Tage: nur die Stunden am Tag, Regen erst ab jedem dritten Tag', () => {
    const week = (wetDays: number) =>
      Array.from({ length: 6 }, (_, i) => hours(`2027-01-0${i + 1}`, 10, i < wetDays)).flat() as never;
    expect(summarizeDays(week(1), 0)).toEqual({ temperature: 10, feels: 10, rain: false });
    expect(summarizeDays(week(2), 0)).toEqual({ temperature: 10, feels: 10, rain: true });
    expect(summarizeDays([], 0)).toBeNull();
  });

  it('Monat: Mittelwerte, fehlende Daten werden nicht erfunden', () => {
    const data = (T2M: number, PRECTOTCORR: number) => ({
      properties: { parameter: { T2M: { JUL: T2M }, PRECTOTCORR: { JUL: PRECTOTCORR } } },
    });
    expect(summarizeMonth(data(25.4, 0.5), 7)).toEqual({ temperature: 28, rain: false });
    expect(summarizeMonth(data(27, 9), 7)).toEqual({ temperature: 30, rain: true });
    expect(summarizeMonth(data(-999, -999), 7)).toBeNull();
    expect(summarizeMonth(null, 7)).toBeNull();
  });

  it('sucht den Ort auf dem Gerät und gibt ihn nur gerundet weiter', async () => {
    jest.mocked(Location.geocodeAsync).mockResolvedValue([{ latitude: 41.89332, longitude: 12.48293 }]);
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: 'Rom', country: 'Italien' }] as never);
    const urls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ properties: { parameter: { T2M: { JUL: 25 }, PRECTOTCORR: { JUL: 0.6 } } } }));
    }) as never;
    expect(await lookUpTrip('rom', 7)).toEqual({ place: 'Rom, Italien', month: 7, temperature: 28, rain: false });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('latitude=41.9');
    expect(urls[0]).not.toContain('41.89332');
    jest.mocked(Location.geocodeAsync).mockResolvedValue([]);
    expect(await lookUpTrip('qwertz', 7)).toBeNull();
  });
});
