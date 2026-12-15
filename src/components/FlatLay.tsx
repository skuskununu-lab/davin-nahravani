/**
 * Flat-Lay: das Outfit auf einen Blick.
 *  - Mit echten Fotos (Shop oder eigenes Teil): eine ruhige Collage aus Kacheln.
 *  - Ohne Fotos (Demo): gezeichnete Teile, von oben "fotografiert" übereinander gelegt.
 */
import { useTranslation } from 'react-i18next';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Product } from '@/services/types';
import { colors, radius, spacing } from '@/theme';

import { GarmentArt } from './GarmentArt';
import { ProductImage, hasPhotos } from './ProductImage';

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

function Tile({ product, flex, size }: { product: Product; flex: number; size: number }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.tile, { flex }]}>
      <ProductImage product={product} artSize={size} style={StyleSheet.absoluteFill} />
      {product.source === 'own' && (
        <View style={styles.ownTag}>
          <Text style={styles.ownTagText}>{t('results.ownItem')}</Text>
        </View>
      )}
    </View>
  );
}

/** Collage aus echten Fotos: links Hauptteil + Hose, rechts der Rest. */
function PhotoCollage({ items, width, height }: Props) {
  const get = (slot: Product['slot']) => items.find((p) => p.slot === slot);
  const outer = get('outer');
  const top = get('top');
  const main = outer ?? top;
  const bottom = get('bottom');
  const left = [main, bottom].filter((p): p is Product => !!p);
  const right = [outer ? top : undefined, get('shoes'), get('head'), get('accessory')].filter(
    (p): p is Product => !!p,
  );
  const art = Math.min(width, height) * 0.3;
  return (
    <View style={[styles.board, styles.collage, { width, height }]}>
      <View style={[styles.column, { flex: right.length ? 1.25 : 1 }]}>
        {left.map((p, i) => (
          <Tile key={p.id} product={p} flex={i === 0 ? 1.15 : 1} size={art} />
        ))}
      </View>
      {right.length > 0 && (
        <View style={styles.column}>
          {right.map((p) => (
            <Tile key={p.id} product={p} flex={1} size={art * 0.8} />
          ))}
        </View>
      )}
    </View>
  );
}

export function FlatLay({ items, width, height }: Props) {
  if (hasPhotos(items)) return <PhotoCollage items={items} width={width} height={height} />;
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
  collage: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'flex-start', padding: spacing.sm, gap: spacing.sm },
  column: { flex: 1, gap: spacing.sm },
  tile: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.white },
  ownTag: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ownTagText: { color: colors.white, fontSize: 10, fontWeight: '700' },
});
