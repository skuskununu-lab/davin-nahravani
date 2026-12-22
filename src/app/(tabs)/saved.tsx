/**
 * Favoriten: oben umschalten zwischen „Outfits“ (ganze Outfits, Davin 22.12.) und „Teile“ (Merkliste, Davin 20.12.).
 * Merkliste: Teil wiederfinden, im Shop öffnen, 3 neue Outfits damit bauen oder entfernen.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GuestReminder } from '@/components/GuestReminder';
import { MiniLook } from '@/components/MiniLook';
import { PriceTag } from '@/components/PriceTag';
import { ProductImage } from '@/components/ProductImage';
import { LinkHelp } from '@/components/LinkHelp';
import { useShopLink } from '@/components/useShopLink';
import { Button, Chip, ChipRow, T, Tabs, formatPrice, tap } from '@/components/ui';
import { outfitTotal } from '@/services/products/budget';
import { sizeForBrand, type Locale, type Outfit, type Slot } from '@/services/types';
import { useApp, type WishItem } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, spacing, useColors } from '@/theme';

type Tab = 'outfits' | 'pieces';
const SLOT_ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

export default function SavedScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { saved, removeSaved, restoreSaved, wishlist } = useApp();
  const [tab, setTab] = useState<Tab>('outfits');
  // zuletzt entfernt → „Rückgängig“
  const [removed, setRemoved] = useState<{ outfit: Outfit; index: number } | null>(null);
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 7000);
    return () => clearTimeout(timer);
  }, [removed]);
  const { width: windowWidth } = useWindowDimensions();
  const page = Math.min(windowWidth, MAX_CONTENT_WIDTH);
  const columns = page - spacing.lg * 2 >= 560 ? 3 : 2;
  // Ausgelegt in genau der Größe wie vor dem neuen Design (Regel 6q), der Rest der Breite wird Abstand
  const cardWidth = Math.floor((page - spacing.lg * 2 - spacing.md * (columns - 1)) / columns) - 18;
  const gap = Math.floor((page - spacing.page * 2 - cardWidth * columns) / (columns - 1));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          <T variant="display" accessibilityRole="header">
            {t('saved.title')}
          </T>
          <GuestReminder />
          <Tabs
            items={[
              { id: 'outfits', label: t('saved.tab_outfits', { n: saved.length }) },
              { id: 'pieces', label: t('saved.tab_pieces', { n: wishlist.length }) },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'outfits' ? (
            <>
              {!saved.length && (
                <View style={styles.empty}>
                  <T variant="title">{t('saved.empty')}</T>
                  <Button title={t('saved.emptyCta')} onPress={() => router.navigate('/')} />
                </View>
              )}
              <View style={[styles.grid, { columnGap: gap }]}>
                {saved.map((o, index) => (
                  <FavouriteCard
                    key={o.id}
                    outfit={o}
                    width={cardWidth}
                    onRemove={() => {
                      removeSaved(o.id);
                      setRemoved({ outfit: o, index });
                    }}
                  />
                ))}
              </View>
            </>
          ) : (
            <Wishlist />
          )}
        </View>
      </ScrollView>
      {removed && tab === 'outfits' && (
        <View style={styles.undo}>
          <T numberOfLines={1} style={styles.undoText}>
            {t('saved.removed', { title: removed.outfit.title })}
          </T>
          <Pressable
            onPress={() => {
              tap();
              restoreSaved(removed.outfit, removed.index);
              setRemoved(null);
            }}
            hitSlop={10}
            accessibilityRole="button"
          >
            <T style={styles.undoAction}>{t('saved.undo')}</T>
          </Pressable>
          <Pressable onPress={() => setRemoved(null)} hitSlop={10} accessibilityLabel={t('common.close')}>
            <Ionicons name="close" size={18} color={colors.onInk} />
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

/** ein ganzes Outfit: ausgelegtes Bild, Titel, Marken, Preis und wann es gespeichert wurde */
function FavouriteCard({ outfit, width, onRemove }: { outfit: Outfit; width: number; onRemove: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const brands = [...new Set(outfit.items.map((p) => p.brand).filter(Boolean))].join(', ');
  const date = new Date(outfit.savedAt ?? outfit.createdAt).toLocaleDateString(locale === 'en' ? 'en-GB' : 'de-DE', {
    day: 'numeric',
    month: 'short',
  });
  return (
    <View style={{ width }}>
      <Pressable
        onPress={() => {
          tap();
          router.push({ pathname: '/outfit/[id]', params: { id: outfit.id } });
        }}
        accessibilityRole="button"
        accessibilityLabel={outfit.title}
        style={({ pressed }) => pressed && { opacity: 0.7 }}
      >
        <MiniLook items={outfit.items} width={width} height={Math.round(width * 1.54)} />
        <View style={styles.cardBody}>
          <T numberOfLines={2} style={styles.cardTitle}>
            {outfit.title}
          </T>
          <T variant="small" numberOfLines={1}>
            {brands}
          </T>
          <View style={styles.cardFoot}>
            <T variant="small" numberOfLines={1} style={styles.cardPrice}>
              {outfit.closet ? t('closet.badge') : formatPrice(outfitTotal(outfit.items), locale)}
            </T>
            <T variant="small">{date}</T>
          </View>
        </View>
      </Pressable>
      <Pressable
        onPress={() => {
          tap();
          onRemove();
        }}
        hitSlop={8}
        style={({ pressed }) => [styles.remove, pressed && { opacity: 0.5 }]}
        accessibilityRole="button"
        accessibilityLabel={t('saved.remove')}
      >
        <Ionicons name="heart" size={20} color={colors.ink} />
      </Pressable>
    </View>
  );
}

function Wishlist() {
  const styles = useStyles();
  const { t } = useTranslation();
  const { wishlist, request, refreshWishlist } = useApp();
  // Preis und Verfügbarkeit nachsehen, sobald die Merkliste gezeigt wird (kostenlos, frisch Geprüftes nicht nochmal)
  useEffect(() => {
    void refreshWishlist();
  }, [refreshWishlist]);
  const [slot, setSlot] = useState<Slot | null>(null);
  const slots = SLOT_ORDER.filter((s) => wishlist.some((w) => w.slot === s));
  const shown = slot ? wishlist.filter((w) => w.slot === slot) : wishlist;

  if (!wishlist.length)
    return (
      <View style={styles.empty}>
        <T variant="title">{t('wishlist.empty')}</T>
        <Button title={t('saved.emptyCta')} onPress={() => router.navigate('/')} />
      </View>
    );

  return (
    <View>
      {slots.length > 1 && (
        <ChipRow>
          <Chip label={t('wishlist.all', { n: wishlist.length })} selected={!slot} onPress={() => setSlot(null)} />
          {slots.map((s) => (
            <Chip
              key={s}
              label={t(s === 'bottom' && request.gender === 'men' ? 'pieceChoice.bottom_men' : `pieceChoice.${s}`)}
              selected={slot === s}
              onPress={() => setSlot(slot === s ? null : s)}
            />
          ))}
        </ChipRow>
      )}
      {shown.map((w) => (
        <WishRow key={w.id} item={w} />
      ))}
    </View>
  );
}

function WishRow({ item }: { item: WishItem }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { toggleWish, outfitsWithPiece, busy, request, preferences } = useApp();
  const buySize = sizeForBrand(item.brand, preferences, request.size);
  const link = useShopLink(item);
  // bei der letzten Prüfung nicht mehr kaufbar → nicht ins Leere schicken
  const soldOut = item.soldOut === true;
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const date = new Date(item.checkedAt ?? item.wishedAt).toLocaleDateString(locale === 'en' ? 'en-GB' : 'de-DE', {
    day: 'numeric',
    month: 'short',
  });

  const build = async () => {
    setFailed(false);
    setWorking(true);
    const ok = await outfitsWithPiece(item);
    setWorking(false);
    if (ok) router.push('/results');
    else setFailed(true);
  };

  return (
    <View style={styles.wish}>
      <Pressable
        onPress={() => {
          tap();
          if (!soldOut) void link.open();
        }}
        accessibilityRole="link"
        accessibilityLabel={item.name[locale]}
        style={styles.wishThumb}
      >
        <ProductImage product={item} artSize={44} style={styles.wishThumb} fit="contain" cutout />
      </Pressable>
      <View style={styles.wishInfo}>
        <View style={styles.wishTop}>
          <T style={styles.wishName} numberOfLines={2}>
            {item.name[locale]}
          </T>
          <PriceTag product={item} />
        </View>
        <T variant="small" numberOfLines={2}>
          {[item.brand, item.shop, t('wishlist.since', { date })].filter(Boolean).join(' · ')}
        </T>
        <View style={styles.wishActions}>
          <View style={styles.wishWords}>
            <Pressable
              onPress={() => {
                tap();
                void build();
              }}
              disabled={busy || working}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => [styles.wishAction, (pressed || (busy && !working)) && { opacity: 0.4 }]}
            >
              <T style={styles.wishMain}>{t('wishlist.build')}</T>
              {working && <ActivityIndicator size="small" color={colors.ink} style={styles.wishBusy} />}
            </Pressable>
            <Pressable
              onPress={() => {
                tap();
                void link.open();
              }}
              disabled={soldOut || link.busy}
              hitSlop={8}
              accessibilityRole="link"
              style={({ pressed }) => [styles.wishAction, pressed && { opacity: 0.4 }]}
            >
              <T variant="label">
                {soldOut ? t('results.soldOut') : buySize ? t('results.pickSize', { size: buySize }) : t('results.buy')}
              </T>
              {link.busy && <ActivityIndicator size="small" color={colors.ink} style={styles.wishBusy} />}
            </Pressable>
          </View>
          <Pressable
            onPress={() => {
              tap();
              toggleWish(item);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('wishlist.remove')}
          >
            <Ionicons name="heart" size={21} color={colors.ink} />
          </Pressable>
        </View>
        {!soldOut && <LinkHelp link={link} />}
        {failed && <T variant="small">{t('wishlist.failed')}</T>}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: 96 },
    inner: {
      paddingHorizontal: spacing.page,
      paddingTop: spacing.xl,
      gap: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    empty: { gap: spacing.xl, paddingTop: spacing.xxl },
    grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.xl },
    cardBody: { paddingTop: 10 },
    cardTitle: { color: colors.ink },
    cardFoot: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
    cardPrice: { flexShrink: 1, color: colors.ink },
    remove: { position: 'absolute', top: 10, right: 10 },
    undo: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
      backgroundColor: colors.ink,
      paddingHorizontal: spacing.page,
      paddingVertical: spacing.lg,
    },
    undoText: { flex: 1, color: colors.onInk },
    undoAction: { color: colors.onInk, textDecorationLine: 'underline', textDecorationColor: colors.onInk },
    wish: {
      flexDirection: 'row',
      gap: spacing.lg,
      paddingVertical: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    wishThumb: { width: 84, height: 108 },
    wishInfo: { flex: 1, gap: 1 },
    wishTop: { flexDirection: 'row', gap: spacing.md },
    wishName: { flex: 1, color: colors.ink },
    wishActions: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginTop: 'auto', paddingTop: spacing.md },
    wishWords: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 6 },
    wishAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    wishMain: {
      fontSize: 16,
      lineHeight: 22,
      color: colors.ink,
      textDecorationLine: 'underline',
      textDecorationColor: colors.ink,
    },
    wishBusy: { width: 13, height: 13, transform: [{ scale: 0.7 }] },
  }),
);
