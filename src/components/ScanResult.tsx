/**
 * Ergebnis des Kleidungs-Scans (Davin 26.12., Phase 4): alles ist schon eingetragen, die Person ändert nur, was nicht
 * stimmt. Was die KI nicht sicher sieht, ist als Vermutung gekennzeichnet und erst nach dem Antippen dabei.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';

import { COLORS } from '@/data/catalog';
import { barColor } from '@/data/colorBar';
import { FABRICS, type FabricId } from '@/data/fabrics';
import { GARMENTS, garmentsFor } from '@/data/garments';
import {
  hasFit,
  moreColors,
  scanColor,
  scanTraits,
  scanWarmth,
  styleWords,
  usualOccasions,
  type GarmentScan,
  type PieceColor,
  type Shade,
} from '@/services/scan';
import type { Audience, Fit, GarmentType, Locale, WardrobeItem } from '@/services/types';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

import { ClosetMatchLine } from './ClosetMatch';
import { ColorBar } from './ColorBar';
import { Button, Chip, ChipRow, T } from './ui';

const FITS: Fit[] = ['slim', 'regular', 'relaxed', 'oversized', 'cropped'];
/** zum Selbstwählen, wenn die KI den Stoff nicht erkennt */
const COMMON_FABRICS: FabricId[] = ['cotton', 'denim', 'knit', 'wool', 'leather', 'suede', 'nylon', 'linen'];

/** fertiges Teil, Kennung und Zeit gibt es beim Speichern */
export type ScannedPiece = Omit<WardrobeItem, 'id' | 'addedAt'>;

interface Props {
  /** Foto als data-URI */
  photo: string;
  /** null = die KI hat nichts eingetragen, die Person macht es selbst */
  scan: GarmentScan | null;
  /** freigestelltes Bild und seine Farben; undefined = läuft noch, uri null = hat nicht geklappt */
  cut?: { uri: string | null; colors: Shade[] };
  gender: Audience;
  /** next = gleich das nächste Teil scannen */
  onSave(piece: ScannedPiece, next: boolean): void;
  onAgain(): void;
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.md }}>
      <T variant="label">{label}</T>
      {children}
    </View>
  );
}

