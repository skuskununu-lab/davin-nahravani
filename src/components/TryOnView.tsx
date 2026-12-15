/**
 * "Am Model": ein echtes Foto, auf dem ein Model genau dieses Outfit trägt.
 * Braucht FASHN_API_KEY auf dem Server – ohne Schlüssel erklärt die Karte, was fehlt.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestTryOn } from '@/services/ai';
import type { Outfit } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { Button, T } from './ui';

// Fertige Fotos merken, damit sie nicht doppelt bezahlt werden
const done = new Map<string, string>();

export function TryOnView({ outfit, width }: { outfit: Outfit; width: number }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { tryOnReady } = useApp();
  const key = outfit.items.map((p) => p.id).join('|');
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const image = done.get(key) ?? null;

  const start = async () => {
    setState('loading');
    const items = outfit.items.filter((p) => p.imageUrl?.startsWith('https://')).map((p) => ({ src: p.imageUrl!, slot: p.slot }));
    const url = await requestTryOn(items, outfit.request?.gender === 'men' ? 'men' : 'women');
    if (url) {
      done.set(key, url);
      setState('idle'); // neu zeichnen → Foto aus `done`
    } else setState('error');
  };

  const height = Math.round(width * 1.33);

  if (image) {
    return <Image source={{ uri: image }} style={[styles.frame, { width, height }]} contentFit="cover" transition={250} />;
  }

  return (
    <View style={[styles.frame, styles.empty, { width, minHeight: Math.round(width * 0.8) }]}>
      <Ionicons name="body-outline" size={40} color={colors.muted} />
      {!tryOnReady ? (
        <>
          <T variant="title" style={styles.center}>
            {t('tryon.offTitle')}
          </T>
          <T variant="small" style={styles.center}>
            {t('tryon.offText')}
          </T>
        </>
      ) : state === 'loading' ? (
        <>
          <ActivityIndicator color={colors.ink} />
          <T variant="small" style={styles.center}>
            {t('tryon.loading')}
          </T>
        </>
      ) : (
        <>
          <T variant="small" style={styles.center}>
            {state === 'error' ? t('tryon.error') : t('tryon.text')}
          </T>
          <Button
            title={t('tryon.start')}
            onPress={start}
            small
            icon={<Ionicons name="sparkles" size={16} color={colors.onInk} />}
          />
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    frame: { borderRadius: radius.lg, backgroundColor: colors.board, overflow: 'hidden', alignSelf: 'center' },
    empty: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
    center: { textAlign: 'center' },
  }),
);
