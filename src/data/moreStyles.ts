/**
 * „Weitere Stile entdecken“ auf der Startseite (Davin 26.12.): bekannte Namen zum Antippen und Suchen. Jeder Name führt zu
 * einem Eintrag der Stil-Sammlung (styleLibrary.ts, geprüft in more-styles.test.ts), so bekommt die KI das passende
 * Wissen dazu. Keine feste Grenze: Was hier fehlt, beschreibt man in eigenen Worten.
 */
import type { Locale, OutfitRequest, StyleId } from '@/services/types';
import { MAX_STYLES } from '@/services/types';

import { stylesNamed } from './styleLibrary';

export interface MoreStyle {
  /** Name für die KI und auf dem Knopf */
  name: string;
  /** deutscher Name, wenn er anders ist */
  de?: string;
  /** einer der festen Stile: zählt als dieser (request.styles), nicht zusätzlich */
  style?: StyleId;
  /** weitere Suchwörter */
  find?: string;
}

const s = (names: string) => names.split(', ').map((name): MoreStyle => ({ name }));

export type StyleGroupId = 'street' | 'sport' | 'dark' | 'classic' | 'soft' | 'bold';

export const MORE_STYLES: { id: StyleGroupId; styles: MoreStyle[] }[] = [
  {
    id: 'street',
    styles: [
      { name: 'Streetwear', style: 'streetwear' },
      { name: 'Y2K', find: '2000er' },
      ...s('Hypebeast, Skatewear, Techwear, Darkwear, Workwear'),
      { name: 'Military', find: 'army utility militär' },
      { name: 'German Rap', de: 'Deutschrap' },
      ...s(
        '90s Hip-Hop, UK Drill, Opium, Korean Fashion, Japanese Streetwear, City Boy, Chicano, E-Girl, Baddie, Swag Era, Acubi, Reggaeton, Double Denim',
      ),
    ],
  },
  {
    id: 'sport',
    styles: [
      { name: 'Sporty', de: 'Sportlich', style: 'sporty', find: 'gym' },
      ...s(
        'Athleisure, Gorpcore, Sportswear, Tracksuit, Retro Sportswear, Blokecore, Football Casual, Motorsport, Tenniscore, Blokette',
      ),
      { name: 'Basketball' },
      { name: 'Running' },
      { name: 'Après-Ski' },
      { name: 'Surf' },
    ],
  },
  {
    id: 'dark',
    styles: s(
      'Goth, Romantic Goth, Cyber Goth, Pastel Goth, Corporate Goth, Whimsigoth, Dark Coquette, Post-Punk, Punk, Emo, Scene, Grunge, Metal, Biker, Rockstar, Indie Sleaze, Rave, Cyberpunk, Rockabilly',
    ),
  },
  {
    id: 'classic',
    styles: [
      { name: 'Old Money', style: 'oldmoney' },
      { name: 'Smart Casual', style: 'smartcasual' },
      { name: 'Minimal', style: 'minimal', find: 'clean scandi schlicht' },
      { name: 'Classic', de: 'Klassisch', style: 'classic', find: 'elegant' },
      ...s(
        'Quiet Luxury, Preppy, Dark Academia, Light Academia, Italian Chic, French Chic, Office Siren, Clean Girl, Normcore, Dandy, Equestrian, Hamptons, Heritage, Androgynous, Geek Chic, Monochrome',
      ),
      { name: 'Trachten', find: 'bavarian oktoberfest' },
    ],
  },
  {
    id: 'soft',
    styles: [
      { name: 'Boho', style: 'boho', find: 'hippie festival' },
      ...s('Coquette, Balletcore, Cottagecore, Fairycore, Angelcore, Goblincore, Fisherman, Western, Twee, Soft Boy'),
      { name: 'Vintage', find: 'retro second hand' },
      { name: '70s Disco', de: '70er Disco' },
      { name: '80s Glam', de: '80er Glam' },
      { name: 'Eclectic Grandpa', find: 'opa' },
    ],
  },
  {
    id: 'bold',
    styles: [
      { name: 'Avant-Garde', de: 'Avantgarde', style: 'avantgarde', find: 'mutig bold designer' },
      ...s(
        'Mob Wife, McBling, Barbiecore, Dopamine Dressing, Harajuku, Gyaru, Lolita, Steampunk, Castlecore, Pirate, Solarpunk, Glam Rock, Evening Glam, Archive Fashion',
      ),
    ],
  },
];

const ALL = MORE_STYLES.flatMap((g) => g.styles);

export const styleLabel = (style: MoreStyle, locale: Locale) => (locale === 'de' && style.de) || style.name;

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** Stile zu einem Suchwort: der Name selbst, ein anderes Wort dafür oder eins, das die Stil-Sammlung kennt */
export function findStyles(query: string): MoreStyle[] {
  const want = plain(query);
  if (!want) return ALL;
  const byName = ALL.filter((st) => [st.name, st.de ?? '', st.find ?? ''].some((text) => plain(text).includes(want)));
  if (byName.length || want.length < 3) return byName;
  const known = stylesNamed(query).map((entry) => entry.name);
  return ALL.filter((st) => stylesNamed(st.name).some((entry) => known.includes(entry.name)));
}

type Picks = Pick<OutfitRequest, 'styles' | 'looks'>;

export const isPicked = ({ styles, looks }: Picks, style: MoreStyle) =>
  style.style ? styles.includes(style.style) : !!looks?.includes(style.name);

/** Stil an- oder abwählen; höchstens drei zusammen, der älteste derselben Sorte macht Platz */
export function togglePick(picks: Picks, style: MoreStyle): Picks {
  const styles = [...picks.styles];
  const looks = [...(picks.looks ?? [])];
  const [list, value] = style.style ? [styles as string[], style.style] : [looks, style.name];
  if (list.includes(value)) list.splice(list.indexOf(value), 1);
  else {
    list.push(value);
    if (styles.length + looks.length > MAX_STYLES) (list.length > 1 ? list : list === looks ? styles : looks).shift();
  }
  return { styles, looks };
}

/** die Hauptstile auf der Startseite (Davin 26.12.) und dazu, was man sonst gewählt hat */
const MAIN = ['Y2K', 'Old Money', 'Streetwear', 'Sporty', 'Smart Casual'];
export const homeStyles = (picks: Picks): MoreStyle[] => [
  ...MAIN.map((name) => ALL.find((st) => st.name === name)!),
  ...ALL.filter((st) => !MAIN.includes(st.name) && isPicked(picks, st)),
];
