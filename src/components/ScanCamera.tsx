/**
 * Kamera für den geführten Kleidungs-Scan (Davin 26.12., Phase 4): Rahmen, kurze Hinweise, Licht und Auslöser.
 * Der Ausschnitt ist 3:4 wie das Foto selbst, so kommt genau das ins Bild, was im Rahmen steht.
 */
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { makeStyles, spacing, useColors } from '@/theme';
import { askPhotoConsent } from '@/utils/photoConsent';

import { Button, T, tap } from './ui';

export interface ScanPhoto {
  uri: string;
  width: number;
  height: number;
}

interface Props {
  /** ein Foto wird gerade verarbeitet */
  busy: boolean;
  /** die Kamera läuft: jetzt kann im Hintergrund das Modell zum Freistellen laden */
  onReady(): void;
  onPhoto(photo: ScanPhoto): void;
  onGallery(): void;
}

const HINTS = [
  ['sunny-outline', 'scan.hints.light'],
  ['contrast-outline', 'scan.hints.shadow'],
  ['scan-outline', 'scan.hints.whole'],
  ['square-outline', 'scan.hints.background'],
  ['hand-left-outline', 'scan.hints.free'],
  ['eye-outline', 'scan.hints.still'],
] as const;

export function ScanCamera({ busy, onReady, onPhoto, onGallery }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const window = useWindowDimensions();
  // auf kleinen Handys bleibt darunter Platz für Auslöser und Hinweise
  const width = Math.min(window.width - 2 * spacing.lg, window.height * 0.39, 420);
  const [permission, askPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [torch, setTorch] = useState(false);
  const [shooting, setShooting] = useState(false);
  const live = !!permission?.granted && !broken;
  const denied = !!permission && !permission.granted && !permission.canAskAgain;

  const start = async () => {
    if (denied && Platform.OS !== 'web') await Linking.openSettings();
    else if (await askPhotoConsent()) await askPermission();
  };

  const shoot = async () => {
    if (!(await askPhotoConsent())) return;
    setShooting(true);
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 0.9 });
      if (photo) onPhoto(photo);
    } catch (e) {
      console.warn('[scan] camera failed', e);
      setBroken(true);
    } finally {
      setShooting(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={[styles.frame, { width }]}>
        {live ? (
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            onCameraReady={() => {
              setReady(true);
              onReady();
            }}
            onMountError={() => setBroken(true)}
          />
        ) : (
          <View style={styles.off}>
            <Ionicons name="shirt-outline" size={46} color="#E8DCC8" />
            <T style={styles.offText}>{t(broken ? 'scan.noCamera' : denied ? 'wardrobe.cameraPermission' : 'scan.intro')}</T>
            {permission && !broken && !(denied && Platform.OS === 'web') && (
              <Button title={t(denied ? 'scan.openSettings' : 'scan.start')} variant="secondary" small onPress={start} />
            )}
          </View>
        )}
        <View pointerEvents="none" style={styles.corners}>
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable onPress={onGallery} disabled={busy || shooting} accessibilityRole="button" style={styles.side}>
          <Ionicons name="images-outline" size={24} color={colors.ink} />
          <T variant="small">{t('scan.gallery')}</T>
        </Pressable>
        <Pressable
          onPress={() => {
            tap();
            shoot();
          }}
          disabled={!live || !ready || busy || shooting}
          accessibilityRole="button"
          accessibilityLabel={t('wardrobe.takePhoto')}
          style={({ pressed }) => [
            styles.shutter,
            (!live || !ready) && { opacity: 0.35 },
            pressed && { transform: [{ scale: 0.95 }] },
          ]}
        >
          <View style={styles.shutterDot}>{(busy || shooting) && <ActivityIndicator color={colors.onInk} />}</View>
        </Pressable>
        {live && Platform.OS !== 'web' ? (
          <Pressable
            onPress={() => {
              tap();
              setTorch(!torch);
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: torch }}
            style={styles.side}
          >
            <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={24} color={torch ? colors.accent : colors.ink} />
            <T variant="small">{t('scan.torch')}</T>
          </Pressable>
        ) : (
          <View style={styles.side} />
        )}
      </View>

      <View style={styles.hints}>
        {HINTS.map(([icon, key]) => (
          <View key={key} style={styles.hint}>
            <Ionicons name={icon} size={18} color={colors.gold} />
            <T variant="small" style={styles.hintText}>
              {t(key)}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

const CORNER = 26;
const LINE = '#FFFDF8';

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    wrap: { gap: spacing.lg },
    frame: {
      aspectRatio: 3 / 4,
      alignSelf: 'center',
      borderRadius: 28,
      overflow: 'hidden',
      backgroundColor: '#2B2620',
    },
    off: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
    offText: { color: '#F4ECDF', textAlign: 'center', maxWidth: 260 },
    corners: { position: 'absolute', top: 18, left: 18, right: 18, bottom: 18 },
    corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: LINE },
    topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 14 },
    topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 14 },
    bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 14 },
    bottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 14 },
    controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.sm },
    side: { width: 84, alignItems: 'center', gap: 3 },
    shutter: { width: 74, height: 74, borderRadius: 37, borderWidth: 3, borderColor: colors.ink, padding: 4 },
    shutterDot: { flex: 1, borderRadius: 32, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
    hints: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
    hint: { width: '33.33%', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
    hintText: { textAlign: 'center', lineHeight: 16 },
  }),
);
