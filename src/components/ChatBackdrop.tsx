/**
 * Ruhiger 3D-Hintergrund für den KI-Berater (Davin 21.12.): ein paar weiche, cremefarbene Kugeln mit Glanzlicht,
 * die ganz langsam schweben. Lenkt nicht ab (blass, hinter allem, nicht antippbar).
 *
 * Sparsam: die Kugeln werden einmal gezeichnet, bewegt wird nur ihre Lage (läuft auf dem Grafik-Thread).
 * Steht still, wenn der Chat nicht zu sehen ist oder „Bewegung reduzieren“ eingeschaltet ist.
 */
import { useIsFocused } from 'expo-router';
import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { useTheme } from '@/theme';

interface Orb {
  id: string;
  /** Größe und Lage im Verhältnis zur Bildschirmbreite/-höhe */
  size: number;
  x: number;
  y: number;
  /** wie weit (pt) und wie langsam (ms) sie schwebt */
  drift: number;
  ms: number;
  tone: 'cream' | 'caramel' | 'gold';
}

const ORBS: Orb[] = [
  { id: 'a', size: 0.95, x: 0.52, y: -0.1, drift: 22, ms: 19_000, tone: 'cream' },
  { id: 'b', size: 0.62, x: -0.24, y: 0.3, drift: 18, ms: 23_000, tone: 'caramel' },
  { id: 'c', size: 0.3, x: 0.7, y: 0.44, drift: 14, ms: 17_000, tone: 'gold' },
  { id: 'd', size: 0.8, x: 0.3, y: 0.74, drift: 20, ms: 27_000, tone: 'cream' },
];

/** Farben je Ton: Glanzlicht → Kugel → Schattenseite → Rand (läuft weich aus) */
function stops(tone: Orb['tone'], dark: boolean): [string, string, string, string] {
  if (dark) {
    if (tone === 'gold') return ['#7A6644', '#43382A', '#2A231A', '#111013'];
    if (tone === 'caramel') return ['#665440', '#362E24', '#231E18', '#111013'];
    return ['#57504A', '#2C2925', '#1D1B19', '#111013'];
  }
  if (tone === 'gold') return ['#FFFDF8', '#E9D7B6', '#D2B98F', '#F6F3EE'];
  if (tone === 'caramel') return ['#FFFFFF', '#ECDDC6', '#D6C0A0', '#F6F3EE'];
  return ['#FFFFFF', '#F1E7D7', '#DDCBB0', '#F6F3EE'];
}

function Ball({ orb, size, dark }: { orb: Orb; size: number; dark: boolean }) {
  const [light, body, shade, edge] = stops(orb.tone, dark);
  const gid = `orb-${orb.id}`;
  return (
    <Svg width={size} height={size}>
      <Defs>
        {/* Licht von oben links → wirkt wie eine echte Kugel */}
        <RadialGradient id={gid} cx="38%" cy="32%" rx="62%" ry="62%" fx="34%" fy="26%">
          <Stop offset="0" stopColor={light} stopOpacity={0.95} />
          <Stop offset="0.5" stopColor={body} stopOpacity={0.9} />
          <Stop offset="0.82" stopColor={shade} stopOpacity={0.55} />
          <Stop offset="1" stopColor={edge} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${gid})`} />
    </Svg>
  );
}

function Floating({ orb, t, width, height, dark }: { orb: Orb; t: SharedValue<number>; width: number; height: number; dark: boolean }) {
  const size = Math.round(width * orb.size);
  // jede Kugel bewegt sich etwas anders (Phase), dadurch wirkt es räumlich
  const phase = orb.id.charCodeAt(0) % 4;
  const style = useAnimatedStyle(() => {
    const a = (t.value + phase / 4) * Math.PI * 2;
    return {
      // nur ganze Vielfache von a: nach einer Runde ist alles wieder genau am Anfang (kein Ruckeln)
      transform: [
        { translateX: Math.sin(a) * orb.drift },
        { translateY: Math.sin(2 * a + 1) * orb.drift * 0.6 },
        { scale: 1 + Math.sin(a + 2) * 0.03 },
      ],
    };
  });
  return (
    <Animated.View style={[styles.orb, { width: size, height: size, left: orb.x * width, top: orb.y * height }, style]}>
      <Ball orb={orb} size={size} dark={dark} />
    </Animated.View>
  );
}

export function ChatBackdrop() {
  const { width, height } = useWindowDimensions();
  const { scheme } = useTheme();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const clocks = [useSharedValue(0), useSharedValue(0), useSharedValue(0), useSharedValue(0)];

  useEffect(() => {
    const run = focused && !reduceMotion;
    clocks.forEach((c, i) => {
      if (run) {
        // weiter, wo sie stand – kein Sprung
        c.value = withRepeat(withTiming(c.value + 1, { duration: ORBS[i].ms, easing: Easing.linear }), -1, false);
      } else {
        cancelAnimation(c);
      }
    });
    return () => clocks.forEach((c) => cancelAnimation(c));
    // clocks sind stabile Shared Values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, reduceMotion]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {ORBS.map((orb, i) => (
        <Floating key={orb.id} orb={orb} t={clocks[i]} width={width} height={height} dark={scheme === 'dark'} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  orb: { position: 'absolute' },
});
