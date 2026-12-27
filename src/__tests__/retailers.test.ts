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
