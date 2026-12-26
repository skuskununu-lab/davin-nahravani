/** „Weitere Stile entdecken“ (Davin 26.12.): ruhige Liste zum Suchen und Antippen, ohne Bilder; bis zu drei Stile mischen. */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { findStyles, isPicked, MORE_STYLES, styleLabel, togglePick, type MoreStyle } from '@/data/moreStyles';
import { MAX_STYLES, STYLE_TEXT_MAX, type OutfitRequest } from '@/services/types';
import { makeStyles, MAX_CONTENT_WIDTH, spacing, useColors } from '@/theme';

import { Button, Chip, ChipRow, Field, T } from './ui';

type Picks = Pick<OutfitRequest, 'styles' | 'looks'>;

interface Props {
  visible: boolean;
  picks: Picks;
  onChange(picks: Picks): void;
  /** nichts gefunden: die eigenen Worte übernehmen */
  onOwnWords(text: string): void;
  onClose(): void;
}

export function StylePicker({ visible, picks, onChange, onOwnWords, onClose }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const [query, setQuery] = useState('');
  const found = findStyles(query);
  const groups = MORE_STYLES.map((g) => ({ ...g, styles: g.styles.filter((s) => found.includes(s)) })).filter(
    (g) => g.styles.length,
  );
  const count = picks.styles.length + (picks.looks?.length ?? 0);
  const close = () => {
    setQuery('');
    onClose();
  };
  const chip = (style: MoreStyle) => (
    <Chip
      key={style.name}
      label={styleLabel(style, locale)}
      selected={isPicked(picks, style)}
      onPress={() => onChange(togglePick(picks, style))}
    />
  );
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={close}
    >
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <View style={styles.inner}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <T variant="title">{t('stylePicker.title')}</T>
              <T variant="small">
                {count ? t('stylePicker.count', { n: count, max: MAX_STYLES }) : t('stylePicker.hint', { max: MAX_STYLES })}
              </T>
            </View>
            <Button title={t('stylePicker.done')} small onPress={close} />
          </View>
          <Field
            value={query}
            onChangeText={setQuery}
            placeholder={t('stylePicker.search')}
            accessibilityLabel={t('stylePicker.search')}
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            maxLength={STYLE_TEXT_MAX / 2}
            style={{ backgroundColor: colors.surface }}
          />
        </View>
        <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          {groups.map((g) => (
            <View key={g.id} style={styles.group}>
              <T variant="label">{t(`stylePicker.group_${g.id}`)}</T>
              <ChipRow>{g.styles.map(chip)}</ChipRow>
            </View>
          ))}
          {!groups.length && (
            <View style={styles.group}>
              <T>{t('stylePicker.none')}</T>
              <Button
                title={t('stylePicker.useWords', { text: query.trim() })}
                variant="secondary"
                icon={<Ionicons name="add" size={18} color={colors.ink} />}
                onPress={() => {
                  onOwnWords(query.trim());
                  close();
                }}
              />
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    inner: { padding: spacing.lg, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    list: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xxl,
      gap: spacing.xl,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    group: { gap: spacing.md },
  }),
);
