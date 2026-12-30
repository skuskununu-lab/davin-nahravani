/** Fenster zum Tauschen eines einzelnen Teils. */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GARMENTS } from '@/data/garments';
import type { GarmentType, Product } from '@/services/types';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { ProductRow } from './ProductRow';
import { Button, Chip, ChipRow, T } from './ui';

interface Props {
  visible: boolean;
  current: Product | null;
  alternatives: Product[];
  onPick(product: Product): void;
  onClose(): void;
  /** dieses Teil wird gerade geprüft (Foto) – das Fenster bleibt offen, bis klar ist, ob es passt */
  checkingId?: string | null;
  /** warum der letzte Tausch nicht ging (z. B. kein Foto mit beiden Schuhen) */
  message?: string | null;
  /** so viele Live-Teile sind noch ungeprüft → Knopf „Weitere Schuhe/Teile prüfen“ */
  moreCount?: number;
  /** es geht um Schuhe (Text des Knopfs) */
  shoes?: boolean;
  onMore?(): void;
  loadingMore?: boolean;
  /** Auswahl wird gerade gesucht (Outfit ohne Tausch-Liste, z. B. Outfit des Tages) */
  searching?: boolean;
}

export function SwapSheet({
  visible,
  current,
  alternatives,
  onPick,
  onClose,
  checkingId,
  message,
  moreCount = 0,
  shoes = true,
  onMore,
  loadingMore,
  searching,
}: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  // Bei vielen Optionen nach Art filtern (z. B. nur Sneaker)
  const [filter, setFilter] = useState<{ id?: string; type: GarmentType | null }>({ type: null });
  const types = Array.from(new Set(alternatives.map((p) => p.type)));
  // letztes Teil dieser Art aus der Liste gefallen (z. B. ausverkauft): wieder alle zeigen
  const type = filter.id === current?.id && filter.type && types.includes(filter.type) ? filter.type : null;
  const setType = (ty: GarmentType | null) => setFilter({ id: current?.id, type: ty });
  const shown = type ? alternatives.filter((p) => p.type === type) : alternatives;
  // Hinweis (z. B. „Neue Schuhe gefunden“) und neue Teile stehen oben → dorthin scrollen, sonst sieht man sie unten am Knopf nicht
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (message || loadingMore) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [message, loadingMore]);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      transparent={false}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <T variant="title">{t('results.swapTitle')}</T>
            <T variant="small">{t('results.swapSubtitle')}</T>
          </View>
          <Button title={t('common.close')} variant="secondary" small onPress={onClose} />
        </View>
        {types.length > 1 && (
          <View style={styles.filters}>
            <ChipRow>
              <Chip label={t('results.swapAll', { n: alternatives.length })} selected={!type} onPress={() => setType(null)} />
              {types.map((ty) => (
                <Chip key={ty} label={GARMENTS[ty].name[locale]} selected={type === ty} onPress={() => setType(ty)} />
              ))}
            </ChipRow>
          </View>
        )}
        <ScrollView ref={scroll} contentContainerStyle={styles.list}>
          {current && (
            <View style={{ opacity: 0.6 }}>
              <ProductRow product={current} selected />
            </View>
          )}
          {!!message && (
            <T variant="small" style={styles.message}>
              {message}
            </T>
          )}
          {(searching || loadingMore) && (
            <View style={styles.searching}>
              <ActivityIndicator color={colors.ink} />
              <T variant="small">{t('results.swapSearching')}</T>
            </View>
          )}
          {shown.map((p) =>
            p.id === checkingId ? (
              <View key={p.id}>
                <View style={{ opacity: 0.4 }}>
                  <ProductRow product={p} onPress={() => onPick(p)} />
                </View>
                <View style={styles.checking}>
                  <ActivityIndicator color={colors.ink} />
                  <T variant="small">{t('results.swapChecking')}</T>
                </View>
              </View>
            ) : (
              <View key={p.id} style={checkingId ? { opacity: 0.6 } : undefined}>
                <ProductRow product={p} onPress={() => onPick(p)} />
              </View>
            ),
          )}
          {!alternatives.length && !searching && !loadingMore && (
            <T variant="body" style={{ textAlign: 'center', paddingVertical: spacing.xl }}>
              {t(moreCount > 0 && onMore ? 'results.noCheckedYet' : 'results.noAlternatives')}
            </T>
          )}
          {moreCount > 0 && onMore && (
            <Button
              title={t(shoes ? 'results.swapMoreShoes' : 'results.swapMorePieces', { n: moreCount })}
              variant="secondary"
              loading={loadingMore}
              disabled={!!checkingId}
              // neue Teile können von jeder Art sein → wieder alle zeigen
              onPress={() => {
                setType(null);
                onMore();
              }}
            />
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: spacing.lg,
    },
    list: { padding: spacing.lg, paddingTop: 0, gap: spacing.sm },
    filters: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
    message: { color: colors.accent, fontWeight: '600', paddingVertical: spacing.sm },
    searching: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
    checking: {
      ...StyleSheet.absoluteFill,
      backgroundColor: `${colors.background}E6`,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
  }),
);
