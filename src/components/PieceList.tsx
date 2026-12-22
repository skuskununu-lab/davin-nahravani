/**
 * Die Liste unter der Outfit-Übersicht: jedes Teil mit Foto,
 * Name, Preis, Shop-Link und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FABRICS } from '@/data/fabrics';
import { sizeForBrand, type ClothingSize, type Locale, type Product } from '@/services/types';
import { track } from '@/services/stats';
import { useApp } from '@/state/AppState';
import { makeStyles, spacing, useColors } from '@/theme';
import { vintedSearchUrl } from '@/utils/vinted';

import { sortHeadToToe } from './pieces';
import { ProductImage } from './ProductImage';
import { openShop } from './ProductRow';
import { LinkHelp } from './LinkHelp';
import { useShopLink } from './useShopLink';
import { CheapestNote, PriceTag } from './PriceTag';
import { T, tap } from './ui';

interface Props {
  items: Product[];
  size?: ClothingSize | null;
  onSwap?: (p: Product) => void;
  /** Spar-Tipp je Teil (gleiche Art, deutlich günstiger) und was beim Antippen passiert */
  saving?: (p: Product) => Product | null;
  onSave?: (from: Product, to: Product) => void;
}

export function PieceList({ items, size, onSwap, saving, onSave }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      {sortHeadToToe(items).map((p) => {
        const twin = saving?.(p) ?? null;
        return (
          <PieceRow
            key={p.id}
            product={p}
            size={size}
            onSwap={onSwap ? () => onSwap(p) : undefined}
            twin={twin}
            onTwin={twin && onSave ? () => onSave(p, twin) : undefined}
          />
        );
      })}
    </View>
  );
}

function PieceRow({
  product,
  size,
  onSwap,
  twin,
  onTwin,
}: {
  product: Product;
  size?: ClothingSize | null;
  onSwap?: () => void;
  twin?: Product | null;
  onTwin?: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { toggleWish, isWished, preferences } = useApp();
  const buySize = sizeForBrand(product.brand, preferences, size);
  const own = product.source === 'own';
  const link = useShopLink(product);
  // bei der letzten Prüfung (Channel3) nicht mehr kaufbar: kein Kaufen-Knopf, kein Shop-Link (Davin 21.12.)
  const soldOut = !own && product.soldOut === true;
  const wished = !own && isWished(product.id);
  const live = product.source === 'channel3' || product.source === 'affiliate';
  const fabric = product.fabrics.map((f) => FABRICS[f]?.name[locale]).filter(Boolean).join(', ');
  const details = [
    own ? t('results.ownItem') : product.brand,
    own || product.tier !== 'luxury' ? null : t('tiers.luxury'),
    live ? null : product.colorName[locale],
    fabric,
  ]
    .filter(Boolean)
    .join(' · ');
  const open = () => {
    if (own || soldOut) return;
    tap();
    void link.open();
  };

  return (
    <Pressable
      onPress={open}
      disabled={own || soldOut}
      accessibilityRole={own || soldOut ? undefined : 'link'}
      accessibilityLabel={product.name[locale]}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
    >
      <ProductImage product={product} artSize={48} style={styles.thumb} fit={live ? 'contain' : 'cover'} cutout />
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
        {!own && (
          <View style={styles.actions}>
            <View style={styles.words}>
              {soldOut ? (
                <T variant="label">{t('results.soldOut')}</T>
              ) : (
                <View style={styles.shop}>
                  <T style={[styles.word, styles.shopWord]}>
                    {buySize ? t('results.pickSize', { size: buySize }) : t('results.buy')}
                  </T>
                  {link.busy && <ActivityIndicator size="small" color={colors.ink} style={styles.busy} />}
                </View>
              )}
              {onSwap && (
                <Pressable
                  onPress={() => {
                    tap();
                    onSwap();
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('results.swap')}: ${product.name[locale]}`}
                  style={({ pressed }) => pressed && { opacity: 0.5 }}
                >
                  <T style={styles.word}>{t('results.swap')}</T>
                </Pressable>
              )}
              {/* Ähnliches gebraucht auf Vinted (öffnet Vinteds eigene Suche, Davin 17.12.) */}
              <Pressable
                onPress={() => {
                  tap();
                  openShop(vintedSearchUrl(product, locale));
                }}
                hitSlop={8}
                accessibilityRole="link"
                accessibilityLabel={t('results.vintedLabel', { name: product.name[locale] })}
                style={({ pressed }) => pressed && { opacity: 0.5 }}
              >
                <T style={styles.word}>{t('results.vinted')}</T>
              </Pressable>
            </View>
            {/* Merkliste (Davin 20.12.): Teil merken, später wiederfinden und Outfits damit bauen */}
            <Pressable
              onPress={() => {
                tap();
                if (!wished) track('wish_added');
                toggleWish(product);
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityState={{ selected: wished }}
              accessibilityLabel={wished ? t('wishlist.remove') : t('wishlist.add')}
              style={({ pressed }) => pressed && { transform: [{ scale: 0.9 }] }}
            >
              <Ionicons name={wished ? 'heart' : 'heart-outline'} size={21} color={colors.ink} />
            </Pressable>
          </View>
        )}
        {!own && !soldOut && <LinkHelp link={link} />}
        {twin && onTwin && (
          <Pressable
            onPress={() => {
              tap();
              onTwin();
            }}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={t('results.savingLabel', {
              name: `${twin.brand} ${twin.name[locale]}`,
              n: Math.round(product.price - twin.price),
            })}
            style={({ pressed }) => [styles.saving, pressed && { opacity: 0.7 }]}
          >
            <T variant="small" style={styles.savingText} numberOfLines={2}>
              {t('results.saving', {
                name: `${twin.brand} ${twin.name[locale]}`,
                n: Math.round(product.price - twin.price),
              })}
            </T>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    list: { borderTopWidth: 1, borderTopColor: colors.line },
    saving: { marginTop: spacing.sm },
    savingText: { color: colors.ink },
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
    actions: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: 'auto', paddingTop: spacing.md },
    words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 6 },
    word: { fontSize: 16, lineHeight: 22, color: colors.muted },
    shop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    shopWord: { color: colors.ink, textDecorationLine: 'underline', textDecorationColor: colors.ink },
    busy: { width: 13, height: 13, transform: [{ scale: 0.7 }] },
  }),
);
