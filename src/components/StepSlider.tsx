/**
 * Regler zum Wischen mit festen Schritten (z. B. fürs Budget).
 * Über dem Knopf steht klein der aktuelle Wert. Ganz rechts = "kein Limit".
 * Mit `fineStep` gibt es links/rechts −/+ zum genauen Einstellen (gedrückt halten = schneller).
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { makeStyles, radius, useColors } from '@/theme';

import { T, tap } from './ui';

interface Props {
  /** Werte von links nach rechts; `null` = kein Limit */
  stops: (number | null)[];
  value: number | null;
  onChange(value: number | null): void;
  format(value: number | null): string;
  accessibilityLabel: string;
  /** Während des Schiebens: Seite darf nicht scrollen (Eltern setzen scrollEnabled). */
  onSlidingChange?(sliding: boolean): void;
  /** Schrittweite für die −/+ Knöpfe (z. B. 1 € oder 1 Jahr), auf Wunsch je nach Wert */
  fineStep?: number | ((value: number | null, dir: 1 | -1) => number);
  /** noch nichts gewählt: dieser Text steht statt eines Wertes da, der Regler wartet blass bei `start` */
  unset?: { label: string; start: number };
}

/** Nächster Wert für −/+; `null` steht am Anfang ("egal") oder am Ende ("kein Limit"). */
export function stepValue(stops: (number | null)[], value: number | null, delta: number): number | null {
  const nums = stops.filter((s): s is number => s !== null);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const nullAtStart = stops[0] === null;
  const nullAtEnd = stops[stops.length - 1] === null;
  if (value === null) {
    if (delta > 0) return nullAtStart ? min : null;
    return nullAtEnd ? max : null;
  }
  const next = value + delta;
  if (next > max) return nullAtEnd ? null : max;
  if (next < min) return nullAtStart ? null : min;
  return next;
}

const THUMB = 28;

