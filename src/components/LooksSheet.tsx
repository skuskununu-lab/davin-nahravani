/** Fenster mit allen Outfits, die der eigene Schrank hergibt (allein oder mit einem neuen Teil), klein ausgelegt */
import React from 'react';
import { FlatList, Modal, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { withAccessory } from '@/services/closetLooks';
import type { Locale, Product } from '@/services/types';
import { makeStyles, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { MiniLook } from './MiniLook';
import { Button, T } from './ui';

interface Props {
  title: string;
  subtitle: string;
  looks: Product[][];
  closet: Product[];
  /** dieses neue Teil ist in jedem Outfit, sein Name steht nicht darunter */
  without?: string;
  onClose(): void;
}

export function LooksSheet({ title, subtitle, looks, closet, without, onClose }: Props) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((Math.min(width, MAX_CONTENT_WIDTH) - spacing.lg * 2 - spacing.md) / 2);
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="title">{title}</T>
            <T variant="small">{subtitle}</T>
          </View>
          <Button title={t('common.close')} variant="secondary" small onPress={onClose} />
        </View>
        <FlatList
          data={looks}
          keyExtractor={(look) => look.map((p) => p.id).join()}
          numColumns={2}
          initialNumToRender={4}
          windowSize={3}
          columnWrapperStyle={{ gap: spacing.md }}
          contentContainerStyle={styles.list}
          renderItem={({ item: look }) => {
            const items = withAccessory(look, closet);
            return (
              <View style={{ width: cardWidth, gap: spacing.xs }}>
                <MiniLook items={items} width={cardWidth} height={Math.round(cardWidth * 1.35)} />
                <T variant="small">
                  {items
                    .filter((p) => p.id !== without)
                    .map((p) => p.name[locale])
                    .join(' · ')}
                </T>
              </View>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    sheet: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
    list: {
      padding: spacing.lg,
      paddingTop: 0,
      gap: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
  }),
);
