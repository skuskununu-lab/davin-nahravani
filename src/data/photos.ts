/**
 * ECHTE FOTOS FÜR DIE DEMO-TEILE
 *
 * Frei nutzbare Fotos von Unsplash (Unsplash-Lizenz: kostenlos, auch kommerziell,
 * ohne Namensnennung). Die Bilder werden direkt von images.unsplash.com geladen.
 *
 * Schlüssel pro Kleidungsart (englischer Name im Katalog):
 *   "farbe"          → für alle
 *   "women:farbe"    → nur Damen
 *   "men:farbe"      → nur Herren
 *
 * Mit Channel3-Schlüssel kommen stattdessen die echten Shop-Fotos.
 */
import type { Audience } from '@/services/types';

import { PACKSHOTS } from './packshots';

export const PHOTO_CREDIT = 'Unsplash';

const PHOTOS: Record<string, Record<string, string>> = {
  'Baseball cap': {
    white: '1588850561407-ed78c282e89b',
    grey: '1521369909029-2afed882baee',
    black: '1523380744952-b7e00e6e2ffa',
  },
  'Knit beanie': {
    black: '1618354691792-d1d42acfd860',
    cream: '1775805043561-832a11d75870',
  },
  'T-shirt': {
    white: '1651761179569-4ba2aa054997',
    black: '1583743814966-8936f5b7be1a',
  },
  Shirt: {
    white: '1603252109612-24fa03d145c8',
    sky: '1602810316693-3667c854239a',
  },
  Blouse: {
    cream: '1608234807905-4466023792f5',
  },
  'Knit sweater': {
    brown: '1773747310662-e7cc9e681226',
    grey: '1574201635302-388dd92a4c3f',
    cream: '1621198059871-0d5f9b449233',
    black: '1611312449297-a69dc9c3987b',
  },
  Hoodie: {
    grey: '1556821840-3a63f95609a7',
    black: '1579572331145-5e53b299c64e',
  },
  Blazer: {
    black: '1592343516109-362f7bd871aa',
    navy: '1770757587875-18505e8c4054',
  },
  'Light jacket': {
    brown: '1591047139829-d91aecb6caea',
    denim: '1543076447-215ad9ba6923',
    'men:olive': '1629353689974-af4d5c70440f',
  },
  'Leather jacket': {
    black: '1727515546577-f7d82a47b51d',
    brown: '1623854156816-4c4fc355ffc7',
  },
  'Wool coat': {
    'women:camel': '1539533113208-f6df8cc8b543',
    'women:grey': '1739301722226-b60b59c3590a',
    'women:cream': '1680690395101-1b2a56c0ac21',
    'men:camel': '1619603364937-8d7af41ef206',
  },
  'Trench coat': {
    'women:khaki': '1589400445193-c881a4b0b38a',
    'men:khaki': '1619603364904-c0498317e145',
  },
  'Tailored trousers': {
    'women:black': '1767631338127-8cd80ee2f9df',
    'women:cream': '1789110853687-71692f0e86be',
    'men:black': '1584865288642-42078afe6942',
    'men:cream': '1791573391881-98b6b072e7ff',
  },
  'Linen trousers': {
    khaki: '1789110520148-bb52ba37759b',
    sage: '1789110520410-4fce7246f844',
  },
  Sweatpants: {
    'women:grey': '1602573991155-21f0143bb45c',
    'men:grey': '1506629082955-511b1aa562c8',
  },
  Jeans: {
    denim: '1714143136372-ddaf8b606da7',
    black: '1718252540617-6ecda2b56b57',
    sky: '1602293589930-45aad59ba3ab',
  },
  Shorts: {
    denim: '1591195853828-11db59a44f6b',
    'men:khaki': '1612913334025-bedf136f8715',
  },
  'Midi skirt': {
    black: '1708363390847-b4af54f45273',
    cream: '1582142306909-195724d33ffc',
    brown: '1618244942912-7351be026e8b',
  },
  Sneakers: {
    white: '1544441892-794166f1e3be',
    black: '1682381886432-ced34bdbd033',
  },
  'Ankle boots': {
    black: '1534233812932-59b8fa1b780c',
    brown: '1777987601677-3059be0e1388',
    camel: '1608629601270-a0007becead3',
  },
  Loafers: {
    brown: '1616406432452-07bc5938759d',
    black: '1760616172899-0681b97a2de3',
    camel: '1576792741377-eb0f4f6d1a47',
  },
  Heels: {
    black: '1596703263926-eb0762ee17e4',
    cream: '1535043934128-cf0b28d52f95',
    rose: '1573100925118-870b8efc799d',
  },
  'Leather bag': {
    brown: '1598532163257-ae3c6b2524b6',
    camel: '1600857062241-98e5dba7f214',
    grey: '1605733513597-a8f8341084e6',
    black: '1758542988969-39a10168b2ce',
  },
  Scarf: {
    grey: '1457545195570-67f207084966',
    sage: '1643312892626-80632ef6d7dc',
  },
};

