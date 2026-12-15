/**
 * Bild eines Teils: echtes Produktfoto aus dem Shop (oder dein eigenes Foto).
 * Fehlt ein Foto (Demo-Produkte) oder lädt es nicht, zeigen wir die Zeichnung.
 */
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Product } from '@/services/types';
import { colors } from '@/theme';

import { GarmentArt } from './GarmentArt';

interface Props {
  product: Product;
  /** Größe der Zeichnung, falls kein Foto da ist */
  artSize: number;
  style?: StyleProp<ViewStyle>;
  /** "cover" für eigene Fotos, "contain" für Shop-Fotos (ganzes Teil sichtbar) */
  fit?: 'contain' | 'cover';
}

export function ProductImage({ product, artSize, style, fit }: Props) {
  const [failed, setFailed] = useState(false);
  const hasPhoto = !!product.imageUrl && !failed;
  return (
    <View style={[styles.box, hasPhoto && styles.photoBox, style]}>
      {hasPhoto ? (
        <Image
          source={{ uri: product.imageUrl }}
          style={StyleSheet.absoluteFill}
          contentFit={fit ?? (product.source === 'own' ? 'cover' : 'contain')}
          transition={150}
          recyclingKey={product.id}
          onError={() => setFailed(true)}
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

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surfaceMuted },
  photoBox: { backgroundColor: colors.white },
});
