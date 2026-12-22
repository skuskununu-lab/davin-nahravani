/**
 * Mein Schrank: eigene Kleidung. Teile antippen (max. 3) → "Outfit damit bauen".
 * Dann stellt die KI im Chat ein paar Fragen und baut Outfits um die Teile herum.
 * "Outfits aus meinem Schrank": 3 Outfits nur aus eigenen Teilen, mit Kaufempfehlungen (siehe services/closet.ts).
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOutDown, ZoomIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProductImage } from '@/components/ProductImage';
import { Button, T, tap } from '@/components/ui';
import { GARMENTS } from '@/data/garments';
import type { Locale, WardrobeItem } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, spacing, useColors } from '@/theme';

const MAX_SELECT = 3;

const GAP = 14;

export default function WardrobeScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { wardrobe, removeWardrobeItem, startWardrobeChat, createClosetOutfits, busy } = useApp();
  const [selected, setSelected] = useState<string[]>([]);
  const [closetNote, setClosetNote] = useState<string | null>(null);
  const [closetBusy, setClosetBusy] = useState(false);
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH) - spacing.page * 2;
  const tileWidth = (contentWidth - GAP) / 2;
  const visibleSelected = selected.filter((id) => wardrobe.some((w) => w.id === id));

  const toggle = (id: string) => {
    tap();
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(-MAX_SELECT)));
  };

  const remove = (item: WardrobeItem) => {
    const doRemove = () => {
      removeWardrobeItem(item.id);
      setSelected((prev) => prev.filter((x) => x !== item.id));
    };
    if (Platform.OS === 'web') {
      doRemove();
      return;
    }
    Alert.alert(t('wardrobe.remove'), item.name[locale], [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('wardrobe.remove'), style: 'destructive', onPress: doRemove },
    ]);
  };

  const build = async () => {
    if (!visibleSelected.length || busy) return;
    const ids = visibleSelected;
    setSelected([]);
    router.navigate('/chat');
    await startWardrobeChat(ids);
  };

  const fromCloset = async () => {
    if (busy || closetBusy) return;
    setClosetNote(null);
    setClosetBusy(true);
    try {
      const res = await createClosetOutfits();
      if (res.ok) router.navigate('/results');
      else if (res.missing.length)
        setClosetNote(t('closet.missing', { slots: res.missing.map((s) => t(`slots.${s}`)).join(', ') }));
      else setClosetNote(t('closet.failed'));
    } catch {
      setClosetNote(t('closet.failed'));
    } finally {
      setClosetBusy(false);
    }
  };

  /** kurz erklärt (Davin 17.12.): bei leerem Schrank oben, sonst unter den Teilen */
  const how = (
    <View style={styles.how}>
      <T variant="label">{t('wardrobe.howTitle')}</T>
      {([1, 2, 3] as const).map((n) => (
        <View key={n} style={styles.step}>
          <T style={styles.stepNumber}>{n}</T>
          <View style={{ flex: 1 }}>
            <T style={{ color: colors.ink }}>{t(`wardrobe.step${n}Title`)}</T>
            <T variant="small">{t(`wardrobe.step${n}Text`)}</T>
          </View>
        </View>
      ))}
    </View>
  );
  const add = () => router.push('/wardrobe-add');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          <Animated.View entering={FadeInDown.duration(450)} style={styles.head}>
            <T variant="display" accessibilityRole="header">
              {t('wardrobe.title')}
            </T>
            <T variant="label">
              {wardrobe.length > 0 ? t('wardrobe.count', { count: wardrobe.length }) : t('wardrobe.subtitle')}
            </T>
          </Animated.View>

          {wardrobe.length === 0 ? (
            <>
              <T variant="title">{t('wardrobe.empty')}</T>
              <Button title={t('wardrobe.add')} onPress={add} />
              {how}
            </>
          ) : (
            <>
              <View style={styles.actions}>
                {/* Outfits nur aus dem eigenen Schrank (ab 2 Teilen) */}
                {wardrobe.length >= 2 ? (
                  <Button
                    title={t('closet.build')}
                    onPress={fromCloset}
                    loading={closetBusy}
                    disabled={busy && !closetBusy}
                  />
                ) : (
                  <T>{t('wardrobe.oneMore')}</T>
                )}
                {closetNote && <T style={{ color: colors.ink }}>{closetNote}</T>}
                <Button
                  title={t('wardrobe.add')}
                  variant={wardrobe.length >= 2 ? 'secondary' : 'primary'}
                  onPress={add}
                />
              </View>

              <T variant="label">{t('wardrobe.selectHint')}</T>
              <View style={styles.grid}>
                {wardrobe.map((item, i) => {
                  const isSelected = visibleSelected.includes(item.id);
                  return (
                    <Animated.View
                      key={item.id}
                      entering={FadeIn.delay(Math.min(i, 8) * 50 + 100).duration(380)}
                      style={{ width: tileWidth }}
                    >
                      <Pressable
                        onPress={() => toggle(item.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={item.name[locale]}
                        style={({ pressed }) => pressed && { opacity: 0.7 }}
                      >
                        <ProductImage product={item} artSize={60} style={{ width: tileWidth, height: tileWidth * 1.25 }} />
                        {isSelected && <View pointerEvents="none" style={[styles.frame, { height: tileWidth * 1.25 }]} />}
                        <T style={styles.tileName} numberOfLines={1}>
                          {item.name[locale]}
                        </T>
                        <T variant="small" numberOfLines={2}>
                          {GARMENTS[item.type].name[locale]} · {item.colorName[locale]} · {t(`fits.${item.fit}`)}
                        </T>
                        {isSelected && (
                          <Animated.View entering={ZoomIn.duration(180)} style={styles.check}>
                            <Ionicons name="checkmark" size={17} color={colors.onInk} />
                          </Animated.View>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => remove(item)}
                        hitSlop={8}
                        style={({ pressed }) => [styles.trash, pressed && { opacity: 0.5 }]}
                        accessibilityRole="button"
                        accessibilityLabel={`${t('wardrobe.remove')}: ${item.name[locale]}`}
                      >
                        <Ionicons name="close" size={17} color={colors.ink} />
                      </Pressable>
                    </Animated.View>
                  );
                })}
              </View>
              {how}
            </>
          )}
        </View>
      </ScrollView>

      {visibleSelected.length > 0 && (
        <Animated.View entering={FadeInDown.duration(250)} exiting={FadeOutDown.duration(200)} style={styles.bottomBar}>
          <Button
            title={
              visibleSelected.length === 1 ? t('wardrobe.build') : t('wardrobe.buildSelected', { count: visibleSelected.length })
            }
            onPress={build}
            disabled={busy}
          />
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: 120 },
    inner: {
      paddingHorizontal: spacing.page,
      paddingTop: spacing.xl,
      gap: spacing.xl,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    head: { gap: 2 },
    actions: { gap: spacing.md },
    how: { gap: spacing.lg, paddingTop: spacing.xl, borderTopWidth: 1, borderTopColor: colors.line },
    step: { flexDirection: 'row', gap: spacing.lg },
    stepNumber: { width: 14, color: colors.muted },
    grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: spacing.xl, marginTop: -spacing.md },
    frame: { position: 'absolute', top: 0, left: 0, right: 0, borderWidth: 1.5, borderColor: colors.ink },
    tileName: { color: colors.ink, marginTop: 10 },
    check: {
      position: 'absolute',
      top: 10,
      left: 10,
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
    trash: {
      position: 'absolute',
      top: 10,
      right: 10,
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bottomBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingHorizontal: spacing.page,
      paddingVertical: spacing.lg,
      backgroundColor: colors.background,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
  }),
);
