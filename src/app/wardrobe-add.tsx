/**
 * Neues eigenes Teil: Foto (Galerie oder Kamera), Art, Farbe, Passform, Anlass.
 * Mit Claude-Schlüssel erkennt die KI Art, Farbe & Co. automatisch vom Foto.
 * Das Kleidungsstück wird auf dem Gerät freigestellt (CutoutMaker, kostenlos); die Person wählt „Freigestellt“ oder „Original“.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CutoutMaker } from '@/components/CutoutMaker';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Button, Chip, ChipRow, T, tap } from '@/components/ui';
import { COLORS } from '@/data/catalog';
import { GARMENTS, garmentsFor } from '@/data/garments';
import { postApi } from '@/services/api';
import type { FabricId, Fit, GarmentType, Locale, OccasionId, WardrobeItem } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';
import { pngToWebp, shrinkImage } from '@/utils/images';
import { askPhotoConsent } from '@/utils/photoConsent';

const FITS: Fit[] = ['slim', 'regular', 'relaxed', 'oversized'];
const OCCASIONS: OccasionId[] = ['everyday', 'office', 'date', 'party', 'wedding', 'travel', 'sport', 'interview'];

interface Detection {
  type: GarmentType;
  color: string;
  fabrics: FabricId[];
  fit: Fit;
  occasions: OccasionId[];
  seasons?: ('spring' | 'summer' | 'autumn' | 'winter')[];
  nameDe: string;
  nameEn: string;
}

/** länger wartet niemand auf die Erkennung – danach selbst ausfüllen */
const DETECT_TIMEOUT_MS = 25_000;
/** … und so lange aufs Freistellen (beim ersten Mal wird dafür einmal das Modell geladen, etwa 7 MB) */
const CUTOUT_TIMEOUT_MS = 45_000;

async function detect(base64: string): Promise<Detection | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), DETECT_TIMEOUT_MS);
  try {
    // postApi(): auf dem Handy zeigt das auf den echten Server (ein relativer Pfad ging dort ins Leere)
    const res = await postApi('/api/wardrobe-detect', { imageBase64: base64 }, abort.signal);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      available?: boolean;
      detection?: Detection;
    };
    return data.detection ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <T variant="label">{label}</T>
      {children}
    </View>
  );
}

