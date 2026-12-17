/**
 * "Am Model": ein realistisches Foto, auf dem ein Model genau dieses Outfit trägt.
 * Entsteht erst auf Tippen (kostet ein paar Cent) und wird auf dem Handy gespeichert – jedes Outfit wird nur einmal bezahlt.
 * Server: Googles Bild-KI mit dem Gemini-Schlüssel (oder FASHN, falls ein Schlüssel da ist).
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useReducer, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestTryOn } from '@/services/ai';
import { getTryOn, knownTryOn, savedTryOn, tryOnKey, tryOnRunning } from '@/services/tryon/tryonCache';
import type { Outfit } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { Button, T } from './ui';

export function TryOnView({ outfit, width }: { outfit: Outfit; width: number }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { tryOnReady } = useApp();
  const key = tryOnKey(outfit);
  // Foto und „entsteht gerade“ kommen aus dem Speicher (tryonCache) – hier nur neu zeichnen
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const image = knownTryOn(key);
  const running = tryOnRunning(key);
  useEffect(() => {
    let alive = true;
    savedTryOn(key).then((saved) => alive && saved && redraw());
    // Foto entsteht noch (Ansicht kurz gewechselt)? Weiter warten statt neu bezahlen
    tryOnRunning(key)?.then(() => alive && redraw());
    return () => {
      alive = false;
    };
  }, [key]);
  const state: 'idle' | 'loading' | 'error' = running ? 'loading' : failedKey === key ? 'error' : 'idle';

  const start = async () => {
    setFailedKey(null);
    // Shop-Fotos als Adresse, eigene Teile aus dem Kleiderschrank als kleines Foto vom Handy (data:-Adresse)
    const items = outfit.items
      .filter((p) => p.imageUrl?.startsWith('https://') || p.imageUrl?.startsWith('data:image/'))
      .map((p) => ({ src: p.imageUrl!, slot: p.slot, label: `${p.name.de} (${p.colorName.en})` }));
    const job = getTryOn(key, () => requestTryOn(items, outfit.request?.gender === 'men' ? 'men' : 'women', outfit.request?.age));
    redraw();
    const url = await job;
    if (!url) setFailedKey(key);
    redraw();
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
