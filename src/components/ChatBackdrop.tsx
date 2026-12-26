/**
 * 3D-Hintergrund für den Berater (Davin 22.12.: „3D-Animation im Hintergrund“, abends: „ein anderes Design, was clean aussieht“):
 * ein schwebendes Schneider-Maßband als endlose Schleife (advisorTape.ts).
 *
 * Auf dem Startbild (`fresh`) schwebt es groß über dem Text, im Gespräch tritt es zurück und wird leise.
 * Während die KI antwortet (`active`), läuft es schneller. Beim Kippen des Handys (nur iPhone/Android) und beim
 * Scrollen dreht es sich ein Stück mit.
 *
 * Sparsam: eine einzige Uhr, 30 Bilder pro Sekunde. Steht still, wenn der Chat nicht zu sehen ist oder
 * „Bewegung reduzieren“ eingeschaltet ist. Liegt hinter allem und ist nicht antippbar.
 */
import { useIsFocused } from 'expo-router';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  SensorType,
  useAnimatedReaction,
  useAnimatedSensor,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { TapeCanvas } from './TapeCanvas';

type Point = { x: number; y: number };
const FRAME = 1 / 31;

/** Handy kippen (nur iPhone/Android) */
function TiltSensor({ tilt }: { tilt: SharedValue<Point> }) {
  const gravity = useAnimatedSensor(SensorType.GRAVITY, { interval: 'auto' });
  const base = useSharedValue<Point | null>(null);
  useAnimatedReaction(
    () => gravity.sensor.get(),
    (g) => {
      // gemessen wird gegen die Haltung der letzten Sekunden: hält man das Handy ruhig, gleitet alles zurück zur Mitte
      const b = base.get() ?? { x: g.x, y: g.y };
      const nb = { x: b.x + (g.x - b.x) * 0.02, y: b.y + (g.y - b.y) * 0.02 };
      base.set(nb);
      const tx = Math.max(-1, Math.min(1, (g.x - nb.x) / 3));
      const ty = Math.max(-1, Math.min(1, (g.y - nb.y) / 3));
      const now = tilt.get();
      tilt.set({ x: now.x + (tx - now.x) * 0.15, y: now.y + (ty - now.y) * 0.15 });
    },
  );
  return null;
}

export function ChatBackdrop({ active, fresh, scroll }: { active: boolean; fresh: boolean; scroll: SharedValue<number> }) {
  const { width, height } = useWindowDimensions();
  const dark = useTheme().scheme === 'dark';
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const run = focused && !reduceMotion;

  const t = useSharedValue(4);
  const waited = useSharedValue(0);
  const energy = useSharedValue(0);
  const front = useSharedValue(fresh ? 1 : 0);
  const tilt = useSharedValue<Point>({ x: 0, y: 0 });
  const cam = useSharedValue<Point>({ x: 0, y: 0 });

  const clock = useFrameCallback((frame) => {
    'worklet';
    const dt = waited.get() + Math.min(frame.timeSincePreviousFrame ?? 16, 50) / 1000; // nach einer Pause kein Sprung
    waited.set(dt < FRAME ? dt : 0);
    if (dt < FRAME) return;
    t.set(t.get() + dt * (1 + 2.2 * energy.get()));
    // die Kamera folgt weich: Kippen, Scrollen, und ein Schwenk, solange die KI nachdenkt
    const now = cam.get();
    const x = tilt.get().x * 0.34 - 0.2 * energy.get();
    const y = tilt.get().y * 0.22 + 0.42 * Math.min(1, Math.max(0, scroll.get() / height));
    cam.set({ x: now.x + (x - now.x) * 0.09, y: now.y + (y - now.y) * 0.09 });
  }, false);

  useEffect(() => {
    clock.setActive(run);
    return () => clock.setActive(false);
    // clock ist stabil
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  useEffect(() => {
    energy.set(withTiming(active && !reduceMotion ? 1 : 0, { duration: active ? 900 : 2200 }));
  }, [active, energy, reduceMotion]);

  useEffect(() => {
    front.set(withTiming(fresh ? 1 : 0, { duration: reduceMotion ? 0 : 900 }));
  }, [fresh, front, reduceMotion]);

  return (
    <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
      {run && Platform.OS !== 'web' ? <TiltSensor tilt={tilt} /> : null}
      <TapeCanvas width={width} height={height} dark={dark} t={t} energy={energy} front={front} cam={cam} running={run} />
    </View>
  );
}
