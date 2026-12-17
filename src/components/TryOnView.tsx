/**
 * "Am Model": ein realistisches Foto, auf dem ein Model genau dieses Outfit trägt.
 * Entsteht erst auf Tippen (kostet ein paar Cent) und wird auf dem Handy gespeichert – jedes Outfit wird nur einmal bezahlt.
 * Server: Googles Bild-KI mit dem Gemini-Schlüssel (oder FASHN, falls ein Schlüssel da ist).
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestTryOn } from '@/services/ai';
import type { Outfit } from '@/services/types';
import { useApp } from '@/state/AppState';
import { loadJson, saveJson } from '@/state/storage';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { Button, T } from './ui';

// Fertige Fotos merken, damit sie nicht doppelt bezahlt werden (auch nach einem Neustart der App)
const done = new Map<string, string>();
const STORE = 'ob.tryon.v1';
/** Bilder sind groß (~0,5–1,5 MB) → nur die letzten paar auf dem Handy behalten */
const KEEP = 4;
let loaded: Promise<void> | null = null;
function loadSaved(): Promise<void> {
  loaded ??= loadJson<{ key: string; image: string }[]>(STORE, []).then((list) =>
    list.forEach((e) => !done.has(e.key) && done.set(e.key, e.image)),
  );
  return loaded;
}
async function remember(key: string, image: string) {
  done.set(key, image);
  const list = await loadJson<{ key: string; image: string }[]>(STORE, []);
  await saveJson(STORE, [{ key, image }, ...list.filter((e) => e.key !== key)].slice(0, KEEP)).catch(() => {});
}

export function TryOnView({ outfit, width }: { outfit: Outfit; width: number }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { tryOnReady } = useApp();
  const key = outfit.items.map((p) => p.id).join('|');
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    loadSaved().then(() => alive && done.has(key) && setTick((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [key]);
  const image = done.get(key) ?? null;

  const start = async () => {
    setState('loading');
    const items = outfit.items
      .filter((p) => p.imageUrl?.startsWith('https://'))
      .map((p) => ({ src: p.imageUrl!, slot: p.slot, label: `${p.name.de} (${p.colorName.en})` }));
    const url = await requestTryOn(items, outfit.request?.gender === 'men' ? 'men' : 'women', outfit.request?.age);
    if (url) {
      await remember(key, url);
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
