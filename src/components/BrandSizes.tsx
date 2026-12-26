/**
 * Größe pro Marke (Davin 20.12.): z. B. „Zara: M, COS: S“. Wird beim Kaufen-Knopf angezeigt
 * („Größe M wählen“), damit man im Shop gleich die richtige Größe nimmt.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CLOTHING_SIZES } from '@/data/age';
import type { ClothingSize, Preferences } from '@/services/types';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { Button, Chip, ChipRow, T } from './ui';

type Sizes = NonNullable<Preferences['brandSizes']>;

export function BrandSizes({ value, onChange }: { value: Sizes | undefined; onChange: (v: Sizes) => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const [brand, setBrand] = useState('');
  const [size, setSize] = useState<ClothingSize | null>(null);
  const list = Object.entries(value ?? {});
  const key = brand.trim().toLowerCase();

  const add = () => {
    if (!key || !size) return;
    onChange({ ...(value ?? {}), [key]: size });
    setBrand('');
    setSize(null);
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <T variant="label">{t('brandSizes.title')}</T>
      <T variant="small">{t('brandSizes.hint')}</T>
      {list.map(([b, s]) => (
        <View key={b} style={styles.row}>
          <T variant="body" style={{ flex: 1, textTransform: 'capitalize' }}>
            {b}
          </T>
          <T variant="heading">{s}</T>
          <Pressable
            onPress={() => {
              const next = { ...(value ?? {}) };
              delete next[b];
              onChange(next);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('brandSizes.remove', { brand: b })}
          >
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </Pressable>
        </View>
      ))}
      <TextInput
        value={brand}
        onChangeText={setBrand}
        placeholder={t('brandSizes.placeholder')}
        placeholderTextColor={colors.muted}
        style={styles.input}
        maxLength={40}
        autoCapitalize="words"
        accessibilityLabel={t('brandSizes.placeholder')}
      />
      <ChipRow>
        {CLOTHING_SIZES.map((s) => (
          <Chip key={s} label={s} selected={size === s} onPress={() => setSize(size === s ? null : s)} />
        ))}
      </ChipRow>
      <Button title={t('brandSizes.add')} variant="secondary" small onPress={add} disabled={!key || !size} />
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    input: {
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.background,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      color: colors.ink,
      fontSize: 15,
    },
  }),
);
