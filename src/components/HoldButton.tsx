/**
 * Knopf zum Halten (Davin 22.12., Phase 6): eine Sekunde gedrückt halten, der Knopf füllt sich dabei.
 * Loslassen bricht ab. So startet nichts aus Versehen, und jede Runde zählt nur einmal bewusst.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { makeStyles, radius, spacing } from '@/theme';

import { holdDone, tap } from './ui';

export const HOLD_MS = 1000;

interface Props {
  title: string;
  hint: string;
  onHold: () => void;
  /** fehlt noch etwas, füllt sich der Knopf gar nicht erst */
  canStart?: () => boolean;
}

export function HoldButton({ title, hint, onHold, canStart = () => true }: Props) {
  const styles = useStyles();
  const fill = useSharedValue(0);
  const [holding, setHolding] = useState(false);

  const done = () => {
    holdDone();
    setHolding(false);
    fill.set(withTiming(0, { duration: 300 }));
    onHold();
  };
  const start = () => {
    tap();
    if (!canStart()) return;
    setHolding(true);
    fill.set(
      // „Bewegung reduzieren“ würde die Füllung überspringen, dann löste schon eine Berührung aus
      withTiming(1, { duration: HOLD_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (finished) => {
        if (finished) scheduleOnRN(done);
      }),
    );
  };
  const cancel = () => {
    setHolding(false);
    fill.set(withTiming(0, { duration: 220 }));
  };

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: `${(fill.get() - 1) * 100}%` }] }));
  const press = useAnimatedStyle(() => ({ transform: [{ scale: 1 - Math.min(fill.get() * 4, 1) * 0.02 }] }));

  return (
    <Animated.View style={press}>
      <Pressable
        onPressIn={start}
        onPressOut={cancel}
        accessibilityRole="button"
        accessibilityLabel={title}
        // Vorlese-Funktion: dort geht Halten nicht, ein Doppeltipp genügt
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => canStart() && onHold()}
        style={styles.button}
      >
        <Animated.View style={[styles.fill, fillStyle]} />
        <Text style={styles.text}>{holding ? hint : title}</Text>
      </Pressable>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    button: {
      minHeight: 54,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      backgroundColor: colors.accentFill,
    },
    fill: { ...StyleSheet.absoluteFill, backgroundColor: colors.gold, opacity: 0.4 },
    text: { fontSize: 16, fontWeight: '600', color: colors.onAccent, userSelect: 'none' },
  }),
);
