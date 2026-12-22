/** iPhone/Android: zeichnet den Raum (advisorRoom.ts) mit Skia. Gerechnet wird in halber Größe – weiches Licht bleibt gleich, der Akku hält länger. */
import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import React from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { ROOM_SCENE, ROOM_UNIFORMS } from './advisorRoom';

const effect = Skia.RuntimeEffect.Make(`${ROOM_UNIFORMS}${ROOM_SCENE}vec4 main(vec2 p) { return room(p); }`);
const SCALE = 0.5;

export interface RoomProps {
  width: number;
  height: number;
  dark: boolean;
  /** Uhr in Sekunden */
  t: SharedValue<number>;
  /** 0–1: die KI denkt nach */
  energy: SharedValue<number>;
  /** Kamera: rechts, hoch */
  cam: SharedValue<{ x: number; y: number }>;
  /** false = Bild steht (Chat nicht zu sehen oder „Bewegung reduzieren“) */
  running: boolean;
}

export function RoomCanvas({ width, height, dark, t, energy, cam }: RoomProps) {
  const w = Math.ceil(width * SCALE);
  const h = Math.ceil(height * SCALE);
  const uniforms = useDerivedValue(() => ({
    r: [w, h],
    t: t.get(),
    a: energy.get(),
    d: dark ? 1 : 0,
    cam: [cam.get().x, cam.get().y],
  }));
  if (!effect) return null;
  return (
    <Canvas style={{ width: w, height: h, transformOrigin: 'top left', transform: [{ scale: 1 / SCALE }] }}>
      <Fill>
        <Shader source={effect} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
