/**
 * Favoriten: oben umschalten zwischen „Outfits“ (ganze Outfits, Davin 22.12.) und „Teile“ (Merkliste, Davin 20.12.).
 * Merkliste: Teil wiederfinden, im Shop öffnen, 3 neue Outfits damit bauen oder entfernen. Mehrere Teile antippen: sie
 * kommen zusammen in ein Outfit (Davin 25.12.).
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ClosetMatch } from '@/components/ClosetMatch';
import { GuestReminder } from '@/components/GuestReminder';
import { MiniLook } from '@/components/MiniLook';
import { PriceTag } from '@/components/PriceTag';
import { ProgressBar } from '@/components/ProgressBar';
import { ProductImage } from '@/components/ProductImage';
import { LinkHelp } from '@/components/LinkHelp';
import { useShopLink } from '@/components/useShopLink';
import { Button, Chip, ChipRow, T, formatPrice, tap } from '@/components/ui';
import { outfitTotal } from '@/services/products/budget';
import { inSize, wishedSize } from '@/services/products/sizes';
import type { Locale, Outfit, Slot } from '@/services/types';
import { completeLook } from '@/services/products/pieceKind';
import { quotaHit } from '@/services/quota';
import { togglePick } from '@/services/wishlist';
import { useApp, type WishItem } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

type Tab = 'outfits' | 'pieces';
const SLOT_ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

export default function SavedScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { saved, removeSaved, restoreSaved, wishlist, outfitsWithPieces, busy, lastNotice } = useApp();
  const [tab, setTab] = useState<Tab>('outfits');
  // zuletzt entfernt → „Rückgängig“
  const [removed, setRemoved] = useState<{ outfit: Outfit; index: number } | null>(null);
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 7000);
    return () => clearTimeout(timer);
  }, [removed]);
  /** angetippte Teile von der Merkliste (IDs), sie kommen zusammen in ein Outfit */
  const [picked, setPicked] = useState<string[]>([]);
  const pieces = wishlist.filter((w) => picked.includes(w.id) && !w.soldOut);
  const [building, setBuilding] = useState(false);
  const [failed, setFailed] = useState(false);
  const focused = useIsFocused();
  const here = useRef(focused);
  useEffect(() => {
    here.current = focused;
  }, [focused]);
  const build = async (list: WishItem[]) => {
    setFailed(false);
    setBuilding(true);
    // sobald das erste Outfit da ist, geht die Ergebnis-Seite auf (außer man ist inzwischen woanders in der App)
    let shown = false;
    const show = () => {
      if (!shown && here.current) router.push('/results');
      shown = true;
    };
    const ok = await outfitsWithPieces(list, show);
    if (ok) show();
    setBuilding(false);
    if (shown) setPicked([]);
    // Tageslimit: dafür kommt schon die eigene Meldung (LimitSheet)
    else if (!quotaHit()) setFailed(true);
  };
  const showBar = tab === 'pieces' && (building || failed || pieces.length > 0);
  const { width: windowWidth } = useWindowDimensions();
  const inner = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const columns = inner >= 560 ? 3 : 2;
  const cardWidth = Math.floor((inner - spacing.md * (columns - 1)) / columns);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, showBar && styles.aboveBar]}>
        <View style={styles.inner}>
          <T variant="display" style={{ marginBottom: spacing.md }}>
            {t('saved.title')}
          </T>
          <GuestReminder />
          <View style={styles.toggle}>
            {(['outfits', 'pieces'] as Tab[]).map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  tap();
                  setTab(v);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: tab === v }}
                style={[styles.toggleItem, tab === v && styles.toggleItemActive]}
              >
                <T style={[styles.toggleText, tab === v && styles.toggleTextActive]}>
                  {t(`saved.tab_${v}`, { n: v === 'outfits' ? saved.length : wishlist.length })}
                </T>
              </Pressable>
            ))}
          </View>

          {tab === 'outfits' ? (
            <>
              {!saved.length && (
                <View style={styles.empty}>
                  <Ionicons name="heart-outline" size={36} color={colors.muted} />
                  <T variant="body" style={{ textAlign: 'center' }}>
                    {t('saved.empty')}
                  </T>
                  <Button title={t('saved.emptyCta')} variant="accent" small onPress={() => router.navigate('/')} />
                </View>
              )}
              <View style={styles.grid}>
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
            <Wishlist
              picked={picked}
              onPick={(item) => {
                tap();
                setFailed(false);
                setPicked(togglePick(picked, item, wishlist));
              }}
              onBuild={(item) => void build([item])}
            />
          )}
        </View>
      </ScrollView>
      {showBar && (
        <Animated.View entering={FadeInDown.duration(250)} exiting={FadeOutDown.duration(200)} style={styles.bar}>
          {failed && <T variant="small">{lastNotice ?? t('wishlist.failed')}</T>}
          {building ? (
            <ProgressBar variant="pill" />
          ) : (
            pieces.length > 0 && (
              <View style={styles.barRow}>
                {pieces.map((p) => (
                  <ProductImage key={p.id} product={p} artSize={24} style={styles.barThumb} fit="contain" cutout />
                ))}
                <Button
                  title={completeLook(pieces) ? t('wishlist.buildOne') : t('wishlist.buildPicked', { count: pieces.length })}
                  variant="accent"
                  disabled={busy}
                  onPress={() => void build(pieces)}
                  style={{ flex: 1 }}
                />
              </View>
            )
          )}
        </Animated.View>
      )}
      {removed && tab === 'outfits' && (
        <View style={styles.undo}>
          <T variant="small" numberOfLines={1} style={styles.undoText}>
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
  const look = width - 18;
  const brands = [...new Set(outfit.items.map((p) => p.brand).filter(Boolean))].join(', ');
  const date = new Date(outfit.savedAt ?? outfit.createdAt).toLocaleDateString(locale === 'en' ? 'en-GB' : 'de-DE', {
    day: 'numeric',
    month: 'short',
  });
  return (
    <View style={[styles.card, { width }]}>
      <Pressable
        onPress={() => {
          tap();
          router.push({ pathname: '/outfit/[id]', params: { id: outfit.id } });
        }}
        accessibilityRole="button"
        accessibilityLabel={outfit.title}
        style={({ pressed }) => pressed && { opacity: 0.85 }}
      >
        <MiniLook items={outfit.items} width={look} height={Math.round(look * 1.54)} />
        <View style={styles.cardBody}>
          <T variant="heading" numberOfLines={2} style={styles.cardTitle}>
            {outfit.title}
          </T>
          <T variant="small" numberOfLines={1}>
            {brands}
          </T>
          <View style={styles.cardFoot}>
            <T style={styles.cardPrice}>{outfit.closet ? t('closet.badge') : formatPrice(outfitTotal(outfit.items), locale)}</T>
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
        style={styles.remove}
        accessibilityRole="button"
        accessibilityLabel={t('saved.remove')}
      >
        <Ionicons name="heart" size={17} color={colors.accent} />
      </Pressable>
    </View>
  );
}

interface PickProps {
  picked: string[];
  onPick(item: WishItem): void;
  onBuild(item: WishItem): void;
}

function Wishlist({ picked, onPick, onBuild }: PickProps) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { wishlist, request, refreshWishlist } = useApp();
  // Preis und Verfügbarkeit nachsehen, sobald die Merkliste gezeigt wird (kostenlos, frisch Geprüftes nicht nochmal)
  useEffect(() => {
    void refreshWishlist();
  }, [refreshWishlist]);
  const [slot, setSlot] = useState<Slot | null>(null);
  const slots = SLOT_ORDER.filter((s) => wishlist.some((w) => w.slot === s));
  // letztes Teil dieser Art entfernt: wieder alle zeigen, sonst bleibt die Seite leer
  const active = slot && slots.includes(slot) ? slot : null;
  const shown = active ? wishlist.filter((w) => w.slot === active) : wishlist;

  if (!wishlist.length)
    return (
      <View style={styles.empty}>
        <Ionicons name="pricetag-outline" size={34} color={colors.muted} />
        <T variant="body" style={{ textAlign: 'center' }}>
          {t('wishlist.empty')}
        </T>
        <Button title={t('saved.emptyCta')} variant="accent" small onPress={() => router.navigate('/')} />
      </View>
    );

  return (
    <View style={{ gap: spacing.md }}>
      <T variant="small">{t('wishlist.pickHint')}</T>
      {slots.length > 1 && (
        <ChipRow>
          <Chip label={t('wishlist.all', { n: wishlist.length })} selected={!active} onPress={() => setSlot(null)} />
          {slots.map((s) => (
            <Chip
              key={s}
              label={t(s === 'bottom' && request.gender === 'men' ? 'pieceChoice.bottom_men' : `pieceChoice.${s}`)}
              selected={active === s}
              onPress={() => setSlot(active === s ? null : s)}
            />
          ))}
        </ChipRow>
      )}
      {shown.map((w) => (
        <WishRow key={w.id} item={w} picked={picked.includes(w.id)} onPick={() => onPick(w)} onBuild={() => onBuild(w)} />
      ))}
    </View>
  );
}

