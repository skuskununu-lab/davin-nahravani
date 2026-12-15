/**
 * Die Outfit-Übersicht: alle Teile zusammengelegt auf einer Fläche –
 * wie ein Flat-Lay von oben (Kopf oben, Schuhe unten, Tasche daneben).
 * Jedes Teil hat eine Nummer; darunter steht die Liste mit denselben Nummern.
 *
 * Freigestellte Shop-Fotos (Channel3) liegen direkt auf der Fläche,
 * Fotos mit Hintergrund (Demo) liegen wie kleine Abzüge leicht gedreht darauf.
 */
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import type { Product, Slot } from '@/services/types';
import { colors, radius } from '@/theme';

import { sortHeadToToe } from './pieces';
import { ProductImage } from './ProductImage';
import { T } from './ui';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

/** Positionen als Anteil der Fläche (0–1). */
function layout(slots: Slot[]): Partial<Record<Slot, Box>> {
  const has = (s: Slot) => slots.includes(s);
  const both = has('outer') && has('top');
  const out: Partial<Record<Slot, Box>> = {};
  if (both) {
    out.outer = { x: 0.04, y: 0.05, w: 0.5, h: 0.4, rot: -4 };
    out.top = { x: 0.44, y: 0.1, w: 0.44, h: 0.33, rot: 3 };
  } else {
    const main: Slot = has('outer') ? 'outer' : 'top';
    out[main] = { x: 0.2, y: 0.05, w: 0.54, h: 0.39, rot: -2 };
  }
  out.head = both ? { x: 0.66, y: 0.0, w: 0.28, h: 0.17, rot: 7 } : { x: 0.02, y: 0.02, w: 0.28, h: 0.17, rot: -7 };
  out.bottom = { x: 0.24, y: 0.43, w: 0.46, h: 0.37, rot: 1.5 };
  out.shoes = { x: 0.08, y: 0.79, w: 0.42, h: 0.19, rot: -3 };
  out.accessory = { x: 0.6, y: 0.69, w: 0.34, h: 0.25, rot: 5 };
  return out;
}

/** Reihenfolge beim Übereinanderlegen (unten zuerst). */
const Z: Slot[] = ['bottom', 'outer', 'top', 'shoes', 'accessory', 'head'];

export function OutfitBoard({ items, width, numbered = true }: { items: Product[]; width: number; numbered?: boolean }) {
  const height = Math.round(width * 1.28);
  const sorted = sortHeadToToe(items);
  const boxes = layout(sorted.map((p) => p.slot));
  const stacked = [...sorted].sort((a, b) => Z.indexOf(a.slot) - Z.indexOf(b.slot));

  return (
    <Animated.View entering={FadeIn.duration(300)} style={[styles.board, { width, height }]}>
      <LinearGradient colors={['#F4EFE7', '#E9E1D5']} style={StyleSheet.absoluteFill} />
      {stacked.map((p, i) => {
        const b = boxes[p.slot];
        if (!b) return null;
        const cutout = p.source === 'channel3' || p.source === 'affiliate';
        return (
          // Außen: Einblend-Animation. Innen: Drehung. (Reanimated mag beides nicht am selben View.)
          <Animated.View
            key={p.id}
            entering={ZoomIn.delay(80 + i * 70).duration(320)}
            style={[styles.piece, { left: b.x * width, top: b.y * height, width: b.w * width, height: b.h * height }]}>
            <View style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${b.rot}deg` }] }, cutout ? styles.cutout : styles.print]}>
              <ProductImage
                product={p}
                artSize={Math.round(Math.min(b.w * width, b.h * height) * 0.8)}
                fit={cutout ? 'contain' : 'cover'}
                style={cutout ? [StyleSheet.absoluteFill, styles.cutoutImage] : styles.printImage}
              />
            </View>
          </Animated.View>
        );
      })}
      {/* Nummern liegen über allen Teilen, damit keine verdeckt wird. */}
      {numbered &&
        sorted.map((p, i) => {
          const b = boxes[p.slot];
          if (!b) return null;
          return (
            <Animated.View
              key={`n-${p.id}`}
              entering={FadeIn.delay(400 + i * 60)}
              style={[styles.number, { left: Math.max(4, b.x * width - 6), top: Math.max(4, b.y * height - 6) }]}>
              <T style={styles.numberText}>{i + 1}</T>
            </Animated.View>
          );
        })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  board: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#EFE9E0' },
  piece: { position: 'absolute' },
  print: {
    backgroundColor: colors.white,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  printImage: { position: 'absolute', top: 5, left: 5, right: 5, bottom: 5, borderRadius: 10 },
  cutout: {},
  cutoutImage: { backgroundColor: 'transparent', mixBlendMode: 'multiply' } as object,
  number: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
  numberText: { color: colors.white, fontSize: 13, fontWeight: '800' },
});
