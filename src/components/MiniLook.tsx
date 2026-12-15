/**
 * Kleine Vorschau eines Outfits: die Teile untereinander (Kopf bis Fuß),
 * z. B. für gespeicherte Outfits oder Karten auf der Startseite.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { Product, Slot } from '@/services/types';
import { makeStyles, radius } from '@/theme';

import { sortHeadToToe } from './pieces';
import { ProductImage } from './ProductImage';

const WEIGHT: Record<Slot, number> = {
  head: 0.7,
  outer: 1.2,
  top: 1.2,
  bottom: 1.2,
  shoes: 0.8,
  accessory: 0.7,
};

export function MiniLook({ items, width, height, max = 4 }: { items: Product[]; width: number; height: number; max?: number }) {
  const styles = useStyles();
  let shown = sortHeadToToe(items);
  // Zu viele Teile? Erst Accessoires, dann Kopfbedeckung weglassen.
  for (const drop of ['accessory', 'head'] as Slot[]) {
    if (shown.length > max) shown = shown.filter((p) => p.slot !== drop);
  }
  shown = shown.slice(0, max);
  const gap = 3;
  const total = shown.reduce((s, p) => s + WEIGHT[p.slot], 0) || 1;
  const free = height - gap * (shown.length - 1);
  return (
    <View style={[styles.box, { width, height, gap }]}>
      {shown.map((p) => {
        const h = Math.round((free * WEIGHT[p.slot]) / total);
        return <ProductImage key={p.id} product={p} artSize={Math.round(h * 0.8)} style={{ width, height: h }} />;
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    box: {
      borderRadius: radius.md,
      overflow: 'hidden',
      backgroundColor: colors.surfaceMuted,
    },
  }),
);
