/** Die Marke steht beim Händler im Namen oder im Link; nie eine erfinden (Davin 27.12.: „Keine erfundenen … Marken“) */
import { brandOf } from '@/data/retailers';

const link = (handle: string) => `https://www.shop.com/products/${handle}?variant=1`;

it.each([
  ['Antonioli', 'Suede Sneakers', 'woman-miu-miu-shoes-sneakers-5e114e054', 'Miu Miu'],
  ['Biffi Boutiques', 'NEW GIVENCHY YARD SNEAKERS', 'new-givenchy-yard-sneakers', 'Givenchy'],
  ['Slam Jam', 'Women’s Air Jordan 11 Low', 'nike-jordan-footwear-wmns-air-jordan-11', 'Jordan'],
  ['size?', 'New Balance 991v2 Made in UK', '19756886', 'New Balance'],
  ['Kith', 'Maison Margiela Replica - White', 's97ws0100p7645h0966', 'Maison Margiela'],
  ['TheDoubleF', 'Leather loafers', 'tods-leather-loafers', "Tod's"],
  // Prüfung am Mac 27.12.: stand als „KITH“ da und damit neben einem Schuh von G.H. Bass
  ['Kith', 'G.H. Bass WMNS Whitney Weejuns Loafer', 'bapww001', 'G.H. Bass'],
])('%s: %s → %s', (shop, title, handle, brand) => {
  expect(brandOf(shop, title, link(handle))).toBe(brand);
});

it('steht keine bekannte Marke da, bleibt der Shop; eine Marke mit eigenem Shop bleibt immer sie selbst', () => {
  expect(brandOf('Biffi Boutiques', 'MOCASSINI IN SUEDE', link('mocassini-in-suede-2593'))).toBe('Biffi Boutiques');
  // nur ganze Wörter: „Aldenham“ ist nicht Alden, „Vansant“ nicht Vans
  expect(brandOf('Kith', 'Aldenham Vansant Boot', link('aldenham-boot'))).toBe('Kith');
  expect(brandOf('AMIRI', 'MA-1 x Nike', link('ma-1'))).toBe('AMIRI');
  expect(brandOf('Antonioli', 'Boots', 'https://www.antonioli.eu/nike')).toBe('Antonioli');
});

it('sonst nennt die Beschreibung die Marke: am Anfang oder beim Logo; der Hersteller des Stoffs ist nicht die Marke', () => {
  const by = (shop: string, description: string) => brandOf(shop, 'MOCASSINO IN PELLE', link('mocassino-in-pelle'), description);
  expect(by('Biffi Boutiques', "Mocassino in pelle. Linguetta laterale con logo Tod's impresso")).toBe("Tod's");
  expect(by('Mohawk General Store', 'The Maison Margiela Driver Loafer in Brown is crafted from calf suede')).toBe(
    'Maison Margiela',
  );
  expect(by('Slam Jam', 'Low-top sneakers. Nike logo on the tongue')).toBe('Nike');
  expect(by('Rose & Born', 'Our coat comes in a navy Storm System fabric from Loro Piana')).toBe('Rose & Born');
  expect(by('Meermin Shoes', 'The Nike Air Max')).toBe('Meermin Shoes');
});
