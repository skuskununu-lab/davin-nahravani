/**
 * Einstellungen: Aussehen (Hell/Dunkel/System), Sprache, eigene Vorlieben,
 * Vibration, Daten & Konto, Infos (Fotos, Shop-Links).
 */
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FeedbackSheet } from '@/components/FeedbackSheet';
import { ScreenHeader } from '@/components/ScreenHeader';
import { BrandSizes } from '@/components/BrandSizes';
import { TastePicker } from '@/components/TastePicker';
import { Button, Card, Chip, ChipRow, T, tap } from '@/components/ui';
import { COLORS } from '@/data/catalog';
import { PREF_COLORS } from '@/data/options';
import { PHOTO_CREDIT } from '@/data/photos';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors, useTheme, type ThemePref } from '@/theme';

const THEMES: { id: ThemePref; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'system', icon: 'phone-portrait-outline' },
  { id: 'light', icon: 'sunny-outline' },
  { id: 'dark', icon: 'moon-outline' },
];

type ColorMode = 'like' | 'avoid';

export default function SettingsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const loc = i18n.language === 'en' ? 'en' : 'de';
  const { pref, setPref } = useTheme();
  const {
    locale,
    setLocale,
    preferences,
    setPreferences,
    settings,
    updateSettings,
    resetTaste,
    deleteAllData,
    deleteAccount,
    user,
    request,
  } = useApp();
  const [notes, setNotes] = useState(preferences.notes);
  const [colorMode, setColorMode] = useState<ColorMode>('like');
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const toggleColor = (c: string) => {
    tap();
    const like = preferences.likeColors.filter((x) => x !== c);
    const avoid = preferences.avoidColors.filter((x) => x !== c);
    const wasOn = colorMode === 'like' ? preferences.likeColors.includes(c) : preferences.avoidColors.includes(c);
    if (!wasOn) (colorMode === 'like' ? like : avoid).push(c);
    setPreferences({ likeColors: like, avoidColors: avoid });
  };

  const hasAccount = !!user && user.provider !== 'demo';
  const confirmDelete = () => {
    const run = async () => {
      if (!hasAccount) {
        await deleteAllData();
        return;
      }
      // Konto: erst in der Cloud löschen (bei Apple auch die Anmeldung widerrufen), dann auf dem Handy
      const result = await deleteAccount();
      if (result === 'failed') {
        Alert.alert(t('settings.deleteFailed'));
      }
    };
    if (Platform.OS === 'web') {
      run();
      return;
    }
    Alert.alert(t('settings.deleteTitle'), t(hasAccount ? 'settings.deleteTextAccount' : 'settings.deleteText'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.deleteConfirm'), style: 'destructive', onPress: run },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={t('settings.title')} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>
          <Card style={styles.section}>
            <T variant="label">{t('settings.help')}</T>
            <Button
              title={t('feedback.open')}
              variant="secondary"
              small
              icon={<Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.ink} />}
              onPress={() => setFeedbackOpen(true)}
            />
            <View style={styles.legalRow}>
              <Button title={t('legal.privacy')} variant="ghost" small onPress={() => router.push('/legal/privacy')} />
              <Button title={t('legal.imprint')} variant="ghost" small onPress={() => router.push('/legal/imprint')} />
            </View>
          </Card>

          <Card style={styles.section}>
            <T variant="label">{t('settings.appearance')}</T>
            <View style={styles.themeRow}>
              {THEMES.map((th) => {
                const on = pref === th.id;
                return (
                  <Pressable
                    key={th.id}
                    onPress={() => {
                      tap();
                      setPref(th.id);
                    }}
                    style={[styles.themeTile, on && styles.themeTileOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Ionicons name={th.icon} size={22} color={on ? colors.accent : colors.inkSoft} />
                    <T style={[styles.themeText, on && { color: colors.accent }]}>{t(`settings.theme_${th.id}`)}</T>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          <Card style={styles.section}>
            <T variant="label">{t('settings.preferences')}</T>
            <T variant="small">{t('settings.preferencesHint')}</T>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              onBlur={() => setPreferences({ notes: notes.trim() })}
              placeholder={t('settings.notesPlaceholder')}
              placeholderTextColor={colors.muted}
              multiline
              maxLength={600}
              style={styles.notes}
              accessibilityLabel={t('settings.preferences')}
            />
            {notes.trim() !== preferences.notes && (
              <Button title={t('settings.saveNotes')} small onPress={() => setPreferences({ notes: notes.trim() })} />
            )}

            <ChipRow>
              <Chip label={t('settings.likeColors')} selected={colorMode === 'like'} onPress={() => setColorMode('like')} />
              <Chip label={t('settings.avoidColors')} selected={colorMode === 'avoid'} onPress={() => setColorMode('avoid')} />
            </ChipRow>
            <View style={styles.swatches}>
              {PREF_COLORS.map((c) => {
                const liked = preferences.likeColors.includes(c);
                const avoided = preferences.avoidColors.includes(c);
                return (
                  <Pressable
                    key={c}
                    onPress={() => toggleColor(c)}
                    style={styles.swatchItem}
                    accessibilityRole="button"
                    accessibilityLabel={COLORS[c]?.name[loc]}
                    accessibilityState={{ selected: liked || avoided }}
                  >
                    <View
                      style={[
                        styles.swatch,
                        { backgroundColor: COLORS[c]?.hex },
                        liked && { borderColor: colors.success, borderWidth: 3 },
                        avoided && { borderColor: colors.danger, borderWidth: 3, opacity: 0.6 },
                      ]}
                    >
                      {(liked || avoided) && (
                        <Ionicons
                          name={liked ? 'heart' : 'close'}
                          size={15}
                          color={c === 'white' || c === 'cream' ? '#16151A' : '#FFFFFF'}
                        />
                      )}
                    </View>
                    <T style={styles.swatchText}>{COLORS[c]?.name[loc]}</T>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ marginTop: spacing.md }}>
              <TastePicker gender={request.gender} value={preferences} onChange={setPreferences} />
            </View>
          </Card>

          <Card style={styles.section}>
            <BrandSizes value={preferences.brandSizes} onChange={(brandSizes) => setPreferences({ brandSizes })} />
          </Card>

          <Card style={styles.section}>
            <T variant="label">{t('profile.language')}</T>
            <ChipRow>
              <Chip label="Deutsch" selected={locale === 'de'} onPress={() => setLocale('de')} />
              <Chip label="English" selected={locale === 'en'} onPress={() => setLocale('en')} />
            </ChipRow>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <T variant="heading">{t('settings.haptics')}</T>
                <T variant="small">{t('settings.hapticsHint')}</T>
              </View>
              <Switch
                value={settings.haptics}
                onValueChange={(v) => updateSettings({ haptics: v })}
                trackColor={{ true: colors.accent, false: colors.line }}
                accessibilityLabel={t('settings.haptics')}
              />
            </View>
          </Card>

          <Card style={styles.section}>
            <T variant="label">{t('settings.data')}</T>
            <T variant="small">{t('settings.dataHint')}</T>
            <Button title={t('profile.tasteReset')} variant="secondary" small onPress={resetTaste} />
            <Button title={t('settings.deleteAll')} variant="secondary" small onPress={confirmDelete} style={styles.danger} />
          </Card>

          <Card style={styles.section}>
            <T variant="label">{t('settings.about')}</T>
            <T variant="small">{t('settings.affiliate')}</T>
            <T variant="small">{t('settings.photos', { credit: PHOTO_CREDIT })}</T>
            <T variant="small">{t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}</T>
          </Card>
        </View>
      </ScrollView>
      <FeedbackSheet visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl * 2 },
    inner: { padding: spacing.lg, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
    section: { gap: spacing.md },
    themeRow: { flexDirection: 'row', gap: spacing.sm },
    themeTile: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
      paddingVertical: spacing.md,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: colors.line,
      backgroundColor: colors.background,
    },
    themeTileOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
    themeText: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
    notes: {
      minHeight: 96,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.background,
      padding: spacing.md,
      color: colors.ink,
      fontSize: 15,
      textAlignVertical: 'top',
    },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    swatchItem: { alignItems: 'center', gap: 4, width: 58 },
    swatch: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchText: { fontSize: 11, color: colors.muted, textAlign: 'center' },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    danger: { borderColor: colors.danger },
    legalRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  }),
);
