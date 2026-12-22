/** Die Welt von Zik: Wüstenplanet mit Himmel, Hügeln, Boden und Hindernissen. Alles wird einmal gezeichnet und nur verschoben. */
import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { flyerY, HERO_X, LAND_W, RISE, SIZE, type Kind, type Land, type World } from './engine';

export const FIELD_H = 176;
/** Bodenlinie, von oben gemessen */
export const GROUND = 128;

/** Tageszeiten: Abend, Nacht, Morgen. Alle 24 Sekunden kommt die nächste. */
const SKIES = [
  ['#1b1f4d', '#5b3676', '#d9576b', '#ffb07a'],
  ['#071327', '#12305a', '#1f6f7e', '#7fd6b0'],
  ['#5a4a9c', '#b56aa8', '#ff9d8a', '#ffe0a3'],
];
const SKY_SECONDS = 24;

const STARS = Array.from({ length: 34 }, (_, i) => ({
  x: ((i * 137.5) % 100) / 100,
  y: ((i * 61.8) % 78) + 4,
  r: 0.5 + ((i * 7) % 10) / 10,
  o: 0.35 + ((i * 3) % 6) / 10,
}));

/** Hügelkette, die am Ende genau wieder so anfängt (nahtlos wiederholbar) */
function hills(tile: number, y: number, height: number, waves: number, phase: number): string {
  let d = `M0 ${FIELD_H + 40}`;
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    d += `L${((i / 60) * tile).toFixed(1)} ${(y + Math.sin(a * waves + phase) * height + Math.sin(a * (waves * 2 + 1) + phase * 2) * height * 0.35).toFixed(1)}`;
  }
  // 1 pt Überlappung, sonst sieht man die Naht
  return `${d}h1L${tile + 1} ${FIELD_H + 40}Z`;
}

function Sky({ world, index, width }: { world: SharedValue<World>; index: number; width: number }) {
  const [a, b, c, d] = SKIES[index];
  const style = useAnimatedStyle(() => {
    // 0 bis 3 im Kreis; die letzten 15 % einer Tageszeit blenden in die nächste über
    const t = (world.get().time / SKY_SECONDS) % SKIES.length;
    const now = Math.floor(t);
    const fade = Math.max(0, (t - now - 0.85) / 0.15);
    const next = (now + 1) % SKIES.length;
    return { opacity: index === now ? 1 : index === next ? fade : 0, zIndex: index === next ? 1 : 0 };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={width} height={FIELD_H}>
        <Defs>
          <LinearGradient id={`sky${index}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={a} />
            <Stop offset="0.38" stopColor={b} />
            <Stop offset="0.68" stopColor={c} />
            <Stop offset="0.86" stopColor={d} />
          </LinearGradient>
        </Defs>
        <Rect width={width} height={FIELD_H} fill={`url(#sky${index})`} />
        {STARS.map((s, i) => (
          <Circle key={i} cx={s.x * width} cy={s.y} r={s.r} fill="#fff" opacity={index === 2 ? s.o * 0.4 : s.o} />
        ))}
      </Svg>
    </Animated.View>
  );
}

function Planet({ width }: { width: number }) {
  return (
    <Svg width={110} height={80} viewBox="0 0 110 80" style={{ position: 'absolute', top: 14, left: width * 0.56, zIndex: 2 }}>
      <Defs>
        <RadialGradient id="planet" cx="35%" cy="35%" rx="65%" ry="65%" fx="35%" fy="35%">
          <Stop offset="0" stopColor="#fff4dc" />
          <Stop offset="1" stopColor="#f2b98f" />
        </RadialGradient>
      </Defs>
      <Circle cx={55} cy={40} r={24} fill="url(#planet)" />
      <Circle cx={47} cy={33} r={4.5} fill="#e3a57f" opacity={0.6} />
      <Circle cx={62} cy={48} r={6} fill="#e3a57f" opacity={0.5} />
      <Path d="M18 51 C10 60 46 53 70 42 C98 30 104 20 84 25" fill="none" stroke="#ffd9ae" strokeWidth={2.6} strokeLinecap="round" />
    </Svg>
  );
}

/** Eine Ebene, zweimal nebeneinander gezeichnet; `factor` = wie schnell sie im Verhältnis zum Boden vorbeizieht */
function Layer({ world, tile, factor, children }: { world: SharedValue<World>; tile: number; factor: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -((world.get().dist * factor) % tile) }, { translateY: world.get().view * factor * 0.5 }] }));
  return (
    <Animated.View style={[styles.layer, { width: tile * 2, zIndex: 3 }, style]}>
      <Svg width={tile * 2} height={FIELD_H + 40}>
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
      {SKIES.map((_, i) => (
        <Sky key={i} world={world} index={i} width={width} />
      ))}
      <Planet width={width} />
      <Layer world={world} tile={tile} factor={0.1}>
        <Path d={hills(tile, 86, 8, 2, 1)} fill="#8c3f69" />
        <Path d={`M${tile * 0.2} 102 l7 -34 7 0 8 34Z M${tile * 0.72} 102 l5 -26 9 0 6 26Z`} fill="#7a3462" />
      </Layer>
      <Layer world={world} tile={tile} factor={0.24}>
        <Path d={hills(tile, 103, 8, 3, 3.2)} fill="#6a2c5c" />
      </Layer>
      <Layer world={world} tile={tile} factor={0.48}>
        <Path d={hills(tile, 118, 6, 4, 0.4)} fill="#4c2150" />
      </Layer>
    </>
  );
}

