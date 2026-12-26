/**
 * Kleidungs-Scan (Davin 26.12., Phase 4): ein Teil fotografieren, der Rest ist schon eingetragen.
 * 1. Licht und Schärfe misst das Gerät selbst, ein unbrauchbares Foto geht gar nicht erst zur KI.
 * 2. Die KI schaut sich das Foto einmal an: Taugt es, was ist es, welche Farbe, welcher Stoff …
 * 3. Das Teil wird auf dem Gerät freigestellt (CutoutMaker, kostenlos).
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CutoutMaker } from '@/components/CutoutMaker';
import { ScanCamera, type ScanPhoto } from '@/components/ScanCamera';
import { ScanResult, type ScannedPiece } from '@/components/ScanResult';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Button, T } from '@/components/ui';
import { postApi } from '@/services/api';
import { closetFor, countCloset } from '@/services/closetLooks';
import { measuredProblem, type GarmentScan, type PhotoCheck, type PhotoProblem, type Shade } from '@/services/scan';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';
import { pngToWebp, shrinkImage } from '@/utils/images';
import { askPhotoConsent } from '@/utils/photoConsent';

/** länger wartet niemand auf die Erkennung – danach selbst ausfüllen */
const DETECT_TIMEOUT_MS = 25_000;
/** … so lange aufs Freistellen (beim ersten Mal wird dafür einmal das Modell geladen, etwa 7 MB) */
const CUTOUT_TIMEOUT_MS = 45_000;
/** … und so lange auf Licht und Schärfe: danach entscheidet die KI allein, ob das Foto taugt */
const CHECK_TIMEOUT_MS = 2_500;

