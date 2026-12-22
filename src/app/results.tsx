/** Ergebnis: drei Looks zum Durchschalten. */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OutfitView } from '@/components/OutfitView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ProgressBar } from '@/components/ProgressBar';
import { Button, Chip, T, formatPrice } from '@/components/ui';
import { budgetMiss } from '@/services/products/budget';
import { useApp } from '@/state/AppState';
import { useProgress } from '@/state/progress';
import { makeStyles, MAX_CONTENT_WIDTH, spacing } from '@/theme';

export default function ResultsScreen() {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const {
    outfits,
    lastNotice,
    shuffleOutfits,
    busy,
    createOutfits,
    updateRequest,
    createClosetOutfits,
    budgetAsk,
    answerBudgetAsk,
    pendingLooks,
  } = useApp();
  const progress = useProgress();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, Math.max(0, outfits.length - 1));
  const outfit = outfits[index];
  // Reicht das Budget für kein ganzes Outfit? Dann sagen wir das klar.
  const miss = budgetMiss(outfits, outfit?.request?.maxBudget);
  const euro = (v: number) => formatPrice(v, locale).replace(/[.,]00(?!\d)/, '');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader>
        {/* Nur ein Look (z. B. Outfit des Tages): keine Auswahl (Davin 20.12.) */}
        {!budgetAsk && outfits.length + pendingLooks > 1 ? (
          <View style={styles.looks}>
            {outfits.map((o, i) => (
              <Chip key={o.id} label={t('results.look', { n: i + 1 })} selected={i === index} onPress={() => setSelected(i)} />
            ))}
            {/* Outfit 1 zuerst: Look 2 und 3 werden noch gesucht und geprüft */}
            {Array.from({ length: pendingLooks }, (_, k) => {
              const look = t('results.look', { n: outfits.length + k + 1 });
              return (
                <T key={`pending-${k}`} style={styles.coming} accessibilityLabel={`${look}, ${t('results.lookComing')}`}>
                  {look}
                </T>
              );
            })}
          </View>
        ) : (
          <T variant="label">{t('results.title')}</T>
        )}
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
          {(lastNotice || miss || progress.active) && (
            <View style={[styles.inner, styles.notes]}>
              {lastNotice && <T>{lastNotice}</T>}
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
              if (outfit.closet ? (await createClosetOutfits(outfits)).ok : await shuffleOutfits()) setSelected(0);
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
    looks: { flexDirection: 'row', alignItems: 'center', columnGap: 24 },
    coming: { fontSize: 19, lineHeight: 27, color: colors.muted, opacity: 0.45 },
  }),
);
