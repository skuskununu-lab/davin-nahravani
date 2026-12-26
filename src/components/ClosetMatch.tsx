/**
 * „Passt zu deinem Kleiderschrank. Damit kannst du 8 neue Outfits erstellen.“ (Davin 26.12., Phase 5)
 * Steht direkt beim Produkt; antippen zeigt die Outfits. Gerechnet wird auf dem Gerät, ohne KI (services/closetLooks.ts).
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { closetFor, closetMatch, withAccessory } from '@/services/closetLooks';
import type { Locale, Product } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

import { MiniLook } from './MiniLook';
import { ProductImage } from './ProductImage';
import { Button, T, tap } from './ui';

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
      {open && <LooksSheet product={product} looks={looks} closet={closet} subtitle={count} onClose={() => setOpen(false)} />}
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

function LooksSheet({
  product,
  looks,
  closet,
  subtitle,
  onClose,
}: {
  product: Product;
  looks: Product[][];
  closet: Product[];
  subtitle: string;
  onClose(): void;
}) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((Math.min(width, MAX_CONTENT_WIDTH) - spacing.lg * 2 - spacing.md) / 2);
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="title">{t('match.title')}</T>
            <T variant="small">{subtitle}</T>
          </View>
          <Button title={t('common.close')} variant="secondary" small onPress={onClose} />
        </View>
        <FlatList
          data={looks}
          keyExtractor={(look) => look.map((p) => p.id).join()}
          numColumns={2}
          initialNumToRender={4}
          windowSize={3}
          columnWrapperStyle={{ gap: spacing.md }}
          contentContainerStyle={styles.list}
          renderItem={({ item: look }) => {
            const items = withAccessory(look, closet);
            return (
              <View style={{ width: cardWidth, gap: spacing.xs }}>
                <MiniLook items={items} width={cardWidth} height={Math.round(cardWidth * 1.35)} />
                <T variant="small">
                  {items
                    .filter((p) => p.id !== product.id)
                    .map((p) => p.name[locale])
                    .join(' · ')}
                </T>
              </View>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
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
    sheet: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
    list: {
      padding: spacing.lg,
      paddingTop: 0,
      gap: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
  }),
);
