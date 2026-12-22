/**
 * Die Welt von Zik: Wüste am Morgen (Davin 22.12., Wahl „C 2“). Ruhiger Himmel, dunkle Strecke, alles Orange heißt springen.
 * Alles wird einmal gezeichnet und nur verschoben.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { FREE, HERO_X, inZone, LAND_W, landAt, RISE, SIZE, type Kind, type World } from './engine';

export const FIELD_H = 216;
/** Bodenlinie, von oben gemessen */
export const GROUND = 166;

/** Schrift auf dem Himmel */
export const INK = '#3a1f2c';
const TRACK = '#5b3345';
const HOT = '#ff4f2e';
const HOT_DARK = '#c9311a';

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
  const tile = Math.max(420, width);
  return (
    <>
      <Svg width={width} height={FIELD_H}>
        <Defs>
          <LinearGradient id="morning" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fbe9d8" />
            <Stop offset="1" stopColor="#f3cdb2" />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={FIELD_H} fill="url(#morning)" />
        <Circle cx={width * 0.77} cy={54} r={22} fill="#fff6ea" />
      </Svg>
      <Layer world={world} tile={tile} factor={0.1}>
        <Path d={hills(tile, 126, 18, 2)} fill="#efc0a5" />
      </Layer>
      <Layer world={world} tile={tile} factor={0.22}>
        <Path d={hills(tile, 146, 14, 3)} fill="#e6ab92" />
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
  return <Animated.View style={[styles.land, style]} />;
}

function Art({ kind }: { kind: Kind }) {
  const { w, h } = SIZE[kind];
  if (kind === 'gap') {
    // die beiden Kanten der Schlucht
    return (
      <Svg width={w + 10} height={9} style={styles.gap}>
        <Path d={`M0 0h5v9h-5Z M${w + 5} 0h5v9h-5Z`} fill={HOT} />
      </Svg>
    );
  }
  if (kind === 'step') {
    return (
      <Svg width={7} height={RISE}>
        <Rect width={7} height={RISE} fill={HOT} />
      </Svg>
    );
  }
  if (kind === 'block') {
    return (
      <Svg width={w} height={h}>
        <Rect width={w} height={h} fill={HOT} />
        <Rect x={w * 0.7} width={w * 0.3} height={h} fill={HOT_DARK} />
      </Svg>
    );
  }
  const crystal = (x: number, width: number) => (
    <G key={x} x={x}>
      <Path d={`M0 ${h} L${width / 2} 0 L${width} ${h}Z`} fill={HOT} />
      <Path d={`M${width / 2} 0 L${width} ${h} H${width * 0.58}Z`} fill={HOT_DARK} />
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

/** Sprung-Zone auf der Strecke: genau hier klappt der Tipp. Sie leuchtet, solange Zik darüber läuft. */
export function Zone({ world, index }: { world: SharedValue<World>; index: number }) {
  const place = useAnimatedStyle(() => {
    const w = world.get();
    const s = w.items[index];
    return {
      transform: [{ translateX: s.at === FREE ? -300 : s.at - s.early - w.dist + HERO_X }, { translateY: GROUND + 8 - s.y }],
    };
  });
  const look = useAnimatedStyle(() => {
    const w = world.get();
    const s = w.items[index];
    const live = inZone(w, s);
    return {
      width: Math.round(s.early - s.late),
      height: live ? 10 : 6,
      backgroundColor: live ? HOT : '#ffffff',
      opacity: w.crash || s.jumpedAt >= 0 ? 0 : live ? 1 : 0.45,
    };
  });
  return (
    <Animated.View style={[styles.piece, place]}>
      <Animated.View style={[styles.zone, look]} />
    </Animated.View>
  );
}

/** Schatten unter Zik und kleine Staubwolke bei der Landung */
export function Dust({ world }: { world: SharedValue<World> }) {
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
          <Ellipse cx={8} cy={10} rx={7} ry={4} fill="#fff6ea" />
          <Ellipse cx={23} cy={8} rx={8} ry={5.5} fill="#fff6ea" />
          <Ellipse cx={37} cy={11} rx={6} ry={3} fill="#fff6ea" />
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
  land: { position: 'absolute', left: 0, top: 0, width: LAND_W + 1, height: DEEP, backgroundColor: TRACK },
  piece: { position: 'absolute', left: 0, top: 0 },
  gap: { marginLeft: -5 },
  zone: { borderRadius: 5 },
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
