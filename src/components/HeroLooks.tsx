/**
 * Bild in der Hero-Karte der Startseite (Davin 22.12.: „mach die App interessanter“): echte Looks wechseln langsam
 * im Rundbogen. Antippen schickt den gezeigten Look an die KI („Look nachbauen“).
 */
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'react-native-reanimated';

import type { Inspiration } from '@/data/inspiration';
import type { Locale } from '@/services/types';

import { T, tap } from './ui';

/** so lange bleibt ein Look stehen */
const STAY = 5200;
const WIDTH = 136;

export function HeroLooks({
  looks,
  running,
  onSend,
}: {
  looks: Inspiration[];
  /** false = Seite nicht zu sehen, dann steht das Bild */
  running: boolean;
  onSend(look: Inspiration): void;
}) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const still = useReducedMotion();
  const [step, setStep] = useState(0);
  const look = looks[step % looks.length];
  const next = looks[(step + 1) % looks.length];
  const move = running && !still;

  useEffect(() => {
    if (!move) return;
    // das nächste Foto schon laden, damit der Wechsel nicht kurz leer ist
    Image.prefetch(next.photo);
    const id = setTimeout(() => setStep((s) => s + 1), STAY);
    return () => clearTimeout(id);
  }, [move, next.photo, step]);

  return (
    <Pressable
      onPress={() => {
        tap();
        onSend(look);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${look.title[locale]} – ${t('home.sendToAi')}`}
      style={({ pressed }) => [styles.box, pressed && { opacity: 0.8 }]}
    >
      <View style={[styles.arch, { backgroundColor: look.background }]}>
        <Image
          source={{ uri: look.photo }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="top"
          transition={900}
          accessible={false}
        />
      </View>
      <T style={styles.text}>{t('home.sendToAi')}</T>
    </Pressable>
  );
}

// die Karte ist hell und dunkel gleich (Creme), darum feste Farben
const styles = StyleSheet.create({
  box: { width: WIDTH, alignItems: 'center', gap: 8 },
  arch: {
    width: WIDTH,
    height: 184,
    borderTopLeftRadius: WIDTH / 2,
    borderTopRightRadius: WIDTH / 2,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    overflow: 'hidden',
  },
  text: { fontSize: 13, lineHeight: 17, fontWeight: '600', color: '#2B241E' },
});
