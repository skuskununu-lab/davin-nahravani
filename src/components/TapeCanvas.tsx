/** iPhone/Android: zeichnet das Maßband (advisorTape.ts) mit Skia. Gerechnet wird in halber Größe – das reicht für glatte Kanten, der Akku hält länger. */
import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import React from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { TAPE_SCENE, TAPE_UNIFORMS } from './advisorTape';

const effect = Skia.RuntimeEffect.Make(`${TAPE_UNIFORMS}${TAPE_SCENE}vec4 main(vec2 p) { return scene(p); }`);
const SCALE = 0.5;

export interface TapeProps {
  width: number;
  height: number;
  dark: boolean;
  /** Uhr in Sekunden */
  t: SharedValue<number>;
  /** 0–1: die KI denkt nach */
  energy: SharedValue<number>;
  /** 1 = Startbild, 0 = Gespräch (Band tritt zurück) */
  front: SharedValue<number>;
  /** Kamera: rechts, hoch */
  cam: SharedValue<{ x: number; y: number }>;
  /** false = Bild steht (Chat nicht zu sehen oder „Bewegung reduzieren“) */
  running: boolean;
}

export function TapeCanvas({ width, height, dark, t, energy, front, cam }: TapeProps) {
  const w = Math.ceil(width * SCALE);
  const h = Math.ceil(height * SCALE);
  const uniforms = useDerivedValue(() => ({
    r: [w, h],
    t: t.get(),
    a: energy.get(),
    d: dark ? 1 : 0,
    f: front.get(),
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
