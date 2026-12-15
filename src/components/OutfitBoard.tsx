/**
 * Die Outfit-Übersicht: alle Teile freigestellt und so übereinandergelegt,
 * wie man ein Outfit auf dem Boden auslegt (Flat-Lay von oben):
 *   Mütze oben · Pullover · Jacke offen darüber (Pullover schaut in der Mitte raus)
 *   · Hose darunter (Pullover liegt über dem Bund) · Schuhe unten · Tasche daneben.
 *
 * Freigestellte Bilder: Channel3-Shopfotos direkt, Demo-Fotos über /api/cutout.
 * Klappt das Freistellen nicht, liegt das Foto als kleiner Abzug auf der Fläche.
 * Jedes Teil hat eine Nummer – darunter steht die Liste mit denselben Nummern.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Platform, StyleSheet, View, type ImageStyle, type ViewStyle } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { Product, Slot } from '@/services/types';
import { makeStyles, radius, useColors } from '@/theme';
import { cutoutUri } from '@/utils/api';

import { sortHeadToToe } from './pieces';
import { ProductImage } from './ProductImage';
import { T } from './ui';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  /** wo im Kasten das Bild sitzt (Kragen oben, Bund oben …) */
  align: 'top' | 'center' | 'bottom';
}

/**
 * Positionen als Anteil der Fläche (0–1). Die Größen sind so gewählt,
 * dass die Teile zueinander passen (Hose etwa so breit wie der Pullover usw.).
 */
export function boardLayout(slots: Slot[], outerCut = true): Partial<Record<Slot, Box>> {
  const has = (s: Slot) => slots.includes(s);
  // Jacke nur dann offen über das Oberteil legen, wenn sie freigestellt ist –
  // ein Foto-Abzug würde das Oberteil sonst verdecken.
  const layered = has('outer') && has('top') && outerCut;
  const sideBySide = has('outer') && has('top') && !outerCut;
  const dy = has('head') ? 0.08 : 0.02; // Platz für die Mütze
  const out: Partial<Record<Slot, Box>> = {};
  if (has('head')) out.head = { x: 0.37, y: 0.01, w: 0.26, h: 0.12, rot: -5, align: 'center' };
  if (layered) {
    out.top = { x: 0.29, y: dy + 0.03, w: 0.42, h: 0.31, rot: 0, align: 'top' };
    out.outer = { x: 0.12, y: dy, w: 0.76, h: 0.38, rot: 0, align: 'top' };
  } else if (sideBySide) {
    out.outer = { x: 0.03, y: dy, w: 0.48, h: 0.34, rot: -4, align: 'top' };
    out.top = { x: 0.5, y: dy + 0.03, w: 0.46, h: 0.31, rot: 3, align: 'top' };
  } else {
    const main: Slot = has('outer') ? 'outer' : 'top';
    out[main] = { x: 0.2, y: dy, w: 0.6, h: 0.35, rot: 0, align: 'top' };
  }
  const bottomY = dy + (layered ? 0.32 : 0.3);
  out.bottom = { x: 0.27, y: bottomY, w: 0.46, h: Math.min(0.44, 0.8 - bottomY + 0.02), rot: 0, align: 'top' };
  out.shoes = { x: 0.31, y: 0.8, w: 0.38, h: 0.18, rot: -3, align: 'center' };
  out.accessory = { x: 0.69, y: 0.5, w: 0.28, h: 0.22, rot: 9, align: 'center' };
  return out;
}

/** Was liegt oben? (unten zuerst gezeichnet) */
const Z: Slot[] = ['bottom', 'top', 'outer', 'accessory', 'shoes', 'head'];

/** Wie weit die offene Jacke links/rechts auseinanderliegt (Anteil der Breite). */
const OPEN = 0.085;

const dropShadow: ViewStyle = Platform.select({
  web: { filter: 'drop-shadow(0px 6px 8px rgba(40,30,20,0.22))' } as ViewStyle,
  default: {
    // iOS: Schatten folgt der Form des freigestellten Teils
    shadowColor: '#2A1E14',
    shadowOpacity: 0.24,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 5 },
  },
}) as ViewStyle;

