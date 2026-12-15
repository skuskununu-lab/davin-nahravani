/** Fenster zum Tauschen eines einzelnen Teils. */
import React, { useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GARMENTS } from '@/data/garments';
import type { GarmentType, Product } from '@/services/types';
import { makeStyles, spacing } from '@/theme';

import { ProductRow } from './ProductRow';
import { Button, Chip, ChipRow, T } from './ui';

interface Props {
  visible: boolean;
  current: Product | null;
  alternatives: Product[];
  onPick(product: Product): void;
  onClose(): void;
}

export function SwapSheet({ visible, current, alternatives, onPick, onClose }: Props) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  // Bei vielen Optionen nach Art filtern (z. B. nur Sneaker)
  const [filter, setFilter] = useState<{ id?: string; type: GarmentType | null }>({ type: null });
  const type = filter.id === current?.id ? filter.type : null;
  const setType = (ty: GarmentType | null) => setFilter({ id: current?.id, type: ty });
  const types = Array.from(new Set(alternatives.map((p) => p.type)));
  const shown = type ? alternatives.filter((p) => p.type === type) : alternatives;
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
        <ScrollView contentContainerStyle={styles.list}>
          {current && (
            <View style={{ opacity: 0.6 }}>
              <ProductRow product={current} selected />
            </View>
          )}
          {shown.map((p) => (
            <ProductRow key={p.id} product={p} onPress={() => onPick(p)} />
          ))}
          {!alternatives.length && (
            <T variant="body" style={{ textAlign: 'center', paddingVertical: spacing.xl }}>
              {t('results.noAlternatives')}
            </T>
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
  }),
);
