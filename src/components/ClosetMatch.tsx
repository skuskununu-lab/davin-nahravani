/**
 * „Passt zu deinem Kleiderschrank. Damit kannst du 8 neue Outfits erstellen.“ (Davin 26.12., Phase 5)
 * Steht direkt beim Produkt; antippen zeigt die Outfits. Gerechnet wird auf dem Gerät, ohne KI (services/closetLooks.ts).
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { closetFor, closetMatch } from '@/services/closetLooks';
import type { Product } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { LooksSheet } from './LooksSheet';
import { ProductImage } from './ProductImage';
import { T, tap } from './ui';

/** Outfits mit diesem Teil; null = noch nicht gerechnet oder im Schrank fehlt etwas Grundlegendes */
function useClosetMatch(product: Product) {
  const { wardrobe, preferences } = useApp();
  const closet = closetFor(wardrobe, preferences);
  const [found, setFound] = useState<{ id: string; closet: Product[]; looks: Product[][] | null } | null>(null);
  // erst nach dem Anzeigen rechnen: das Ergebnis soll keinen Moment später erscheinen als vorher
  useEffect(() => {
    if (!closet.length) return;
    const timer = setTimeout(() => setFound({ id: product.id, closet, looks: closetMatch(product, closet) }), 0);
    return () => clearTimeout(timer);
  }, [product, closet]);
  return { closet, looks: found?.id === product.id && found.closet === closet ? found.looks : null };
}

/** so viele Outfits sind gleich beim Produkt zu sehen */
const PREVIEW = 3;

/** Mützen und Accessoires ergeben kein eigenes Outfit, sie passen zu einem */
const isExtra = (p: Product) => p.slot === 'head' || p.slot === 'accessory';

export function ClosetMatch({ product }: { product: Product }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { closet, looks } = useClosetMatch(product);
  const [open, setOpen] = useState(false);
  if (!looks) return null;
  if (!looks.length) {
    return (
      <T variant="small" style={styles.full}>
        {t('match.none')}
      </T>
    );
  }
  const count = t(isExtra(product) ? 'match.extra' : 'match.count', { count: looks.length });
  return (
    <>
      <Pressable
        onPress={() => {
          tap();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${t('match.title')}. ${count}`}
        style={({ pressed }) => [styles.full, styles.block, pressed && { opacity: 0.7 }]}
      >
        <View style={styles.text}>
          <View style={{ flex: 1 }}>
            <T style={styles.title}>{t('match.title')}</T>
            <T variant="small">{count}</T>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.inkSoft} />
        </View>
        {/* je Kärtchen die eigenen Teile eines Outfits */}
        <View style={styles.preview}>
          {looks.slice(0, PREVIEW).map((look) => (
            <View key={look.map((p) => p.id).join()} style={styles.combo}>
              {look
                .filter((p) => p.id !== product.id)
                .map((p) => (
                  <ProductImage key={p.id} product={p} artSize={24} style={styles.thumb} fit="contain" cutout />
                ))}
            </View>
          ))}
        </View>
      </Pressable>
      {open && (
        <LooksSheet
          title={t('match.title')}
          subtitle={count}
          looks={looks}
          closet={closet}
          without={product.id}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** nur die Zahl, z. B. zum Vergleichen beim Tauschen */
export function ClosetMatchLine({ product }: { product: Product }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { looks } = useClosetMatch(product);
  if (!looks?.length) return null;
  return (
    <T variant="small" style={styles.line}>
      {t(isExtra(product) ? 'match.shortExtra' : 'match.short', { count: looks.length })}
    </T>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    full: { width: '100%' },
    block: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
    text: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    preview: { flexDirection: 'row', gap: spacing.sm },
    combo: { flex: 1, maxWidth: 120, flexDirection: 'row', borderRadius: radius.sm, overflow: 'hidden' },
    thumb: { flex: 1, height: 48 },
    title: { fontSize: 14, fontWeight: '600', color: colors.ink },
    line: { color: colors.ink, fontWeight: '600', marginTop: 2 },
  }),
);
