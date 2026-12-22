/**
 * 3D-Hintergrund für den KI-Berater (Davin 21.12.): zwei Seidentücher in Creme und Karamell, die sich wie im Wind
 * bewegen, dazu kleine goldene Glitzer-Punkte, die langsam aufsteigen und verblassen. Hinten = blasser und kleiner,
 * vorne = kräftiger und größer – dadurch wirkt es räumlich.
 *
 * Reagiert: Während die KI antwortet (`active`), weht der Stoff schneller und das Glanzlicht leuchtet sanft auf.
 * Kippt man das Handy, verschiebt sich alles ein kleines bisschen (Parallax, nur iPhone/Android).
 *
 * Sparsam: eine einzige Uhr auf dem Grafik-Thread treibt alles an. Steht still, wenn der Chat nicht zu sehen ist
 * oder „Bewegung reduzieren“ eingeschaltet ist. Liegt hinter allem und ist nicht antippbar.
 */
import { useIsFocused } from 'expo-router';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  SensorType,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedSensor,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { useColors, useTheme } from '@/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

type Tilt = { x: number; y: number };

/* ---------- Seidentücher ---------- */

interface Ribbon {
  id: string;
  /** Mitte (Anteil der Bildschirmhöhe), Ausschlag und Dicke (Anteil der Breite) */
  y: number;
  amp: number;
  thick: number;
  /** Wellen über die Breite und Tempo (Runden pro Sekunde) */
  waves: number;
  speed: number;
  phase: number;
  /** 0 = ganz hinten, 1 = ganz vorne */
  depth: number;
  opacity: number;
}

const RIBBONS: Ribbon[] = [
  { id: 'back', y: 0.2, amp: 0.07, thick: 0.16, waves: 1.1, speed: 0.045, phase: 1.3, depth: 0.35, opacity: 0.55 },
  { id: 'front', y: 0.66, amp: 0.1, thick: 0.24, waves: 0.85, speed: 0.06, phase: 0, depth: 1, opacity: 0.8 },
];

const STEPS = 32;

/** Baut das Tuch (Fläche) und seine Oberkante (Glanzlinie) als SVG-Pfad. */
function ribbonPaths(t: number, w: number, h: number, r: Ribbon): { band: string; edge: string } {
  'worklet';
  const k = (Math.PI * 2 * r.waves) / w;
  const s = Math.PI * 2 * r.speed * t;
  const top: number[] = [];
  const bottom: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const x = -0.15 * w + (1.3 * w * i) / STEPS;
    const y =
      r.y * h +
      r.amp * w * Math.sin(k * x + s + r.phase) +
      0.35 * r.amp * w * Math.sin(2.3 * k * x - 0.7 * s + r.phase * 2);
    // die Dicke schwankt: an schmalen Stellen sieht es aus, als ob sich der Stoff dreht
    const th = r.thick * w * (0.3 + 0.7 * Math.abs(Math.sin(0.8 * k * x + 0.5 * s + r.phase)));
    top.push(x, y);
    bottom.push(x, y + th);
  }
  let edge = `M${top[0].toFixed(1)} ${top[1].toFixed(1)}`;
  for (let i = 2; i < top.length; i += 2) edge += `L${top[i].toFixed(1)} ${top[i + 1].toFixed(1)}`;
  let band = edge;
  for (let i = bottom.length - 2; i >= 0; i -= 2) band += `L${bottom[i].toFixed(1)} ${bottom[i + 1].toFixed(1)}`;
  return { band: `${band}Z`, edge };
}

/** Stoff-Farben: Glanz → Stoff → Schattenseite */
function silk(dark: boolean): [string, string, string] {
  return dark ? ['#7A6644', '#43382A', '#2A231A'] : ['#FFFFFF', '#EBDCC4', '#D2B98F'];
}

function SilkLayer({
  ribbon,
  t,
  energy,
  tilt,
  width,
  height,
  dark,
}: {
  ribbon: Ribbon;
  t: SharedValue<number>;
  energy: SharedValue<number>;
  tilt: SharedValue<Tilt>;
  width: number;
  height: number;
  dark: boolean;
}) {
  const [shine, body, shade] = silk(dark);
  const fill = `silk-${ribbon.id}`;
  const glow = `glow-${ribbon.id}`;

  const bandProps = useAnimatedProps(() => ({ d: ribbonPaths(t.value, width, height, ribbon).band }));
  const edgeProps = useAnimatedProps(() => ({
    d: ribbonPaths(t.value, width, height, ribbon).edge,
    strokeOpacity: (dark ? 0.35 : 0.6) + 0.4 * energy.value,
  }));
  const layerStyle = useAnimatedStyle(() => {
    const move = 6 + 16 * ribbon.depth;
    return {
      opacity: ribbon.opacity * (0.85 + 0.15 * energy.value),
      transform: [{ translateX: tilt.value.x * move }, { translateY: tilt.value.y * move }],
    };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, layerStyle]}>
      <Svg width={width} height={height}>
        <Defs>
          {/* schräg über das Tuch: hell → Stoff → Schatten, an den Enden weich ausgeblendet */}
          <LinearGradient id={fill} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={body} stopOpacity={0} />
            <Stop offset="0.3" stopColor={shine} stopOpacity={0.75} />
            <Stop offset="0.55" stopColor={body} stopOpacity={0.85} />
            <Stop offset="0.8" stopColor={shade} stopOpacity={0.6} />
            <Stop offset="1" stopColor={shade} stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id={glow} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={shine} stopOpacity={0} />
            <Stop offset="0.45" stopColor={shine} stopOpacity={1} />
            <Stop offset="1" stopColor={shine} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <AnimatedPath animatedProps={bandProps} fill={`url(#${fill})`} />
        <AnimatedPath
          animatedProps={edgeProps}
          fill="none"
          stroke={`url(#${glow})`}
          strokeWidth={1.5 + ribbon.depth}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
}

