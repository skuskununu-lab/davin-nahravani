/**
 * Preis und Verfügbarkeit nachsehen (Channel3 /products, kostenlos) – ohne Internet.
 * @jest-environment node
 */
import { POST } from '@/app/api/fresh+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetGuardMemory } from '@/services/guard.server';
import { clearFreshCache, refreshProducts } from '@/services/products/channel3.server';
import { postApi } from '@/services/api';
import { applyFresh, fetchFresh, forgetFresh, freshOutfit, needsRefresh, type Fresh } from '@/services/products/fresh';
import { resetSubrequests } from '@/services/subrequests.server';
import { defaultRequest, type Outfit, type Product } from '@/services/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/services/api', () => ({ postApi: jest.fn() }));
const mockPost = postApi as jest.MockedFunction<typeof postApi>;

beforeEach(() => {
  resetSubrequests();
  clearFreshCache();
  resetGuardMemory();
});

const offer = (price: number, extra: Record<string, unknown> = {}) => ({
  url: 'https://www.shop.example/p/1',
  domain: 'www.shop.example',
  price: { price, currency: 'EUR' },
  availability: 'InStock',
  ...extra,
});

function fakeFetch(answers: Record<string, { status: number; body?: unknown }>) {
  const calls: string[] = [];
  const impl = (async (url: string) => {
    const id = decodeURIComponent(String(url).split('/products/')[1].split('?')[0]);
    calls.push(id);
    const a = answers[id] ?? { status: 500 };
    return new Response(a.body === undefined ? 'x' : JSON.stringify(a.body), { status: a.status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const cfg = (fetchImpl: typeof fetch) => ({ apiKey: 'test', fetchImpl });

describe('refreshProducts (Server)', () => {
  it('neuer Preis, ausverkauft, nicht mehr da, Fehler', async () => {
    const { impl, calls } = fakeFetch({
      a: { status: 200, body: { id: 'a', offers: [offer(79, { price: { price: 79, compare_at_price: 99, currency: 'EUR' } })] } },
      b: { status: 200, body: { id: 'b', offers: [offer(50, { availability: 'OutOfStock' })] } },
      c: { status: 404, body: { detail: 'Product not found' } },
      d: { status: 500 },
    });
    const out = await refreshProducts(['c3-a', 'c3-b', 'c3-c', 'c3-d'], cfg(impl));
    expect(calls.sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(out[0]).toMatchObject({ id: 'c3-a', status: 'ok', price: 79, originalPrice: 99, shop: 'shop.example' });
    expect(out[1]).toMatchObject({ id: 'c3-b', status: 'soldout' });
    expect(out[2]).toMatchObject({ id: 'c3-c', status: 'soldout' });
    // Fehler = nicht geprüft (nie „aktuell“ behaupten)
    expect(out[3]).toEqual({ id: 'c3-d', status: 'unknown' });
  });

  it('429 (zu viele Abfragen): danach in dieser Anfrage nicht weiter fragen', async () => {
    const { impl, calls } = fakeFetch({ a: { status: 429 } });
    const ids = ['c3-a', 'c3-b', 'c3-c', 'c3-d', 'c3-e', 'c3-f', 'c3-g', 'c3-h'];
    const out = await refreshProducts(ids, cfg(impl));
    expect(out.every((s) => s.status === 'unknown')).toBe(true);
    // höchstens die 4 gleichzeitig gestarteten Abfragen, danach keine mehr
    expect(calls.length).toBeLessThanOrEqual(4);
  });

  it('frisch geprüfte Teile werden 15 Minuten nicht erneut abgefragt', async () => {
    const { impl, calls } = fakeFetch({ a: { status: 200, body: { id: 'a', offers: [offer(60)] } } });
    await refreshProducts(['c3-a'], cfg(impl));
    const again = await refreshProducts(['c3-a'], cfg(impl));
    expect(calls).toEqual(['a']);
    expect(again[0]).toMatchObject({ status: 'ok', price: 60 });
  });

  it('Netzfehler oder Zeitüberschreitung → unknown, wirft nicht', async () => {
    const impl = (async () => {
      throw new Error('timeout');
    }) as unknown as typeof fetch;
    await expect(refreshProducts(['c3-a'], cfg(impl))).resolves.toEqual([{ id: 'c3-a', status: 'unknown' }]);
  });

  it('ungültige id wird gar nicht abgefragt', async () => {
    const { impl, calls } = fakeFetch({});
    const out = await refreshProducts(['c3-../x'], cfg(impl));
    expect(calls).toEqual([]);
    expect(out[0].status).toBe('unknown');
  });
});

describe('/api/fresh', () => {
  const req = (body: unknown) =>
    new Request('http://localhost/api/fresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json', [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'dev-fresh-test-1' },
      body: JSON.stringify(body),
    });

  it('ohne Channel3-Schlüssel: alles „unknown“, keine Abfrage', async () => {
    const before = process.env.CHANNEL3_API_KEY;
    delete process.env.CHANNEL3_API_KEY;
    const res = await POST(req({ ids: ['c3-a', 'c3-a', 'nope'] }));
    expect(await res.json()).toEqual({ items: [{ id: 'c3-a', status: 'unknown' }] });
    if (before !== undefined) process.env.CHANNEL3_API_KEY = before;
  });

  it('mit Schlüssel: fragt jedes Teil einmal ab (ohne Suche), Wächter zählt mit', async () => {
    const before = process.env.CHANNEL3_API_KEY;
    const realFetch = global.fetch;
    process.env.CHANNEL3_API_KEY = 'test';
    const { impl, calls } = fakeFetch({ a: { status: 200, body: { id: 'a', offers: [offer(42)] } }, b: { status: 404 } });
    global.fetch = impl;
    try {
      const res = await POST(req({ ids: ['c3-a', 'c3-b', 'c3-a'] }));
      const data = (await res.json()) as { items: Fresh[] };
      expect(calls.sort()).toEqual(['a', 'b']);
      expect(data.items.map((f) => f.status)).toEqual(['ok', 'soldout']);
    } finally {
      global.fetch = realFetch;
      if (before === undefined) delete process.env.CHANNEL3_API_KEY;
      else process.env.CHANNEL3_API_KEY = before;
    }
  });

  it('leere oder falsche Liste → 400', async () => {
    expect((await POST(req({ ids: [] }))).status).toBe(400);
    expect((await POST(req({ ids: 'c3-a' }))).status).toBe(400);
  });
});

describe('App: neuen Stand übernehmen', () => {
  const item = (id: string, price: number, extra: Partial<Product> = {}): Product =>
    ({
      id,
      slot: 'top',
      source: 'channel3',
      price,
      currency: 'EUR',
      url: 'https://old.example/p',
      shop: 'old.example',
      ...extra,
    }) as Product;

  it('ok → Preis/Link neu, ausverkauft → soldOut, unknown → unverändert', () => {
    const p = item('c3-a', 100);
    const ok: Fresh = {
      id: 'c3-a',
      status: 'ok',
      price: 80,
      currency: 'EUR',
      url: 'https://new.example/p',
      shop: 'new.example',
      shopCount: 2,
      checkedAt: 5,
    };
    expect(applyFresh(p, ok)).toMatchObject({ price: 80, url: 'https://new.example/p', soldOut: false, checkedAt: 5 });
    expect(applyFresh(p, { id: 'c3-a', status: 'soldout', checkedAt: 6 })).toMatchObject({ price: 100, soldOut: true });
    expect(applyFresh(p, { id: 'c3-a', status: 'unknown' })).toBe(p);
    expect(applyFresh(p, undefined)).toBe(p);
  });

  it('nur Live-Teile, die länger nicht geprüft wurden', () => {
    const now = 10_000_000;
    const list = [
      item('c3-a', 1),
      item('c3-b', 1, { checkedAt: now - 60_000 }),
      item('c3-c', 1, { checkedAt: now - 60 * 60_000 }),
      item('own-1', 1, { source: 'own' }),
      item('demo-1', 1, { source: 'demo' as Product['source'] }),
    ];
    expect(needsRefresh(list, now).map((p) => p.id)).toEqual(['c3-a', 'c3-c']);
  });

  it('Budget wird mit neuen Preisen neu gerechnet, ohne Änderung bleibt das Outfit gleich', () => {
    const o = {
      id: 'o1',
      items: [item('c3-a', 100), item('c3-b', 50)],
      request: { ...defaultRequest, maxBudget: 160 },
      budget: { max: 160, total: 150, ok: true },
    } as unknown as Outfit;
    const fresh = new Map<string, Fresh>([
      [
        'c3-a',
        {
          id: 'c3-a',
          status: 'ok',
          price: 120,
          currency: 'EUR',
          url: 'https://x.example/a',
          shop: 'x',
          shopCount: 1,
          checkedAt: 1,
        },
      ],
    ]);
    const next = freshOutfit(o, fresh);
    expect(next.budget).toEqual({ max: 160, total: 170, ok: false });
    expect(freshOutfit(o, new Map())).toBe(o);
  });
});

describe('App: Abruf', () => {
  beforeEach(() => {
    forgetFresh();
    mockPost.mockReset();
  });
  const p = (id: string) => ({ id, source: 'channel3' }) as Product;

  it('höchstens 8 je Anfrage; gerade Geprüftes wird nicht erneut gefragt', async () => {
    mockPost.mockImplementation(async (_path, body) => {
      const { ids } = body as { ids: string[] };
      return Response.json({ items: ids.map((id) => ({ id, status: 'soldout', checkedAt: 1_000 })) });
    });
    const items = Array.from({ length: 10 }, (_, i) => p(`c3-${i}`));
    const first = await fetchFresh(items, 1_000);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect((mockPost.mock.calls[0][1] as { ids: string[] }).ids).toHaveLength(8);
    expect(first.size).toBe(10);
    const again = await fetchFresh(items, 2_000);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(again.get('c3-3')?.status).toBe('soldout');
  });

  it('Server-Fehler oder kaputte Antwort → nichts geändert, wirft nicht; nicht sofort wieder fragen', async () => {
    mockPost.mockResolvedValueOnce(new Response('x', { status: 500 }));
    await expect(fetchFresh([p('c3-a')], 0)).resolves.toEqual(new Map());
    await fetchFresh([p('c3-a')], 60_000);
    expect(mockPost).toHaveBeenCalledTimes(1);
    mockPost.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchFresh([p('c3-a')], 3 * 60_000)).resolves.toEqual(new Map());
    expect(mockPost).toHaveBeenCalledTimes(2);
    forgetFresh();
    // falsche Daten (kein https-Link, fremde id) werden verworfen
    mockPost.mockResolvedValueOnce(
      Response.json({
        items: [
          { id: 'c3-a', status: 'ok', price: 10, currency: 'EUR', url: 'javascript:x', shop: 's', shopCount: 1, checkedAt: 1 },
          { id: 'c3-zz', status: 'soldout', checkedAt: 1 },
        ],
      }),
    );
    await expect(fetchFresh([p('c3-a')])).resolves.toEqual(new Map());
  });
});
