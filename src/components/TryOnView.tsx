/**
 * "Am Model": ein realistisches Foto, auf dem ein Model genau dieses Outfit trägt.
 * Entsteht erst auf Tippen (kostet ein paar Cent) und wird auf dem Handy gespeichert – jedes Outfit wird nur einmal bezahlt.
 * Server: Googles Bild-KI mit dem Gemini-Schlüssel (oder FASHN, falls ein Schlüssel da ist).
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useReducer, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { requestTryOn } from '@/services/ai';
import { quotaHit, useQuota } from '@/services/quota';
import { sendTryOnReport } from '@/services/report';
import type { ReportReason } from '@/services/reportReasons';
import { dropTryOn, getTryOn, knownTryOn, savedTryOn, tryOnKey, tryOnRunning } from '@/services/tryon/tryonCache';
import type { Outfit } from '@/services/types';
import { track } from '@/services/stats';
import { useApp } from '@/state/AppState';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { ReportSheet } from './ReportSheet';
import { Button, T, tap } from './ui';

export function TryOnView({ outfit, width }: { outfit: Outfit; width: number }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { tryOnReady } = useApp();
  const key = tryOnKey(outfit);
  // Foto und „entsteht gerade“ kommen aus dem Speicher (tryonCache) – hier nur neu zeichnen
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reportedKey, setReportedKey] = useState<string | null>(null);
  const modelQuota = useQuota().quota?.model;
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
    track('tryon_opened');
    setFailedKey(null);
    // Shop-Fotos als Adresse, eigene Teile aus dem Kleiderschrank als kleines Foto vom Handy (data:-Adresse)
    const items = outfit.items
      .filter((p) => p.imageUrl?.startsWith('https://') || p.imageUrl?.startsWith('data:image/'))
      .map((p) => ({ src: p.imageUrl!, slot: p.slot, type: p.type, label: `${p.name.de} (${p.colorName.en})` }));
    const job = getTryOn(key, () => requestTryOn(items, outfit.request?.gender === 'men' ? 'men' : 'women', outfit.request?.age));
    redraw();
    const url = await job;
    // Tageslimit: dafür gibt es die eigene Meldung (LimitSheet), kein „hat nicht geklappt“
    if (!url && !quotaHit()) setFailedKey(key);
    redraw();
  };

  const height = Math.round(width * 1.33);

  // Bild melden (Apple 1.2 / Google Play KI-Inhalte): Meldung an den Posteingang, Bild danach weg vom Handy
  const report = async (reason: ReportReason, note: string): Promise<boolean> => {
    if (!image) return false;
    const ok = await sendTryOnReport({
      reason,
      note: note || undefined,
      image,
      gender: outfit.request?.gender === 'men' ? 'men' : 'women',
      items: outfit.items.map((p) => ({ name: p.name.de, brand: p.brand, url: p.url })),
    });
    if (ok) {
      track('report_sent');
      await dropTryOn(key);
      setReportedKey(key);
      redraw();
    }
    return ok;
  };

  if (image) {
    return (
      <View style={{ width, height, alignSelf: 'center' }}>
        <Image source={{ uri: image }} style={[styles.frame, { width, height }]} contentFit="cover" transition={250} />
        <Pressable
          onPress={() => {
            tap();
            setReporting(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={t('report.button')}
          hitSlop={8}
          style={({ pressed }) => [styles.flag, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="flag-outline" size={13} color="#FFFFFF" />
          <T style={styles.flagText}>{t('report.button')}</T>
        </Pressable>
        <ReportSheet visible={reporting} onClose={() => setReporting(false)} onSend={report} />
      </View>
    );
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
            {reportedKey === key ? t('report.thanks') : state === 'error' ? t('tryon.error') : t('tryon.text')}
          </T>
          <Button
            title={t('tryon.start')}
            onPress={start}
            small
            icon={<Ionicons name="sparkles" size={16} color={colors.onInk} />}
          />
          {/* Tageslimit sichtbar (Davin 21.12.) */}
          {modelQuota && (
            <T variant="small" style={[styles.center, styles.quota]}>
              {modelQuota.unlimited
                ? t('limits.admin')
                : modelQuota.remaining > 0
                  ? t('limits.modelLeft', { count: modelQuota.remaining, limit: modelQuota.limit })
                  : t('limits.modelNone')}
            </T>
          )}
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
    quota: { color: colors.muted, fontSize: 12 },
    flag: {
      position: 'absolute',
      right: spacing.sm,
      bottom: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: 'rgba(0,0,0,0.45)',
    },
    flagText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  }),
);
