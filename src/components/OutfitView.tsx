/**
 * Ein Outfit im Detail:
 *  Seite 1 = Flat-Lay, nach links wischen = Figur (drehbar).
 *  Darunter: alle Teile mit Preis, Shop-Link und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type ScrollViewInstance,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { alternativesFor } from '@/services/ai/engine';
import type { Locale, Outfit, Product } from '@/services/types';
import { useApp } from '@/state/AppState';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { FigureViewer } from './FigureViewer';
import { FlatLay } from './FlatLay';
import { ProductRow } from './ProductRow';
import { SwapSheet } from './SwapSheet';
import { Badge, Button, T, formatPrice, tap } from './ui';

interface Props {
  outfit: Outfit;
  onRefine?: () => void;
}

export function OutfitView({ outfit, onRefine }: Props) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { saveOutfit, isSaved, swapItem, taste } = useApp();
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const pageHeight = Math.round(Math.min(pageWidth * 1.15, 460));

  const [page, setPage] = useState(0);
  const pager = useRef<ScrollViewInstance>(null);
  const [swapTarget, setSwapTarget] = useState<Product | null>(null);

  const alternatives = useMemo(
    () => (swapTarget ? alternativesFor(swapTarget, outfit, taste) : []),
    [swapTarget, outfit, taste],
  );

  const total = outfit.items.reduce((sum, p) => sum + p.price, 0);
  const saved = isSaved(outfit.id);
  const onlyDemo = outfit.items.every((p) => p.source === 'demo');

  const goTo = (p: number) => {
    setPage(p);
    pager.current?.scrollTo({ x: p * pageWidth, animated: true });
    tap();
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / pageWidth));
  };

  const share = async () => {
    const lines = outfit.items.map(
      (p) => `• ${p.brand} – ${p.name[locale]} (${p.colorName[locale]}), ${formatPrice(p.price, locale)}: ${p.url}`,
    );
    await Share.share({
      message: [t('results.shareText', { title: outfit.title }), ...lines].join('\n'),
    }).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <T variant="title">{outfit.title}</T>
        <T variant="body">{outfit.description}</T>
        <View style={styles.metaRow}>
          <Badge label={t(`results.by_${outfit.generatedBy}`)} tone={outfit.generatedBy === 'claude' ? 'accent' : 'muted'} />
          <T variant="heading" style={{ fontSize: 15 }}>
            {t('results.total')}: {formatPrice(total, locale)}
          </T>
        </View>
      </View>

      {/* Umschalter Flat-Lay / Figur */}
      <View style={styles.segment}>
        {[t('results.flatlay'), t('results.figure')].map((label, i) => (
          <Pressable key={label} onPress={() => goTo(i)} style={[styles.segmentItem, page === i && styles.segmentItemActive]}>
            <T style={[styles.segmentText, page === i && styles.segmentTextActive]}>{label}</T>
          </Pressable>
        ))}
      </View>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        // Auf der Figur-Seite dreht Wischen die Figur – zurück geht's über den Umschalter.
        scrollEnabled={page === 0}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        onScrollEndDrag={onScrollEnd}
        style={{ width: pageWidth, alignSelf: 'center' }}>
        <View style={{ width: pageWidth }}>
          <FlatLay items={outfit.items} width={pageWidth} height={pageHeight} />
        </View>
        <View style={{ width: pageWidth }}>
          <FigureViewer items={outfit.items} width={pageWidth} height={pageHeight} />
        </View>
      </ScrollView>
      {page === 0 && (
        <T variant="small" style={styles.hint}>
          {t('results.swipeHint')}
        </T>
      )}

      <View style={styles.actions}>
        <Button
          title={saved ? t('results.saved') : t('results.save')}
          variant={saved ? 'secondary' : 'primary'}
          icon={<Ionicons name={saved ? 'heart' : 'heart-outline'} size={18} color={saved ? colors.accent : colors.white} />}
          onPress={() => saveOutfit(outfit)}
          style={{ flex: 1 }}
          small
        />
        <Button
          title={t('results.share')}
          variant="secondary"
          icon={<Ionicons name="share-outline" size={18} color={colors.ink} />}
          onPress={share}
          style={{ flex: 1 }}
          small
        />
      </View>
      {onRefine && (
        <Button
          title={t('results.refine')}
          variant="ghost"
          icon={<Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.ink} />}
          onPress={onRefine}
          small
        />
      )}

      <View style={styles.items}>
        {outfit.items.map((p) => (
          <ProductRow key={p.id} product={p} onSwap={() => setSwapTarget(p)} />
        ))}
      </View>
      {onlyDemo && (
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
  container: { gap: spacing.md },
  header: { gap: spacing.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 3,
    alignSelf: 'center',
  },
  segmentItem: { paddingHorizontal: spacing.lg, paddingVertical: 7, borderRadius: radius.pill },
  segmentItemActive: { backgroundColor: colors.surface },
  segmentText: { fontSize: 14, fontWeight: '600', color: colors.muted },
  segmentTextActive: { color: colors.ink },
  hint: { textAlign: 'center', marginTop: -spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm },
  items: { gap: spacing.sm },
  disclaimer: { textAlign: 'center', paddingHorizontal: spacing.lg },
});