/**
 * Fotos, auf denen das Teil getragen wird (Person) oder mehrere Teile liegen.
 * Die lassen sich nicht sauber freistellen → in der Outfit-Übersicht liegen sie
 * als kleiner Foto-Abzug statt freigestellt. Geprüft mit scripts/cutout/prepare.mjs --sheet.
 * Mit Channel3 (echte Shop-Fotos, schon freigestellt) fällt das weg.
 */
export const NO_CUTOUT = new Set([
  '1523380744952-b7e00e6e2ffa', // Cap schwarz (Person)
  '1775805043561-832a11d75870', // Mütze creme (Gesicht)
  '1603252109612-24fa03d145c8', // Hemd weiß (Person)
  '1602810316693-3667c854239a', // Hemd hellblau (Stapel)
  '1612889002991-fbfaf775d231', // Bluse weiß
  '1608234807905-4466023792f5', // Bluse creme (Person)
  '1574201635302-388dd92a4c3f', // Pullover grau (Person)
  '1611312449297-a69dc9c3987b', // Pullover schwarz (Stange)
  '1556821840-3a63f95609a7', // Hoodie grau (Person)
  '1579572331145-5e53b299c64e', // Hoodie schwarz (Person)
  '1629353689974-af4d5c70440f', // Jacke oliv (Person)
  '1623854156816-4c4fc355ffc7', // Lederjacke braun (Haken)
  '1539533113208-f6df8cc8b543', // Mäntel und Trenchcoats (Personen)
  '1739301722226-b60b59c3590a',
  '1680690395101-1b2a56c0ac21',
  '1619603364937-8d7af41ef206',
  '1589400445193-c881a4b0b38a',
  '1619603364904-c0498317e145',
  '1767631338127-8cd80ee2f9df', // Stoffhosen (Personen)
  '1789110853687-71692f0e86be',
  '1584865288642-42078afe6942',
  '1791573391881-98b6b072e7ff',
  '1789110520148-bb52ba37759b', // Leinenhosen (mit Beinen und Schuhen)
  '1789110520410-4fce7246f844',
  '1602573991155-21f0143bb45c', // Jogginghosen
  '1506629082955-511b1aa562c8',
  '1602293589930-45aad59ba3ab', // Jeans hellblau (Ausschnitt)
  '1612913334025-bedf136f8715', // Shorts Herren (Person)
  '1708363390847-b4af54f45273', // Röcke (Personen)
  '1582142306909-195724d33ffc',
  '1618244942912-7351be026e8b',
  '1760616172899-0681b97a2de3', // Loafer schwarz (Beine)
  '1596703263926-eb0762ee17e4', // Pumps schwarz (Hand)
  '1573100925118-870b8efc799d', // Pumps rosé (Beine)
  '1457545195570-67f207084966', // Schal grau (Stapel)
]);

/** Schlüssel des Shop-Fotos eines Artikels (wie in scripts/catalog/browse.mjs) */
export function packshotKey(brand: string, model: string): string {
  return `${brand} ${model}`
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
}

/** Das Packshot eines Teils (Bild + Seitenverhältnis), sonst null */
export function packshotOf(product: { packshot?: string }): { source: number; aspect: number } | null {
  return (product.packshot && PACKSHOTS[product.packshot]) || null;
}

/** Kann dieses Foto freigestellt werden? */
export function canCutout(url: string): boolean {
  const id = /photo-([0-9]+-[0-9a-f]+)/.exec(url)?.[1];
  return !!id && !NO_CUTOUT.has(id);
}

