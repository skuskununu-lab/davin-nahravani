/**
 * Davin 17.12.: „Schuhe tauschen funktioniert nicht gut, verhält sich merkwürdig.“
 * Ein Schuh-Tausch soll einen sinnvollen anderen Schuh anbieten – nie einen unpassenden – und der Rest bleibt gleich.
 */
import { CATALOG } from '@/data/catalog';
import { alternativesFor, cheaperTwin } from '@/services/ai/engine';
import { ADD_ITEM_ID } from '@/services/products/types';
import type { Outfit, Product } from '@/services/types';
import { defaultRequest } from '@/services/types';

const base = CATALOG.find((p) => p.slot === 'shoes')!;
const shoe = (id: string, price: number, formality: Product['formality'], type = base.type): Product => ({
  ...base,
  id,
  type,
  price,
  formality,
  source: 'channel3',
  photoOk: true,
  colorHex: '#111111',
});
const top: Product = { ...CATALOG.find((p) => p.slot === 'top')!, id: 'top', price: 180, source: 'channel3', photoOk: true };

const outfitWith = (current: Product, options: Product[], maxBudget?: number): Outfit => ({
  id: 'o',
  title: 't',
  description: '',
  items: [top, current],
  createdAt: 0,
  request: { ...defaultRequest(), maxBudget: maxBudget ?? null },
  generatedBy: 'gemini',
  options: { shoes: options },
});

it('knappes Budget: Schuhe, die nicht teurer sind als der jetzige, bleiben zur Auswahl', () => {
  const current = shoe('now', 120, top.formality);
  const options = [shoe('a', 90, top.formality), shoe('b', 119, top.formality), shoe('c', 160, top.formality)];
  // Outfit liegt schon über dem Budget (180 + 120 > 250) → früher blieb gar nichts übrig
  const ids = alternativesFor(current, outfitWith(current, options, 250)).map((p) => p.id);
  expect(ids).toEqual(expect.arrayContaining(['a', 'b']));
  expect(ids).not.toContain('c');
});

it('ähnlich schicke Schuhe zuerst (Loafer eher gegen Loafer als gegen Turnschuh)', () => {
  const current = shoe('now', 120, 3, 'loafers');
  // Shop-Teile bringen keinen echten Wert für „schick“ mit: Art und Name zählen
  const options = [shoe('sneaker', 100, 3, 'sneakers'), shoe('loafer', 110, 3, 'loafers')];
  const ids = alternativesFor(current, { ...outfitWith(current, options), items: [current] }).map((p) => p.id);
  expect(ids[0]).toBe('loafer');
});

it('Schuhe hinzufügen (Outfit ohne Schuhe) nimmt nicht den ersten Vorschlag als Preisgrenze', () => {
  const add = { ...shoe('x', 50, 3), id: ADD_ITEM_ID };
  const options = [shoe('cheap', 50, 3), shoe('dear', 140, 3)];
  const outfit = { ...outfitWith(add, options, 250), items: [top] };
  expect(alternativesFor(add, outfit).map((p) => p.id)).toEqual(['cheap']);
});

it('Spar-Tipp überspringt Schuhe, die nicht taugen (z. B. kein geprüftes Paar-Foto)', () => {
  const current = shoe('now', 200, top.formality);
  const options = [shoe('unchecked', 80, top.formality), shoe('checked', 90, top.formality)];
  const outfit = outfitWith(current, options);
  expect(cheaperTwin(current, outfit)?.id).toBe('unchecked');
  expect(cheaperTwin(current, outfit, undefined, (p) => (p.id === 'checked' ? p : null))?.id).toBe('checked');
  expect(cheaperTwin(current, outfit, undefined, () => null)).toBeNull();
});
