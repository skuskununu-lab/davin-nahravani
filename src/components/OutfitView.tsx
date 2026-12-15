/**
 * Ein Outfit im Detail:
 *  "Teile" = alle Teile groß untereinander (Kopf bis Fuß) mit echten Fotos,
 *  "Figur" = gezeichnete Figur zum Drehen.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { alternativesFor } from '@/services/ai/engine';
import { outfitTotal } from '@/services/products/budget';
import type { Locale, Outfit, Product } from '@/services/types';
import { useApp } from '@/state/AppState';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { FigureViewer } from './FigureViewer';
import { LookStack } from './LookStack';
import { SwapSheet } from './SwapSheet';
import { Badge, Button, T, formatPrice, tap } from './ui';

interface Props {
  outfit: Outfit;
  onRefine?: () => void;
  /** "Neu mischen": ein neues Outfit mit denselben Wünschen */
  onShuffle?: () => void;
  shuffling?: boolean;
}

export function OutfitView({ outfit, onRefine, onShuffle, shuffling }: Props) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { saveOutfit, isSaved, swapItem, taste } = useApp();
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const figureHeight = Math.round(Math.min(pageWidth * 1.2, 520));

  const [page, setPage] = useState(0);
  const [swapTarget, setSwapTarget] = useState<Product | null>(null);

  const alternatives = useMemo(
    () => (swapTarget ? alternativesFor(swapTarget, outfit, taste) : []),
    [swapTarget, outfit, taste],
  );

  const total = outfitTotal(outfit.items);
  const saved = isSaved(outfit.id);
  const hasDemo = outfit.items.some((p) => p.source === 'demo');
  const hasLive = outfit.items.some((p) => p.source === 'channel3' || p.source === 'affiliate');
  const budget = outfit.budget;

  const share = async () => {
    const lines = outfit.items.map((p) =>
      p.source === 'own'
        ? `• ${t('results.ownItem')}: ${p.name[locale]} (${p.colorName[locale]})`
        : `• ${p.brand} – ${p.name[locale]}, ${formatPrice(p.price, locale, p.currency)}: ${p.url}`,
    );
    await Share.share({
      message: [t('results.shareText', { title: outfit.title }), ...lines].join('\n'),
    }).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <T variant="display">{outfit.title}</T>
        <T variant="body">{outfit.description}</T>
      </View>

      <View style={styles.summary}>
        <View style={{ gap: 2 }}>
          <T variant="label">{t('results.total')}</T>
          <T style={styles.total}>{formatPrice(total, locale)}</T>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          {budget && (
            <View style={[styles.budget, !budget.ok && styles.budgetOver]}>
              <Ionicons
                name={budget.ok ? 'checkmark-circle' : 'alert-circle'}
                size={15}
                color={budget.ok ? colors.success : colors.accent}
              />
              <T style={[styles.budgetText, !budget.ok && { color: colors.accent }]}>
                {budget.ok ? t('results.budgetOk') : t('results.budgetOver')} ·{' '}
                {t('results.budgetOf', { max: formatPrice(budget.max, locale) })}
              </T>
            </View>
          )}
          <Badge label={t(`results.by_${outfit.generatedBy}`)} tone={outfit.generatedBy === 'claude' ? 'accent' : 'muted'} />
        </View>
      </View>

      <View style={styles.actions}>
        <Button
          title={saved ? t('results.saved') : t('results.save')}
          variant={saved ? 'secondary' : 'primary'}
          icon={<Ionicons name={saved ? 'heart' : 'heart-outline'} size={18} color={saved ? colors.accent : colors.white} />}
          onPress={() => saveOutfit(outfit)}
          style={{ flex: 1 }}
          small
        />
        {onShuffle && (
          <Button
            title={t('results.shuffle')}
            variant="secondary"
            loading={shuffling}
            icon={<Ionicons name="dice-outline" size={18} color={colors.ink} />}
            onPress={onShuffle}
            style={{ flex: 1 }}
            small
          />
        )}
        <Pressable
          onPress={() => {
            tap();
            share();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('results.share')}
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.8 }]}>
          <Ionicons name="share-outline" size={20} color={colors.ink} />
        </Pressable>
      </View>

      {/* Umschalter Teile / Figur */}
      <View style={styles.segment}>
        {[t('results.pieces'), t('results.figure')].map((label, i) => (
          <Pressable
            key={label}
            onPress={() => {
              tap();
              setPage(i);
            }}
            style={[styles.segmentItem, page === i && styles.segmentItemActive]}>
            <T style={[styles.segmentText, page === i && styles.segmentTextActive]}>{label}</T>
          </Pressable>
        ))}
      </View>

      {page === 0 ? (
        <LookStack items={outfit.items} width={pageWidth} onSwap={setSwapTarget} />
      ) : (
        <View style={styles.figure}>
          <FigureViewer items={outfit.items} width={pageWidth} height={figureHeight} />
        </View>
      )}

      {onRefine && (
        <Button
          title={t('results.refine')}
          variant="secondary"
          icon={<Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.ink} />}
          onPress={onRefine}
        />
      )}
      {hasLive && (
        <T variant="small" style={styles.disclaimer}>
          {t('results.affiliate')}
        </T>
      )}
      {hasDemo && (
        <T variant="small" style={styles.disclaimer}>
          {t('results.demoProducts')}
        </T>
      )}

      <SwapSheet
        visible={!!swapTarget}
        current={swapTarget}
        alternatives={alternatives}
        onClose={() => setSwapTarget(null)}
        onPick={(p) => {
          if (swapTarget) swapItem(outfit.id, swapTarget, p);
          setSwapTarget(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.lg },
  header: { gap: spacing.sm },
  summary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  total: { fontSize: 26, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 4,
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.pill },
  segmentItemActive: { backgroundColor: colors.surface },
  segmentText: { fontSize: 14, fontWeight: '700', color: colors.muted },
  segmentTextActive: { color: colors.ink },
  actions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  figure: { alignItems: 'center' },
  disclaimer: { textAlign: 'center', paddingHorizontal: spacing.lg },
  budget: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.successSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  budgetOver: { backgroundColor: colors.accentSoft },
  budgetText: { fontSize: 12, fontWeight: '700', color: colors.success },
});
