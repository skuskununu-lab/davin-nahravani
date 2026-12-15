/**
 * Regler zum Wischen mit festen Schritten (z. B. fürs Budget).
 * Über dem Knopf steht klein der aktuelle Wert. Ganz rechts = "kein Limit".
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { makeStyles, radius } from '@/theme';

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

export function StepSlider({ stops, value, onChange, format, accessibilityLabel, onSlidingChange }: Props) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const index = nearestStop(stops, value);
  const indexRef = useRef(index);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);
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
  const label = format(stops[index]);
  const bubbleWidth = 92;
  const bubbleLeft = Math.max(0, Math.min(width - bubbleWidth, thumbX - bubbleWidth / 2));

  return (
    <View
      style={styles.wrap}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: label }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => setIndex(indexRef.current + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      {...touch}
    >
      <View pointerEvents="none" style={[styles.bubble, { left: bubbleLeft, width: bubbleWidth }]}>
        <T style={styles.bubbleText} numberOfLines={1}>
          {label}
        </T>
      </View>
      <View pointerEvents="none" style={styles.trackArea}>
        <View style={styles.track} />
        <View style={[styles.fill, { width: Math.max(0, thumbX - (THUMB / 2 - 3)) }]} />
        {width > 0 &&
          stops.map((_, i) => <View key={i} style={[styles.tick, { left: xFor(i) - 2 }, i <= index ? styles.tickOn : null]} />)}
        {width > 0 && <View style={[styles.thumb, { left: thumbX - THUMB / 2 }]} />}
      </View>
      <View pointerEvents="none" style={styles.ends}>
        <T style={styles.endText}>{format(stops[0])}</T>
        <T style={styles.endText}>{format(stops[last])}</T>
      </View>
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
    ends: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 4,
    },
    endText: { fontSize: 11, color: colors.muted },
  }),
);
