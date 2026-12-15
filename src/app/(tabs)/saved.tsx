import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MiniLook } from '@/components/MiniLook';
import { T, formatPrice, tap } from '@/components/ui';
import { outfitTotal } from '@/services/products/budget';
import type { Locale } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

export default function SavedScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { saved, removeSaved } = useApp();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          <T variant="display" style={{ marginBottom: spacing.lg }}>
            {t('saved.title')}
          </T>
          {!saved.length && (
            <View style={styles.empty}>
              <Ionicons name="heart-outline" size={36} color={colors.muted} />
              <T variant="body" style={{ textAlign: 'center' }}>
                {t('saved.empty')}
              </T>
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
        </View>
      </ScrollView>
    </SafeAreaView>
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
  }),
);
