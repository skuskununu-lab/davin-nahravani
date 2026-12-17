/**
 * Mein Schrank: eigene Kleidung. Teile antippen (max. 3) → "Outfit damit bauen".
 * Dann stellt die KI im Chat ein paar Fragen und baut Outfits um die Teile herum.
 * "Outfits aus meinem Schrank": 3 Outfits nur aus eigenen Teilen, mit Kaufempfehlungen (siehe services/closet.ts).
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProductImage } from '@/components/ProductImage';
import { Button, T, tap } from '@/components/ui';
import { GARMENTS } from '@/data/garments';
import type { Locale, WardrobeItem } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

const MAX_SELECT = 3;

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

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <T variant="display">{t('wardrobe.title')}</T>
              <T variant="body">{t('wardrobe.subtitle')}</T>
            </View>
          </View>
          <Button
            title={t('wardrobe.add')}
            variant="primary"
            icon={<Ionicons name="add" size={20} color={colors.white} />}
            onPress={() => router.push('/wardrobe-add')}
          />
          {wardrobe.length >= 2 && (
            <View style={styles.closet}>
              <Button
                title={t('closet.build')}
                variant="accent"
                icon={<Ionicons name="sparkles" size={18} color={colors.onAccent} />}
                onPress={fromCloset}
                loading={closetBusy}
                disabled={busy && !closetBusy}
              />
              <T variant="small">{t('closet.buildHint')}</T>
              {closetNote && (
                <T variant="small" style={{ color: colors.accent, fontWeight: '600' }}>
                  {closetNote}
                </T>
              )}
            </View>
          )}

          {wardrobe.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="shirt-outline" size={40} color={colors.muted} />
              <T variant="body" style={{ textAlign: 'center' }}>
                {t('wardrobe.empty')}
              </T>
            </View>
          ) : (
            <>
              <T variant="small">{t('wardrobe.selectHint')}</T>
              <View style={styles.grid}>
                {wardrobe.map((item) => {
                  const isSelected = visibleSelected.includes(item.id);
                  return (
                    <View key={item.id} style={[styles.tile, { width: tileWidth }, isSelected && styles.tileSelected]}>
                      <Pressable
                        onPress={() => toggle(item.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={item.name[locale]}
                      >
                        <ProductImage product={item} artSize={60} style={[styles.photo, { height: tileWidth * 1.2 }]} />
                        <View style={styles.tileInfo}>
                          <T variant="heading" style={styles.tileName} numberOfLines={1}>
                            {item.name[locale]}
                          </T>
                          <T variant="small" numberOfLines={1}>
                            {GARMENTS[item.type].name[locale]} · {item.colorName[locale]} · {t(`fits.${item.fit}`)}
                          </T>
                        </View>
                        {isSelected && (
                          <View style={styles.check}>
                            <Ionicons name="checkmark" size={16} color={colors.onInk} />
                          </View>
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => remove(item)}
                        hitSlop={8}
                        style={styles.trash}
                        accessibilityRole="button"
                        accessibilityLabel={`${t('wardrobe.remove')}: ${item.name[locale]}`}
                      >
                        <Ionicons name="trash-outline" size={16} color={colors.ink} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {visibleSelected.length > 0 && (
        <View style={styles.bottomBar}>
          <Button
            title={
              visibleSelected.length === 1 ? t('wardrobe.build') : t('wardrobe.buildSelected', { count: visibleSelected.length })
            }
            variant="accent"
            icon={<Ionicons name="sparkles" size={18} color={colors.onAccent} />}
            onPress={build}
            disabled={busy}
          />
        </View>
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
      gap: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    headerRow: { flexDirection: 'row', alignItems: 'flex-end' },
    closet: { gap: spacing.sm },
    empty: {
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.xxl,
      paddingHorizontal: spacing.lg,
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    tile: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    tileSelected: { borderColor: colors.ink },
    photo: { width: '100%' },
    tileInfo: { padding: spacing.sm, gap: 2 },
    tileName: { fontSize: 14 },
    check: {
      position: 'absolute',
      top: 8,
      left: 8,
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.ink,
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
      backgroundColor: 'rgba(255,255,255,0.9)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    bottomBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      padding: spacing.lg,
      backgroundColor: 'rgba(246,243,238,0.96)',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
    },
  }),
);