export function OutfitBoard({
  items,
  width,
  height: fixedHeight,
  numbered = true,
  compact = false,
}: {
  items: Product[];
  width: number;
  height?: number;
  numbered?: boolean;
  /** kleine Vorschau (ohne Animation, ohne Hinweise) */
  compact?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const height = fixedHeight ?? Math.round(width * 1.3);
  const sorted = sortHeadToToe(items);
  const outer = sorted.find((p) => p.slot === 'outer');
  const outerCut = !outer || !!cutoutUri(outer);
  const boxes = boardLayout(
    sorted.map((p) => p.slot),
    outerCut,
  );
  const stacked = [...sorted].sort((a, b) => Z.indexOf(a.slot) - Z.indexOf(b.slot));
  const hasTopUnder = outerCut && sorted.some((p) => p.slot === 'top');
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const waiting = sorted.some((p) => cutoutUri(p) && !loaded[p.id]);

  return (
    <Animated.View
      entering={compact ? undefined : FadeIn.duration(300)}
      style={[styles.board, compact && styles.boardCompact, { width, height }]}
    >
      <LinearGradient colors={[colors.board, colors.boardShade]} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0)']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 0.7 }}
        style={StyleSheet.absoluteFill}
      />
      {stacked.map((p, i) => {
        const b = boxes[p.slot];
        if (!b) return null;
        const frame = { left: b.x * width, top: b.y * height, width: b.w * width, height: b.h * height };
        return (
          // Außen: Einblenden. Innen: Drehung. (Reanimated mag beides nicht am selben View.)
          <Animated.View
            key={p.id}
            entering={compact ? undefined : ZoomIn.delay(80 + i * 70).duration(320)}
            style={[styles.piece, frame]}
          >
            <Piece
              product={p}
              box={b}
              w={frame.width}
              h={frame.height}
              openJacket={p.slot === 'outer' && hasTopUnder}
              onLoad={() => setLoaded((l) => (l[p.id] ? l : { ...l, [p.id]: true }))}
            />
          </Animated.View>
        );
      })}
      {/* Nummern liegen über allen Teilen, damit keine verdeckt wird. */}
      {numbered &&
        sorted.map((p, i) => {
          const b = boxes[p.slot];
          if (!b) return null;
          const open = p.slot === 'outer' && hasTopUnder ? OPEN * width : 0;
          return (
            <Animated.View
              key={`n-${p.id}`}
              entering={FadeIn.delay(400 + i * 60)}
              style={[styles.number, { left: Math.max(4, b.x * width - open - 4), top: Math.max(4, b.y * height + 2) }]}
            >
              <T style={styles.numberText}>{i + 1}</T>
            </Animated.View>
          );
        })}
      {waiting && !compact && (
        <View style={styles.status} pointerEvents="none">
          <T style={styles.statusText}>{t('results.cutting')}</T>
        </View>
      )}
    </Animated.View>
  );
}

function Piece({
  product,
  box,
  w,
  h,
  openJacket,
  onLoad,
}: {
  product: Product;
  box: Box;
  w: number;
  h: number;
  openJacket: boolean;
  onLoad(): void;
}) {
  const styles = useStyles();
  const uri = cutoutUri(product);
  const [failed, setFailed] = useState(false);

  // Kein Freisteller möglich → Foto als kleiner Abzug (leicht gedreht)
  if (!uri || failed) {
    return (
      <View
        style={[StyleSheet.absoluteFill, styles.print, { transform: [{ rotate: `${box.rot || (openJacket ? -3 : 2)}deg` }] }]}
      >
        <ProductImage product={product} artSize={Math.round(Math.min(w, h) * 0.8)} fit="cover" style={styles.printImage} />
      </View>
    );
  }

  const image = (style: ImageStyle) => (
    <Image
      source={{ uri }}
      style={style}
      contentFit="contain"
      contentPosition={box.align}
      transition={250}
      recyclingKey={`${product.id}-cut`}
      onLoad={onLoad}
      onError={() => {
        setFailed(true);
        onLoad();
      }}
      accessibilityLabel={product.name.de}
    />
  );

  if (openJacket) {
    // Offene Jacke: linke und rechte Hälfte etwas auseinander, der Pullover schaut in der Mitte raus.
    const half = w / 2;
    return (
      <>
        <View style={[styles.half, dropShadow, { left: -OPEN * w, width: half, height: h, transform: [{ rotate: '-2deg' }] }]}>
          <View style={styles.clip}>{image({ position: 'absolute', left: 0, top: 0, width: w, height: h })}</View>
        </View>
        <View
          style={[styles.half, dropShadow, { left: half + OPEN * w, width: half, height: h, transform: [{ rotate: '2deg' }] }]}
        >
          <View style={styles.clip}>{image({ position: 'absolute', left: -half, top: 0, width: w, height: h })}</View>
        </View>
      </>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFill, dropShadow, { transform: [{ rotate: `${box.rot}deg` }] }]}>
      {image(StyleSheet.absoluteFill as ImageStyle)}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    board: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.board },
    boardCompact: { borderRadius: radius.md },
    piece: { position: 'absolute' },
    half: { position: 'absolute', top: 0 },
    clip: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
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
    number: {
      position: 'absolute',
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.surface,
    },
    numberText: { color: colors.onInk, fontSize: 12, fontWeight: '800' },
    status: {
      position: 'absolute',
      bottom: 10,
      alignSelf: 'center',
      backgroundColor: 'rgba(22,21,26,0.6)',
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      paddingVertical: 5,
    },
    statusText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  }),
);
