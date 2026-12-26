/** „Welche Teile möchtest du ausschließen?“ (Davin 26.12.): Kacheln mit kleinen Zeichnungen, Antippen streicht das Teil. */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GARMENTS } from '@/data/garments';
import { pieceGroups } from '@/data/pieceGroups';
import type { Audience, GarmentType } from '@/services/types';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { GarmentArt } from './GarmentArt';
import { T, tap } from './ui';

interface Props {
  gender: Audience;
  exclude: GarmentType[];
  /** „trage ich nie“ aus den Einstellungen: gilt ohnehin, wird nicht noch einmal gefragt */
  never: GarmentType[];
  onChange(exclude: GarmentType[]): void;
}

export function ExcludePicker({ gender, exclude, never, onChange }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const groups = pieceGroups(gender);
  const known = groups.filter((g) => g.types.every((type) => never.includes(type) || !GARMENTS[type].audiences.includes(gender)));
  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.grid}>
        {groups
          .filter((g) => !known.includes(g))
          .map((g) => {
            const out = g.types.every((type) => exclude.includes(type));
            return (
              <Pressable
                key={g.id}
                onPress={() => {
                  tap();
                  const rest = exclude.filter((type) => !g.types.includes(type));
                  onChange(out ? rest : [...rest, ...g.types]);
                }}
                accessibilityRole="button"
                accessibilityLabel={t(g.label)}
                accessibilityState={{ selected: out }}
                style={({ pressed }) => [styles.tile, out && styles.tileOut, pressed && { opacity: 0.75 }]}
              >
                <View style={out && { opacity: 0.35 }}>
                  <GarmentArt type={g.art} color={colors.gold} size={40} />
                </View>
                <T style={[styles.name, out && styles.nameOut]} numberOfLines={1} adjustsFontSizeToFit>
                  {t(g.label)}
                </T>
                {out && (
                  <View style={styles.badge}>
                    <Ionicons name="close" size={13} color={colors.white} />
                  </View>
                )}
              </Pressable>
            );
          })}
      </View>
      {known.length > 0 && (
        <Pressable onPress={() => router.push('/settings')} accessibilityRole="link" hitSlop={6}>
          <T variant="small">
            {t('exclude.known', { pieces: known.map((g) => t(g.label)).join(', ') })}{' '}
            <T variant="small" style={styles.link}>
              {t('exclude.change')}
            </T>
          </T>
        </Pressable>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm, columnGap: '2%' },
    tile: {
      // vier nebeneinander, auch auf schmalen Handys
      width: '23.4%',
      alignItems: 'center',
      gap: 6,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.background,
    },
    tileOut: { borderColor: colors.danger, backgroundColor: colors.surface },
    name: { fontSize: 11, lineHeight: 15, fontWeight: '600', color: colors.inkSoft },
    nameOut: { color: colors.danger, textDecorationLine: 'line-through' },
    badge: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: 18,
      height: 18,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.danger,
    },
    link: { color: colors.accent, fontWeight: '600' },
  }),
);
