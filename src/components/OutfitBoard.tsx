/**
 * Die Outfit-Übersicht: alle Teile freigestellt an einem "unsichtbaren Körper"
 * (Plätze und echte Größen: siehe bodyLayout.ts):
 *   Mütze oben · Oberteil · Jacke offen darüber (Oberteil schaut in der Mitte raus)
 *   · Hose darunter (Oberteil liegt knapp über dem Bund) · Schuhe unten · Tasche daneben.
 *
 * Freigestellte Bilder: Channel3-Shopfotos werden auf dem Gerät freigestellt (keyCutout.ts), Demo-Fotos über /api/cutout.
 * Klappt das Freistellen eines Shopfotos nicht, liegt nie ein gerahmtes Foto auf der Fläche (Regel 6p, Davin 21.12.):
 * das Teil wird nicht gezeigt und über onUncuttable durch ein anderes geprüftes Teil ersetzt.
 * Jedes Teil hat eine Nummer – darunter steht die Liste mit denselben Nummern.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View, type ImageStyle, type ViewStyle } from 'react-native';
import Animated, { FadeIn, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { Product } from '@/services/types';
import { makeStyles, radius, useColors } from '@/theme';
import { packshotOf } from '@/data/photos';
import { cutoutUri } from '@/utils/api';
import { cutoutKey } from '@/utils/cutoutPins';
import { cutoutShape, type CutoutShape } from '@/utils/cutoutShape';
import { needsKeying } from '@/utils/keyCutout';
import { releaseTurns } from '@/utils/inTurn';
import { isCropped, keyedImageUri } from '@/utils/keyedImage';

import { bodyLayout, type PlacedPiece } from './bodyLayout';
import { sortHeadToToe } from './pieces';
import { ProductImage } from './ProductImage';
import { T } from './ui';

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

/** Platz einer Nummer (Kreis ca. 24 px + Abstand) */
const BADGE = 28;

