/**
 * Die Liste unter der Outfit-Übersicht: jedes Teil mit Foto,
 * Name, Preis, Shop-Link und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FABRICS } from '@/data/fabrics';
import { inSize, wishedSize, type SizeWish } from '@/services/products/sizes';
import type { Locale, Product } from '@/services/types';
import { track } from '@/services/stats';
import { useApp } from '@/state/AppState';
import { makeStyles, radius, spacing, useColors } from '@/theme';
import { vintedSearchUrl } from '@/utils/vinted';

import { ClosetMatch } from './ClosetMatch';
import { sortHeadToToe } from './pieces';
import { ProductImage } from './ProductImage';
import { openShop } from './ProductRow';
import { LinkHelp } from './LinkHelp';
import { useShopLink } from './useShopLink';
import { CheapestNote, PriceTag } from './PriceTag';
import { Badge, T, tap } from './ui';

interface Props {
  items: Product[];
  /** Größen, für die das Outfit gemacht ist */
  wish: SizeWish;
  onSwap?: (p: Product) => void;
  /** Spar-Tipp je Teil (gleiche Art, deutlich günstiger) und was beim Antippen passiert */
  saving?: (p: Product) => Product | null;
  onSave?: (from: Product, to: Product) => void;
}

export function PieceList({ items, wish, onSwap, saving, onSave }: Props) {
  const styles = useStyles();
  // eigene und neue Teile in einem Outfit: klar kennzeichnen (Davin 25.12., Phase 7)
  const mixed = items.some((p) => p.source === 'own') && items.some((p) => p.source !== 'own');
  return (
    <View style={styles.list}>
      {sortHeadToToe(items).map((p) => {
        const twin = saving?.(p) ?? null;
        return (
          <PieceRow
            key={p.id}
            product={p}
            isNew={mixed}
            wish={wish}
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
  isNew,
  wish,
  onSwap,
  twin,
  onTwin,
}: {
  product: Product;
  /** neben eigenen Teilen: neue Teile bekommen „Neu“ */
  isNew: boolean;
  wish: SizeWish;
  onSwap?: () => void;
  twin?: Product | null;
  onTwin?: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { toggleWish, isWished, preferences } = useApp();
  const mine = { ...wish, preferences };
  const buySize = wishedSize(product, mine);
  const own = product.source === 'own';
  const link = useShopLink(product);
  // bei der letzten Prüfung (Channel3) nicht mehr kaufbar: kein Kaufen-Knopf, kein Shop-Link (Davin 21.12.)
  const soldOut = !own && link.soldOut;
  const sizeGone = !own && !soldOut && inSize(product, mine) === false;
  const wished = !own && isWished(product.id);
  const live = product.source === 'channel3' || product.source === 'affiliate';
  const fabric = product.fabrics
    .map((f) => FABRICS[f]?.name[locale])
    .filter(Boolean)
    .join(', ');
  const details = [live ? null : product.colorName[locale], fabric].filter(Boolean).join(' · ');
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
      <View style={styles.thumbWrap}>
        <ProductImage product={product} artSize={48} style={styles.thumb} fit={live ? 'contain' : 'cover'} cutout />
      </View>
      <View style={styles.info}>
        <View style={styles.brandRow}>
          <T variant="label" style={{ fontSize: 11, flexShrink: 1 }} numberOfLines={1}>
            {own ? t('results.ownItem') : product.brand}
          </T>
          {!own && isNew && <Badge label={t('results.newItem')} tone="muted" />}
          {!own && product.tier === 'luxury' && <Badge label={t('tiers.luxury')} tone="gold" />}
          {/* Merkliste (Davin 20.12.): Teil merken, später wiederfinden und Outfits damit bauen */}
          {!own && (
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
              style={({ pressed }) => [styles.heart, pressed && { transform: [{ scale: 0.9 }] }]}
            >
              <Ionicons name={wished ? 'heart' : 'heart-outline'} size={20} color={wished ? colors.accent : colors.muted} />
            </Pressable>
          )}
        </View>
        <T variant="heading" style={{ fontSize: 16 }} numberOfLines={2}>
          {product.name[locale]}
        </T>
        {!!details && (
          <T variant="small" numberOfLines={1}>
            {details}
          </T>
        )}
        {!own && (
          <View style={styles.bottomRow}>
            <PriceTag product={product} />
            {!!product.shop && (
              <T variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('results.atShop', { shop: product.shop })}
              </T>
            )}
          </View>
        )}
        {!own && <CheapestNote product={product} />}
        {sizeGone && <T variant="small">{t('results.sizeGone', { size: buySize })}</T>}
        {!own && (
          <View style={styles.actions}>
            {soldOut ? (
              <View style={styles.soldOut}>
                <T style={styles.soldOutText}>{t('results.soldOut')}</T>
              </View>
            ) : (
              <View style={styles.shopBtn}>
                <T style={styles.shopText}>{buySize && !sizeGone ? t('results.pickSize', { size: buySize }) : t('results.buy')}</T>
                {link.busy && <ActivityIndicator size="small" color={colors.onAccent} style={styles.busy} />}
              </View>
            )}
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
                <T style={styles.swapText}>{t('results.swap')}</T>
              </Pressable>
            )}
            {/* Ähnliches gebraucht auf Vinted (öffnet Vinteds eigene Suche, Davin 17.12.) */}
            <Pressable
              onPress={() => {
                tap();
                openShop(vintedSearchUrl(product, locale));
              }}
              hitSlop={6}
              accessibilityRole="link"
              accessibilityLabel={t('results.vintedLabel', { name: product.name[locale] })}
              style={({ pressed }) => [styles.swapBtn, pressed && { opacity: 0.7 }]}
            >
              <T style={styles.swapText}>{t('results.vinted')}</T>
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
      {!own && !soldOut && <ClosetMatch product={product} />}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    list: { gap: spacing.sm },
    saving: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: spacing.xs,
      paddingVertical: 6,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
    },
    savingText: { flex: 1, color: colors.ink, fontWeight: '600' },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
    },
    thumbWrap: { width: 92, height: 112 },
    thumb: { width: 92, height: 112, borderRadius: radius.md },
    info: { flex: 1, gap: 2 },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    heart: { marginLeft: 'auto', paddingLeft: spacing.xs },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: 2,
    },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: spacing.xs,
      rowGap: spacing.sm,
      marginTop: spacing.sm,
    },
    shopBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.accentFill,
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    busy: { width: 13, height: 13, transform: [{ scale: 0.7 }] },
    shopText: { color: colors.onAccent, fontSize: 13, fontWeight: '700' },
    soldOut: {
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderWidth: 1,
      borderColor: colors.line,
    },
    soldOutText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
    swapBtn: { paddingHorizontal: 6, paddingVertical: 7 },
    swapText: { fontSize: 13, fontWeight: '600', color: colors.inkSoft },
  }),
);