function WishRow({ item, picked, onPick, onBuild }: { item: WishItem; picked: boolean; onPick(): void; onBuild(): void }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { toggleWish, busy, request, preferences } = useApp();
  const wish = { ...request, preferences };
  const buySize = wishedSize(item, wish);
  const sizeGone = inSize(item, wish) === false;
  const link = useShopLink(item);
  // bei der letzten Prüfung nicht mehr kaufbar → nicht ins Leere schicken
  const soldOut = link.soldOut;
  const date = new Date(item.checkedAt ?? item.wishedAt).toLocaleDateString(locale === 'en' ? 'en-GB' : 'de-DE', {
    day: 'numeric',
    month: 'short',
  });

  return (
    <View style={[styles.wish, picked && !soldOut && styles.wishPicked]}>
      <View>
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
        {!soldOut && (
          <Pressable
            onPress={onPick}
            hitSlop={{ top: 12, left: 12, right: 8, bottom: 8 }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked }}
            accessibilityLabel={t('wishlist.pick', { name: item.name[locale] })}
            style={[styles.pick, picked && styles.pickOn]}
          >
            {picked && <Ionicons name="checkmark" size={16} color={colors.onAccent} />}
          </Pressable>
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.wishTop}>
          <T variant="label" style={{ fontSize: 11, flexShrink: 1 }} numberOfLines={1}>
            {item.brand}
          </T>
          <Pressable
            onPress={() => {
              tap();
              toggleWish(item);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('wishlist.remove')}
            style={{ marginLeft: 'auto' }}
          >
            <Ionicons name="heart" size={20} color={colors.accent} />
          </Pressable>
        </View>
        <T variant="heading" style={{ fontSize: 15 }} numberOfLines={2}>
          {item.name[locale]}
        </T>
        <View style={styles.wishPrice}>
          <PriceTag product={item} size={15} />
          <T variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
            {[item.shop, t('wishlist.since', { date })].filter(Boolean).join(' · ')}
          </T>
        </View>
        {sizeGone && !soldOut && <T variant="small">{t('results.sizeGone', { size: buySize })}</T>}
        <View style={styles.wishActions}>
          <Button
            title={t('wishlist.build')}
            variant="accent"
            small
            disabled={soldOut || busy}
            onPress={onBuild}
          />
          <Button
            title={soldOut ? t('results.soldOut') : buySize && !sizeGone ? t('results.pickSize', { size: buySize }) : t('results.buy')}
            variant="secondary"
            small
            disabled={soldOut}
            loading={link.busy}
            onPress={() => link.open()}
          />
        </View>
        {!soldOut && <LinkHelp link={link} />}
      </View>
      {!soldOut && <ClosetMatch product={item} />}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl },
    aboveBar: { paddingBottom: 130 },
    inner: {
      padding: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    toggle: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      padding: 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      alignSelf: 'flex-start',
      marginBottom: spacing.lg,
    },
    toggleItem: { paddingHorizontal: spacing.lg, paddingVertical: 8, borderRadius: radius.pill },
    toggleItemActive: { backgroundColor: colors.ink },
    toggleText: { fontSize: 14, fontWeight: '600', color: colors.ink },
    toggleTextActive: { color: colors.onInk },
    empty: {
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.xxl * 2,
      paddingHorizontal: spacing.xl,
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: 8,
    },
    cardBody: { paddingHorizontal: 4, paddingTop: 10, paddingBottom: 4, gap: 3 },
    cardTitle: { fontSize: 15, lineHeight: 20 },
    cardFoot: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4 },
    cardPrice: { fontSize: 15, fontWeight: '700', color: colors.ink },
    remove: {
      position: 'absolute',
      top: 14,
      right: 14,
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    undo: {
      position: 'absolute',
      left: spacing.lg,
      right: spacing.lg,
      bottom: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.ink,
      borderRadius: radius.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: 14,
    },
    undoText: { flex: 1, color: colors.onInk },
    undoAction: { fontSize: 14, fontWeight: '700', color: colors.onInk, textDecorationLine: 'underline' },
    wish: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 1.5,
      borderColor: 'transparent',
      padding: spacing.md,
    },
    wishPicked: { borderColor: colors.accent },
    wishThumb: { width: 92, height: 112, borderRadius: radius.md },
    pick: {
      position: 'absolute',
      top: 6,
      left: 6,
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 1.5,
      borderColor: colors.accent,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pickOn: { backgroundColor: colors.accent },
    bar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      gap: spacing.sm,
      padding: spacing.lg,
      backgroundColor: colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
    },
    barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    barThumb: { width: 40, height: 50, borderRadius: radius.sm },
    wishTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    wishPrice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
    wishActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  }),
);
