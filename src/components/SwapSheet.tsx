/** Fenster zum Tauschen eines einzelnen Teils. */
import React from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Product } from '@/services/types';
import { makeStyles, spacing } from '@/theme';

import { ProductRow } from './ProductRow';
import { Button, T } from './ui';

interface Props {
  visible: boolean;
  current: Product | null;
  alternatives: Product[];
  onPick(product: Product): void;
  onClose(): void;
}

export function SwapSheet({ visible, current, alternatives, onPick, onClose }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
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
        <ScrollView contentContainerStyle={styles.list}>
          {current && (
            <View style={{ opacity: 0.6 }}>
              <ProductRow product={current} selected />
            </View>
          )}
          {alternatives.map((p) => (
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
  }),
);
