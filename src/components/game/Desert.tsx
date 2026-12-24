/**
 * Die Welt von Zik: Wüste (Davin 22.12., Wahl „C 2“), Farben wie die Knöpfe der App: Beige und Espresso.
 * Alles wird einmal gezeichnet und nur verschoben.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme';

import { FREE, HERO_X, LAND_W, landAt, RISE, SIZE, type Kind, type World } from './engine';

export const FIELD_H = 216;
/** Bodenlinie, von oben gemessen */
export const GROUND = 166;

const DAY = {
  /** oben zugleich die Farbe der Karte */
  sky: ['#F8F1E5', '#F3E8D6'],
  sun: '#E9D7B8',
  far: '#F0E4D1',
  near: '#EADBC3',
  /** Strecke */
  track: '#CDB48C',
  /** Kristalle und Blöcke, mit Schattenseite */
  block: '#2B241E',
  shade: '#5C5045',
  /** Kanten von Stufen und Schluchten */
  edge: '#A07E58',
  dust: '#BFA47A',
  // Zik
  skin: '#FFFDF9',
  line: '#2B241E',
  limb: '#2B241E',
  farLimb: '#A08E7A',
  suit: '#2B241E',
  scarf: '#D9BF97',
};
export type GameColors = typeof DAY;

const NIGHT: GameColors = {
  sky: ['#1C1915', '#27211B'],
  sun: '#40362A',
  far: '#2B251E',
  near: '#383026',
  track: '#CDB790',
  block: '#F0E4CF',
  shade: '#B79F7A',
  edge: '#8C7450',
  dust: '#7A6A52',
  skin: '#F6EEE0',
  line: '#1C1915',
  limb: '#F6EEE0',
  farLimb: '#96866F',
  suit: '#7A6548',
  scarf: '#E6D6BD',
};

export const useGameColors = (): GameColors => (useTheme().scheme === 'dark' ? NIGHT : DAY);

/** Hügelkette, die nach `tile` genau wieder so anfängt (nahtlos wiederholbar) */
function hills(tile: number, y: number, height: number, waves: number): string {
  let d = `M0 ${FIELD_H + 60}`;
  for (let i = 0; i <= 80; i++) {
    d += `L${((i / 80) * tile).toFixed(1)} ${(y - Math.sin((i / 80) * Math.PI * 2 * waves) * height).toFixed(1)}`;
  }
  // 1 pt Überlappung, sonst sieht man die Naht
  return `${d}h1V${FIELD_H + 60}Z`;
}

/** Eine Ebene, zweimal nebeneinander gezeichnet; `factor` = wie schnell sie im Verhältnis zur Strecke vorbeizieht */
function Layer({
  world,
  tile,
  factor,
  children,
}: {
  world: SharedValue<World>;
  tile: number;
  factor: number;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -((world.get().dist * factor) % tile) }, { translateY: world.get().view * factor }],
  }));
  return (
    <Animated.View style={[styles.layer, { width: tile * 2 }, style]}>
      <Svg width={tile * 2} height={FIELD_H + 60}>
        <G>{children}</G>
        <G x={tile}>{children}</G>
      </Svg>
    </Animated.View>
  );
}

export function Backdrop({ world, width }: { world: SharedValue<World>; width: number }) {
  const c = useGameColors();
  const tile = Math.max(420, width);
  return (
    <>
      <Svg width={width} height={FIELD_H}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.sky[0]} />
            <Stop offset="1" stopColor={c.sky[1]} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={FIELD_H} fill="url(#sky)" />
        <Circle cx={width * 0.77} cy={54} r={22} fill={c.sun} />
      </Svg>
      <Layer world={world} tile={tile} factor={0.1}>
        <Path d={hills(tile, 126, 18, 2)} fill={c.far} />
      </Layer>
      <Layer world={world} tile={tile} factor={0.22}>
        <Path d={hills(tile, 146, 14, 3)} fill={c.near} />
      </Layer>
    </>
  );
}

/** so weit reicht ein Boden-Stück nach unten (auch wenn die Kamera mitgeht) */
const DEEP = 170;

export function LandPiece({ world, index }: { world: SharedValue<World>; index: number }) {
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const s = w.land[index];
    return { transform: [{ translateX: s.at === FREE ? -400 : s.at - w.dist + HERO_X }, { translateY: GROUND - s.y }] };
  });
  const { track } = useGameColors();
  return <Animated.View style={[styles.land, { backgroundColor: track }, style]} />;
}

/** so hoch schweben die Pfeile über der Sprungfeder */
const SPRING_ARROWS = 24;

