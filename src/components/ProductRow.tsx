import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FABRICS } from '@/data/fabrics';
import type { Locale, Product } from '@/services/types';
import { makeStyles, spacing } from '@/theme';

import { ProductImage } from './ProductImage';
import { CheapestNote, PriceTag } from './PriceTag';
import { T } from './ui';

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
  onPress?: () => void;
}

export function ProductRow({ product, onPress }: Props) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const fabric = product.fabrics.map((f) => FABRICS[f]?.name[locale]).filter(Boolean).join(', ');
  const own = product.source === 'own';
  const details = [
    own ? t('results.ownItem') : product.brand,
    own || product.tier !== 'luxury' ? null : t('tiers.luxury'),
    product.colorName[locale],
    fabric,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <ProductImage product={product} artSize={52} style={styles.thumb} />
      <View style={styles.info}>
        <View style={styles.head}>
          <T style={styles.name} numberOfLines={2}>
            {product.name[locale]}
          </T>
          {!own && <PriceTag product={product} />}
        </View>
        <T variant="small" numberOfLines={1}>
          {details}
        </T>
        {!own && !!product.shop && (
          <T variant="small" numberOfLines={1}>
            {t('results.atShop', { shop: product.shop })}
          </T>
        )}
        {!own && <CheapestNote product={product} />}
        {!own && !onPress && (
          <Pressable
            onPress={() => openShop(product.url)}
            hitSlop={8}
            style={({ pressed }) => [styles.shop, pressed && { opacity: 0.5 }]}
            accessibilityRole="link"
            accessibilityLabel={`${t('results.buy')}: ${product.name[locale]}`}
          >
            <T style={styles.shopText}>{t('results.buy')}</T>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.lg,
      paddingVertical: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    thumb: { width: 84, height: 108 },
    info: { flex: 1, gap: 1 },
    head: { flexDirection: 'row', gap: spacing.md },
    name: { flex: 1, color: colors.ink },
    shop: { marginTop: 'auto', alignSelf: 'flex-start' },
    shopText: { fontSize: 16, lineHeight: 22, color: colors.ink, textDecorationLine: 'underline', textDecorationColor: colors.ink },
  }),
);