/* ---------- Glitzer ---------- */

interface Spark {
  x: number;
  size: number;
  /** Runden pro Sekunde (von unten nach oben) */
  speed: number;
  phase: number;
  depth: number;
}

const SPARKS: Spark[] = [
  { x: 0.08, size: 3, speed: 0.05, phase: 0.1, depth: 0.3 },
  { x: 0.18, size: 5, speed: 0.065, phase: 0.55, depth: 0.7 },
  { x: 0.27, size: 3, speed: 0.045, phase: 0.8, depth: 0.25 },
  { x: 0.36, size: 6, speed: 0.07, phase: 0.3, depth: 0.9 },
  { x: 0.44, size: 4, speed: 0.055, phase: 0.95, depth: 0.5 },
  { x: 0.52, size: 3, speed: 0.048, phase: 0.45, depth: 0.3 },
  { x: 0.6, size: 5, speed: 0.062, phase: 0.7, depth: 0.75 },
  { x: 0.68, size: 3, speed: 0.05, phase: 0.15, depth: 0.35 },
  { x: 0.75, size: 6, speed: 0.068, phase: 0.6, depth: 1 },
  { x: 0.83, size: 4, speed: 0.052, phase: 0.05, depth: 0.45 },
  { x: 0.9, size: 3, speed: 0.046, phase: 0.85, depth: 0.25 },
  { x: 0.95, size: 5, speed: 0.06, phase: 0.4, depth: 0.65 },
];

function Sparkle({
  spark,
  t,
  energy,
  tilt,
  width,
  height,
  color,
}: {
  spark: Spark;
  t: SharedValue<number>;
  energy: SharedValue<number>;
  tilt: SharedValue<Tilt>;
  width: number;
  height: number;
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    const p = (t.value * spark.speed + spark.phase) % 1; // 0 = unten, 1 = oben
    const fade = Math.sin(p * Math.PI); // weich ein- und ausblenden, nie blinken
    const move = 6 + 22 * spark.depth;
    return {
      opacity: Math.min(1, fade * fade * (0.35 + 0.45 * spark.depth) * (1 + 0.5 * energy.value)),
      transform: [
        { translateX: spark.x * width + Math.sin(p * Math.PI * 3 + spark.phase * 6) * 14 + tilt.value.x * move },
        { translateY: height * (1.02 - p * 1.1) + tilt.value.y * move },
      ],
    };
  });
  const size = spark.size;
  return (
    <Animated.View style={[styles.spark, style]}>
      <View style={[styles.halo, { width: size * 4, height: size * 4, borderRadius: size * 2, backgroundColor: color }]} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </Animated.View>
  );
}

/* ---------- Handy kippen (nur iPhone/Android) ---------- */

function TiltSensor({ tilt }: { tilt: SharedValue<Tilt> }) {
  const gravity = useAnimatedSensor(SensorType.GRAVITY, { interval: 'auto' });
  const base = useSharedValue<Tilt | null>(null);
  useAnimatedReaction(
    () => gravity.sensor.value,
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

/* ---------- Hintergrund ---------- */

export function ChatBackdrop({ active = false }: { active?: boolean }) {
  const { width, height } = useWindowDimensions();
  const { scheme } = useTheme();
  const colors = useColors();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const dark = scheme === 'dark';
  const run = focused && !reduceMotion;

  const t = useSharedValue(0);
  const energy = useSharedValue(0);
  const tilt = useSharedValue<Tilt>({ x: 0, y: 0 });

  // eine Uhr für alles: läuft schneller, solange die KI antwortet
  const clock = useFrameCallback((frame) => {
    const dt = Math.min(frame.timeSincePreviousFrame ?? 16, 50) / 1000; // nach einer Pause kein Sprung
    t.value += dt * (1 + 1.6 * energy.value);
  }, false);

  useEffect(() => {
    clock.setActive(run);
    return () => clock.setActive(false);
    // clock ist stabil
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  useEffect(() => {
    energy.set(withTiming(active && !reduceMotion ? 1 : 0, { duration: active ? 700 : 1800 }));
    // energy ist ein stabiler Shared Value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, reduceMotion]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {run && Platform.OS !== 'web' ? <TiltSensor tilt={tilt} /> : null}
      {RIBBONS.map((r) => (
        <SilkLayer key={r.id} ribbon={r} t={t} energy={energy} tilt={tilt} width={width} height={height} dark={dark} />
      ))}
      {SPARKS.map((s, i) => (
        <Sparkle key={i} spark={s} t={t} energy={energy} tilt={tilt} width={width} height={height} color={colors.gold} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  spark: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', opacity: 0.18 },
});
