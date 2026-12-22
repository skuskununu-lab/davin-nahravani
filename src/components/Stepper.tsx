/**
 * Zahl mit − / + Knöpfen und Eingabefeld (für Temperatur und Budget).
 * `null` heißt "nicht gesetzt" – dann steht dort z. B. "egal".
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { fonts, makeStyles, spacing, useColors } from '@/theme';

import { T, tap } from './ui';

interface Props {
  value: number | null;
  onChange(value: number | null): void;
  /** Schrittweite, abhängig vom aktuellen Wert */
  step: (value: number) => number;
  min: number;
  max: number;
  /** Startwert beim ersten + oder − */
  start: number;
  unit: string;
  /** Text, wenn nichts gesetzt ist (z. B. "egal") */
  emptyLabel?: string;
  /** Beim Unterschreiten von `min` zurück auf "nicht gesetzt" */
  clearBelowMin?: boolean;
  accessibilityLabel: string;
  decreaseLabel: string;
  increaseLabel: string;
  inputWidth?: number;
  allowNegative?: boolean;
}

export function Stepper({
  value,
  onChange,
  step,
  min,
  max,
  start,
  unit,
  emptyLabel = '–',
  clearBelowMin,
  accessibilityLabel,
  decreaseLabel,
  increaseLabel,
  inputWidth = 56,
  allowNegative,
}: Props) {
  const styles = useStyles();
  const colors = useColors();
  // Während des Tippens zeigen wir den getippten Text, sonst den Wert
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const shown = editing ? text : value === null ? '' : String(value);

  const change = (dir: -1 | 1) => {
    tap();
    if (value === null) {
      onChange(start);
      return;
    }
    const next = value + dir * step(dir === 1 ? value : Math.max(min, value - 1));
    if (next < min) onChange(clearBelowMin ? null : min);
    else onChange(Math.min(max, next));
  };

  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => change(-1)} style={styles.stepBtn} hitSlop={6} accessibilityLabel={decreaseLabel}>
        <Ionicons name="remove" size={20} color={colors.ink} />
      </Pressable>
      <View style={styles.valueBox}>
        <TextInput
          value={shown}
          onFocus={() => {
            setText(value === null ? '' : String(value));
            setEditing(true);
          }}
          onBlur={() => setEditing(false)}
          onChangeText={(t) => {
            setText(t);
            const n = parseInt(t.replace(/[^\d-]/g, ''), 10);
            if (!Number.isFinite(n)) onChange(null);
            else onChange(Math.max(allowNegative ? min : Math.max(0, min), Math.min(max, n)));
          }}
          placeholder={emptyLabel}
          placeholderTextColor={colors.muted}
          keyboardType={allowNegative ? 'numbers-and-punctuation' : 'number-pad'}
          returnKeyType="done"
          style={[styles.input, { width: inputWidth }, !shown && styles.empty]}
          maxLength={6}
          accessibilityLabel={accessibilityLabel}
        />
        {(value !== null || editing) && <T style={styles.unit}>{unit}</T>}
      </View>
      <Pressable onPress={() => change(1)} style={styles.stepBtn} hitSlop={6} accessibilityLabel={increaseLabel}>
        <Ionicons name="add" size={20} color={colors.ink} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
    },
    stepBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    valueBox: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
    },
    input: {
      fontFamily: fonts.regular,
      fontSize: 21,
      color: colors.ink,
      textAlign: 'right',
      padding: 0,
    },
    empty: { textAlign: 'center' },
    unit: { fontSize: 16, color: colors.muted, marginLeft: 3 },
  }),
);
