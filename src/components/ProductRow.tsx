import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FABRICS } from '@/data/fabrics';
import type { Locale, Product } from '@/services/types';
import { makeStyles, radius, spacing } from '@/theme';

import { ClosetMatchLine } from './ClosetMatch';
import { ProductImage } from './ProductImage';
import { CheapestNote, PriceTag } from './PriceTag';
import { Badge, T } from './ui';

export async function openShop(url: string) {
  if (Platform.OS === 'web') {
    await Linking.openURL(url);
    return;
  }
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url);
  }
}

interface Props {
  product: Product;
  onSwap?: () => void;
  onPress?: () => void;
  selected?: boolean;
}

export function ProductRow({ product, onSwap, onPress, selected }: Props) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const fabric = product.fabrics
    .map((f) => FABRICS[f]?.name[locale])
    .filter(Boolean)
    .join(', ');
  const own = product.source === 'own';
  const details = [product.colorName[locale], fabric, t(`slots.${product.slot}`)].filter(Boolean).join(' · ');

  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, selected && styles.selected, pressed && { opacity: 0.8 }]}
    >
      <ProductImage product={product} artSize={52} style={styles.thumb} cutout={own} />
      <View style={styles.info}>
        <View style={styles.brandRow}>
          <T variant="label" style={{ fontSize: 11, flexShrink: 1 }} numberOfLines={1}>
            {own ? t('results.ownItem') : product.brand}
          </T>
          {!own && product.tier === 'luxury' && <Badge label={t('tiers.luxury')} tone="gold" />}
        </View>
        <T variant="heading" style={styles.name} numberOfLines={2}>
          {product.name[locale]}
        </T>
        <T variant="small" numberOfLines={1}>
          {details}
        </T>
        {!own && (
          <View style={styles.priceRow}>
            <PriceTag product={product} size={15} />
            {!!product.shop && (
              <T variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('results.atShop', { shop: product.shop })}
              </T>
            )}
          </View>
        )}
        {!own && <CheapestNote product={product} />}
        {!own && <ClosetMatchLine product={product} />}
      </View>
      {!own && (onSwap || !onPress) && (
        <View style={styles.actions}>
          {product.soldOut ? (
            <T variant="small">{t('results.soldOut')}</T>
          ) : (
            <Pressable
              onPress={() => openShop(product.url)}
              style={[styles.action, styles.actionPrimary]}
              accessibilityRole="link"
              accessibilityLabel={`${t('results.buy')}: ${product.name[locale]}`}
            >
              <T style={styles.actionTextPrimary}>{t('results.buy')}</T>
            </Pressable>
          )}
          {onSwap && (
            <Pressable onPress={onSwap} style={styles.action}>
              <T style={styles.actionText}>{t('results.swap')}</T>
            </Pressable>
          )}
        </View>
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
    },
    selected: { borderColor: colors.ink, borderWidth: 1.5 },
    thumb: {
      width: 72,
      height: 84,
      borderRadius: radius.sm,
    },
    info: { flex: 1, gap: 1 },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    name: { fontSize: 15 },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
      marginTop: 2,
    },
    actions: { gap: 6 },
    action: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
    },
    actionPrimary: { backgroundColor: colors.ink, borderColor: colors.ink },
    actionText: { fontSize: 13, fontWeight: '600', color: colors.ink },
    actionTextPrimary: { fontSize: 13, fontWeight: '600', color: colors.onInk },
  }),
);
