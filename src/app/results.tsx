/** Ergebnis: drei Looks zum Durchschalten. */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MiniLook } from '@/components/MiniLook';
import { OutfitView } from '@/components/OutfitView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { T, tap } from '@/components/ui';
import { useApp } from '@/state/AppState';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

export default function ResultsScreen() {
  const { t } = useTranslation();
  const { outfits, lastNotice, shuffleOutfits, busy } = useApp();
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, Math.max(0, outfits.length - 1));
  const outfit = outfits[index];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={t('results.title')} />
      {!outfit ? (
        <View style={styles.empty}>
          <T variant="body" style={{ textAlign: 'center' }}>
            {t('results.empty')}
          </T>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.inner}>
            {lastNotice && (
              <View style={styles.notice}>
                <T variant="small" style={{ color: colors.inkSoft }}>
                  {lastNotice}
                </T>
              </View>
            )}
            <View style={styles.looks}>
              {outfits.map((o, i) => (
                <Pressable
                  key={o.id}
                  onPress={() => {
                    tap();
                    setSelected(i);
                  }}
                  style={[styles.look, i === index && styles.lookActive]}>
                  <MiniLook items={o.items} width={64} height={84} max={3} />
                  <T numberOfLines={1} style={[styles.lookText, i === index && styles.lookTextActive]}>{t('results.look', { n: i + 1 })}</T>
                </Pressable>
              ))}
            </View>
            <OutfitView
              key={outfit.id}
              outfit={outfit}
              onRefine={() => router.push('/chat')}
              shuffling={busy}
              onShuffle={async () => {
                if (await shuffleOutfits()) setSelected(0);
              }}
            />
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingBottom: spacing.xxl * 2 },
  inner: { paddingHorizontal: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: spacing.lg },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  notice: { backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: spacing.md },
  looks: { flexDirection: 'row', gap: spacing.sm },
  look: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  lookActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  lookText: { fontWeight: '700', fontSize: 14, color: colors.inkSoft, flexShrink: 1 },
  lookTextActive: { color: colors.white },
});
