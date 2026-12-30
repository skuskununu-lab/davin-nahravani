/**
 * Farben antippen: Lieblingsfarben (ein Wunsch) und No-Go-Farben (gelten immer). Steht in den Einstellungen und im
 * Formular unter „Mehr Wünsche“, beide Male dieselbe gespeicherte Auswahl.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { T, tap } from '@/components/ui';
import { COLORS } from '@/data/catalog';
import { oklch } from '@/data/colorId';
import { PREF_COLORS } from '@/data/options';
import { useApp } from '@/state/AppState';
import { makeStyles, spacing, useColors } from '@/theme';

export type ColorMode = 'like' | 'avoid';

/** dunkles Zeichen auf hellen Farben */
export const markColor = (id: string) => ((oklch(COLORS[id].hex)?.l ?? 0) > 0.72 ? '#16151A' : '#FFFFFF');

/** mode: was Antippen bedeutet; onlyAvoid: Lieblingsfarben nicht markieren */
export function ColorSwatches({ mode, onlyAvoid }: { mode: ColorMode; onlyAvoid?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const { i18n } = useTranslation();
  const loc = i18n.language === 'en' ? 'en' : 'de';
  const { preferences, setPreferences } = useApp();

  const toggle = (c: string) => {
    tap();
    const likeColors = preferences.likeColors.filter((x) => x !== c);
    const avoidColors = preferences.avoidColors.filter((x) => x !== c);
    const [list, before] = mode === 'like' ? [likeColors, preferences.likeColors] : [avoidColors, preferences.avoidColors];
    if (!before.includes(c)) list.push(c);
    setPreferences({ likeColors, avoidColors });
  };

  return (
    <View style={styles.swatches}>
      {PREF_COLORS.map((c) => {
        const liked = !onlyAvoid && preferences.likeColors.includes(c);
        const avoided = preferences.avoidColors.includes(c);
        return (
          <Pressable
            key={c}
            onPress={() => toggle(c)}
            style={styles.item}
            accessibilityRole="button"
            accessibilityLabel={COLORS[c].name[loc]}
            accessibilityState={{ selected: liked || avoided }}
          >
            <View
              style={[
                styles.swatch,
                { backgroundColor: COLORS[c].hex },
                liked && { borderColor: colors.success, borderWidth: 3 },
                avoided && { borderColor: colors.danger, borderWidth: 3 },
              ]}
            >
              {(liked || avoided) && <Ionicons name={liked ? 'heart' : 'close'} size={liked ? 15 : 22} color={markColor(c)} />}
            </View>
            <T style={[styles.name, avoided && { color: colors.danger, textDecorationLine: 'line-through' }]}>
              {COLORS[c].name[loc]}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    swatches: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm, rowGap: spacing.md },
    item: { alignItems: 'center', gap: 4, width: 54 },
    swatch: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // etwas breiter als der Kreis, damit „Denim-Blau“ in eine Zeile passt
    name: { fontSize: 11, lineHeight: 14, color: colors.muted, textAlign: 'center', marginHorizontal: -4 },
  }),
);