export function OutfitBoard({
  items,
  width,
  height: fixedHeight,
  numbered = true,
  compact = false,
  onUncuttable,
  onCropped,
}: {
  items: Product[];
  width: number;
  height?: number;
  numbered?: boolean;
  /** kleine Vorschau (ohne Animation, ohne Hinweise) */
  compact?: boolean;
  /** Shopfoto lässt sich nicht freistellen → Teil ersetzen */
  onUncuttable?(product: Product): void;
  /** Schuh schon auf dem Shop-Foto abgeschnitten oder helles Teil kaputt → ersetzen; false = kein Ersatz, dann bleibt es zu sehen */
  onCropped?(product: Product): Promise<boolean>;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const height = fixedHeight ?? Math.round(width * 1.3);
  const sorted = sortHeadToToe(items);
  const [aspects, setAspects] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  /** angeschnittene Schuhe: true = Ersatz wird gerade gesucht (so lange nicht zeigen), false = es gibt keinen */
  const [replacing, setReplacing] = useState<Record<string, boolean>>({});
  // Packshots liegen fest in der App (Größe bekannt), sonst wird übers Netz freigestellt.
  const cutSource = (p: Product) => (packshotOf(p) ? 'local' : cutoutUri(p) ? 'server' : null);
  const known: Record<string, number> = { ...aspects };
  sorted.forEach((p) => {
    const ps = packshotOf(p);
    if (ps) known[p.id] = ps.aspect;
  });
  // Live-Shopfotos, die sich nicht freistellen lassen, werden ausgeblendet statt gerahmt (Regel 6p)
  const hidden = (p: Product) => !!replacing[p.id] || (!!failed[p.id] && needsKeying(p.source));
  const photos = new Set(sorted.filter((p) => !cutSource(p) || (failed[p.id] && !hidden(p))).map((p) => p.id));
  const shapes: Record<string, CutoutShape | undefined> = {};
  sorted.forEach((p) => {
    const uri = (p.slot === 'outer' || p.slot === 'top') && needsKeying(p.source) && cutoutUri(p);
    if (uri) shapes[p.id] = cutoutShape(cutoutKey(uri, false));
  });
  const padding = compact ? Math.round(width * 0.06) : undefined;
  const placed = bodyLayout(sorted, { width, height, padding }, known, photos, shapes);
  const waiting = sorted.some((p) => cutSource(p) === 'server' && !failed[p.id] && !aspects[p.id]);
  // alles zu sehen: jetzt dürfen die Bilder der anderen Looks weiterrechnen (inTurn.ts), am Bild ändert das nichts
  useEffect(() => {
    if (!waiting) releaseTurns();
  }, [waiting]);
  // Nummern-Plätze: liegt eine Nummer auf einer anderen, rutscht sie nach unten (Regel 6g)
  const badges: { id: string; left: number; top: number }[] = [];
  sorted.forEach((p) => {
    const pp = placed.find((x) => x.product.id === p.id);
    if (!pp) return;
    // Oberteil unter der offenen Jacke: Nummer mitten auf den sichtbaren Streifen, nicht neben die Jacke
    // (Davin 17.12.: „2“ saß links neben der „1“ bzw. auf einem Rest neben dem Mantel)
    const underOpen = p.slot === 'top' && placed.some((x) => x.product.slot === 'outer' && x.open > 0);
    const left = Math.max(4, Math.min(width - 28, underOpen ? pp.x + pp.w / 2 - BADGE / 2 : pp.x - pp.open - 8));
    let top = Math.max(4, Math.min(height - 28, underOpen ? pp.y + pp.h * 0.12 : pp.y - 6));
    while (badges.some((b) => Math.abs(b.left - left) < BADGE && Math.abs(b.top - top) < BADGE) && top < height - 28) {
      top = Math.min(height - 28, top + BADGE);
    }
    badges.push({ id: p.id, left, top });
  });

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
      {placed.map((pp, i) => {
        if (hidden(pp.product)) return null;
        // im Spalt der offenen Jacke geht hinter dem Oberteil ihr Kragen oder ihre Kapuze weiter
        const jacket = pp.product.slot === 'top' ? placed.find((x) => x.open > 0 && x.neckH > 0) : undefined;
        return (
          <React.Fragment key={pp.product.id}>
            {jacket && !hidden(jacket.product) && <NeckBack jacket={jacket} still={compact} />}
            {/* Außen: Einblenden und weiches Verschieben, sobald die echte Bildgröße bekannt ist. */}
            <Animated.View
              entering={compact ? undefined : ZoomIn.delay(80 + i * 70).duration(320)}
              layout={compact ? undefined : LinearTransition.duration(250)}
              style={[styles.piece, { left: pp.x, top: pp.y, width: pp.w, height: pp.h }]}
            >
              <Piece
                product={pp.product}
                w={pp.w}
                h={pp.h}
                open={photos.has(pp.product.id) ? 0 : pp.open}
                cut={pp.cut}
                clip={pp.clip}
                low={pp.low}
                asPhoto={photos.has(pp.product.id)}
                onSize={(aspect) => setAspects((a) => (a[pp.product.id] === aspect ? a : { ...a, [pp.product.id]: aspect }))}
                onFail={() => {
                  if (failed[pp.product.id]) return;
                  setFailed((f) => ({ ...f, [pp.product.id]: true }));
                  if (needsKeying(pp.product.source)) onUncuttable?.(pp.product);
                }}
                onCropped={() => {
                  const { id } = pp.product;
                  if (!onCropped || id in replacing) return;
                  setReplacing((r) => ({ ...r, [id]: true }));
                  void onCropped(pp.product).then((done) => {
                    if (!done) setReplacing((r) => ({ ...r, [id]: false }));
                  });
                }}
              />
            </Animated.View>
          </React.Fragment>
        );
      })}
      {/* Nummern liegen über allen Teilen, damit keine verdeckt wird. */}
      {numbered &&
        sorted.map((p, i) => {
          const badge = badges.find((b) => b.id === p.id);
          if (!badge) return null;
          return (
            <Animated.View
              key={`n-${p.id}`}
              entering={FadeIn.delay(400 + i * 60)}
              layout={LinearTransition.duration(250)}
              style={[styles.number, { left: badge.left, top: badge.top }]}
            >
              <T style={styles.numberText}>{i + 1}</T>
            </Animated.View>
          );
        })}
      {/* nur, wenn es wirklich dauert: sind die Bilder schon da, blitzt der Hinweis nicht kurz auf */}
      {waiting && !compact && (
        <Animated.View entering={FadeIn.delay(900)} style={styles.status} pointerEvents="none">
          <T style={styles.statusText}>{t('results.cutting')}</T>
        </Animated.View>
      )}
    </Animated.View>
  );
}

/**
 * Rückseite von Kragen oder Kapuze im Spalt der offenen Jacke (Davin 24.12.: Kapuze war senkrecht durchgeschnitten):
 * der mittlere Streifen des Jackenbilds, auf die Breite des Spalts gezogen. Davor liegt das Oberteil.
 */
function NeckBack({ jacket, still }: { jacket: PlacedPiece; still?: boolean }) {
  const styles = useStyles();
  const keyed = useKeyed(cutoutUri(jacket.product), false);
  if (!keyed?.uri) return null;
  const { cut, open, neckHalf, neckH } = jacket;
  const half = neckHalf + open;
  const stretch = half / neckHalf;
  return (
    <Animated.View
      entering={still ? undefined : FadeIn.delay(300)}
      style={[styles.piece, styles.clipped, { left: jacket.x + cut - half, top: jacket.y, width: 2 * half, height: neckH }]}
    >
      <Image
        source={{ uri: keyed.uri }}
        style={{ position: 'absolute', left: half - cut * stretch, top: 0, width: jacket.w * stretch, height: jacket.h }}
        contentFit="fill"
      />
    </Animated.View>
  );
}

