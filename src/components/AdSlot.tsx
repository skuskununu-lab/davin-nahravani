/**
 * Platz für eine bezahlte Marken-Platzierung (immer klar als "Anzeige" markiert).
 * Im Prototyp mit Beispiel-Inhalt; später kommen hier echte Kampagnen rein.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { makeStyles, radius, spacing, useColors } from '@/theme';

import { T, tap } from './ui';

interface Props {
  brand: string;
  title: string;
  subtitle: string;
  cta: string;
  photo: string;
  onPress?: () => void;
  height?: number;
}

export function AdSlot({ brand, title, subtitle, cta, photo, onPress, height = 170 }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${t('common.ad')}: ${brand} – ${title}`}
      style={({ pressed }) => [styles.card, { height }, pressed && { opacity: 0.92 }]}
    >
      <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
      <LinearGradient
        colors={['rgba(20,19,24,0.85)', 'rgba(20,19,24,0.35)', 'rgba(20,19,24,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.content}>
        <View style={styles.adRow}>
          <View style={styles.adPill}>
            <T style={styles.adText}>{t('common.ad')}</T>
          </View>
          <T style={styles.brand}>{brand}</T>
        </View>
        <T style={styles.title} numberOfLines={2}>
          {title}
        </T>
        <T style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </T>
        <View style={styles.cta}>
          <T style={styles.ctaText}>{cta}</T>
          <Ionicons name="arrow-forward" size={13} color={colors.ink} />
        </View>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    card: {
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.night,
    },
    content: {
      flex: 1,
      justifyContent: 'center',
      padding: spacing.lg,
      gap: 4,
      maxWidth: '68%',
    },
    adRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    adPill: {
      backgroundColor: colors.gold,
      borderRadius: radius.pill,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    adText: {
      color: colors.white,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.5,
    },
    brand: {
      color: 'rgba(255,255,255,0.85)',
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.6,
    },
    title: {
      fontFamily: 'PlayfairDisplay_700Bold',
      color: colors.white,
      fontSize: 21,
      lineHeight: 26,
    },
    subtitle: { color: 'rgba(255,255,255,0.85)', fontSize: 13, lineHeight: 18 },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      alignSelf: 'flex-start',
      backgroundColor: colors.white,
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      paddingVertical: 6,
      marginTop: spacing.sm,
    },
    ctaText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  }),
);