/** so weit reicht ein Boden-Stück nach unten (auch wenn die Kamera mitgeht) */
const DEEP = 150;

function LandArt({ land }: { land: Land }) {
  const w = LAND_W[land];
  if (land === 'pit' || land === 'wide') {
    // Schlucht: dunkle Rückwand, unten glüht es
    return (
      <Svg width={w + 1} height={DEEP}>
        <Defs>
          <LinearGradient id={`gorge-${land}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#3a1747" />
            <Stop offset="0.1" stopColor="#1d0a29" />
            <Stop offset="0.24" stopColor="#c2413f" />
            <Stop offset="0.36" stopColor="#ffb36b" />
          </LinearGradient>
        </Defs>
        <Rect x={4} width={w - 8} height={DEEP} fill={`url(#gorge-${land})`} />
        <Path d={`M0 5 L8 5 L6 12 L10 24 L5 40 L7 ${DEEP} L0 ${DEEP}Z`} fill="#2a1438" />
        <Path d={`M${w + 1} 5 L${w - 8} 5 L${w - 6} 14 L${w - 11} 27 L${w - 5} 42 L${w - 7} ${DEEP} L${w + 1} ${DEEP}Z`} fill="#2a1438" />
        <Path d={`M0 0h8v6H0Z M${w + 1} 0h-9v6h9Z`} fill="#ff9565" />
      </Svg>
    );
  }
  // rechts 1 pt breiter, sonst sieht man die Naht
  const left = land === 'up' ? RISE : 0;
  const right = land === 'down' ? RISE : 0;
  return (
    <Svg width={w + 1} height={DEEP}>
      <Path d={`M0 ${left + 5} L${w + 1} ${right + 5} V${DEEP} H0Z`} fill="#2a1438" />
      <Path d={`M0 ${left} L${w + 1} ${right} v6 L0 ${left + 6}Z`} fill="#ff9565" />
      {land === 'flat' && (
        <Path d="M12 17h30 M66 25h22 M88 44h20 M20 52h26 M60 74h34" stroke="#432257" strokeWidth={4} strokeLinecap="round" />
      )}
    </Svg>
  );
}

export function LandPiece({ world, index, land }: { world: SharedValue<World>; index: number; land: Land }) {
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const s = w.land[index];
    // bergauf ist das Bild rechts höher als links
    const top = GROUND - s.y - (land === 'up' ? RISE : 0);
    return { transform: [{ translateX: s.at < -1000 ? -400 : s.at - w.dist + HERO_X }, { translateY: top }] };
  });
  return (
    <Animated.View style={[styles.obstacle, { width: LAND_W[land] + 1, height: DEEP }, style]}>
      <LandArt land={land} />
    </Animated.View>
  );
}

