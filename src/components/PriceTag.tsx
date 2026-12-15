/** Preis eines Teils – bei Angeboten mit durchgestrichenem alten Preis und Rabatt. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Product } from '@/services/types';
import { makeStyles, useColors } from '@/theme';

import { Badge, T, formatPrice } from './ui';

export function PriceTag({ product, size = 17 }: { product: Product; size?: number }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const was = product.originalPrice && product.originalPrice > product.price ? product.originalPrice : null;
  const price = (
    <T style={[styles.price, { fontSize: size }, was ? { color: colors.accent } : null]}>
      {formatPrice(product.price, locale, product.currency)}
    </T>
  );
  if (!was) return price;
  const off = Math.round((1 - product.price / was) * 100);
  return (
    <View
      style={styles.row}
      accessibilityLabel={t('results.saleLabel', { price: formatPrice(product.price, locale), was: formatPrice(was, locale) })}
    >
      {price}
      <T style={styles.was}>{formatPrice(was, locale, product.currency)}</T>
      <Badge label={`-${off} %`} tone="accent" />
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    price: { fontWeight: '800', color: colors.ink },
    was: { fontSize: 13, color: colors.muted, textDecorationLine: 'line-through' },
  }),
);
