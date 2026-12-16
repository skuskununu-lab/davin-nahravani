/**
 * Ersatz-Weg ohne KI: Live-Suche mit vielen Schuhen, auch bei unbekanntem Anlass.
 * @jest-environment node
 */
import { demoStylistWithProvider } from '@/services/ai/demo-stylist';
import { channel3Provider } from '@/services/products/channel3.server';
import { resetSubrequests } from '@/services/subrequests.server';
import { defaultRequest } from '@/services/types';

it('Demo-KI mit Live-Suche: 3 Outfits mit Schuh-Auswahl, auch wenn der Anlass unbekannt ist', async () => {
  resetSubrequests();
  let n = 0;
  const fetchImpl = (async () =>
    new Response(
      JSON.stringify({
        products: [0, 1, 2].map((i) => ({
          id: `p${n++}`,
          title: 'Herren Teil',
          brands: [{ id: 'b', name: 'B' }],
          images: [{ url: 'https://x/a.jpg', is_main_image: true, shot_type: 'hero' }],
          offers: [{ url: 'https://shop/p', domain: 'shop', price: { price: 40 + i, currency: 'EUR' }, availability: 'InStock' }],
          gender: 'male',
        })),
      }),
    )) as unknown as typeof fetch;
  const provider = channel3Provider({ apiKey: 'k', fetchImpl });
  const res = await demoStylistWithProvider(
    { locale: 'de', request: { ...defaultRequest(), gender: 'men', occasion: 'casual' as never, maxBudget: 400 } },
    provider,
  );
  expect(res.outfits).toHaveLength(3);
  res.outfits.forEach((o) => expect(o.options?.shoes?.length).toBeGreaterThan(10));
});
