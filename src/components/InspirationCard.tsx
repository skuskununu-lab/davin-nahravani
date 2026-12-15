/** Karte im Ideen-Feed: großes Stimmungsfoto, Titel darauf, "An KI senden". */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Inspiration } from '@/data/inspiration';
import type { Locale } from '@/services/types';
import { makeStyles, radius, shadow, spacing, useColors } from '@/theme';

import { Badge, T, tap } from './ui';

export function InspirationCard({ item, onSend }: { item: Inspiration; onSend(): void }) {
  const styles = useStyles();
  const colors = useColors();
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
      style={({ pressed }) => [styles.card, shadow, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <View style={[StyleSheet.absoluteFill, { backgroundColor: item.background }]} />
      <Image source={{ uri: item.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
      <LinearGradient
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.78)']}
        locations={[0.35, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />
      {item.sponsored && (
        <View style={styles.sponsored}>
          <Badge label={`${t('common.ad')} · ${item.sponsored.brand}`} tone="gold" />
        </View>
      )}
      <View style={styles.body}>
        <T style={styles.title} numberOfLines={2}>
          {item.title[locale]}
        </T>
        <T style={styles.subtitle} numberOfLines={1}>
          {item.subtitle[locale]}
        </T>
        <View style={styles.send}>
          <Ionicons name="sparkles" size={13} color={colors.ink} />
          <T style={styles.sendText}>{t('home.sendToAi')}</T>
        </View>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    card: {
      width: 200,
      height: 290,
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.surfaceMuted,
      justifyContent: 'flex-end',
    },
    sponsored: { position: 'absolute', top: 10, left: 10 },
    body: { padding: spacing.md, gap: 3 },
    title: {
      fontFamily: 'PlayfairDisplay_700Bold',
      fontSize: 21,
      lineHeight: 25,
      color: colors.white,
    },
    subtitle: { fontSize: 13, color: 'rgba(255,255,255,0.85)' },
    send: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: spacing.sm,
      alignSelf: 'flex-start',
      backgroundColor: colors.white,
      borderRadius: radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    sendText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  }),
);
