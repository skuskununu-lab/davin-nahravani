/** Ergebnis: drei Looks zum Durchschalten. Mit ?today=1 das „Outfit des Tages“. */
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Ionicons } from '@expo/vector-icons';

import { MiniLook } from '@/components/MiniLook';
import { OutfitView } from '@/components/OutfitView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ProgressBar } from '@/components/ProgressBar';
import { Button, T, formatPrice, tap } from '@/components/ui';
import { budgetMiss } from '@/services/products/budget';
import { useCroppedShoes, useSubstitute } from '@/components/useSubstitute';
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
  const substitute = useSubstitute();
  const replaceCropped = useCroppedShoes();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  // gewählt wird der Look selbst, nicht seine Nummer: kommen neue Looks, steht wieder der erste da
  // und eine Wahl währenddessen bleibt
  const [selected, setSelected] = useState<string | null>(null);
  const index = Math.max(
    0,
    outfits.findIndex((o) => o.id === selected),
  );
  const outfit = daily ?? outfits[index];
  // Reicht das Budget für kein ganzes Outfit? Dann sagen wir das klar.
  const miss = daily ? null : budgetMiss(outfits, outfit?.request?.maxBudget);
  // weit unter dem Budget, weil nichts Passendes näher dran ist: ehrlich dazusagen (Davin 22.12.)
  const low = !daily && outfit?.budget?.low && !outfit.items.some((p) => p.source === 'own') ? outfit.budget : null;
  const euro = (v: number) => formatPrice(v, locale).replace(/[.,]00(?!\d)/, '');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={t(daily ? 'home.dailyTitle' : 'results.title')} />
      {budgetAsk ? (
        // Kein Outfit im Budget (Davin 21.12.): erst fragen, nie einfach teurer zeigen
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.inner}>
            <View style={styles.miss}>
              <View style={styles.missHead}>
                <Ionicons name="wallet-outline" size={20} color={colors.accent} />
                <T variant="body" style={{ flex: 1 }}>
                  {t('results.budgetAskText', { max: euro(budgetAsk.max) })}
                </T>
              </View>
              <Button
                small
                variant="accent"
                title={t('results.budgetAskYes', { raised: euro(budgetAsk.raised) })}
                loading={busy}
                onPress={() => answerBudgetAsk(true)}
              />
              <Button
                small
                variant="ghost"
                title={t('results.budgetAskNo')}
                disabled={busy}
                onPress={() => answerBudgetAsk(false)}
              />
            </View>
          </View>
        </ScrollView>
      ) : !outfit ? (
        <View style={styles.empty}>
          <T variant="body" style={{ textAlign: 'center' }}>
            {lastNotice ?? t('results.empty')}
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
            {low && <T variant="small">{t('results.budgetLow', { max: euro(low.max), total: euro(low.total) })}</T>}
            {miss && (
              <View style={styles.miss}>
                <View style={styles.missHead}>
                  <Ionicons name="alert-circle" size={20} color={colors.accent} />
                  <T variant="heading" style={{ flex: 1 }}>
                    {t('results.budgetMissTitle', { max: formatPrice(miss.max, locale) })}
                  </T>
                </View>
                <T variant="small">
                  {miss.cheapest
                    ? t('results.budgetMissText', { cheapest: formatPrice(miss.cheapest, locale) })
                    : t('results.budgetMissNone')}
                </T>
                {miss.suggest && (
                  <Button
                    small
                    variant="accent"
                    title={t('results.budgetMissRetry', { n: formatPrice(miss.suggest, locale) })}
                    loading={busy}
                    onPress={() => {
                      updateRequest({ maxBudget: miss.suggest });
                      void createOutfits({ maxBudget: miss.suggest });
                    }}
                  />
                )}
              </View>
            )}
            {progress.active && <ProgressBar variant="line" />}
            {/* Nur ein Look (z. B. Outfit des Tages): keine Auswahl-Leiste (Davin 20.12.) */}
            {!daily && outfits.length + pendingLooks > 1 && (
              <View style={styles.looks}>
                {outfits.map((o, i) => (
                  <Pressable
                    key={o.id}
                    onPress={() => {
                      tap();
                      setSelected(o.id);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: i === index }}
                    style={[styles.look, i === index && styles.lookActive]}
                  >
                    <MiniLook items={o.items} width={64} height={84} max={3} onUncuttable={(p) => void substitute(o, p)} onCropped={replaceCropped(o)} />
                    <T numberOfLines={1} style={[styles.lookText, i === index && styles.lookTextActive]}>
                      {t('results.look', { n: i + 1 })}
                    </T>
                  </Pressable>
                ))}
                {/* Outfit 1 zuerst: Look 2 und 3 werden noch gesucht und geprüft */}
                {Array.from({ length: pendingLooks }, (_, k) => (
                  <View key={`pending-${k}`} style={[styles.look, styles.lookPending]}>
                    <View style={styles.lookPendingArt}>
                      <ActivityIndicator color={colors.muted} />
                    </View>
                    <T numberOfLines={1} style={styles.lookText}>
                      {t('results.lookComing')}
                    </T>
                  </View>
                ))}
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
                if (outfit.closet ? (await createClosetOutfits(outfits)).ok : await shuffleOutfits(daily, toLooks)) toLooks();
              }}
            />
          </View>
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
      paddingHorizontal: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      gap: spacing.lg,
    },
    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxl,
    },
    notice: {
      backgroundColor: colors.accentSoft,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    looks: { flexDirection: 'row', gap: spacing.sm },
    miss: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    missHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    look: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
      padding: 8,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: 'transparent',
      backgroundColor: colors.surface,
    },
    lookActive: { borderColor: colors.ink },
    lookText: {
      fontWeight: '600',
      fontSize: 14,
      color: colors.muted,
      flexShrink: 1,
    },
    lookTextActive: { color: colors.ink },
    lookPending: { opacity: 0.7 },
    lookPendingArt: { width: 64, height: 84, alignItems: 'center', justifyContent: 'center' },
  }),
);
