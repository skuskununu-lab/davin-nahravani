/** Zik, der kleine Alien-Läufer: einmal gezeichnet, bewegt werden nur Lage und das gezeigte Bild der Beine. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { HERO_X, type World } from './engine';

/** Zeichenfläche: Füße bei y = 44, Fühler bei y = -138 */
const BOX = { x: -58, y: -140, w: 116, h: 186 };
const SCALE = 0.35;
export const ZIK_W = BOX.w * SCALE;
export const ZIK_H = BOX.h * SCALE;
const VIEW = `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`;

/** Bilder je Doppelschritt */
const FRAMES = 10;

type Leg = { hip: number; x: number; y: number; angle: number };

/** Fuß an der Stelle p (0 bis 1) im Schritt: vorn aufsetzen, nach hinten schieben, angewinkelt nach vorn holen */
function foot(p: number): Omit<Leg, 'hip'> {
  if (p < 0.42) {
    const s = p / 0.42;
    return { x: 27 - 54 * s, y: 34, angle: -12 + 44 * s * s };
  }
  const s = (p - 0.42) / 0.58;
  return { x: -27 - 8 * Math.sin(Math.PI * s) + 54 * s * s * (3 - 2 * s), y: 34 - 25 * Math.sin(Math.PI * s), angle: 32 + 40 * Math.sin(Math.PI * s) - 44 * s };
}

/** weiches „Gummibein“ von der Hüfte zum Knöchel, das Knie zeigt nach vorn */
function legPath({ hip, x, y }: Leg): string {
  const ax = x - 3;
  const ay = y - 6;
  const dx = ax - hip;
  const dy = ay + 4;
  const d = Math.min(44, Math.hypot(dx, dy)) || 1;
  const bend = Math.sqrt(Math.max(0, 23 * 23 - (d / 2) ** 2)) * 2;
  return `M${hip} -4 Q${hip + dx / 2 + (dy / d) * bend} ${-4 + dy / 2 - (dx / d) * bend} ${ax} ${ay}`;
}

function Shoe({ x, y, angle }: Leg) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${angle})`}>
      <Path d="M-8 -9 C-3 -11 1 -9 4 -5 C9 -4 15 -3 16 3 L16 5 L-9 5 C-10 0 -10 -5 -8 -9Z" fill="#ffffff" />
      <Path d="M-9 4 H16 V6 C16 8 15 9 13 9 H-6 C-8 9 -9 8 -9 6Z" fill="#ff7a45" />
      <Path d="M0 -6 L4 -9 M3 -4 L7 -7" stroke="#ff7a45" strokeWidth={1.6} strokeLinecap="round" />
    </G>
  );
}

function Legs({ back, front }: { back: Leg; front: Leg }) {
  return (
    <Svg width={ZIK_W} height={ZIK_H} viewBox={VIEW}>
      <Path d={legPath(back)} fill="none" stroke="#2c8a4d" strokeWidth={9} strokeLinecap="round" />
      <Shoe {...back} />
      <Path d={legPath(front)} fill="none" stroke="#58bd55" strokeWidth={9} strokeLinecap="round" />
      <Shoe {...front} />
    </Svg>
  );
}

const RUN = Array.from({ length: FRAMES }, (_, i) => ({
  front: { hip: 6, ...foot(i / FRAMES) },
  back: { hip: -6, ...foot((i / FRAMES + 0.5) % 1) },
}));
const JUMP = { front: { hip: 7, x: 27, y: 24, angle: -10 }, back: { hip: -7, x: -31, y: 9, angle: 42 } };

function Eye({ x, y, r, angle }: { x: number; y: number; r: number; angle: number }) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${angle})`}>
      <Ellipse rx={r} ry={r * 1.12} fill="#fff" />
      <Ellipse cx={r * 0.28} cy={r * 0.06} rx={r * 0.62} ry={r * 0.72} fill="#14131c" />
      <Circle cx={r * 0.52} cy={-r * 0.32} r={r * 0.24} fill="#fff" />
      <Circle cx={r * 0.02} cy={r * 0.38} r={r * 0.11} fill="#fff" opacity={0.8} />
    </G>
  );
}

