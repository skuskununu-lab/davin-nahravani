/** Karte im Ideen-Feed: großes Foto, darauf der Titel und „Look nachbauen“. */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Inspiration } from '@/data/inspiration';
import type { Locale } from '@/services/types';
import { fonts, makeStyles, radius, spacing } from '@/theme';

import { T, tap } from './ui';

export function InspirationCard({ item, onSend }: { item: Inspiration; onSend(): void }) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  return (
    <Pressable
      onPress={() => {
        tap();
        onSend();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${item.title[locale]} – ${t('home.sendToAi')}`}
      style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <View style={[StyleSheet.absoluteFill, { backgroundColor: item.background }]} />
      <Image source={{ uri: item.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.6)']} locations={[0.6, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.body}>
        <T style={styles.title} numberOfLines={2}>
          {item.title[locale]}
        </T>
        <T style={styles.sendText}>{t('home.sendToAi')}</T>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    card: {
      width: 216,
      height: 296,
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.surfaceMuted,
      justifyContent: 'flex-end',
    },
    body: { padding: spacing.lg, gap: 2 },
    title: {
      fontFamily: fonts.serif,
      fontSize: 21,
      lineHeight: 25,
      color: colors.white,
    },
    sendText: { fontSize: 14, color: 'rgba(255,255,255,0.88)' },
  }),
);
