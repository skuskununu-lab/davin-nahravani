/** Zik, der kleine Alien-Läufer: einmal gezeichnet, bewegt werden nur Lage und das gezeigte Bild der Beine. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

import { useGameColors, type GameColors } from './Desert';
import { HERO_X, type World } from './engine';

/** Zeichenfläche: Füße bei y = 44, Fühler bei y = -138, links weht der Schal */
const BOX = { x: -90, y: -140, w: 180, h: 186 };
const SCALE = 0.42;
export const ZIK_W = BOX.w * SCALE;
export const ZIK_H = BOX.h * SCALE;
/** so weit liegt Ziks Mitte über den Füßen */
const MIDDLE = ZIK_H * 0.42;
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
  return {
    x: -27 - 8 * Math.sin(Math.PI * s) + 54 * s * s * (3 - 2 * s),
    y: 34 - 25 * Math.sin(Math.PI * s),
    angle: 32 + 40 * Math.sin(Math.PI * s) - 44 * s,
  };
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

function Shoe({ x, y, angle, c }: Leg & { c: GameColors }) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${angle})`}>
      <Path
        d="M-8 -9 C-3 -11 1 -9 4 -5 C9 -4 15 -3 16 3 L16 5 L-9 5 C-10 0 -10 -5 -8 -9Z"
        fill={c.skin}
        stroke={c.line}
        strokeWidth={2.5}
      />
      <Path d="M-9 4 H16 V6 C16 8 15 9 13 9 H-6 C-8 9 -9 8 -9 6Z" fill={c.line} />
    </G>
  );
}

function Legs({ back, front, c }: { back: Leg; front: Leg; c: GameColors }) {
  return (
    <Svg width={ZIK_W} height={ZIK_H} viewBox={VIEW}>
      <Path d={legPath(back)} fill="none" stroke={c.farLimb} strokeWidth={9} strokeLinecap="round" />
      <Shoe {...back} c={c} />
      <Path d={legPath(front)} fill="none" stroke={c.limb} strokeWidth={9} strokeLinecap="round" />
      <Shoe {...front} c={c} />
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
      <Ellipse rx={r} ry={r * 1.12} fill="#111" />
      <Circle cx={r * 0.4} cy={-r * 0.4} r={r * 0.3} fill="#fff" />
    </G>
  );
}

function Body({ c }: { c: GameColors }) {
  return (
    <Svg width={ZIK_W} height={ZIK_H} viewBox={VIEW}>
      <Path d="M-14 -26 C-26 -22 -30 -12 -24 -4" fill="none" stroke={c.farLimb} strokeWidth={7} strokeLinecap="round" />
      <Path d="M-17 -36 C-20 -14 -15 2 0 3 C16 2 20 -14 17 -36Z" fill={c.suit} />
      <Path
        d="M-14 -92 C-22 -106 -30 -110 -34 -120 M12 -94 C10 -108 4 -114 2 -126"
        fill="none"
        stroke={c.limb}
        strokeWidth={4}
        strokeLinecap="round"
      />
      <Circle cx={-35} cy={-123} r={7} fill={c.limb} />
      <Circle cx={2} cy={-130} r={7} fill={c.limb} />
      <Path
        d="M-40 -66 C-42 -94 -20 -104 4 -102 C32 -100 46 -84 42 -62 C38 -42 20 -30 0 -30 C-22 -30 -38 -44 -40 -66Z"
        fill={c.skin}
        stroke={c.line}
        strokeWidth={4}
      />
      <Path d="M8 -44 C13 -40 19 -41 22 -46" stroke="#111" strokeWidth={3} fill="none" strokeLinecap="round" />
      <Path d="M-20 -31 Q0 -22 20 -33" fill="none" stroke={c.line} strokeWidth={17} strokeLinecap="round" />
      <Path d="M-20 -31 Q0 -22 20 -33" fill="none" stroke={c.scarf} strokeWidth={12} strokeLinecap="round" />
      <Path d="M14 -26 C26 -24 32 -30 36 -38" fill="none" stroke={c.limb} strokeWidth={7} strokeLinecap="round" />
    </Svg>
  );
}

/** Bilder für das Wehen vom Schal */
const WAVES = 8;
function scarfPath(i: number): string {
  const w = (k: number) => Math.sin((i / WAVES) * Math.PI * 2 + k) * 6;
  return `M-10 -30 C-34 ${-34 + w(0)} -48 ${-24 + w(1)} -78 ${-34 + w(2)}`;
}
const TAILS = Array.from({ length: WAVES }, (_, i) => scarfPath(i));

function ScarfFrame({ world, index }: { world: SharedValue<World>; index: number }) {
  const c = useGameColors();
  const style = useAnimatedStyle(() => ({ opacity: Math.floor((world.get().time * 1.45 * WAVES) % WAVES) === index ? 1 : 0 }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={ZIK_W} height={ZIK_H} viewBox={VIEW}>
        <Path d={TAILS[index]} fill="none" stroke={c.line} strokeWidth={18} strokeLinecap="round" />
        <Path d={TAILS[index]} fill="none" stroke={c.scarf} strokeWidth={13} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}

/** Der Schal weht nach hinten; beim Springen hängt er nach unten, beim Fallen steigt er hoch */
function Scarf({ world }: { world: SharedValue<World> }) {
  const style = useAnimatedStyle(() => {
    const w = world.get();
    return { transform: [{ rotate: `${w.grounded || w.crash ? 0 : -w.vy / 20}deg` }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.scarf, style]}>
      {TAILS.map((_, i) => (
        <ScarfFrame key={i} world={world} index={i} />
      ))}
    </Animated.View>
  );
}

const EYES = { open: 0, blink: 1, ouch: 2 };
function Face({ look }: { look: keyof typeof EYES }) {
  const line = { stroke: '#111', strokeWidth: 4, fill: 'none', strokeLinecap: 'round' } as const;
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
  const c = useGameColors();
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const show = w.grounded && !w.crash ? Math.floor((w.stride % 1) * FRAMES) : FRAMES;
    return { opacity: show === index ? 1 : 0 };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Legs {...(RUN[index] ?? JUMP)} c={c} />
    </Animated.View>
  );
}

function FaceFrame({ world, look }: { world: SharedValue<World>; look: keyof typeof EYES }) {
  const index = EYES[look];
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const show = w.crash ? 2 : w.time % 3.1 > 2.98 ? 1 : 0;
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
  const c = useGameColors();
  const pose = useAnimatedStyle(() => {
    const w = world.get();
    // beim Laufen wippen, in der Luft leicht drehen und strecken, bei der Landung kurz stauchen
    const bob = w.grounded ? Math.abs(Math.sin(w.stride * Math.PI * 2)) * 2 : 0;
    const squash = w.sinceLand < 0.16 ? Math.sin((w.sinceLand / 0.16) * Math.PI) * 0.13 : 0;
    const stretch = w.grounded || w.crash ? 0 : Math.min(0.08, Math.abs(w.vy) / 5000);
    const tilt = w.crash ? -Math.min(1, w.sinceCrash / 0.3) * 70 : w.grounded ? 3 : -w.vy / 48;
    // von der Sprungfeder: ein ganzer Salto
    const flip = w.flight >= 0 && !w.crash ? Math.min(1, w.flight / 0.5) * 360 : 0;
    return {
      transform: [
        { translateX: w.crash ? Math.min(1, w.sinceCrash / 0.3) * 12 : 0 },
        { translateY: -w.y - bob - (w.crash ? Math.min(1, w.sinceCrash / 0.3) * 9 : 0) },
        { translateY: -MIDDLE },
        { rotate: `${flip}deg` },
        { translateY: MIDDLE },
        { rotate: `${tilt}deg` },
        { scaleX: 1 + squash - stretch },
        { scaleY: 1 - squash + stretch },
      ],
    };
  });
  return (
    <Animated.View style={[styles.hero, { top: ground - ZIK_H + 1 }, pose]}>
      <Scarf world={world} />
      {Array.from({ length: FRAMES + 1 }, (_, i) => (
        <LegFrame key={i} world={world} index={i} />
      ))}
      <View style={StyleSheet.absoluteFill}>
        <Body c={c} />
      </View>
      <FaceFrame world={world} look="open" />
      <FaceFrame world={world} look="blink" />
      <FaceFrame world={world} look="ouch" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hero: { position: 'absolute', left: HERO_X - ZIK_W / 2, width: ZIK_W, height: ZIK_H, transformOrigin: '50% 100%' },
  // Drehpunkt = Hals
  scarf: { transformOrigin: [(-10 - BOX.x) * SCALE, (-30 - BOX.y) * SCALE, 0] },
});
