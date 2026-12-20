/**
 * Gespeichert: oben umschalten zwischen „Outfits“ (gespeicherte Outfits) und „Teile“ (Merkliste, Davin 20.12.).
 * Merkliste: Teil wiederfinden, im Shop öffnen, 3 neue Outfits damit bauen oder entfernen.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GuestReminder } from '@/components/GuestReminder';
import { MiniLook } from '@/components/MiniLook';
import { PriceTag } from '@/components/PriceTag';
import { ProductImage } from '@/components/ProductImage';
import { openShop } from '@/components/ProductRow';
import { Button, Chip, ChipRow, T, formatPrice, tap } from '@/components/ui';
import { outfitTotal } from '@/services/products/budget';
import { sizeForBrand, type Locale, type Slot } from '@/services/types';
import { useApp, type WishItem } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

type Tab = 'outfits' | 'pieces';
const SLOT_ORDER: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

export default function SavedScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { saved, removeSaved, wishlist } = useApp();
  const [tab, setTab] = useState<Tab>('outfits');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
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
                {saved.map((o) => (
                  <View key={o.id} style={styles.card}>
                    <Pressable
                      onPress={() => {
                        tap();
                        router.push({
                          pathname: '/outfit/[id]',
                          params: { id: o.id },
                        });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={o.title}
                      style={({ pressed }) => pressed && { opacity: 0.85 }}
                    >
                      <MiniLook items={o.items} width={156} height={240} />
                      <View style={styles.cardBody}>
                        <T variant="heading" numberOfLines={1} style={{ fontSize: 15 }}>
                          {o.title}
                        </T>
                        <T variant="small">{formatPrice(outfitTotal(o.items), locale)}</T>
                      </View>
                    </Pressable>
                    <Pressable
                      onPress={() => removeSaved(o.id)}
                      hitSlop={8}
                      style={styles.remove}
                      accessibilityLabel={t('saved.remove')}
                    >
                      <Ionicons name="close" size={14} color={colors.ink} />
                    </Pressable>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <Wishlist />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Wishlist() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { wishlist, request } = useApp();
  const [slot, setSlot] = useState<Slot | null>(null);
  const slots = SLOT_ORDER.filter((s) => wishlist.some((w) => w.slot === s));
  const shown = slot ? wishlist.filter((w) => w.slot === slot) : wishlist;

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
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const date = new Date(item.wishedAt).toLocaleDateString(locale === 'en' ? 'en-GB' : 'de-DE', {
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
          openShop(item.url);
        }}
        accessibilityRole="link"
        accessibilityLabel={item.name[locale]}
        style={styles.wishThumb}
      >
        <ProductImage product={item} artSize={44} style={styles.wishThumb} fit="contain" cutout />
      </Pressable>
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
        <View style={styles.wishActions}>
          <Button
            title={t('wishlist.build')}
            variant="accent"
            small
            loading={working}
            disabled={busy && !working}
            icon={<Ionicons name="sparkles" size={14} color={colors.onAccent} />}
            onPress={build}
          />
          <Button
            title={buySize ? t('results.pickSize', { size: buySize }) : t('results.buy')}
            variant="secondary"
            small
            onPress={() => openShop(item.url)}
          />
        </View>
        {failed && (
          <T variant="small" style={{ color: colors.muted }}>
            {t('wishlist.failed')}
          </T>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl },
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
      width: 172,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    cardBody: { paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4, gap: 2 },
    remove: {
      position: 'absolute',
      top: 14,
      right: 14,
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    wish: {
      flexDirection: 'row',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    wishThumb: { width: 92, height: 112, borderRadius: radius.md },
    wishTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    wishPrice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
    wishActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  }),
);
