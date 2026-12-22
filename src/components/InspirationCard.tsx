/** Karte im Ideen-Feed: Stimmungsfoto, darunter der Titel und "An KI senden". */
import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Inspiration } from '@/data/inspiration';
import type { Locale } from '@/services/types';
import { useColors } from '@/theme';

import { T, tap } from './ui';

export function InspirationCard({ item, onSend }: { item: Inspiration; onSend(): void }) {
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
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
    >
      <Image
        source={{ uri: item.photo }}
        style={[styles.photo, { backgroundColor: item.background }]}
        contentFit="cover"
        transition={250}
      />
      <T style={{ color: colors.ink }} numberOfLines={1}>
        {item.title[locale]}
      </T>
      <T variant="label">{t('home.sendToAi')}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: 160 },
  photo: { width: 160, height: 208, marginBottom: 10 },
});