export default function WardrobeAddScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { addWardrobeItem, request } = useApp();

  const [photo, setPhoto] = useState<{
    id: number;
    uri: string;
    dataUri: string;
    base64: string;
  } | null>(null);
  const [type, setType] = useState<GarmentType | null>(null);
  const [color, setColor] = useState<string>('black');
  const [fit, setFit] = useState<Fit>('regular');
  const [occasions, setOccasions] = useState<OccasionId[]>([]);
  const [fabrics, setFabrics] = useState<FabricId[]>([]);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [detected, setDetected] = useState(false);
  /** Jahreszeit aus der Erkennung: nur Sommer → leichter, nur Winter → wärmer (für Outfits passend zum Wetter) */
  const [warmthShift, setWarmthShift] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** erst wenn jemand ein Foto auswählt, wird das Modell zum Freistellen geladen */
  const [cutting, setCutting] = useState(false);
  /** freigestelltes Bild zu Foto `id`; uri null = hat nicht geklappt */
  const [cut, setCut] = useState<{ id: number; uri: string | null } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  /** selbst angetippt: das überschreibt die Erkennung nicht (gilt für das aktuelle Foto) */
  const chosen = useRef(new Set<'type' | 'color' | 'fit' | 'occasions'>());
  /** von der Erkennung eingetragener Name: gehört zum Foto, nicht zum nächsten */
  const autoName = useRef('');

  const types = garmentsFor(request.gender);

  const onCut = useCallback(async (id: number, png: string | null) => {
    const uri = png && (await pngToWebp(png).catch(() => png));
    setCut((prev) => (prev?.id === id && !uri ? prev : { id, uri }));
  }, []);
  const photoId = photo?.id;
  const photoUri = photo?.dataUri;
  useEffect(() => {
    if (!photoId) return;
    const timer = setTimeout(() => setCut((prev) => (prev?.id === photoId ? prev : { id: photoId, uri: null })), CUTOUT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [photoId]);
  const job = useMemo(() => (photoId && photoUri ? { id: photoId, photo: photoUri } : null), [photoId, photoUri]);
  const cutDone = !!photo && cut?.id === photo.id;
  const cutUri = cutDone ? cut.uri : null;
  const cutShown = showOriginal ? null : cutUri;

  const choose = (what: 'type' | 'color' | 'fit' | 'occasions', set: () => void) => {
    chosen.current.add(what);
    set();
  };

  const handlePicked = async (asset: ImagePicker.ImagePickerAsset) => {
    setWorking(true);
    setError(null);
    try {
      // klein genug für den Speicher auf dem Handy und für die KI
      const small = await shrinkImage(asset.uri, 720, 0.6, {
        width: asset.width,
        height: asset.height,
      });
      const dataUri = `data:image/jpeg;base64,${small.base64}`;
      if (photo) {
        chosen.current.clear();
        setName((prev) => (prev === autoName.current ? '' : prev));
      }
      setPhoto({ id: Date.now(), uri: dataUri, dataUri, base64: small.base64 });
      setShowOriginal(false);
      setDetected(false);
      setWarmthShift(0);
      // Erkennung mit Claude oder Gemini; ohne KI-Schlüssel antwortet der Server sofort „nicht verfügbar“
      setDetecting(true);
      const d = await detect(small.base64);
      setDetecting(false);
      if (d) {
        const mine = chosen.current;
        if (!mine.has('type')) setType(GARMENTS[d.type]?.audiences.includes(request.gender) ? d.type : null);
        if (!mine.has('color') && COLORS[d.color]) setColor(d.color);
        if (!mine.has('fit')) setFit(d.fit);
        if (!mine.has('occasions')) setOccasions(d.occasions.slice(0, 4));
        setFabrics(d.fabrics);
        autoName.current = locale === 'de' ? d.nameDe : d.nameEn;
        setName((prev) => prev || autoName.current);
        const seasons = d.seasons ?? [];
        const summer = seasons.includes('summer');
        const winter = seasons.includes('winter');
        setWarmthShift(summer && !winter ? -1 : winter && !summer ? 1 : 0);
        setDetected(true);
      }
    } catch (e) {
      console.warn('[wardrobe] photo failed', e);
      setError(t('chat.photoError'));
    } finally {
      setWorking(false);
      setDetecting(false);
    }
  };

  const pick = async (from: 'library' | 'camera') => {
    setError(null);
    if (!(await askPhotoConsent())) return;
    setCutting(true);
    try {
      if (from === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setError(t('wardrobe.cameraPermission'));
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 1,
        allowsEditing: true,
        aspect: [4, 5],
      };
      const result =
        from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets[0]) return;
      await handlePicked(result.assets[0]);
    } catch (e) {
      console.warn('[wardrobe] picker failed', e);
      setError(from === 'camera' ? t('wardrobe.cameraPermission') : t('chat.photoPermission'));
    }
  };

  const save = () => {
    if (!photo) {
      setError(t('wardrobe.needPhoto'));
      return;
    }
    if (!type) {
      setError(t('wardrobe.needType'));
      return;
    }
    const info = GARMENTS[type];
    const c = COLORS[color];
    const fallbackName = (l: Locale) => `${info.name[l].split(' / ')[0]} (${c.name[l]})`;
    const item: WardrobeItem = {
      id: `own-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      name: {
        de: name.trim() || fallbackName('de'),
        en: name.trim() || fallbackName('en'),
      },
      brand: '',
      slot: info.slot,
      type,
      gender: 'unisex',
      colorName: c.name,
      colorHex: c.hex,
      fabrics,
      warmth: Math.min(5, Math.max(1, info.warmth + warmthShift)) as WardrobeItem['warmth'],
      formality: info.formality,
      styles: [],
      occasions,
      price: 0,
      currency: 'EUR',
      tier: 'mid',
      shop: '',
      url: '',
      source: 'own',
      imageUrl: photo.dataUri,
      cutout: cutShown ?? undefined,
      addedAt: Date.now(),
      fit,
      note: note.trim() || undefined,
    };
    tap();
    addWardrobeItem(item);
    router.back();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScreenHeader title={t('wardrobe.addTitle')} />
      <KeyboardAwareScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bottomOffset={24}>
        <View style={styles.inner}>
          <View style={[styles.photoBox, cutShown && { backgroundColor: colors.board }]}>
            {cutShown ? (
              <Image source={{ uri: cutShown }} style={styles.cutImage} contentFit="contain" transition={200} />
            ) : photo ? (
              <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <Ionicons name="camera-outline" size={44} color={colors.muted} />
            )}
            {(working || detecting) && (
              <View style={styles.photoOverlay}>
                <ActivityIndicator color={colors.white} />
                {detecting && <T style={{ color: colors.white }}>{t('wardrobe.detecting')}</T>}
              </View>
            )}
          </View>
          <View style={styles.photoButtons}>
            <Button
              title={photo ? t('wardrobe.changePhoto') : t('wardrobe.pickPhoto')}
              variant="secondary"
              small
              icon={<Ionicons name="images-outline" size={18} color={colors.ink} />}
              onPress={() => pick('library')}
              style={{ flex: 1 }}
              disabled={working}
            />
            <Button
              title={t('wardrobe.takePhoto')}
              variant="secondary"
              small
              icon={<Ionicons name="camera-outline" size={18} color={colors.ink} />}
              onPress={() => pick('camera')}
              style={{ flex: 1 }}
              disabled={working}
            />
          </View>
          {photo && (
            <View style={styles.cutChoice}>
              {cutUri && (
                <ChipRow>
                  <Chip label={t('wardrobe.cutout')} selected={!showOriginal} onPress={() => setShowOriginal(false)} />
                  <Chip label={t('wardrobe.original')} selected={showOriginal} onPress={() => setShowOriginal(true)} />
                </ChipRow>
              )}
              <T variant="small" style={{ textAlign: 'center' }}>
                {t(cutUri ? 'wardrobe.cutHint' : cutDone ? 'wardrobe.cutFailed' : 'wardrobe.cutting')}
              </T>
            </View>
          )}
          {detected && (
            <T variant="small" style={styles.detected}>
              {t('wardrobe.detected')}
            </T>
          )}

          <Section label={t('wardrobe.category')}>
            <ChipRow>
              {types.map((g) => (
                <Chip key={g} label={GARMENTS[g].name[locale]} selected={type === g} onPress={() => choose('type', () => setType(g))} />
              ))}
            </ChipRow>
          </Section>

          <Section label={t('wardrobe.color')}>
            <View style={styles.swatches}>
              {Object.values(COLORS).map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    tap();
                    choose('color', () => setColor(c.id));
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: color === c.id }}
                  accessibilityLabel={c.name[locale]}
                  style={[styles.swatchRing, color === c.id && styles.swatchRingActive]}
                >
                  <View style={[styles.swatch, { backgroundColor: c.hex }]} />
                </Pressable>
              ))}
            </View>
            <T variant="small">{COLORS[color]?.name[locale]}</T>
          </Section>

          <Section label={t('wardrobe.fit')}>
            <ChipRow>
              {FITS.map((f) => (
                <Chip key={f} label={t(`fits.${f}`)} selected={fit === f} onPress={() => choose('fit', () => setFit(f))} />
              ))}
            </ChipRow>
          </Section>

          <Section label={t('wardrobe.occasions')}>
            <ChipRow>
              {OCCASIONS.map((o) => (
                <Chip
                  key={o}
                  label={t(`occasions.${o}`)}
                  selected={occasions.includes(o)}
                  onPress={() =>
                    choose('occasions', () =>
                      setOccasions((prev) => (prev.includes(o) ? prev.filter((x) => x !== o) : [...prev, o])),
                    )
                  }
                />
              ))}
            </ChipRow>
          </Section>

          <Section label={t('wardrobe.name')}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t('wardrobe.namePlaceholder')}
              placeholderTextColor={colors.muted}
              style={styles.input}
              maxLength={40}
              accessibilityLabel={t('wardrobe.name')}
            />
          </Section>

          <Section label={t('wardrobe.note')}>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t('wardrobe.notePlaceholder')}
              placeholderTextColor={colors.muted}
              style={[styles.input, styles.noteInput]}
              multiline
              maxLength={160}
              accessibilityLabel={t('wardrobe.note')}
            />
          </Section>

          {error && (
            <View style={styles.error}>
              <T variant="small" style={{ color: colors.inkSoft }}>
                {error}
              </T>
            </View>
          )}

          <Button title={t('wardrobe.save')} variant="primary" onPress={save} disabled={working} />
        </View>
      </KeyboardAwareScrollView>
      {cutting && <CutoutMaker job={job} onDone={onCut} />}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl },
    inner: {
      padding: spacing.lg,
      gap: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    photoBox: {
      width: '62%',
      aspectRatio: 4 / 5,
      alignSelf: 'center',
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    photoOverlay: {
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
    cutImage: { position: 'absolute', top: 12, left: 12, right: 12, bottom: 12 },
    cutChoice: { alignItems: 'center', gap: spacing.sm },
    photoButtons: { flexDirection: 'row', gap: spacing.sm },
    detected: { textAlign: 'center', color: colors.success },
    section: { gap: spacing.md },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    swatchRing: {
      padding: 3,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    swatchRingActive: { borderColor: colors.ink },
    swatch: {
      width: 32,
      height: 32,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.line,
    },
    input: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      fontSize: 15,
      color: colors.ink,
    },
    noteInput: { minHeight: 72, textAlignVertical: 'top' },
    error: {
      backgroundColor: colors.accentSoft,
      borderRadius: radius.md,
      padding: spacing.md,
    },
  }),
);
