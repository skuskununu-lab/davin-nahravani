/**
 * Bild eines Teils: echtes Produktfoto aus dem Shop (oder dein eigenes Foto).
 * Fehlt ein Foto (Demo-Produkte) oder lädt es nicht, zeigen wir die Zeichnung.
 */
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Product } from '@/services/types';
import { makeStyles } from '@/theme';

import { packshotOf } from '@/data/photos';
import { cutoutUri } from '@/utils/api';

import { GarmentArt } from './GarmentArt';

interface Props {
  product: Product;
  /** Größe der Zeichnung, falls kein Foto da ist */
  artSize: number;
  style?: StyleProp<ViewStyle>;
  /** "contain" für Shop-Fotos (freigestellt, ganzes Teil sichtbar), sonst "cover" */
  fit?: 'contain' | 'cover';
  /** freigestelltes Bild auf ruhigem Hintergrund zeigen (wenn möglich) */
  cutout?: boolean;
  /** Foto fehlt oder lädt auch nach neuen Versuchen nicht (dann käme nur die Zeichnung) */
  onMissing?: () => void;
}

/** Lädt ein Shop-Foto nicht (Shop-Server lehnt kurz ab), zweimal neu versuchen statt sofort die Zeichnung zu zeigen */
const RETRY_MS = [800, 2000];

export function ProductImage({ product, artSize, style, fit, cutout, onMissing }: Props) {
  const styles = useStyles();
  const [failed, setFailed] = useState(false);
  const [cutFailed, setCutFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = (give: () => void) => {
    if (attempt >= RETRY_MS.length) return give();
    setTimeout(() => setAttempt((a) => a + 1), RETRY_MS[attempt]);
  };
  const missing = !packshotOf(product) && (!product.imageUrl || failed);
  useEffect(() => {
    if (missing) onMissing?.();
  }, [missing, onMissing]);
  const packshot = packshotOf(product);
  const cutUri = cutout && !cutFailed ? cutoutUri(product) : null;
  const hasPhoto = !!product.imageUrl && !failed;
  if (packshot) {
    // Sauberes Produktfoto, fest in der App – ganz sichtbar auf ruhigem Grund
    return (
      <View style={[styles.box, styles.cutBox, style]}>
        <Image source={packshot.source} style={styles.cutImage} contentFit="contain" accessibilityLabel={product.name.de} />
      </View>
    );
  }
  if (cutUri) {
    return (
      <View style={[styles.box, styles.cutBox, style]}>
        <Image
          source={{ uri: cutUri }}
          style={styles.cutImage}
          contentFit="contain"
          transition={150}
          key={`cut-${attempt}`}
          recyclingKey={`${product.id}-cut`}
          onError={() =>
            retry(() => {
              setCutFailed(true);
              // Live-Fotos: Freisteller und Foto sind dieselbe Adresse – dann nicht noch einmal von vorn
              if (cutUri === product.imageUrl) setFailed(true);
              setAttempt(0);
            })
          }
          accessibilityLabel={product.name.de}
        />
      </View>
    );
  }
  return (
    <View style={[styles.box, hasPhoto && styles.photoBox, style]}>
      {hasPhoto ? (
        <Image
          source={{ uri: product.imageUrl }}
          style={StyleSheet.absoluteFill}
          contentFit={fit ?? (product.source === 'channel3' || product.source === 'affiliate' ? 'contain' : 'cover')}
          transition={150}
          key={`photo-${attempt}`}
          recyclingKey={product.id}
          onError={() => retry(() => setFailed(true))}
          accessibilityLabel={product.name.de}
        />
      ) : (
        <GarmentArt type={product.type} color={product.colorHex} size={artSize} />
      )}
    </View>
  );
}

export function hasPhotos(items: Product[]): boolean {
  return items.some((p) => !!p.imageUrl);
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    box: {
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      backgroundColor: colors.surfaceMuted,
    },
    photoBox: { backgroundColor: colors.white },
    cutBox: { backgroundColor: colors.board },
    cutImage: { position: 'absolute', top: 8, left: 8, right: 8, bottom: 8 },
  }),
);
