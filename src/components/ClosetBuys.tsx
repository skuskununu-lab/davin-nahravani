/**
 * Unter einem Schrank-Outfit: „Passt dazu – Kaufempfehlungen“. Sucht beim Anschauen echte Shop-Teile zu den Ideen
 * (mit geprüftem Foto) und zeigt sie mit Preis und Shop-Link. Zusammen nie über dem Budget.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { cachedBuys, findBuys, type BuyResult } from '@/services/closetBuys';
import { normalizeRequest, type Locale, type Outfit } from '@/services/types';
import { makeStyles, spacing, useColors } from '@/theme';

import { PieceList } from './PieceList';
import { Button, T, formatPrice } from './ui';

export function ClosetBuys({ outfit }: { outfit: Outfit }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  // „Nochmal suchen“ zählt hoch → neue Suche; geladen ist, was zu diesem Outfit und diesem Versuch gehört
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState<{ key: string; result: BuyResult } | null>(null);
  const key = `${outfit.id}#${attempt}`;
  const req = normalizeRequest(outfit.request);

  useEffect(() => {
    const known = cachedBuys(outfit.id);
    if (known && !known.error && attempt === 0) return;
    let alive = true;
    findBuys(outfit)
      .catch((): BuyResult => ({ picks: [], error: 'down' }))
      .then((r) => alive && setDone({ key: `${outfit.id}#${attempt}`, result: r }));
    return () => {
      alive = false;
    };
  }, [outfit, attempt]);

  const cached = cachedBuys(outfit.id);
  const result = done?.key === key ? done.result : cached && !cached.error && attempt === 0 ? cached : null;
  const loading = !result;

  if (!outfit.closet?.ideas.length) return null;
  const picks = result?.picks ?? [];

  return (
    <View style={styles.box}>
      <View style={{ gap: 2 }}>
        <T variant="title" style={{ fontSize: 21 }}>
          {t('closet.buyTitle')}
        </T>
        <T variant="small">
          {req.maxBudget ? t('closet.buyHintBudget', { max: formatPrice(req.maxBudget, locale) }) : t('closet.buyHint')}
        </T>
      </View>
      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.ink} />
          <T variant="small">{t('closet.buyLoading')}</T>
        </View>
      ) : (
        <>
          {picks.map(({ idea, product }) => (
            <View key={product.id} style={{ gap: spacing.xs }}>
              {!!idea.why[locale] && (
                <T variant="small" style={{ color: colors.inkSoft }}>
                  {idea.why[locale]}
                </T>
              )}
              <PieceList items={[product]} size={req.size} />
            </View>
          ))}
          {!picks.length && result && (
            <T variant="small">
              {result.error === 'credits'
                ? t('closet.buyCredits')
                : result.error === 'down'
                  ? t('closet.buyDown')
                  : t('closet.buyNone')}
            </T>
          )}
          {result?.error && (
            <Button small variant="secondary" title={t('closet.retry')} onPress={() => setAttempt((n) => n + 1)} />
          )}
          {!!picks.length && (
            <T variant="small" style={styles.disclaimer}>
              {t('results.affiliate')}
            </T>
          )}
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    box: { gap: spacing.md, marginTop: spacing.sm },
    loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
    disclaimer: { textAlign: 'center', paddingHorizontal: spacing.lg },
  }),
);