export function ScanResult({ photo, scan, cut, gender, onSave, onAgain }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale: Locale = i18n.language === 'en' ? 'en' : 'de';

  const [type, setType] = useState<GarmentType | null>(scan?.type ?? null);
  const [picking, setPicking] = useState(!scan);
  const [ownColor, setOwnColor] = useState<PieceColor | null>(null);
  const [ownFit, setOwnFit] = useState<Fit | null>(null);
  /** angetippt: an- oder abgewählt gegenüber dem, was die KI eingetragen hat */
  const [flipped, setFlipped] = useState<string[]>([]);
  const [moreFabrics, setMoreFabrics] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [original, setOriginal] = useState(false);
  /** solange jemand an der Farbleiste zieht, scrollt die Seite nicht */
  const [sliding, setSliding] = useState(false);
  const [missing, setMissing] = useState<'needType' | 'needColor' | null>(null);

  const shades = cut?.colors ?? [];
  const color = ownColor ?? scanColor(shades, scan);
  const main = color ? barColor(color.key) : undefined;
  const others = moreColors(shades, main, scan);
  const fit = ownFit ?? (scan?.length === 'cropped' ? 'cropped' : 'regular');
  const look = scan ? styleWords(scan.look) : '';
  const style = look || (scan?.styles[0] && t(`styles.${scan.styles[0]}`));
  const traits = scan ? scanTraits(scan) : [];
  const sure = scan?.fabrics ?? [];
  const maybe = (scan?.maybeFabrics ?? []).filter((f) => !sure.includes(f));
  const fabrics = [...new Set([...sure, ...maybe, ...(moreFabrics || !scan ? COMMON_FABRICS : [])])];
  // Name, Anlass und wie schick das Teil ist, gehören zur erkannten Art: ändert die Person sie, gelten die üblichen Werte
  const seen = scan && scan.type === type ? scan : null;
  const cutUri = original ? null : cut?.uri;

  const isOn = (key: string, before: boolean) => flipped.includes(key) !== before;
  const chip = (key: string, label: string, before: boolean, leading?: React.ReactNode) => (
    <Chip
      key={key}
      label={label}
      leading={leading}
      selected={isOn(key, before)}
      onPress={() => setFlipped((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))}
    />
  );

  const autoName = (l: Locale): string => {
    const what = (l === 'de' ? seen?.nameDe : seen?.nameEn)?.trim() || GARMENTS[type!].name[l].split(' / ')[0];
    return `${what} (${main!.name[l]})`;
  };

  const pieceOf = (): ScannedPiece | null => {
    if (!type || !color || !main) return null;
    const formality = (seen?.formality ?? GARMENTS[type].formality) as WardrobeItem['formality'];
    const typed = name.trim();
    return {
      name: { de: typed || autoName('de'), en: typed || autoName('en') },
      brand: '',
      slot: GARMENTS[type].slot,
      type,
      gender: 'unisex',
      colorName: main.name,
      colorHex: color.hex,
      colorIds: [main.id, ...others.filter((id) => isOn(`color:${id}`, true))],
      fabrics: fabrics.filter((f) => isOn(`fabric:${f}`, sure.includes(f))),
      seen: traits.filter((id) => isOn(`trait:${id}`, true)),
      warmth: scanWarmth(type, scan?.seasons),
      formality,
      styles: scan && isOn('look', true) ? scan.styles.slice(0, 3) : [],
      look: (isOn('look', true) && look) || undefined,
      occasions: seen?.occasions.length ? seen.occasions : usualOccasions(formality),
      price: 0,
      currency: 'EUR',
      tier: 'mid',
      shop: '',
      url: '',
      source: 'own',
      imageUrl: photo,
      cutout: cutUri ?? undefined,
      fit: hasFit(type) ? fit : undefined,
      note: note.trim() || undefined,
    };
  };
  const piece = pieceOf();
  const save = (next: boolean) => {
    if (!piece) return setMissing(type ? 'needColor' : 'needType');
    onSave(piece, next);
  };

  const types = garmentsFor(gender);

  return (
    <>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        scrollEnabled={!sliding}
      >
        <View style={styles.top}>
          <View style={[styles.photo, cutUri && { backgroundColor: colors.board }]}>
            {cutUri ? (
              <Image source={{ uri: cutUri }} style={styles.cut} contentFit="contain" transition={200} />
            ) : (
              <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
            )}
          </View>
          <View style={styles.facts}>
            <T variant="label">{t(scan ? 'scan.recognised' : 'wardrobe.category')}</T>
            <T variant="title">{type ? GARMENTS[type].name[locale] : t('scan.unknownType')}</T>
            {seen && <T variant="small">{locale === 'de' ? seen.nameDe : seen.nameEn}</T>}
            {piece && <ClosetMatchLine product={{ ...piece, id: 'scan' }} />}
            <View style={{ flexDirection: 'row' }}>
              <Button title={t('scan.change')} variant="secondary" small onPress={() => setPicking(!picking)} />
            </View>
          </View>
        </View>

        <View style={styles.cutChoice}>
          {cut?.uri && (
            <ChipRow>
              <Chip label={t('wardrobe.cutout')} selected={!original} onPress={() => setOriginal(false)} />
              <Chip label={t('wardrobe.original')} selected={original} onPress={() => setOriginal(true)} />
            </ChipRow>
          )}
          <T variant="small">{t(cut ? (cut.uri ? 'wardrobe.cutHint' : 'wardrobe.cutFailed') : 'wardrobe.cutting')}</T>
        </View>

        <T variant="small" style={scan && { color: colors.success }}>
          {t(scan ? 'wardrobe.detected' : 'scan.byHand')}
        </T>

        {picking && (
          <Section label={t('wardrobe.category')}>
            <ChipRow>
              {(type && !types.includes(type) ? [type, ...types] : types).map((g) => (
                <Chip
                  key={g}
                  label={GARMENTS[g].name[locale]}
                  selected={type === g}
                  onPress={() => {
                    setType(g);
                    setPicking(false);
                    setMissing(null);
                  }}
                />
              ))}
            </ChipRow>
          </Section>
        )}

        <Section label={t('wardrobe.color')}>
          <ColorBar
            value={color}
            onChange={(next) => {
              setOwnColor(next);
              setMissing(null);
            }}
            onSlidingChange={setSliding}
          />
          {others.length > 0 && (
            <View style={styles.more}>
              <T variant="small">{t('scan.moreColors')}</T>
              <ChipRow>
                {others.map((id) =>
                  chip(
                    `color:${id}`,
                    COLORS[id].name[locale],
                    true,
                    <View style={[styles.dot, { backgroundColor: COLORS[id].hex }]} />,
                  ),
                )}
              </ChipRow>
            </View>
          )}
        </Section>

        {type && hasFit(type) && (
          <Section label={t('wardrobe.fit')}>
            <ChipRow>
              {FITS.map((f) => (
                <Chip key={f} label={t(`fits.${f}`)} selected={fit === f} onPress={() => setOwnFit(f)} />
              ))}
            </ChipRow>
          </Section>
        )}

        <Section label={t('scan.material')}>
          <ChipRow>
            {fabrics.map((f) => chip(`fabric:${f}`, FABRICS[f].name[locale], sure.includes(f)))}
            {scan && !moreFabrics && (
              <Chip
                label={t('scan.otherMaterial')}
                leading={<Ionicons name="add" size={16} color={colors.inkSoft} />}
                onPress={() => setMoreFabrics(true)}
              />
            )}
          </ChipRow>
          {scan && (maybe.length > 0 || !sure.length) && (
            <T variant="small">
              {maybe.length
                ? t('scan.maybeMaterial', { fabrics: maybe.map((f) => FABRICS[f].name[locale]).join(', ') })
                : t('scan.unsureMaterial')}
            </T>
          )}
        </Section>

        {scan && (
          <Section label={t('scan.noticed')}>
            <ChipRow>
              {!!style && chip('look', style, true)}
              {traits.map((id) => chip(`trait:${id}`, t(`traits.${id}`), true))}
            </ChipRow>
            {seen && <T variant="small">{t(`scan.formality.${seen.formality as 1 | 2 | 3 | 4 | 5}`)}</T>}
          </Section>
        )}

        <Section label={t('wardrobe.name')}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={type && main ? autoName(locale) : t('wardrobe.namePlaceholder')}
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
            style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
            multiline
            maxLength={160}
            accessibilityLabel={t('wardrobe.note')}
          />
        </Section>

        <Button title={t('scan.again')} variant="ghost" small onPress={onAgain} />
      </KeyboardAwareScrollView>
      {/* immer sichtbar: stimmt alles, reicht ein Tippen */}
      <View style={styles.bar}>
        {missing && (
          <T variant="small" style={styles.missing}>
            {t(missing === 'needType' ? 'wardrobe.needType' : 'scan.needColor')}
          </T>
        )}
        <View style={styles.buttons}>
          <Button title={t('scan.saveAndNext')} variant="secondary" small onPress={() => save(true)} style={styles.button} />
          <Button title={t('wardrobe.save')} small onPress={() => save(false)} style={styles.button} />
        </View>
      </View>
    </>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    wrap: { padding: spacing.lg, gap: spacing.xl, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
    bar: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      gap: spacing.sm,
      borderTopWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.background,
    },
    buttons: {
      flexDirection: 'row',
      gap: spacing.sm,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH - 2 * spacing.lg,
      alignSelf: 'center',
    },
    button: { flex: 1, minHeight: 50, paddingHorizontal: spacing.sm },
    top: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
    photo: {
      width: '44%',
      aspectRatio: 4 / 5,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
    },
    cut: { position: 'absolute', top: 12, left: 12, right: 12, bottom: 12 },
    facts: { flex: 1, gap: spacing.sm },
    cutChoice: { gap: spacing.sm },
    more: { gap: spacing.sm },
    dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.line },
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
    missing: { textAlign: 'center', color: colors.accent, fontWeight: '600' },
  }),
);