export function nearestStop(stops: (number | null)[], value: number | null): number {
  if (value === null) {
    const i = stops.indexOf(null);
    return i >= 0 ? i : stops.length - 1;
  }
  let best = 0;
  let bestDist = Infinity;
  stops.forEach((s, i) => {
    if (s === null) return;
    const d = Math.abs(s - value);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

export function StepSlider({ stops, value, onChange, format, accessibilityLabel, onSlidingChange, fineStep, unset }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const valueRef = useRef(value);
  const startAt = useRef(unset?.start);
  useEffect(() => {
    valueRef.current = value;
    startAt.current = unset?.start;
  }, [value, unset?.start]);
  const repeat = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRepeat = () => {
    if (repeat.current) clearTimeout(repeat.current);
    repeat.current = null;
  };
  useEffect(() => stopRepeat, []);
  // Gedrückt halten: erst langsam, dann immer schneller (bei großen Bereichen in 10er-Schritten)
  const startRepeat = (dir: 1 | -1) => {
    if (!fineStep) return;
    let count = 0;
    const stepOnce = () => {
      const big = count > 20 && stops.length > 100;
      const step = typeof fineStep === 'function' ? fineStep(valueRef.current, dir) : fineStep;
      const next = startAt.current ?? stepValue(stops, valueRef.current, dir * step * (big ? 10 : 1));
      if (next !== valueRef.current) {
        valueRef.current = next;
        startAt.current = undefined;
        if (count === 0) tap();
        onChange(next);
      }
      count += 1;
      repeat.current = setTimeout(stepOnce, count === 1 ? 380 : 70);
    };
    stepOnce();
  };
  const [width, setWidth] = useState(0);
  const index = nearestStop(stops, unset ? unset.start : value);
  // noch nichts gewählt: jede Berührung zählt, auch die auf dem wartenden Knopf
  const chosen = unset ? -1 : index;
  const indexRef = useRef(chosen);
  useEffect(() => {
    indexRef.current = chosen;
  }, [chosen]);
  const startX = useRef(0);
  const startPageX = useRef(0);

  const usable = Math.max(1, width - THUMB);
  const last = stops.length - 1;
  const xFor = (i: number) => THUMB / 2 + (usable * i) / last;

  const setIndex = (i: number) => {
    const next = Math.max(0, Math.min(last, i));
    if (next !== indexRef.current) {
      indexRef.current = next;
      tap();
      onChange(stops[next]);
    }
  };
  const indexAt = (x: number) => Math.round(((x - THUMB / 2) / usable) * last);

  const touch = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      onSlidingChange?.(true);
      startX.current = e.nativeEvent.locationX;
      startPageX.current = e.nativeEvent.pageX;
      setIndex(indexAt(startX.current));
    },
    onResponderMove: (e: GestureResponderEvent) => {
      setIndex(indexAt(startX.current + e.nativeEvent.pageX - startPageX.current));
    },
    onResponderRelease: () => onSlidingChange?.(false),
    onResponderTerminate: () => onSlidingChange?.(false),
  };

  const thumbX = xFor(index);
  const label = unset ? unset.label : format(value);
  const showTicks = stops.length <= 24;
  const bubbleWidth = 110;
  const bubbleLeft = Math.max(0, Math.min(width - bubbleWidth, thumbX - bubbleWidth / 2));

  const slider = (
    <View
      style={[styles.wrap, fineStep ? { flex: 1 } : null]}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: label }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        setIndex(unset ? index : indexRef.current + (e.nativeEvent.actionName === 'increment' ? 1 : -1))
      }
      {...touch}
    >
      <View pointerEvents="none" style={[styles.bubble, { left: bubbleLeft, width: bubbleWidth }]}>
        <T style={styles.bubbleText} numberOfLines={1}>
          {label}
        </T>
      </View>
      <View pointerEvents="none" style={styles.trackArea}>
        <View style={styles.track} />
        {!unset && <View style={[styles.fill, { width: Math.max(0, thumbX - (THUMB / 2 - 3)) }]} />}
        {width > 0 &&
          showTicks &&
          stops.map((_, i) => <View key={i} style={[styles.tick, { left: xFor(i) - 2 }, i <= index ? styles.tickOn : null]} />)}
        {width > 0 && <View style={[styles.thumb, unset && styles.thumbUnset, { left: thumbX - THUMB / 2 }]} />}
      </View>
      <View pointerEvents="none" style={styles.ends}>
        <T style={styles.endText}>{format(stops[0])}</T>
        <T style={styles.endText}>{format(stops[last])}</T>
      </View>
    </View>
  );
  if (!fineStep) return slider;

  const fineButton = (dir: 1 | -1) => (
    <Pressable
      onPressIn={() => startRepeat(dir)}
      onPressOut={stopRepeat}
      accessibilityRole="button"
      accessibilityLabel={`${accessibilityLabel} ${dir > 0 ? '+' : '−'}`}
      hitSlop={8}
      style={({ pressed }) => [styles.fine, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={dir > 0 ? 'add' : 'remove'} size={18} color={colors.ink} />
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {fineButton(-1)}
      {slider}
      {fineButton(1)}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    wrap: { paddingTop: 26, paddingBottom: 2, userSelect: 'none' } as object,
    bubble: { position: 'absolute', top: 0, alignItems: 'center' },
    bubbleText: { fontSize: 12, fontWeight: '700', color: colors.accent },
    trackArea: { height: THUMB, justifyContent: 'center' },
    track: {
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceMuted,
      marginHorizontal: THUMB / 2 - 3,
    },
    fill: {
      position: 'absolute',
      left: THUMB / 2 - 3,
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.accent,
    },
    tick: {
      position: 'absolute',
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.line,
    },
    tickOn: { backgroundColor: 'rgba(255,255,255,0.7)' },
    thumb: {
      position: 'absolute',
      width: THUMB,
      height: THUMB,
      borderRadius: THUMB / 2,
      backgroundColor: colors.white,
      borderWidth: 3,
      borderColor: colors.accent,
      shadowColor: '#000',
      shadowOpacity: 0.15,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 3,
    },
    thumbUnset: { borderColor: colors.line },
    ends: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 4,
    },
    endText: { fontSize: 11, color: colors.muted },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    fine: {
      width: 34,
      height: 34,
      borderRadius: 17,
      marginTop: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
    },
  }),
);
