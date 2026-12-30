/**
 * Idee 1 (Davin 24.12.: „besser Sachen erkennen“): die Bild-Beschreibungen der Shops mitlesen. Alle Texte aus echten
 * Antworten der Produktsuche.
 * @jest-environment node
 */
import { traitsDescribed, traitsIn } from '@/data/traits';
import { toProduct, type C3Product } from '@/services/products/channel3.server';
import { pieceScore, styleFeatures } from '@/services/products/styleScore';
import { defaultRequest, type GarmentType, type Slot } from '@/services/types';

type Shot = [type: string, text: string, main?: boolean];
const found = (title: string, slot: Slot, type: GarmentType, shots: Shot[]) =>
  toProduct(
    {
      id: title,
      title,
      gender: 'male',
      colors: [{ hex: '#1A1A1A', percentage: 90 }],
      images: shots.map(([shot_type, alt_text, main], n) => ({
        url: `https://cdn.trychannel3.com/${n}.jpg`,
        is_main_image: !!main,
        shot_type,
        alt_text,
      })),
      offers: [
        {
          url: 'https://shop.example/p/1',
          domain: 'shop.example',
          price: { price: 60, currency: 'EUR' },
          availability: 'InStock',
        },
      ],
    } as C3Product,
    { gender: 'men', slot, type },
  )!;

it('findet Muster und Aufdruck, die im Namen fehlen', () => {
  const striped = found('OVERSIZED HEAVYWEIGHT T-SHIRT', 'top', 'tshirt', [
    ['on_model', 'Man wearing a t-shirt and jeans.', true],
    ['hero', 'Oversized striped t-shirt laid flat on a white background.'],
  ]);
  expect(striped.seen).toContain('striped');
  expect(styleFeatures(striped).pattern).toBe(true);
  expect(styleFeatures({ ...striped, seen: undefined }).pattern).toBe(false);

  const skeleton = found('Statisches T-Shirt', 'top', 'tshirt', [['hero', 'Black t-shirt with a white graphic of a skeleton.', true]]);
  expect(styleFeatures(skeleton).loud).toBe(true);

  const plaid = found('Harrington-Jacke für Herren', 'outer', 'jacket', [
    ['hero', 'Brown and tan plaid Harrington jacket lying flat.', true],
  ]);
  expect(styleFeatures(plaid).pattern).toBe(true);
});

it('ein ruhig geplantes Teil gewinnt gegen eins, dessen Aufdruck nur in der Beschreibung steht', () => {
  const plain = found('T-Shirt A', 'top', 'tshirt', [['hero', 'Front view of a black t-shirt.', true]]);
  const loud = found('T-Shirt B', 'top', 'tshirt', [['hero', 'Black t-shirt with a white motorcycle graphic.', true]]);
  const points = (p: typeof plain) =>
    pieceScore(p, { type: 'tshirt', query: 'Herren T-Shirt schwarz' }, { ...defaultRequest(), temperature: null });
  expect(points(plain)).toBeGreaterThan(points(loud));
});

it('liest nie, was zu einem anderen Teil, zum Model, zum Hintergrund oder nur zu einem Detail gehört', () => {
  const texts: [string, string][] = [
    ['Front view of a dark blue knitted jacket with a striped shirt underneath.', 'striped'],
    ['Black anorak jacket with camouflage pocket detail.', 'camo'],
    ['Pair of Samba OG shoes resting on leopard print fabric.', 'animal'],
    ['Front view of black chinos and striped shirt.', 'striped'],
    ['Dark charcoal oversized t-shirt with Barbour logo on chest', 'logo'],
    ["Black men's jacket with a hood and quilted pattern.", 'print'],
  ];
  texts.forEach(([text, trait]) => expect([text, traitsDescribed(text)]).toEqual([text, expect.not.arrayContaining([trait])]));

  // Hose, bei der der Shop auch ein Foto vom Pullover zeigt; Model-Fotos; Nahaufnahmen; Rückseite
  const chinos = found('Gant Slim Fit Chinos', 'bottom', 'trousers', [
    ['hero', 'Front view of slim-fit black dress pants laid flat.', true],
    ['hero', 'Front view of a striped sweater.'],
    ['on_model', 'Man wearing a checked jacket.'],
    ['hero', 'Close-up of a striped lining.'],
    ['hero', 'Back view of floral trousers.'],
  ]);
  expect(chinos.seen).toEqual(['slim']);
  // steht nichts Besonderes da, kommt auch nichts dazu
  expect(found('Pullover', 'top', 'sweater', [['hero', 'Front view of a grey sweater.', true]])).not.toHaveProperty('seen');
});

it('versteht geplante Merkmale auch auf Englisch', () => {
  expect(traitsIn('Herren Nietenjacke Leder schwarz')).toEqual(expect.arrayContaining(['studded', 'leather']));
  const jacket = (name: string) => found(name, 'outer', 'jacket', [['hero', 'Black jacket.', true]]);
  const points = (name: string) =>
    pieceScore(jacket(name), { type: 'jacket', query: 'Herren Nietenjacke schwarz' }, { ...defaultRequest(), temperature: null });
  expect(points('Studded Jacket')).toBeGreaterThan(points('Clean Jacket'));
  // Wildleder ist kein Leder, „lace-up“ keine Spitze
  expect(traitsIn('Wildlederjacke')).toEqual(['suede']);
  expect(traitsIn('Lace-up boots')).toEqual([]);
});
