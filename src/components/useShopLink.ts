/** „Zum Shop“ für ein Teil: vorher kurz nachsehen, öffnen, und danach „Link geht nicht?“ anbieten (shopLink.ts). */
import { useState } from 'react';
import { Platform } from 'react-native';
import { useTranslation } from 'react-i18next';

import { applyFresh } from '@/services/products/fresh';
import { checkBeforeOpen, otherShop, webSearchUrl } from '@/services/products/shopLink';
import type { Locale, Product } from '@/services/types';
import { useApp } from '@/state/AppState';

import { openShop } from './ProductRow';

export function useShopLink(product: Product) {
  const { i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { updateProduct } = useApp();
  const [busy, setBusy] = useState(false);
  /** schon einmal geöffnet → „Link geht nicht?“ zeigen; searched = kein anderer Shop, Internet-Suche geöffnet */
  const [state, setState] = useState<'new' | 'opened' | 'searched'>('new');
  /** beim Antippen als ausverkauft erkannt (Teile der Merkliste stehen nicht im Outfit, dort ändert updateProduct nichts) */
  const [gone, setGone] = useState<string | null>(null);

  const open = async () => {
    if (busy) return;
    // im Browser sofort öffnen (nach dem Warten blockiert er neue Fenster)
    if (Platform.OS === 'web') {
      setState('opened');
      await openShop(product.url);
      return;
    }
    setBusy(true);
    const fresh = await checkBeforeOpen(product);
    setBusy(false);
    if (fresh) updateProduct(product.id, fresh);
    // inzwischen ausverkauft: nicht ins Leere schicken, das Teil zeigt jetzt „Gerade ausverkauft“
    if (fresh?.status === 'soldout') return setGone(product.id);
    setState('opened');
    await openShop(applyFresh(product, fresh ?? undefined).url);
  };

  const other = async () => {
    if (busy) return;
    setBusy(true);
    const fresh = await otherShop(product);
    setBusy(false);
    if (fresh) {
      updateProduct(product.id, fresh);
      await openShop(applyFresh(product, fresh).url);
      return;
    }
    setState('searched');
    await openShop(webSearchUrl(product, locale));
  };

  return { open, other, busy, state, soldOut: product.soldOut === true || gone === product.id };
}
