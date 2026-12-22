/**
 * Shop-Links (Davin 22.12.): nur echte Produktseiten, kaputter Link → nächster echter Shop, nie ein erfundener Link.
 * @jest-environment node
 */
import { postApi } from '@/services/api';
import { forgetBadLinks, linkIsBad } from '@/services/products/badLinks';
import { clearFreshCache, isProductUrl, refreshProducts, toProduct } from '@/services/products/channel3.server';
import { applyFresh, forgetFresh } from '@/services/products/fresh';
import { checkBeforeOpen, otherShop, webSearchUrl } from '@/services/products/shopLink';
import type { ProductQuery } from '@/services/products/types';
import { resetSubrequests } from '@/services/subrequests.server';
import type { Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/api', () => ({ postApi: jest.fn() }));
const mockPost = postApi as jest.MockedFunction<typeof postApi>;

const p = (extra: Partial<Product> = {}) =>
  ({
    id: 'c3-a',
    source: 'channel3',
    brand: 'Loro Piana',
    name: { de: 'Summer Walk Loafer', en: 'Summer Walk loafers' },
    price: 900,
    currency: 'EUR',
    shop: 'a.example',
    url: 'https://a.example/p/1',
    ...extra,
  }) as Product;
const answer = (offers: { url: string; shop: string; price: number }[], checkedAt = Date.now()) => ({
  items: [{ id: 'c3-a', status: 'ok', ...offers[0], currency: 'EUR', shopCount: offers.length, offers, checkedAt }],
});
const A = { url: 'https://a.example/p/1', shop: 'a.example', price: 900 };
const B = { url: 'https://b.example/p/1', shop: 'b.example', price: 950 };

beforeEach(() => {
  forgetFresh();
  forgetBadLinks();
  clearFreshCache();
  resetSubrequests();
  mockPost.mockReset();
});

test('nur Adressen von Produktseiten: keine Startseite, keine Suche, nichts Unvollständiges', () => {
  for (const ok of [
    'https://www.loropiana.com/de/p/FAI1234',
    'https://www.buy.trychannel3.com/x?y=1',
    'https://shop.example/product?id=5',
    'https://shop.example/de/de/schuhe/loafer-123.html',
  ])
    expect(isProductUrl(ok)).toBe(true);
  for (const bad of [
    'http://shop.example/p/1',
    'https://shop.example',
    'https://shop.example/de/',
    'https://shop.example/de/de',
    'https://shop.example/search?q=loafer',
    'https://localhost/p/1',
    '/p/1',
    '',
  ])
    expect(isProductUrl(bad)).toBe(false);
});

test('Server: je Shop ein Angebot, günstigstes zuerst, kaputte Adressen und Ausverkauftes fehlen – mit einer Abfrage', async () => {
  const offer = (domain: string, price: number, extra = {}) => ({
    url: `https://${domain}/p/1`,
    domain,
    price: { price, currency: 'EUR' },
    availability: 'InStock',
    ...extra,
  });
  const fetchImpl = jest.fn(async () =>
    Response.json({
      id: 'a',
      offers: [
        offer('b.example', 950),
        offer('a.example', 900),
        offer('a.example', 990),
        offer('c.example', 100, { url: 'https://c.example/' }),
        offer('d.example', 50, { availability: 'OutOfStock' }),
      ],
    }),
  );
  const [state] = await refreshProducts(['c3-a'], { apiKey: 'x', fetchImpl: fetchImpl as unknown as typeof fetch });
  expect(state).toMatchObject({ status: 'ok', price: 900, offers: [A, B] });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test('vor dem Öffnen: alter Stand wird nachgesehen, frischer nicht; ausverkauft wird erkannt', async () => {
  mockPost.mockImplementation(async () => Response.json({ items: [{ id: 'c3-a', status: 'soldout', checkedAt: Date.now() }] }));
  expect(await checkBeforeOpen(p({ checkedAt: Date.now() - 60_000 }))).toBeNull();
  expect(mockPost).not.toHaveBeenCalled();
  expect(await checkBeforeOpen(p({ checkedAt: Date.now() - 20 * 60_000 }))).toMatchObject({ status: 'soldout' });
  expect(await checkBeforeOpen(p({ source: 'demo' }))).toBeNull();
});

test('Link geht nicht → nächster echter Shop, der gemeldete kommt nicht wieder; keiner mehr → null', async () => {
  mockPost.mockImplementation(async () => Response.json(answer([A, B])));
  const first = await otherShop(p());
  expect(linkIsBad('c3-a', 'a.example')).toBe(true);
  const now = applyFresh(p(), first!);
  expect(now).toMatchObject({ shop: 'b.example', url: B.url, price: 950 });
  expect(await otherShop(now)).toBeNull();
  // alles frei (dieselbe kostenlose Antwort), keine Suche
  expect(mockPost.mock.calls.every(([path]) => path === '/api/fresh')).toBe(true);
});

test('Internet-Suche: Marke nur einmal, offen als Suche erkennbar', () => {
  expect(webSearchUrl(p(), 'de')).toBe('https://www.google.com/search?q=Loro%20Piana%20Summer%20Walk%20Loafer');
  expect(webSearchUrl(p({ name: { de: 'Loro Piana Loafer', en: '' } }), 'de')).toContain('q=Loro%20Piana%20Loafer');
});

test('gleicher Preis: der Shop der Marke selbst gewinnt, billiger geht aber immer vor', () => {
  const offer = (domain: string, price: number) => ({ url: `https://${domain}/p/1`, domain, price: { price, currency: 'EUR' }, availability: 'InStock' });
  const at = (offers: ReturnType<typeof offer>[]) =>
    toProduct(
      { id: 'a', title: 'Summer Walk Loafer', brands: [{ name: 'Loro Piana' }], images: [{ url: 'https://img.example/1.jpg' }], offers },
      { slot: 'shoes', text: 'loafer' } as ProductQuery,
    )?.shop;
  expect(at([offer('reseller.example', 900), offer('de.loropiana.com', 900)])).toBe('de.loropiana.com');
  expect(at([offer('reseller.example', 850), offer('de.loropiana.com', 900)])).toBe('reseller.example');
});
