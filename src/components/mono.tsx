/** Text, Auswahl und Zeile für den Berater (Schwarz und Weiß durch `MonoTheme`) und Text für das Spiel: dünne Schrift. */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View, type TextProps, type TextStyle } from 'react-native';

import { fonts, makeStyles, useColors } from '@/theme';

import { tap } from './ui';

type Variant = 'hero' | 'heading' | 'body' | 'small' | 'label';

export function T({ variant = 'body', style, ...rest }: TextProps & { variant?: Variant }) {
  const textStyles = useTextStyles();
  return <Text style={[textStyles[variant], style]} {...rest} />;
}

const useTextStyles = makeStyles((colors) =>
  StyleSheet.create<Record<Variant, TextStyle>>({
    hero: { fontFamily: fonts.light, fontSize: 41, lineHeight: 46, letterSpacing: -1, color: colors.ink },
    heading: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 24, color: colors.ink },
    body: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: colors.inkSoft },
    small: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: colors.muted },
    label: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.muted },
  }),
);

/** Vorschlag als Wort */
export function Chip({ label, onPress }: { label: string; onPress(): void }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.5 }]}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

/** Zeile mit feiner Linie */
export function Row({ label, onPress }: { label: string; onPress(): void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.5 }]}
    >
      <View style={styles.rowText}>
        <T variant="heading">{label}</T>
      </View>
      <Ionicons name="chevron-forward" size={15} color={colors.muted} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    chip: { minHeight: 40, justifyContent: 'center' },
    chipText: { fontFamily: fonts.regular, fontSize: 19, lineHeight: 27, color: colors.muted },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    rowText: { flex: 1 },
  }),
);