async function detect(base64: string): Promise<GarmentScan | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), DETECT_TIMEOUT_MS);
  try {
    // postApi(): auf dem Handy zeigt das auf den echten Server (ein relativer Pfad ging dort ins Leere)
    const res = await postApi('/api/wardrobe-detect', { imageBase64: base64 }, abort.signal);
    if (!res.ok) return null;
    return ((await res.json()) as { detection?: GarmentScan }).detection ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default function WardrobeAddScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { addWardrobeItem, updateWardrobeItem, wardrobe, request, preferences } = useApp();

  const [photo, setPhoto] = useState<{ id: number; uri: string } | null>(null);
  /** Foto wird verkleinert, gemessen oder gerade von der KI angesehen */
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<PhotoProblem | null>(null);
  const [scan, setScan] = useState<GarmentScan | null>(null);
  /** freigestelltes Bild zu Foto `id`; uri null = hat nicht geklappt */
  const [cut, setCut] = useState<{ id: number; uri: string | null; colors: Shade[] } | null>(null);
  /** erst wenn jemand wirklich scannt, wird das Modell zum Freistellen geladen */
  const [cutting, setCutting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** dieses Foto zählt: Antworten zu einem verworfenen Foto kommen nirgends mehr an */
  const current = useRef(0);
  const waiting = useRef<{ id: number; done(check: PhotoCheck | null): void } | null>(null);
  /** gespeichert, bevor das Freistellen fertig war: Foto → Teil im Schrank */
  const late = useRef(new Map<number, string>());

  const onCheck = useCallback((id: number, check: PhotoCheck) => {
    if (waiting.current?.id === id) waiting.current.done(check);
  }, []);
  const onCut = useCallback(
    async (id: number, png: string | null, shades: Shade[]) => {
      const uri = png && (await pngToWebp(png).catch(() => png));
      const item = late.current.get(id);
      if (item && uri) updateWardrobeItem(item, { cutout: uri });
      setCut((prev) => (id !== current.current || (prev?.id === id && !uri) ? prev : { id, uri, colors: shades }));
    },
    [updateWardrobeItem],
  );
  const photoId = photo?.id;
  const photoUri = photo?.uri;
  useEffect(() => {
    if (!photoId) return;
    const giveUp = () => setCut((prev) => (prev?.id === photoId ? prev : { id: photoId, uri: null, colors: [] }));
    const timer = setTimeout(giveUp, CUTOUT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [photoId]);
  const job = useMemo(() => (photoId && photoUri ? { id: photoId, photo: photoUri } : null), [photoId, photoUri]);

  const again = () => {
    current.current = 0;
    setPhoto(null);
    setReading(false);
    setProblem(null);
    setScan(null);
  };

  const read = async (source: ScanPhoto) => {
    const id = Date.now();
    current.current = id;
    const measured = new Promise<PhotoCheck | null>((done) => {
      waiting.current = { id, done };
    });
    setError(null);
    setSaved(false);
    setCutting(true);
    setReading(true);
    try {
      // klein genug für den Speicher auf dem Handy und für die KI
      const { base64 } = await shrinkImage(source.uri, 720, 0.6, source);
      if (current.current !== id) return;
      setPhoto({ id, uri: `data:image/jpeg;base64,${base64}` });
      setTimeout(() => waiting.current?.id === id && waiting.current.done(null), CHECK_TIMEOUT_MS);
      const check = await measured;
      if (current.current !== id) return;
      const bad = check && measuredProblem(check);
      if (bad) return setProblem(bad);
      const found = await detect(base64);
      if (current.current !== id) return;
      if (found && found.photo !== 'ok') setProblem(found.photo);
      else setScan(found);
    } catch (e) {
      console.warn('[scan] photo failed', e);
      if (current.current !== id) return;
      again();
      setError(t('chat.photoError'));
    } finally {
      if (current.current === id) setReading(false);
    }
  };

  const fromGallery = async () => {
    setError(null);
    if (!(await askPhotoConsent())) return;
    try {
      // ohne Zuschneiden: auf dem iPhone ginge das nur quadratisch, lange Teile wären dann abgeschnitten
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (!result.canceled && result.assets[0]) await read(result.assets[0]);
    } catch (e) {
      console.warn('[scan] picker failed', e);
      setError(t('chat.photoPermission'));
    }
  };

  const save = (piece: ScannedPiece, next: boolean) => {
    const id = `own-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    addWardrobeItem({ ...piece, id, addedAt: Date.now() });
    if (!next) return router.back();
    if (photo && cut?.id !== photo.id) late.current.set(photo.id, id);
    again();
    setSaved(true);
  };

  // gleich nach dem Speichern zeigen, was der Schrank jetzt hergibt
  const looks = saved ? countCloset(closetFor(wardrobe, preferences)) : 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title={t('wardrobe.addTitle')} />
      {photo && !reading && !problem ? (
        <ScanResult
          photo={photo.uri}
          scan={scan}
          cut={cut?.id === photo.id ? cut : undefined}
          gender={request.gender}
          onSave={save}
          onAgain={again}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.inner}>
          {!photo ? (
            <>
              {saved && (
                <View style={styles.saved} accessibilityLiveRegion="polite">
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                  <T variant="small" style={{ flexShrink: 1 }}>
                    {t('scan.saved', { count: wardrobe.length })}
                    {looks > 0 && ` ${t('wardrobe.looksNew', { count: looks })}`}
                  </T>
                </View>
              )}
              <ScanCamera busy={reading} onReady={() => setCutting(true)} onPhoto={read} onGallery={fromGallery} />
            </>
          ) : (
            <>
              <View style={styles.photo}>
                <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                {reading && (
                  <View style={styles.overlay}>
                    <ActivityIndicator color="#FFFFFF" />
                    <T style={{ color: '#FFFFFF' }}>{t('wardrobe.detecting')}</T>
                  </View>
                )}
              </View>
              {problem && (
                <View style={styles.problem} accessibilityLiveRegion="polite">
                  <T variant="title" style={styles.center}>
                    {t(`scan.problems.${problem}.title`)}
                  </T>
                  <T style={styles.center}>{t(`scan.problems.${problem}.tip`)}</T>
                </View>
              )}
              <Button
                title={t(reading ? 'common.cancel' : 'scan.again')}
                variant={reading ? 'ghost' : 'primary'}
                onPress={again}
              />
              {problem && problem !== 'one_piece' && (
                <Button title={t('scan.useAnyway')} variant="ghost" small onPress={() => setProblem(null)} />
              )}
            </>
          )}
          {error && (
            <View style={styles.error}>
              <T variant="small" style={{ color: colors.inkSoft }}>
                {error}
              </T>
            </View>
          )}
        </ScrollView>
      )}
      {cutting && <CutoutMaker job={job} onCheck={onCheck} onDone={onCut} />}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    inner: {
      padding: spacing.lg,
      gap: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    photo: {
      width: '68%',
      aspectRatio: 3 / 4,
      alignSelf: 'center',
      borderRadius: 28,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
    },
    overlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(22,21,26,0.45)',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    problem: { gap: spacing.sm, paddingHorizontal: spacing.md },
    center: { textAlign: 'center' },
    saved: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
    error: {
      backgroundColor: colors.accentSoft,
      borderRadius: radius.md,
      padding: spacing.md,
    },
  }),
);
