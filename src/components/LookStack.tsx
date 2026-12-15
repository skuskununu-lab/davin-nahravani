/**
 * Das Outfit als "Lookbook": alle Teile groß untereinander,
 * von Kopf bis Fuß – mit echtem Foto, Preis, Shop-Knopf und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { PHOTO_CREDIT } from '@/data/photos';
import type { Locale, Product, Slot } from '@/services/types';
import { colors, radius, shadow, spacing } from '@/theme';

import { ProductImage } from './ProductImage';
import { openShop } from './ProductRow';
import { Badge, T, formatPrice, tap } from './ui';

const ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];
/** Kleinere Teile bekommen ein flacheres Bild, Kleidung ein großes. */
const SMALL: Slot[] = ['head', 'shoes', 'accessory'];

export function sortHeadToToe(items: Product[]): Product[] {
  return [...items].sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
}

interface Props {
  items: Product[];
  width: number;
  onSwap?: (p: Product) => void;
}

export function LookStack({ items, width, onSwap }: Props) {
  return (
    <View style={styles.stack}>
      {sortHeadToToe(items).map((p, i) => (
        <Animated.View key={p.id} entering={FadeInDown.delay(i * 70).duration(380)}>
          <LookCard product={p} width={width} onSwap={onSwap ? () => onSwap(p) : undefined} />
        </Animated.View>
      ))}
    </View>
  );
}

function LookCard({ product, width, onSwap }: { product: Product; width: number; onSwap?: () => void }) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const own = product.source === 'own';
  const small = SMALL.includes(product.slot);
  const imageHeight = Math.round(width * (small ? 0.62 : 1.05));
  const live = product.source === 'channel3' || product.source === 'affiliate';
  const fabric = product.fabrics.map((f) => t(`fabrics.${f}`)).join(', ');

  const open = () => {
    if (own) return;
    tap();
    openShop(product.url);
  };

  return (
    <View style={[styles.card, shadow]}>
      <Pressable onPress={open} disabled={own} accessibilityRole={own ? undefined : 'link'} accessibilityLabel={product.name[locale]}>
        <ProductImage product={product} artSize={Math.round(imageHeight * 0.55)} style={{ width: '100%', height: imageHeight }} />
        <View style={styles.topRow}>
          <View style={styles.slotTag}>
            <T style={styles.slotText}>{own ? t('results.ownItem') : t(`slots.${product.slot}`)}</T>
          </View>
          {!own && onSwap && (
            <Pressable
              onPress={() => {
                tap();
                onSwap();
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t('results.swap')}: ${product.name[locale]}`}
              hitSlop={8}
              style={({ pressed }) => [styles.swapBtn, pressed && { opacity: 0.8 }]}>
              <Ionicons name="shuffle" size={16} color={colors.ink} />
              <T style={styles.swapText}>{t('results.swap')}</T>
            </Pressable>
          )}
        </View>
        {product.source === 'demo' && !!product.imageUrl && (
          <T style={styles.credit}>{t('results.photoCredit', { source: PHOTO_CREDIT })}</T>
        )}
      </Pressable>

      <View style={styles.info}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.brandRow}>
            <T variant="label" style={{ fontSize: 11, flexShrink: 1 }} numberOfLines={1}>
              {own ? t('results.ownItem') : product.brand}
            </T>
            {!own && product.tier === 'luxury' && <Badge label={t('tiers.luxury')} tone="gold" />}
          </View>
          <T variant="heading" numberOfLines={2}>
            {live ? product.name[locale] : `${product.name[locale]} · ${product.colorName[locale]}`}
          </T>
          <T variant="small" numberOfLines={1}>
            {[fabric, live && product.shop ? t('results.atShop', { shop: product.shop }) : null].filter(Boolean).join(' · ')}
          </T>
        </View>
        {!own && (
          <View style={styles.buyCol}>
            <T style={styles.price}>{formatPrice(product.price, locale, product.currency)}</T>
            <Pressable
              onPress={open}
              accessibilityRole="link"
              accessibilityLabel={`${t('results.buy')}: ${product.name[locale]}`}
              style={({ pressed }) => [styles.buyBtn, pressed && { opacity: 0.85 }]}>
              <T style={styles.buyText}>{t('results.buy')}</T>
              <Ionicons name="arrow-forward" size={14} color={colors.white} />
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  topRow: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  slotTag: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  slotText: { fontSize: 12, fontWeight: '700', color: colors.ink, letterSpacing: 0.3 },
  swapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  swapText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  credit: {
    position: 'absolute',
    right: 8,
    bottom: 6,
    fontSize: 10,
    color: 'rgba(255,255,255,0.9)',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: 3,
  },
  info: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, alignItems: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  buyCol: { alignItems: 'flex-end', gap: spacing.sm },
  price: { fontSize: 18, fontWeight: '700', color: colors.ink },
  buyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  buyText: { fontSize: 13, fontWeight: '700', color: colors.white },
});