/** Bild-Adresse in passender Größe (Unsplash rechnet sie passend um). */
export function unsplashUrl(id: string, width = 900): string {
  return `https://images.unsplash.com/photo-${id}?w=${width}&q=80&auto=format&fit=crop`;
}

/** Farben, für die es ein Foto gibt (für diese Zielgruppe). `null` = Art hat keine Fotos. */
export function photoColors(templateName: string, audience: Audience | 'unisex'): string[] | null {
  const map = PHOTOS[templateName];
  if (!map) return null;
  const colors = new Set<string>();
  for (const key of Object.keys(map)) {
    const [prefix, color] = key.includes(':') ? key.split(':') : [null, key];
    if (!prefix || prefix === audience) colors.add(color);
  }
  return [...colors];
}

export function photoFor(templateName: string, audience: Audience | 'unisex', color: string): string | undefined {
  const map = PHOTOS[templateName];
  if (!map) return undefined;
  const id = (audience !== 'unisex' ? map[`${audience}:${color}`] : undefined) ?? map[color];
  return id ? unsplashUrl(id) : undefined;
}

/**
 * Echte Fotos für den Ideen-Feed, die Anmeldung und den Einstieg (Davin 22.12.: „richtige Bilder von wirklich guten
 * Outfits“). Jedes Foto wurde angesehen; Unsplash-Lizenz, in Klammern die Fotografin oder der Fotograf.
 */
export const MOOD_PHOTOS = {
  camelCoat: unsplashUrl('1619086303291-0ef7699e4b31', 700), // Vladimir Yelizarov
  parisSuit: unsplashUrl('1584273143981-41c073dfe8f8', 700), // Nassim Boughazi
  tweedMini: unsplashUrl('1615898290907-0ad011905389', 700), // Vladimir Yelizarov
  newYork: unsplashUrl('1584216338898-f34d78201414', 700), // Amy Geier
  trench: unsplashUrl('1529399447871-731cff7f696b', 700), // 0xdosa
  snow: unsplashUrl('1704989983343-21476626a16a', 700), // Samanta Sokolova
  gentleman: unsplashUrl('1515938736719-95b568dc8dd8', 700), // Jacob Blankenship
  shearling: unsplashUrl('1532332248682-206cc786359f', 700), // Prince Akachi
  officeEasy: unsplashUrl('1581381685617-4dc270458aa6', 700), // Mitchell Luo
  blackLeather: unsplashUrl('1786052909851-156d445bebf5', 700), // César O'neill
  corduroy: unsplashUrl('1764593008195-87ca871d72bd', 700), // Dion Martins
  houndstooth: unsplashUrl('1772678595035-4ff18bac6d93', 700), // Jadon Johnson
  heroWomen: unsplashUrl('1618244972963-dbee1a7edc95', 900),
  heroMen: unsplashUrl('1559582798-678dfc71ccd8', 900),
} as const;

/**
 * Bilder der Anlass-Kacheln auf der Startseite (Davin 21.12.): Szenen mit Menschen und Gefühl statt Stillleben.
 * Alle Unsplash-Lizenz (frei, auch kommerziell). Ausgesucht und angesehen am 21.12.2026.
 */
export const OCCASION_PHOTOS: Record<string, string> = {
  everyday: unsplashUrl('1774949884518-196e30ee4410', 360), // Paar lacht in der Stadt
  office: unsplashUrl('1611432579402-7037e3e2c1e4', 360), // selbstbewusste Frau im gelben Blazer
  date: unsplashUrl('1627941433145-3ca08bb930f5', 360), // Paar mit Wein im Sonnenuntergang
  party: unsplashUrl('1627020730793-2ccb5cd55e99', 360), // Leute tanzen im Club
  wedding: unsplashUrl('1770135005669-0094609c733e', 360), // Gäste stoßen mit Champagner an
  travel: unsplashUrl('1504150558240-0b4fd8946624', 360), // Reisender mit Koffer am Flughafen, Flugzeug im Fenster
  sport: unsplashUrl('1732440290061-9a1af022c442', 360), // Boxer trainiert im Gym
  interview: unsplashUrl('1582274528667-1e8a10ded835', 360), // Mann im Anzug, entschlossener Gang
};
