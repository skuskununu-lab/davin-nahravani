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
import { fonts, makeStyles, MAX_CONTENT_WIDTH, radius, shadowStrong, spacing, useColors } from '@/theme';

const MAX_SELECT = 3;

/** Feste Cremetöne wie auf der Startseite (hell und dunkel gleich, Davin 17.12.: mehr Creme, hochwertig) */
const CREAM = {
  card: '#F4EEE4',
  espresso: '#2B241E',
  espressoSoft: '#5C5045',
  taupe: '#8C7A66',
  rule: '#D8CCBA',
  vanilla: '#F5EBD3',
  sage: '#E5E8DA',
  blush: '#F3E2DB',
};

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
  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const tileWidth = (contentWidth - spacing.md) / 2;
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

  const steps = [
    { icon: 'camera-outline', title: t('wardrobe.step1Title'), text: t('wardrobe.step1Text'), bg: CREAM.vanilla },
    { icon: 'hand-left-outline', title: t('wardrobe.step2Title'), text: t('wardrobe.step2Text'), bg: CREAM.sage },
    { icon: 'sparkles-outline', title: t('wardrobe.step3Title'), text: t('wardrobe.step3Text'), bg: CREAM.blush },
  ] as const;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          {/* Einstieg wie auf der Startseite: Creme, Serifen, kurz erklärt (Davin 17.12.: schöner, sofort verständlich) */}
          <Animated.View entering={FadeInDown.duration(450)} style={[styles.hero, shadowStrong]}>
            <View style={styles.kickerRow}>
              <View style={styles.kickerRule} />
              <T style={styles.kicker}>{t('wardrobe.kicker')}</T>
            </View>
            <View style={styles.heroTitleRow}>
              <T style={styles.heroTitle}>{t('wardrobe.title')}</T>
              {wardrobe.length > 0 && (
                <View style={styles.countPill}>
                  <T style={styles.countText}>{t('wardrobe.count', { count: wardrobe.length })}</T>
                </View>
              )}
            </View>
            <T style={styles.heroText}>{t('wardrobe.subtitle')}</T>
            <Pressable
              onPress={() => {
                tap();
                router.push('/wardrobe-add');
              }}
              accessibilityRole="button"
              accessibilityLabel={t('wardrobe.add')}
              style={({ pressed }) => [styles.addBtn, pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 }]}
            >
              <Ionicons name="add" size={20} color={CREAM.card} />
              <T style={styles.addText}>{t('wardrobe.add')}</T>
            </Pressable>
          </Animated.View>

          {/* So funktioniert's: drei Schritte in Cremetönen */}
          <View style={{ gap: spacing.md }}>
            <T variant="title" style={{ fontSize: 21 }}>
              {t('wardrobe.howTitle')}
            </T>
            <View style={styles.steps}>
              {steps.map((step, i) => (
                <Animated.View
                  key={step.title}
                  entering={FadeInDown.delay(120 + i * 70).duration(380)}
                  style={[styles.step, { backgroundColor: step.bg }]}
                >
                  <View style={styles.stepTop}>
                    <View style={styles.stepIcon}>
                      <Ionicons name={step.icon} size={17} color={CREAM.espresso} />
                    </View>
                    <T style={styles.stepNumber}>{i + 1}</T>
                  </View>
                  <T style={styles.stepTitle}>{step.title}</T>
                  <T style={styles.stepText}>{step.text}</T>
                </Animated.View>
              ))}
            </View>
          </View>

          {/* Outfits nur aus dem eigenen Schrank (ab 2 Teilen) */}
          {wardrobe.length >= 2 ? (
            <Animated.View entering={FadeInDown.delay(200).duration(400)} style={styles.closet}>
              <T style={styles.closetTitle}>{t('closet.cardTitle')}</T>
              <T variant="small">{t('closet.buildHint')}</T>
              <Button
                title={t('closet.build')}
                variant="accent"
                icon={<Ionicons name="sparkles" size={18} color={colors.onAccent} />}
                onPress={fromCloset}
                loading={closetBusy}
                disabled={busy && !closetBusy}
              />
              {closetNote && (
                <T variant="small" style={{ color: colors.accent, fontWeight: '600' }}>
                  {closetNote}
                </T>
              )}
            </Animated.View>
          ) : (
            wardrobe.length === 1 && (
              <T variant="small" style={styles.oneMore}>
                {t('wardrobe.oneMore')}
              </T>
            )
          )}

          {wardrobe.length === 0 ? (
            <Animated.View entering={FadeIn.delay(250).duration(500)} style={styles.empty}>
              <View style={styles.emptyArch}>
                <Ionicons name="shirt-outline" size={38} color={CREAM.taupe} />
              </View>
              <T style={styles.emptyTitle}>{t('wardrobe.emptyTitle')}</T>
              <T variant="body" style={{ textAlign: 'center' }}>
                {t('wardrobe.empty')}
              </T>
            </Animated.View>
          ) : (
            <View style={{ gap: spacing.md }}>
              <View style={{ gap: 2 }}>
                <T variant="title" style={{ fontSize: 21 }}>
                  {t('wardrobe.piecesTitle')}
                </T>
                <T variant="small">{t('wardrobe.selectHint')}</T>
              </View>
              <View style={styles.grid}>
                {wardrobe.map((item, i) => {
                  const isSelected = visibleSelected.includes(item.id);
                  return (
                    <Animated.View
                      key={item.id}
                      entering={FadeInDown.delay(Math.min(i, 8) * 50 + 150).duration(380)}
                      style={[styles.tile, { width: tileWidth }, isSelected && styles.tileSelected]}
                    >
                      <Pressable
                        onPress={() => toggle(item.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={item.name[locale]}
                        style={({ pressed }) => pressed && { opacity: 0.9 }}
                      >
                        <ProductImage product={item} artSize={60} style={[styles.photo, { height: tileWidth * 1.2 }]} />
                        <View style={styles.tileInfo}>
                          <T style={styles.tileName} numberOfLines={1}>
                            {item.name[locale]}
                          </T>
                          <T variant="small" numberOfLines={1}>
                            {GARMENTS[item.type].name[locale]} · {item.colorName[locale]} · {t(`fits.${item.fit}`)}
                          </T>
                        </View>
                        {isSelected && (
                          <Animated.View entering={ZoomIn.duration(180)} style={styles.check}>
                            <Ionicons name="checkmark" size={16} color={colors.onAccent} />
                          </Animated.View>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => remove(item)}
                        hitSlop={8}
                        style={styles.trash}
                        accessibilityRole="button"
                        accessibilityLabel={`${t('wardrobe.remove')}: ${item.name[locale]}`}
                      >
                        <Ionicons name="trash-outline" size={15} color={CREAM.espresso} />
                      </Pressable>
                    </Animated.View>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {visibleSelected.length > 0 && (
        <Animated.View entering={FadeInDown.duration(250)} exiting={FadeOutDown.duration(200)} style={styles.bottomBar}>
          <Button
            title={
              visibleSelected.length === 1 ? t('wardrobe.build') : t('wardrobe.buildSelected', { count: visibleSelected.length })
            }
            variant="accent"
            icon={<Ionicons name="sparkles" size={18} color={colors.onAccent} />}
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
      padding: spacing.lg,
      gap: spacing.xl,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    hero: {
      borderRadius: radius.lg + 6,
      backgroundColor: CREAM.card,
      padding: spacing.xl,
      gap: spacing.md,
      marginTop: spacing.sm,
    },
    kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    kickerRule: { width: 18, height: 1, backgroundColor: CREAM.taupe },
    kicker: { fontSize: 11, fontWeight: '600', letterSpacing: 2.4, textTransform: 'uppercase', color: CREAM.taupe },
    heroTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
    heroTitle: {
      fontFamily: fonts.serifBold,
      fontSize: 32,
      lineHeight: 38,
      letterSpacing: -0.5,
      color: CREAM.espresso,
      flexShrink: 1,
    },
    countPill: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: CREAM.rule,
    },
    countText: { fontFamily: fonts.serifItalic, fontSize: 14, color: CREAM.espressoSoft },
    heroText: { fontSize: 15, lineHeight: 21, color: CREAM.espressoSoft },
    addBtn: {
      marginTop: spacing.xs,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: CREAM.espresso,
      borderRadius: 999,
      paddingVertical: 15,
    },
    addText: { color: CREAM.card, fontSize: 16, fontWeight: '600' },
    steps: { flexDirection: 'row', gap: spacing.sm },
    step: {
      flex: 1,
      borderRadius: radius.lg,
      padding: 12,
      gap: 6,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: CREAM.rule,
    },
    stepTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
    stepIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: 'rgba(255,255,255,0.7)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumber: { fontFamily: fonts.serifItalic, fontSize: 22, color: CREAM.taupe },
    stepTitle: { fontFamily: fonts.serif, fontSize: 15, lineHeight: 19, color: CREAM.espresso },
    stepText: { fontSize: 12, lineHeight: 16, color: CREAM.espressoSoft },
    closet: {
      gap: spacing.sm,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: colors.line,
    },
    closetTitle: { fontFamily: fonts.serifItalic, fontSize: 20, lineHeight: 26, color: colors.ink },
    oneMore: { textAlign: 'center', fontStyle: 'italic' },
    empty: {
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.lg,
    },
    emptyArch: {
      width: 96,
      height: 128,
      borderTopLeftRadius: 48,
      borderTopRightRadius: 48,
      borderBottomLeftRadius: 6,
      borderBottomRightRadius: 6,
      backgroundColor: CREAM.card,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: CREAM.rule,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyTitle: { fontFamily: fonts.serifItalic, fontSize: 22, color: colors.ink },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    tile: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    tileSelected: { borderColor: colors.accent },
    photo: { width: '100%' },
    tileInfo: { padding: spacing.sm, paddingHorizontal: spacing.md, gap: 2 },
    tileName: { fontFamily: fonts.serif, fontSize: 15, color: colors.ink },
    check: {
      position: 'absolute',
      top: 8,
      left: 8,
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.accentFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    trash: {
      position: 'absolute',
      top: 8,
      right: 8,
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: 'rgba(244,238,228,0.92)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    bottomBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      padding: spacing.lg,
      backgroundColor: `${colors.background}F2`,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
    },
  }),
);
