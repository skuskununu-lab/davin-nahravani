/** Preis eines Teils – bei Angeboten mit durchgestrichenem alten Preis und Rabatt. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Product } from '@/services/types';
import { makeStyles } from '@/theme';

import { T, formatPrice } from './ui';

export function PriceTag({ product }: { product: Product }) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const was = product.originalPrice && product.originalPrice > product.price ? product.originalPrice : null;
  const price = <T style={styles.price}>{formatPrice(product.price, locale, product.currency)}</T>;
  if (!was) return price;
  const off = Math.round((1 - product.price / was) * 100);
  return (
    <View
      style={styles.sale}
      accessibilityLabel={t('results.saleLabel', { price: formatPrice(product.price, locale), was: formatPrice(was, locale) })}
    >
      {price}
      <T variant="small">
        <T style={styles.was}>{formatPrice(was, locale, product.currency)}</T> -{off} %
      </T>
    </View>
  );
}

/** Schuhe: der Link führt zum günstigsten Shop – das steht dabei, wenn mehrere Shops verglichen wurden (Davin, 16.12.) */
export function CheapestNote({ product }: { product: Product }) {
  const { t } = useTranslation();
  if (product.slot !== 'shoes' || (product.shopCount ?? 0) < 2) return null;
  return <T variant="small">{t('results.cheapest')}</T>;
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    sale: { alignItems: 'flex-end' },
    price: { color: colors.ink },
    was: { fontSize: 15, lineHeight: 20, color: colors.muted, textDecorationLine: 'line-through' },
  }),
);