function Piece({
  product,
  w,
  h,
  open,
  cut,
  clip,
  low,
  asPhoto,
  onSize,
  onFail,
  onCropped,
}: {
  product: Product;
  w: number;
  h: number;
  /** offene Jacke: so weit gehen die Hälften auseinander (px) */
  open: number;
  /** …und hier (px von links) ist sie geteilt */
  cut: number;
  /** Oberteil unter offener Jacke: nur so breit zeigen (px, mittig), der Rest liegt darunter; 0 = ganz */
  clip: number;
  low: number;
  asPhoto: boolean;
  onSize(aspect: number): void;
  onFail(): void;
  onCropped(): void;
}) {
  const styles = useStyles();
  const packshot = packshotOf(product);
  const uri = packshot ? null : cutoutUri(product);
  // Live-Shopfotos liegen auf grauem Grund → auf dem Gerät freistellen
  const live = !!uri && needsKeying(product.source);
  const keyed = useKeyed(live ? uri : null, product.slot === 'shoes');
  const keyFailed = live && keyed !== null && !keyed.uri;
  useEffect(() => {
    if (keyFailed) onFail();
  }, [keyFailed, onFail]);
  const cropped = live && !!keyed?.uri && isCropped(uri, product.slot === 'shoes');
  useEffect(() => {
    if (cropped) onCropped();
  }, [cropped, onCropped]);
  // Teil ohne ladbares Foto: nichts zeigen statt einer Karte mit Zeichnung (Davin 21.12.: keine Teile ohne echtes Bild)
  const [missing, setMissing] = useState(false);
  const onMissing = useCallback(() => setMissing(true), []);

  if (missing) return null;

  // Kein Freisteller möglich → normales Foto als kleiner Abzug
  if ((!packshot && !uri) || asPhoto) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.print]}>
        <ProductImage
          product={product}
          artSize={Math.round(Math.min(w, h) * 0.8)}
          fit="cover"
          style={styles.printImage}
          onMissing={onMissing}
        />
      </View>
    );
  }

  // wird noch freigestellt
  if (live && !keyed?.uri) return null;

  const image = (style: ImageStyle) => (
    <Image
      source={packshot ? packshot.source : { uri: live ? keyed!.uri! : uri! }}
      style={style}
      contentFit="contain"
      transition={packshot ? 0 : 250}
      recyclingKey={`${product.id}-cut`}
      onLoad={(e) => {
        const { width: iw, height: ih } = e.source;
        if (iw > 0 && ih > 0) onSize(Math.round((ih / iw) * 100) / 100);
      }}
      onError={onFail}
      accessibilityLabel={product.name.de}
    />
  );

  /** Ausschnitt des Bildes; der Schatten liegt außen und folgt dem Ausschnitt (sonst sieht man seinen Kasten-Rand) */
  const part = (from: number, width: number, shift = 0, height = h) => (
    <View style={[styles.half, dropShadow, { left: from + shift, width, height }]}>
      <View style={styles.clip}>{image({ position: 'absolute', left: -from, top: 0, width: w, height: h })}</View>
    </View>
  );
  if (open > 0) {
    // Offene Jacke: linke und rechte Hälfte etwas auseinander, das Oberteil schaut in der Mitte raus.
    return (
      <>
        {part(0, cut, -open)}
        {part(cut, w - cut, open)}
      </>
    );
  }
  if ((clip > 0 && clip < w) || low > 0) return part(clip > 0 ? (w - clip) / 2 : 0, clip || w, 0, low || h);

  return <View style={[StyleSheet.absoluteFill, dropShadow]}>{image(StyleSheet.absoluteFill as ImageStyle)}</View>;
}

/** Freigestelltes Live-Foto: null = wird noch gemacht, { uri: null } = klappt nicht. */
function useKeyed(url: string | null, shoes: boolean): { uri: string | null } | null {
  const [result, setResult] = useState<{ url: string; uri: string | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    keyedImageUri(url, shoes).then((uri) => {
      if (alive) setResult({ url, uri });
    });
    return () => {
      alive = false;
    };
  }, [url, shoes]);
  return url && result?.url === url ? result : null;
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    board: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.board },
    boardCompact: { borderRadius: radius.md },
    piece: { position: 'absolute' },
    half: { position: 'absolute', top: 0 },
    clip: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
    clipped: { overflow: 'hidden' },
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
