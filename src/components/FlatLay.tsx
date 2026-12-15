/**
 * Flat-Lay: die Teile "von oben fotografiert" übereinander gelegt –
 * Kopf, Oberteil(e), Unterteil, Schuhe. Leicht gedreht, damit es lebendig wirkt.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { Product } from '@/services/types';
import { colors, radius } from '@/theme';

import { GarmentArt } from './GarmentArt';

interface Props {
  items: Product[];
  width: number;
  height: number;
}

const TILT: Record<Product['slot'], string> = {
  head: '-6deg',
  outer: '-4deg',
  top: '3deg',
  bottom: '-2deg',
  shoes: '4deg',
  accessory: '8deg',
};

export function FlatLay({ items, width, height }: Props) {
  const get = (slot: Product['slot']) => items.find((p) => p.slot === slot);
  const head = get('head');
  const outer = get('outer');
  const top = get('top');
  const bottom = get('bottom');
  const shoes = get('shoes');
  const acc = get('accessory');

  const rows = [head ? 0.55 : 0, 1, 1.05, 0.7].filter((r) => r > 0);
  const unit = Math.min((height - 24) / rows.reduce((a, b) => a + b, 0), width * 0.42);

  const piece = (p: Product | undefined, size: number) =>
    p ? (
      <View key={p.id} style={{ transform: [{ rotate: TILT[p.slot] }] }}>
        <GarmentArt type={p.type} color={p.colorHex} size={size} />
      </View>
    ) : null;

  return (
    <View style={[styles.board, { width, height }]}>
      {head && <View style={styles.row}>{piece(head, unit * 0.6)}</View>}
      <View style={[styles.row, { marginTop: -unit * 0.05 }]}>
        {outer && top ? (
          <>
            <View style={{ marginRight: -unit * 0.18 }}>{piece(outer, unit * 1.02)}</View>
            <View style={{ marginTop: unit * 0.1 }}>{piece(top, unit * 0.86)}</View>
          </>
        ) : (
          piece(outer ?? top, unit * 1.04)
        )}
      </View>
      <View style={[styles.row, { marginTop: -unit * 0.08 }]}>{piece(bottom, unit * 1.06)}</View>
      <View style={[styles.row, { marginTop: -unit * 0.12 }]}>{piece(shoes, unit * 0.78)}</View>
      {acc && <View style={[styles.accessory, { top: height * 0.38, right: width * 0.04 }]}>{piece(acc, unit * 0.62)}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  accessory: { position: 'absolute' },
});
