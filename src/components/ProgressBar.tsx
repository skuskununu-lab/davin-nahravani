/**
 * Fortschritt beim Erstellen der Outfits (Davin 22.12., Phase 5): Prozent und Text kommen aus den echten Schritten
 * (state/progress.ts). Bewegt wird nur per transform, das läuft flüssig auch neben Spiel und Foto-Prüfung.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { fonts, makeStyles, spacing } from '@/theme';

/** big = statt des Knopfs auf der Startseite · line = schmal über den Looks, während Look 2 und 3 noch entstehen */
export function ProgressBar({ variant }: { variant: 'big' | 'line' }) {
  const styles = useStyles();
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

  const big = variant === 'big';
  const text = active ? t(`progress.${step}`) : t('progress.working');
  const a11y = active
    ? ({ role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': shown } as const)
    : {};
  const words = (
    <Animated.Text key={text} entering={FadeInDown.duration(250)} numberOfLines={1} style={styles.text}>
      {text}
    </Animated.Text>
  );
  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      // in den Ergebnissen verschwindet der ganze Bereich mit, dann findet die Ausblendung ihren Platz nicht mehr
      exiting={big ? FadeOut.duration(250) : undefined}
      accessible
      accessibilityLabel={text}
      {...a11y}
      style={styles.wrap}
    >
      {active && big && (
        <View style={styles.row}>
          <Text style={styles.number}>{shown}</Text>
          <Text style={styles.sign}>%</Text>
        </View>
      )}
      {!big && (
        <View style={styles.row}>
          {words}
          {active && <Text style={styles.percent}>{shown} %</Text>}
        </View>
      )}
      <View style={styles.track}>
        <Animated.View style={[styles.trackFill, fill]} />
      </View>
      {big && words}
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    wrap: { width: '100%', gap: spacing.sm },
    row: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
    number: {
      fontFamily: fonts.light,
      fontSize: 72,
      lineHeight: 78,
      letterSpacing: -2,
      color: colors.ink,
      fontVariant: ['tabular-nums'],
    },
    sign: { fontFamily: fonts.light, fontSize: 24, color: colors.ink },
    text: { flexGrow: 1, flexShrink: 1, fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: colors.ink },
    percent: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: colors.muted, fontVariant: ['tabular-nums'] },
    track: { height: 2, backgroundColor: colors.line, overflow: 'hidden' },
    trackFill: { ...StyleSheet.absoluteFill, backgroundColor: colors.ink },
  }),
);
