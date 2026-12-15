/**
 * Die Liste unter der Outfit-Übersicht: jedes Teil mit Nummer, Foto,
 * Name, Preis, Shop-Link und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { ClothingSize, Locale, Product } from '@/services/types';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { sortHeadToToe } from './pieces';
import { ProductImage } from './ProductImage';
import { openShop } from './ProductRow';
import { Badge, T, formatPrice, tap } from './ui';

interface Props {
  items: Product[];
  size?: ClothingSize | null;
  onSwap?: (p: Product) => void;
}

export function PieceList({ items, size, onSwap }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      {sortHeadToToe(items).map((p, i) => (
        <PieceRow key={p.id} product={p} number={i + 1} size={size} onSwap={onSwap ? () => onSwap(p) : undefined} />
      ))}
    </View>
  );
}

function PieceRow({
  product,
  number,
  size,
  onSwap,
}: {
  product: Product;
  number: number;
  size?: ClothingSize | null;
  onSwap?: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const own = product.source === 'own';
  const live = product.source === 'channel3' || product.source === 'affiliate';
  const fabric = product.fabrics.map((f) => t(`fabrics.${f}`)).join(', ');
  const details = [t(`slots.${product.slot}`), live ? null : product.colorName[locale], fabric].filter(Boolean).join(' · ');
  const open = () => {
    if (own) return;
    tap();
    openShop(product.url);
  };

  return (
    <Pressable
      onPress={open}
      disabled={own}
      accessibilityRole={own ? undefined : 'link'}
      accessibilityLabel={`${number}. ${product.name[locale]}`}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.thumbWrap}>
        <ProductImage product={product} artSize={48} style={styles.thumb} fit={live ? 'contain' : 'cover'} cutout />
        <View style={styles.number}>
          <T style={styles.numberText}>{number}</T>
        </View>
      </View>
      <View style={styles.info}>
        <View style={styles.brandRow}>
          <T variant="label" style={{ fontSize: 11, flexShrink: 1 }} numberOfLines={1}>
            {own ? t('results.ownItem') : product.brand}
          </T>
          {!own && product.tier === 'luxury' && <Badge label={t('tiers.luxury')} tone="gold" />}
        </View>
        <T variant="heading" style={{ fontSize: 16 }} numberOfLines={2}>
          {product.name[locale]}
        </T>
        <T variant="small" numberOfLines={1}>
          {details}
        </T>
        {!own && (
          <View style={styles.bottomRow}>
            <T style={styles.price}>{formatPrice(product.price, locale, product.currency)}</T>
            {live && !!product.shop && (
              <T variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('results.atShop', { shop: product.shop })}
              </T>
            )}
          </View>
        )}
        {!own && (
          <View style={styles.actions}>
            <View style={styles.shopBtn}>
              <T style={styles.shopText}>{size ? t('results.pickSize', { size }) : t('results.buy')}</T>
              <Ionicons name="arrow-forward" size={13} color={colors.white} />
            </View>
            {onSwap && (
              <Pressable
                onPress={() => {
                  tap();
                  onSwap();
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`${t('results.swap')}: ${product.name[locale]}`}
                style={({ pressed }) => [styles.swapBtn, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="shuffle" size={15} color={colors.ink} />
                <T style={styles.swapText}>{t('results.swap')}</T>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    list: { gap: spacing.sm },
    row: {
      flexDirection: 'row',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    thumbWrap: { width: 92, height: 112 },
    thumb: { width: 92, height: 112, borderRadius: radius.md },
    number: {
      position: 'absolute',
      top: -6,
      left: -6,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.surface,
    },
    numberText: { color: colors.onInk, fontSize: 12, fontWeight: '800' },
    info: { flex: 1, gap: 2 },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: 2,
    },
    price: { fontSize: 17, fontWeight: '800', color: colors.ink },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    shopBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    shopText: { color: colors.white, fontSize: 13, fontWeight: '700' },
    swapBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderRadius: radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: colors.line,
    },
    swapText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  }),
);
