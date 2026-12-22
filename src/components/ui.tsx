/** Kleine Bausteine, die überall benutzt werden: Text, Buttons, Chips. */
import { Ionicons } from '@expo/vector-icons';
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
    hero: { fontFamily: fonts.light, fontSize: 41, lineHeight: 46, letterSpacing: -1, color: colors.ink },
    display: { fontFamily: fonts.light, fontSize: 36, lineHeight: 42, letterSpacing: -0.8, color: colors.ink },
    title: { fontFamily: fonts.light, fontSize: 27, lineHeight: 33, letterSpacing: -0.4, color: colors.ink },
    heading: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 24, color: colors.ink },
    body: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: colors.inkSoft },
    small: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: colors.muted },
    label: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.muted },
  }),
);

interface ButtonProps extends Omit<PressableProps, 'style'> {
  title: string;
  variant?: 'primary' | 'secondary' | 'ghost';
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
  secondary: { bg: 'transparent', fg: colors.ink, border: colors.line },
  ghost: { bg: 'transparent', fg: colors.ink, border: 'transparent' },
});

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  leading?: React.ReactNode;
}

/** Auswahl als Wort: gewählt = dunkel und unterstrichen */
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
      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.5 }]}
    >
      {leading}
      <View style={[styles.chipWord, selected && styles.chipWordOn]}>
        <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
      </View>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  return <View style={styles.chipRow}>{children}</View>;
}

/** zwei Ansichten zum Umschalten, z. B. „Ausgelegt | Am Model“ */
export function Tabs<V extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: V; label: string }[];
  value: V;
  onChange(id: NoInfer<V>): void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.tabs}>
      {items.map((it) => (
        <Chip key={it.id} label={it.label} selected={value === it.id} onPress={() => onChange(it.id)} />
      ))}
    </View>
  );
}

/** Zeile mit feiner Linie: links der Name, rechts der Wert */
export function Row({
  label,
  value,
  onPress,
  open,
  last,
  icon = 'chevron-forward',
}: {
  label: string;
  value?: string;
  onPress?(): void;
  /** aufgeklappt: Pfeil zeigt nach unten, keine Linie */
  open?: boolean;
  last?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      disabled={!onPress}
      onPress={() => {
        tap();
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityState={open === undefined ? undefined : { expanded: open }}
      style={({ pressed }) => [styles.row, (open || last) && { borderBottomWidth: 0 }, pressed && { opacity: 0.5 }]}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      {!!value && !open && (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      )}
      <Ionicons name={open ? 'chevron-up' : icon} size={15} color={colors.muted} style={!value || open ? styles.rowEnd : null} />
    </Pressable>
  );
}

/** Eingabefeld: nur eine Linie darunter */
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

/** Abschnitt mit feiner Linie darüber (früher eine Karte) */
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Badge({ label }: { label: string }) {
  const styles = useStyles();
  return <Text style={styles.badge}>{label}</Text>;
}

export function formatPrice(value: number, locale: 'de' | 'en', currency = 'EUR'): string {
  try {
    return new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
      style: 'currency',
      currency: currency || 'EUR',
      maximumFractionDigits: value >= 1000 ? 0 : 2,
    }).format(value);
  } catch {
    return `${value.toFixed(2)} €`;
  }
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    button: {
      minHeight: 56,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: spacing.sm,
      borderWidth: 1,
    },
    buttonSmall: { minHeight: 42, paddingHorizontal: 18 },
    buttonText: { fontFamily: fonts.regular, fontSize: 18.5 },
    buttonTextSmall: { fontSize: 16 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
    chipWord: { borderBottomWidth: 1.5, borderBottomColor: 'transparent' },
    chipWordOn: { borderBottomColor: colors.ink },
    chipText: { fontFamily: fonts.regular, fontSize: 19, lineHeight: 27, color: colors.muted },
    chipTextOn: { color: colors.ink },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, rowGap: 2 },
    tabs: { flexDirection: 'row', columnGap: 24 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 56,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    rowLabel: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 24, color: colors.ink },
    rowValue: { flex: 1, textAlign: 'right', fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: colors.muted },
    rowEnd: { marginLeft: 'auto' },
    field: {
      fontFamily: fonts.regular,
      fontSize: 18,
      color: colors.ink,
      paddingHorizontal: 0,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.ink,
    },
    fieldMultiline: { lineHeight: 25, minHeight: 96, textAlignVertical: 'top' },
    card: { paddingTop: spacing.xl, borderTopWidth: 1, borderTopColor: colors.line },
    badge: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  }),
);
