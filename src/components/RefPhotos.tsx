/**
 * Referenzfotos auswählen (optional): Looks, die man mag. Erst 5, mit „Mehr Fotos“ bis zu 10 (Davin 25.12.).
 * Die echte KI schaut sie sich an und sucht Teile im selben Stil.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { MAX_REF_PHOTOS, type ReferenceImage } from '@/services/types';
import { makeStyles, radius, spacing, useColors } from '@/theme';
import { shrinkImage } from '@/utils/images';
import { askPhotoConsent } from '@/utils/photoConsent';

import { T, tap } from './ui';

/** so viele Fotos gibt es ohne Zutun; mehr erst auf Wunsch, denn jedes Foto liest die KI einzeln */
const FIRST = 5;

export function RefPhotos({
  photos,
  onAdd,
  onRemove,
  size = 92,
}: {
  photos: ReferenceImage[];
  onAdd(refs: ReferenceImage[]): void;
  onRemove(uri: string): void;
  size?: number;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const open = more || photos.length > FIRST;
  const left = (open ? MAX_REF_PHOTOS : FIRST) - photos.length;

  const pick = async () => {
    tap();
    setError(null);
    if (!(await askPhotoConsent())) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: left,
        quality: 1,
      });
      if (result.canceled) return;
      setPreparing(true);
      // verkleinern: schneller, günstiger, und HEIC wird zu JPEG
      const picked = await Promise.all(
        result.assets.slice(0, left).map(async (a) => {
          const small = await shrinkImage(a.uri, 1024, 0.7, { width: a.width, height: a.height });
          return { uri: small.uri, base64: small.base64, mimeType: small.mimeType } satisfies ReferenceImage;
        }),
      );
      onAdd(picked);
    } catch (e) {
      setError(e instanceof Error && /permission/i.test(e.message) ? t('chat.photoPermission') : t('chat.photoError'));
    } finally {
      setPreparing(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.row}>
        {photos.map((p) => (
          <View key={p.uri} style={{ width: size, height: size * 1.25 }}>
            <Image source={{ uri: p.uri }} style={[styles.photo, { width: size, height: size * 1.25 }]} contentFit="cover" />
            <Pressable
              style={styles.remove}
              onPress={() => onRemove(p.uri)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('wardrobe.remove')}
            >
              <Ionicons name="close" size={12} color={colors.onInk} />
            </Pressable>
          </View>
        ))}
        {left > 0 && (
          <Pressable
            onPress={pick}
            disabled={preparing}
            style={({ pressed }) => [styles.add, { width: size, height: size * 1.25 }, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={t('refs.add')}
          >
            {preparing ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <>
                <Ionicons name="images-outline" size={24} color={colors.accent} />
                <T style={styles.addText}>{t('refs.add')}</T>
              </>
            )}
          </Pressable>
        )}
      </View>
      {!open && left <= 0 && (
        <Pressable
          onPress={() => {
            tap();
            setMore(true);
          }}
          hitSlop={8}
          accessibilityRole="button"
          style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="add" size={16} color={colors.accent} />
          <T style={styles.moreText}>{t('refs.more')}</T>
        </Pressable>
      )}
      {error && (
        <T variant="small" style={{ color: colors.danger }}>
          {error}
        </T>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
    photo: { borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
    remove: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
    add: {
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: colors.accent,
      backgroundColor: colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    more: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: spacing.xs },
    moreText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
    addText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  }),
);
