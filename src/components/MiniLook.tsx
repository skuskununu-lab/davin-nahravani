/**
 * Kleine Vorschau eines Outfits: dieselbe ausgelegte Ansicht wie im Ergebnis
 * (freigestellte Teile übereinander), nur klein – z. B. für gespeicherte Outfits,
 * die Look-Auswahl oder das „Outfit des Tages".
 */
import React from 'react';

import type { Product } from '@/services/types';

import { OutfitBoard } from './OutfitBoard';

export function MiniLook({
  items,
  width,
  height,
  onUncuttable,
  onCropped,
}: {
  items: Product[];
  width: number;
  height: number;
  max?: number;
  onUncuttable?(product: Product): void;
  onCropped?(product: Product): Promise<boolean>;
}) {
  return (
    <OutfitBoard
      items={items}
      width={width}
      height={height}
      numbered={false}
      compact
      onUncuttable={onUncuttable}
      onCropped={onCropped}
    />
  );
}
