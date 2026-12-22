/**
 * Fortschritt beim Erstellen der Outfits (Davin 22.12., Phase 5): Prozent und Text kommen aus den echten Schritten
 * (state/progress.ts). Bewegt wird nur per transform, das läuft flüssig auch neben Spiel und Foto-Prüfung.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { scheduleOnRN } from 'react-native-worklets';

import { useProgress } from '@/state/progress';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

/** pill = statt des Knopfs auf der Startseite · line = schmal über den Looks, während Look 2 und 3 noch entstehen */
export function ProgressBar({ variant }: { variant: 'pill' | 'line' }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const calm = useReducedMotion();
  const { active, step, percent, limit, creepMs } = useProgress();
  const bar = useSharedValue(percent);
  const [shown, setShown] = useState(Math.floor(percent));

  useEffect(() => {
    if (percent === 0) bar.set(0);
    const real = withTiming(percent, { duration: 450, easing: Easing.out(Easing.cubic) });
    bar.set(
      calm || limit <= percent
        ? real
        : withSequence(real, withTiming(limit, { duration: creepMs, easing: Easing.out(Easing.quad) })),
    );
  }, [bar, calm, creepMs, limit, percent]);
  useAnimatedReaction(
    () => Math.floor(bar.get()),
    (value, before) => {
      if (value !== before) scheduleOnRN(setShown, value);
    },
  );
  const fill = useAnimatedStyle(() => ({ transform: [{ translateX: `${bar.get() - 100}%` }] }));

  const pill = variant === 'pill';
  const text = active ? t(`progress.${step}`) : t('progress.working');
  const a11y = active ? ({ role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': shown } as const) : {};
  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      // in den Ergebnissen verschwindet der ganze Bereich mit, dann findet die Ausblendung ihren Platz nicht mehr
      exiting={pill ? FadeOut.duration(250) : undefined}
      accessible
      accessibilityLabel={text}
      {...a11y}
      style={pill ? styles.pill : styles.line}
    >
      {pill && active && <Animated.View style={[styles.pillFill, fill]} />}
      <View style={styles.row}>
        <Ionicons
          name={step === 'done' ? 'checkmark-circle' : 'sparkles'}
          size={pill ? 18 : 15}
          color={pill ? colors.white : colors.accent}
        />
        <Animated.Text
          key={text}
          entering={FadeInDown.duration(250)}
          numberOfLines={1}
          style={[styles.text, pill ? styles.onPill : styles.onLine]}
        >
          {text}
        </Animated.Text>
        {active && <Animated.Text style={[styles.percent, pill ? styles.onPill : styles.onLine]}>{shown} %</Animated.Text>}
      </View>
      {!pill && (
        <View style={styles.track}>
          <Animated.View style={[styles.trackFill, fill]} />
        </View>
      )}
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    pill: {
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH - spacing.lg * 2,
      minHeight: 52,
      borderRadius: radius.pill,
      backgroundColor: colors.night,
      justifyContent: 'center',
      paddingHorizontal: spacing.xl,
      overflow: 'hidden',
    },
    pillFill: { ...StyleSheet.absoluteFill, backgroundColor: colors.accent, opacity: 0.45 },
    line: { gap: spacing.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    text: { flex: 1, fontSize: 15, fontWeight: '600' },
    percent: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
    onPill: { color: colors.white },
    onLine: { color: colors.inkSoft, fontSize: 14 },
    track: { height: 3, borderRadius: radius.pill, backgroundColor: colors.line, overflow: 'hidden' },
    trackFill: { ...StyleSheet.absoluteFill, borderRadius: radius.pill, backgroundColor: colors.accent },
  }),
);
