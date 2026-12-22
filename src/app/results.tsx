/** Ergebnis: drei Looks zum Durchschalten. Mit ?today=1 das „Outfit des Tages“. */
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MiniLook } from '@/components/MiniLook';
import { OutfitView } from '@/components/OutfitView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ProgressBar } from '@/components/ProgressBar';
import { Button, T, formatPrice, tap } from '@/components/ui';
import { budgetMiss } from '@/services/products/budget';
import { useApp } from '@/state/AppState';
import { useProgress } from '@/state/progress';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

export default function ResultsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const params = useLocalSearchParams<{ today?: string }>();
  const {
    outfits,
    today,
    lastNotice,
    shuffleOutfits,
    busy,
    createOutfits,
    updateRequest,
    createClosetOutfits,
    budgetAsk: openAsk,
    answerBudgetAsk,
    pendingLooks,
  } = useApp();
  const daily = params.today ? today : null;
  const budgetAsk = daily ? null : openAsk;
  const progress = useProgress();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, Math.max(0, outfits.length - 1));
  const outfit = daily ?? outfits[index];
  // Reicht das Budget für kein ganzes Outfit? Dann sagen wir das klar.
  const miss = daily ? null : budgetMiss(outfits, outfit?.request?.maxBudget);
  // weit unter dem Budget, weil nichts Passendes näher dran ist: ehrlich dazusagen (Davin 22.12.)
  const low = !daily && outfit?.budget?.low && !outfit.items.some((p) => p.source === 'own') ? outfit.budget : null;
  const euro = (v: number) => formatPrice(v, locale).replace(/[.,]00(?!\d)/, '');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader>
        <T variant="label">{t(daily ? 'home.dailyTitle' : 'results.title')}</T>
      </ScreenHeader>
      {budgetAsk ? (
        // Kein Outfit im Budget (Davin 21.12.): erst fragen, nie einfach teurer zeigen
        <ScrollView contentContainerStyle={[styles.scroll, styles.inner, styles.ask]}>
          <T variant="title">{t('results.budgetAskText', { max: euro(budgetAsk.max) })}</T>
          <Button
            title={t('results.budgetAskYes', { raised: euro(budgetAsk.raised) })}
            loading={busy}
            onPress={async () => {
              if (await answerBudgetAsk(true)) setSelected(0);
            }}
          />
          <Button
            variant="secondary"
            title={t('results.budgetAskNo')}
            disabled={busy}
            onPress={() => answerBudgetAsk(false)}
          />
        </ScrollView>
      ) : !outfit ? (
        <View style={[styles.inner, styles.ask]}>
          <T variant="title">{lastNotice ?? t('results.empty')}</T>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {/* Die Outfits oben als kleine Bilder (Davin 22.12.: „so wie davor“); nur ein Look: keine Auswahl (20.12.) */}
          {!daily && outfits.length + pendingLooks > 1 && (
            <View style={[styles.inner, styles.looks]}>
              {outfits.map((o, i) => (
                <Pressable
                  key={o.id}
                  onPress={() => {
                    tap();
                    setSelected(i);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: i === index }}
                  style={({ pressed }) => [styles.look, pressed && { opacity: 0.8 }]}
                >
                  <MiniLook items={o.items} width={64} height={84} max={3} />
                  <View style={[styles.lookName, i === index && styles.lookNameOn]}>
                    <T style={[styles.lookText, i === index && styles.lookTextOn]}>{t('results.look', { n: i + 1 })}</T>
                  </View>
                </Pressable>
              ))}
              {/* Outfit 1 zuerst: Look 2 und 3 werden noch gesucht und geprüft */}
              {Array.from({ length: pendingLooks }, (_, k) => {
                const look = t('results.look', { n: outfits.length + k + 1 });
                return (
                  <View
                    key={`pending-${k}`}
                    accessible
                    accessibilityLabel={`${look}, ${t('results.lookComing')}`}
                    style={styles.look}
                  >
                    <View style={styles.lookPending}>
                      <ActivityIndicator color={colors.muted} />
                    </View>
                    <View style={styles.lookName}>
                      <T style={styles.lookText}>{look}</T>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
          {(lastNotice || miss || low || progress.active) && (
            <View style={[styles.inner, styles.notes]}>
              {lastNotice && <T>{lastNotice}</T>}
              {low && <T>{t('results.budgetLow', { max: euro(low.max), total: euro(low.total) })}</T>}
              {miss && (
                <>
                  <T variant="title">{t('results.budgetMissTitle', { max: formatPrice(miss.max, locale) })}</T>
                  <T>
                    {miss.cheapest
                      ? t('results.budgetMissText', { cheapest: formatPrice(miss.cheapest, locale) })
                      : t('results.budgetMissNone')}
                  </T>
                  {miss.suggest && (
                    <Button
                      small
                      title={t('results.budgetMissRetry', { n: formatPrice(miss.suggest, locale) })}
                      loading={busy}
                      onPress={async () => {
                        updateRequest({ maxBudget: miss.suggest });
                        if (await createOutfits({ maxBudget: miss.suggest })) setSelected(0);
                      }}
                    />
                  )}
                </>
              )}
              {progress.active && <ProgressBar variant="line" />}
            </View>
          )}
          <OutfitView
            key={outfit.id}
            outfit={outfit}
            // Schrank-Outfits: neu mischen = andere Kombis aus dem Schrank (nicht im Shop suchen)
            onRefine={outfit.closet ? undefined : () => router.push('/chat')}
            shuffling={busy}
            onShuffle={async () => {
              // aus dem Outfit des Tages werden neue Looks: dann zeigt die Seite die Looks
              const toLooks = () => daily && router.setParams({ today: undefined });
              if (outfit.closet ? (await createClosetOutfits(outfits)).ok : await shuffleOutfits(daily, toLooks)) {
                toLooks();
                setSelected(0);
              }
            }}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl * 2 },
    inner: {
      paddingHorizontal: spacing.page,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    ask: { paddingTop: spacing.xxl, gap: spacing.lg },
    notes: { gap: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.lg },
    looks: { flexDirection: 'row', gap: 22, paddingBottom: spacing.md },
    look: { alignItems: 'center', gap: 5 },
    lookPending: {
      width: 64,
      height: 84,
      borderRadius: radius.boardSmall,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    lookName: { borderBottomWidth: 1.5, borderBottomColor: 'transparent' },
    lookNameOn: { borderBottomColor: colors.ink },
    lookText: { fontSize: 15, lineHeight: 20, color: colors.muted },
    lookTextOn: { color: colors.ink },
  }),
);
