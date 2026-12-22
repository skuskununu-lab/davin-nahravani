import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { makeStyles, MAX_CONTENT_WIDTH, spacing, useColors } from '@/theme';

import { T } from './ui';

/** Kopf einer Unterseite: Pfeil zurück, darunter der große Titel – oder neben dem Pfeil eine Auswahl (children) */
export function ScreenHeader({ title, children }: { title?: string; children?: React.ReactNode }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          hitSlop={12}
          style={({ pressed }) => [styles.back, pressed && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>
        {children}
      </View>
      {!!title && (
        <T variant="display" accessibilityRole="header">
          {title}
        </T>
      )}
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    header: {
      paddingHorizontal: spacing.page,
      paddingBottom: spacing.sm,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
    back: { width: 36, marginLeft: -7, height: 40, justifyContent: 'center' },
  }),
);
