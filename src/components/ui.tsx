/** Kleine Bausteine, die überall benutzt werden: Text, Buttons, Chips. */
import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { fonts, makeStyles, radius, spacing, useColors, type Palette } from '@/theme';

let hapticsOn = true;
/** Vibration beim Tippen an/aus (Einstellungen) */
export function setHapticsEnabled(on: boolean) {
  hapticsOn = on;
}

export function tap() {
  if (hapticsOn && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

/** spürbarer Abschluss, wenn der Halte-Knopf voll ist */
export function holdDone() {
  if (hapticsOn && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

type Variant = 'hero' | 'display' | 'title' | 'heading' | 'body' | 'small' | 'label';

export function T({ variant = 'body', style, ...rest }: TextProps & { variant?: Variant }) {
  const textStyles = useTextStyles();
  return <Text style={[textStyles[variant], style]} {...rest} />;
}

const useTextStyles = makeStyles((colors) =>
  StyleSheet.create<Record<Variant, TextStyle>>({
    hero: {
      fontFamily: fonts.serifBold,
      fontSize: 38,
      lineHeight: 44,
      color: colors.ink,
      letterSpacing: -0.6,
    },
    display: {
      fontFamily: fonts.serifBold,
      fontSize: 32,
      lineHeight: 38,
      color: colors.ink,
      letterSpacing: -0.5,
    },
    title: {
      fontFamily: fonts.serif,
      fontSize: 25,
      lineHeight: 31,
      color: colors.ink,
      letterSpacing: -0.2,
    },
    heading: { fontSize: 17, fontWeight: '600', color: colors.ink },
    body: { fontSize: 15, lineHeight: 21, color: colors.inkSoft },
    small: { fontSize: 13, lineHeight: 18, color: colors.muted },
    label: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1.1,
      textTransform: 'uppercase',
      color: colors.muted,
    },
  }),
);

interface ButtonProps extends Omit<PressableProps, 'style'> {
  title: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'accent';
  loading?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}

export function Button({ title, variant = 'primary', loading, icon, style, small, disabled, onPress, ...rest }: ButtonProps) {
  const styles = useStyles();
  const colors = useColors();
  const v = buttonVariants(colors)[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={(e) => {
        tap();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: v.bg, borderColor: v.border },
        (disabled || loading) && { opacity: 0.55 },
        pressed && { opacity: 0.8, transform: [{ scale: 0.99 }] },
        style,
      ]}
      {...rest}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : icon}
      <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: v.fg }]}>{title}</Text>
    </Pressable>
  );
}

const buttonVariants = (colors: Palette) => ({
  primary: { bg: colors.ink, fg: colors.onInk, border: colors.ink },
  accent: { bg: colors.accentFill, fg: colors.onAccent, border: colors.accentFill },
  secondary: { bg: colors.surface, fg: colors.ink, border: colors.line },
  ghost: { bg: 'transparent', fg: colors.ink, border: 'transparent' },
});

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  leading?: React.ReactNode;
}

export function Chip({ label, selected, onPress, leading }: ChipProps) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && { opacity: 0.75 }]}
    >
      {leading}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  return <View style={styles.chipRow}>{children}</View>;
}

/** Eingabefeld: ruhige, runde Fläche */
export function Field({ style, ...rest }: TextInputProps) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      style={[styles.field, rest.multiline && styles.fieldMultiline, style]}
      {...rest}
    />
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Badge({ label, tone = 'muted' }: { label: string; tone?: 'muted' | 'gold' | 'accent' }) {
  const styles = useStyles();
  const colors = useColors();
  const bg = tone === 'gold' ? colors.goldSoft : tone === 'accent' ? colors.accentSoft : colors.surfaceMuted;
  const fg = tone === 'gold' ? colors.gold : tone === 'accent' ? colors.accent : colors.muted;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function formatPrice(value: number, locale: 'de' | 'en', currency = 'EUR'): string {
  try {
    return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
      style: 'currency',
      currency: currency || 'EUR',
      // beide Grenzen angeben: manche Handys melden sonst einen Fehler (kleinste Stellenzahl bei Euro ist 2)
      minimumFractionDigits: value >= 1000 ? 0 : 2,
      maximumFractionDigits: value >= 1000 ? 0 : 2,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} €`;
  }
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    button: {
      minHeight: 52,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: spacing.sm,
      borderWidth: 1,
    },
    buttonSmall: { minHeight: 38, paddingHorizontal: spacing.lg },
    buttonText: { fontSize: 16, fontWeight: '600' },
    buttonTextSmall: { fontSize: 14 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
    chipText: { fontSize: 14, color: colors.inkSoft, fontWeight: '500' },
    chipTextSelected: { color: colors.onInk },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    field: {
      fontSize: 16,
      color: colors.ink,
      backgroundColor: colors.background,
      borderRadius: radius.md,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    fieldMultiline: { lineHeight: 22, minHeight: 72, textAlignVertical: 'top' },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
    },
    badge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.pill,
      alignSelf: 'flex-start',
    },
    badgeText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  }),
);
