/**
 * Großes Bild oben auf der Startseite (Davin 22.12.: „mach die App interessanter“): echte Looks wechseln langsam
 * und laufen unten in die Seite aus. Antippen des kleinen Knopfs schickt den gezeigten Look an die KI.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import type { Inspiration } from '@/data/inspiration';
import type { Locale } from '@/services/types';
import { makeStyles, spacing, useColors } from '@/theme';

import { T, tap } from './ui';

/** so lange bleibt ein Look stehen */
const STAY = 5200;

export function HeroLooks({
  looks,
  height,
  running,
  onSend,
}: {
  looks: Inspiration[];
  height: number;
  /** false = Seite nicht zu sehen, dann steht das Bild */
  running: boolean;
  onSend(look: Inspiration): void;
}) {
  const styles = useStyles();
  const colors = useColors();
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

  // ganz langsam heran und wieder zurück
  const zoom = useSharedValue(0);
  useEffect(() => {
    zoom.set(
      move ? withRepeat(withTiming(1, { duration: STAY * 2, easing: Easing.inOut(Easing.sin) }), -1, true) : withTiming(0),
    );
  }, [move, zoom]);
  const slow = useAnimatedStyle(() => ({ transform: [{ scale: 1 + zoom.get() * 0.06 }] }));

  return (
    <View style={[styles.frame, { height, backgroundColor: look.background }]}>
      <Animated.View style={[StyleSheet.absoluteFill, slow]}>
        <Image
          source={{ uri: look.photo }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={{ top: look.focus ?? '10%', left: '50%' }}
          transition={900}
          accessible={false}
        />
      </Animated.View>
      <LinearGradient
        pointerEvents="none"
        colors={[`${colors.background}00`, `${colors.background}D9`, colors.background]}
        locations={[0, 0.62, 1]}
        style={styles.fade}
      />
      <Pressable
        onPress={() => {
          tap();
          onSend(look);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${look.title[locale]} – ${t('home.sendToAi')}`}
        hitSlop={10}
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
      >
        <T style={styles.buttonText}>{t('home.sendToAi')}</T>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    frame: { overflow: 'hidden' },
    fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 150 },
    button: {
      position: 'absolute',
      top: spacing.md,
      right: spacing.md,
      backgroundColor: colors.background,
      paddingHorizontal: 14,
      height: 34,
      justifyContent: 'center',
      borderRadius: 17,
    },
    buttonText: { fontSize: 15, lineHeight: 20, color: colors.ink },
  }),
);