function Art({ kind }: { kind: Kind }) {
  const { w, h } = SIZE[kind];
  const c = useGameColors();
  if (kind === 'pillar') {
    // Säule in der Schlucht: Oberkante auf Laufhöhe, unten geht sie weiter
    return (
      <Svg width={w} height={DEEP}>
        <Rect width={w} height={DEEP} fill={c.track} />
        <Path d={`M0 0h5v${DEEP}h-5Z M${w - 5} 0h5v${DEEP}h-5Z`} fill={c.edge} />
      </Svg>
    );
  }
  if (kind === 'spring') {
    // Platte mit zwei Pfeilen nach oben
    return (
      <Svg width={w} height={h + SPRING_ARROWS} style={styles.spring}>
        <Path d={`M${w / 2 - 8} 9l8 -7l8 7 M${w / 2 - 8} 19l8 -7l8 7`} fill="none" stroke={c.edge} strokeWidth={3.5} strokeLinecap="round" />
        <Rect y={SPRING_ARROWS} width={w} height={h} rx={3} fill={c.block} />
      </Svg>
    );
  }
  if (kind === 'step') {
    return (
      <Svg width={7} height={RISE}>
        <Rect width={7} height={RISE} fill={c.edge} />
      </Svg>
    );
  }
  if (kind === 'block') {
    return (
      <Svg width={w} height={h}>
        <Rect width={w} height={h} fill={c.block} />
        <Rect x={w * 0.7} width={w * 0.3} height={h} fill={c.shade} />
      </Svg>
    );
  }
  const crystal = (x: number, width: number) => (
    <G key={x} x={x}>
      <Path d={`M0 ${h} L${width / 2} 0 L${width} ${h}Z`} fill={c.block} />
      <Path d={`M${width / 2} 0 L${width} ${h} H${width * 0.58}Z`} fill={c.shade} />
    </G>
  );
  return (
    <Svg width={w} height={h}>
      {kind === 'pair' ? [crystal(0, 22), crystal(24, 22)] : crystal(0, w)}
    </Svg>
  );
}

export function Obstacle({ world, index, kind }: { world: SharedValue<World>; index: number; kind: Kind }) {
  const { h } = SIZE[kind];
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const s = w.items[index];
    return { transform: [{ translateX: s.at === FREE ? -300 : s.at - w.dist + HERO_X }, { translateY: GROUND - h - s.y }] };
  });
  return (
    <Animated.View style={[styles.piece, style]}>
      <Art kind={kind} />
    </Animated.View>
  );
}

/** Schatten unter Zik und kleine Staubwolke bei der Landung */
export function Dust({ world }: { world: SharedValue<World> }) {
  const { dust } = useGameColors();
  const shadow = useAnimatedStyle(() => {
    const w = world.get();
    const floor = landAt(w, w.dist);
    return {
      opacity: floor === FREE || w.crash ? 0 : 0.18,
      transform: [{ translateY: floor === FREE ? 0 : -floor }, { scaleX: 1 - Math.min(0.5, Math.max(0, w.y - floor) / 160) }],
    };
  });
  const puff = useAnimatedStyle(() => {
    const w = world.get();
    const p = Math.min(1, w.sinceLand / 0.35);
    return {
      opacity: w.grounded ? (1 - p) * 0.8 : 0,
      transform: [{ translateX: -p * 34 }, { translateY: -w.y }, { scale: 0.6 + p * 0.7 }],
    };
  });
  return (
    <>
      <Animated.View style={[styles.shadow, shadow]} />
      <Animated.View style={[styles.dust, puff]}>
        <Svg width={44} height={14}>
          <Ellipse cx={8} cy={10} rx={7} ry={4} fill={dust} />
          <Ellipse cx={23} cy={8} rx={8} ry={5.5} fill={dust} />
          <Ellipse cx={37} cy={11} rx={6} ry={3} fill={dust} />
        </Svg>
      </Animated.View>
    </>
  );
}

/** Hinweis neben Zik, während das Spiel beim allerersten Sprung wartet */
export function TapHint({ world, children }: { world: SharedValue<World>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: world.get().waiting ? 1 : 0 }));
  return (
    <Animated.View pointerEvents="none" style={[styles.hint, style]}>
      <View>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0, height: FIELD_H + 60 },
  // 1 pt breiter, sonst sieht man die Naht
  land: { position: 'absolute', left: 0, top: 0, width: LAND_W + 1, height: DEEP },
  piece: { position: 'absolute', left: 0, top: 0 },
  spring: { marginTop: -SPRING_ARROWS },
  shadow: {
    position: 'absolute',
    left: HERO_X - 17,
    top: GROUND - 1,
    width: 34,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#000',
  },
  dust: { position: 'absolute', left: HERO_X - 26, top: GROUND - 12, width: 44, height: 14 },
  hint: { position: 'absolute', left: HERO_X + 44, top: GROUND - 74 },
});
