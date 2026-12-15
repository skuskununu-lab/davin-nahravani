/**
 * Ein Outfit im Detail:
 *  oben die Übersicht (alle Teile zusammengelegt, nummeriert),
 *  darunter die Liste der Teile mit Preis, Shop-Link und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { alternativesFor, cheaperTwin } from '@/services/ai/engine';
import { outfitTotal } from '@/services/products/budget';
import type { Locale, Outfit, Product } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

import { MOOD_PHOTOS } from '@/data/photos';

import { AdSlot } from './AdSlot';
import { OutfitBoard } from './OutfitBoard';
import { PieceList } from './PieceList';
import { SwapSheet } from './SwapSheet';
import { TryOnView } from './TryOnView';
import { Badge, Button, T, formatPrice, tap } from './ui';

interface Props {
  outfit: Outfit;
  onRefine?: () => void;
  /** "Neu mischen": ein neues Outfit mit denselben Wünschen */
  onShuffle?: () => void;
  shuffling?: boolean;
}

export function OutfitView({ outfit, onRefine, onShuffle, shuffling }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { saveOutfit, isSaved, swapItem, taste } = useApp();
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const [swapTarget, setSwapTarget] = useState<Product | null>(null);
  const [view, setView] = useState<'flat' | 'model'>('flat');

  const alternatives = useMemo(() => (swapTarget ? alternativesFor(swapTarget, outfit, taste) : []), [swapTarget, outfit, taste]);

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
        <View style={styles.totalBox}>
          <T variant="label">{t('results.total')}</T>
          <T style={styles.total}>{formatPrice(total, locale)}</T>
        </View>
        <View style={styles.summaryRight}>
          {budget && (
            <View style={[styles.budget, !budget.ok && styles.budgetOver]}>
              <Ionicons
                name={budget.ok ? 'checkmark-circle' : 'alert-circle'}
                size={15}
                color={budget.ok ? colors.success : colors.accent}
              />
              <T style={[styles.budgetText, !budget.ok && { color: colors.accent }]}>
                {budget.ok ? t('results.budgetOk') : t('results.budgetOver')} ·{' '}
                {t('results.budgetOf', {
                  max: formatPrice(budget.max, locale),
                })}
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
          icon={<Ionicons name={saved ? 'heart' : 'heart-outline'} size={18} color={saved ? colors.accent : colors.onInk} />}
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
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="share-outline" size={20} color={colors.ink} />
        </Pressable>
      </View>

      <View style={styles.sectionHead}>
        <T variant="title" style={{ fontSize: 21 }}>
          {t('results.overview')}
        </T>
      </View>
      <View style={styles.toggle}>
        {(['flat', 'model'] as const).map((v) => (
          <Pressable
            key={v}
            onPress={() => {
              tap();
              setView(v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: view === v }}
            style={[styles.toggleItem, view === v && styles.toggleItemActive]}
          >
            <T style={[styles.toggleText, view === v && styles.toggleTextActive]}>{t(`tryon.view_${v}`)}</T>
          </Pressable>
        ))}
      </View>
      {view === 'flat' ? <OutfitBoard items={outfit.items} width={pageWidth} /> : <TryOnView outfit={outfit} width={pageWidth} />}

      <View style={styles.sectionHead}>
        <T variant="title" style={{ fontSize: 21 }}>
          {t('results.piecesTitle')}
        </T>
        <T variant="small">{t('results.piecesHint')}</T>
      </View>
      <PieceList
        items={outfit.items}
        size={outfit.request?.size}
        onSwap={setSwapTarget}
        saving={(p) => cheaperTwin(p, outfit, taste)}
        onSave={(from, to) => swapItem(outfit.id, from, to)}
      />

      {onRefine && (
        <Button
          title={t('results.refine')}
          variant="secondary"
          icon={<Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.ink} />}
          onPress={onRefine}
        />
      )}
      <AdSlot
        brand="Maison Aurelle"
        title={t('ads.resultsTitle')}
        subtitle={t('ads.resultsSubtitle')}
        cta={t('ads.cta')}
        photo={MOOD_PHOTOS.adBag}
      />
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

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { gap: spacing.lg },
    sectionHead: { gap: 2, marginTop: spacing.sm },
    toggle: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      padding: 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      alignSelf: 'flex-start',
    },
    toggleItem: { paddingHorizontal: spacing.lg, paddingVertical: 8, borderRadius: radius.pill },
    toggleItemActive: { backgroundColor: colors.ink },
    toggleText: { fontSize: 14, fontWeight: '600', color: colors.ink },
    toggleTextActive: { color: colors.onInk },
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
    totalBox: { gap: 4, flexShrink: 0 },
    summaryRight: { alignItems: 'flex-end', gap: 6, flexShrink: 1, marginLeft: spacing.md },
    total: {
      fontSize: 26,
      lineHeight: 32,
      fontWeight: '800',
      color: colors.ink,
      letterSpacing: -0.5,
    },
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
  }),
);