function Body() {
  return (
    <Svg width={ZIK_W} height={ZIK_H} viewBox={VIEW}>
      <Defs>
        <RadialGradient id="zik" cx="38%" cy="25%" rx="90%" ry="90%" fx="38%" fy="25%">
          <Stop offset="0" stopColor="#d9ff9a" />
          <Stop offset="0.45" stopColor="#8fe05a" />
          <Stop offset="1" stopColor="#2f9a55" />
        </RadialGradient>
      </Defs>
      <Path d="M-14 -26 C-26 -22 -30 -12 -24 -4" fill="none" stroke="#2c8a4d" strokeWidth={7} strokeLinecap="round" />
      <Path d="M-17 -36 C-20 -14 -15 2 0 3 C16 2 20 -14 17 -36Z" fill="#ff7a45" />
      <Path d="M-17 -22 C-6 -16 8 -16 18 -22 L18 -15 C8 -9 -6 -9 -18 -15Z" fill="#fff4e4" />
      <Path d="M-14 -92 C-22 -106 -30 -110 -34 -120" fill="none" stroke="#4fae52" strokeWidth={4} strokeLinecap="round" />
      <Circle cx={-35} cy={-123} r={6.5} fill="#ffe08a" />
      <Path d="M12 -94 C10 -108 4 -114 2 -126" fill="none" stroke="#5fbf55" strokeWidth={4} strokeLinecap="round" />
      <Circle cx={2} cy={-130} r={6.5} fill="#ffe08a" />
      <Path d="M-40 -66 C-42 -94 -20 -104 4 -102 C32 -100 46 -84 42 -62 C38 -42 20 -30 0 -30 C-22 -30 -38 -44 -40 -66Z" fill="url(#zik)" />
      <Path d="M8 -44 C13 -40 19 -41 22 -46" stroke="#1d5b36" strokeWidth={3} fill="none" strokeLinecap="round" />
      <Ellipse cx={-24} cy={-52} rx={6} ry={3.5} fill="#ff9d78" opacity={0.55} />
      <Path d="M14 -28 C26 -26 32 -32 36 -40" fill="none" stroke="#7fd257" strokeWidth={7} strokeLinecap="round" />
    </Svg>
  );
}

const EYES = { open: 0, blink: 1, ouch: 2 };
function Face({ look }: { look: keyof typeof EYES }) {
  const line = { stroke: '#1d5b36', strokeWidth: 4, fill: 'none', strokeLinecap: 'round' } as const;
  return (
    <Svg width={ZIK_W} height={ZIK_H} viewBox={VIEW}>
      {look === 'open' && <Eye x={-4} y={-66} r={14} angle={-6} />}
      {look === 'open' && <Eye x={26} y={-66} r={12.5} angle={8} />}
      {look === 'blink' && <Path d="M-15 -66 Q-4 -58 7 -66 M17 -66 Q26 -59 35 -66" {...line} />}
      {look === 'ouch' && <Path d="M-13 -74 L4 -59 M4 -74 L-13 -59 M18 -73 L33 -60 M33 -73 L18 -60" {...line} />}
    </Svg>
  );
}

function LegFrame({ world, index }: { world: SharedValue<World>; index: number }) {
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const show = w.grounded && !w.crashed ? Math.floor((w.stride % 1) * FRAMES) : FRAMES;
    return { opacity: show === index ? 1 : 0 };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Legs {...(RUN[index] ?? JUMP)} />
    </Animated.View>
  );
}

function FaceFrame({ world, look }: { world: SharedValue<World>; look: keyof typeof EYES }) {
  const index = EYES[look];
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const show = w.crashed ? 2 : w.time % 3.1 > 2.98 ? 1 : 0;
    return { opacity: show === index ? 1 : 0 };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Face look={look} />
    </Animated.View>
  );
}

/** `ground` = Abstand der Bodenlinie vom oberen Rand des Spielfelds */
export function Zik({ world, ground }: { world: SharedValue<World>; ground: number }) {
  const pose = useAnimatedStyle(() => {
    const w = world.get();
    // beim Laufen wippen, in der Luft leicht drehen und strecken, bei der Landung kurz stauchen
    const bob = w.grounded ? Math.abs(Math.sin(w.stride * Math.PI * 2)) * 2 : 0;
    const squash = w.sinceLand < 0.16 ? Math.sin((w.sinceLand / 0.16) * Math.PI) * 0.13 : 0;
    const stretch = w.grounded || w.crashed ? 0 : Math.min(0.08, Math.abs(w.vy) / 5000);
    const tilt = w.crashed ? -Math.min(1, w.sinceCrash / 0.3) * 70 : w.grounded ? 3 : -w.vy / 55;
    return {
      transform: [
        { translateX: w.crashed ? Math.min(1, w.sinceCrash / 0.3) * 12 : 0 },
        { translateY: -w.y - bob - (w.crashed ? Math.min(1, w.sinceCrash / 0.3) * 9 : 0) },
        { rotate: `${tilt}deg` },
        { scaleX: 1 + squash - stretch },
        { scaleY: 1 - squash + stretch },
      ],
    };
  });
  return (
    <Animated.View style={[styles.hero, { top: ground - ZIK_H + 1 }, pose]}>
      {Array.from({ length: FRAMES + 1 }, (_, i) => (
        <LegFrame key={i} world={world} index={i} />
      ))}
      <View style={StyleSheet.absoluteFill}>
        <Body />
      </View>
      <FaceFrame world={world} look="open" />
      <FaceFrame world={world} look="blink" />
      <FaceFrame world={world} look="ouch" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hero: { position: 'absolute', left: HERO_X - ZIK_W / 2, width: ZIK_W, height: ZIK_H, transformOrigin: '50% 100%' },
});