function Art({ kind }: { kind: Kind }) {
  const { w, h } = SIZE[kind];
  if (kind === 'flyer') {
    return (
      <Svg width={w} height={h} viewBox="0 0 34 24">
        <Path d="M10 8 C2 0 -1 4 1 13 C5 13 8 13 11 14Z M24 8 C32 0 35 4 33 13 C29 13 26 13 23 14Z" fill="#ffb36b" />
        <Path d="M17 0 L20 4 L25 3 L25 8 L29 11 L25 15 L25 20 L20 19 L17 24 L14 19 L9 20 L9 15 L5 11 L9 8 L9 3 L14 4Z" fill="#e2604a" />
        <Circle cx={17} cy={12} r={6.4} fill="#fff" />
        <Circle cx={15.2} cy={12.4} r={3.4} fill="#14131c" />
        <Circle cx={16.2} cy={10.8} r={1.1} fill="#fff" />
      </Svg>
    );
  }
  if (kind === 'rock' || kind === 'high') {
    return (
      <Svg width={w} height={h}>
        <Rect width={w} height={h + 6} rx={6} fill="#5a2f55" />
        <Rect width={w} height={7} rx={3.5} fill="#ff9565" />
        <Path d={`M10 ${h * 0.62}h${w * 0.3} M${w * 0.55} ${h * 0.8}h${w * 0.28}`} stroke="#7d4370" strokeWidth={3} strokeLinecap="round" />
      </Svg>
    );
  }
  return (
    <Svg width={w} height={h}>
      <Path d={`M0 ${h} L${w * 0.5} 0 L${w} ${h}Z`} fill="#ffb36b" />
      <Path d={`M${w * 0.5} 0 L${w} ${h} L${w * 0.58} ${h}Z`} fill="#e2604a" />
      <Path d={`M${w * 0.24} ${h * 0.72} L${w * 0.43} ${h * 0.3}`} stroke="#fff2d0" strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

export function Obstacle({ world, index, kind }: { world: SharedValue<World>; index: number; kind: Kind }) {
  const { w: width, h } = SIZE[kind];
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const s = w.slots[index];
    const base = kind === 'flyer' ? flyerY(s.at, s.base, w.time) : s.base;
    return { transform: [{ translateX: s.at < 0 ? -300 : s.at - w.dist + HERO_X }, { translateY: GROUND - h - base }] };
  });
  return (
    <Animated.View style={[styles.obstacle, { width, height: h }, style]}>
      <Art kind={kind} />
    </Animated.View>
  );
}

/** kleine Staubwolke bei der Landung */
export function Dust({ world }: { world: SharedValue<World> }) {
  const style = useAnimatedStyle(() => {
    const w = world.get();
    const p = Math.min(1, w.sinceLand / 0.35);
    return {
      opacity: w.grounded ? (1 - p) * 0.8 : 0,
      transform: [{ translateX: -p * 34 }, { translateY: -w.y }, { scale: 0.6 + p * 0.7 }],
    };
  });
  return (
    <Animated.View style={[styles.dust, style]}>
      <Svg width={44} height={14}>
        <Ellipse cx={8} cy={10} rx={7} ry={4} fill="#ffd9ae" />
        <Ellipse cx={23} cy={8} rx={8} ry={5.5} fill="#ffc48f" />
        <Ellipse cx={37} cy={11} rx={6} ry={3} fill="#ffd9ae" />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0, height: FIELD_H + 40 },
  obstacle: { position: 'absolute', left: 0, top: 0 },
  dust: { position: 'absolute', left: HERO_X - 26, top: GROUND - 12, width: 44, height: 14 },
});
