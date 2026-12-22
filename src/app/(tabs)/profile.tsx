import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountSheet } from '@/components/AccountSheet';
import { AdminCode } from '@/components/AdminCode';
import { Button, Card, Row, T } from '@/components/ui';
import { COLORS } from '@/data/catalog';
import { topPreferences } from '@/services/taste';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, spacing } from '@/theme';

export default function ProfileScreen() {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const { user, taste, resetTaste, signOut, wardrobe } = useApp();
  const prefs = topPreferences(taste, 4);
  const hasTaste = prefs.styles.length > 0 || prefs.colors.length > 0;
  const loc = i18n.language === 'en' ? 'en' : 'de';
  const isGuest = !user || user.provider === 'demo';
  const [accountOpen, setAccountOpen] = useState(false);
  // Admin-Code: versteckt hinter 5-mal Tippen auf den runden Buchstaben
  const [taps, setTaps] = useState(0);

  // Gast: Name in der App-Sprache (gespeichert ist „Gast“, auf Englisch soll „Guest“ stehen)
  const shownName = isGuest ? t('profile.guestName') : user?.name;
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>
          <T variant="display" accessibilityRole="header">
            {t('profile.title')}
          </T>

          <View style={styles.user}>
            <Pressable onPress={() => setTaps((n) => n + 1)} accessible={false} style={styles.avatar}>
              <T style={styles.avatarText}>{(shownName ?? '?').slice(0, 1).toUpperCase()}</T>
            </Pressable>
            <View style={{ flex: 1 }}>
              <T variant="heading">{shownName}</T>
              {!!user?.email && <T variant="small">{user.email}</T>}
              <T variant="small">
                {isGuest
                  ? t('profile.guest')
                  : t('profile.signedInWith', { provider: t(`profile.provider_${user?.provider}`) })}
              </T>
            </View>
          </View>

          {taps >= 5 && <AdminCode />}

          {isGuest && (
            <Card style={styles.section}>
              <T variant="heading">{t('account.reminderTitle')}</T>
              <T>{t('account.reminderText')}</T>
              <Button title={t('account.create')} onPress={() => setAccountOpen(true)} />
              <AccountSheet visible={accountOpen} onClose={() => setAccountOpen(false)} />
            </Card>
          )}

          <Card style={styles.section}>
            <T variant="label">{t('profile.taste')}</T>
            {!hasTaste ? (
              <T variant="body">{t('profile.tasteEmpty')}</T>
            ) : (
              <>
                {prefs.styles.length > 0 && (
                  <View style={styles.prefBlock}>
                    <T variant="small">{t('profile.tasteStyles')}</T>
                    <T variant="heading">{prefs.styles.map((s) => t(`styles.${s}`)).join(', ')}</T>
                  </View>
                )}
                {prefs.colors.length > 0 && (
                  <View style={styles.prefBlock}>
                    <T variant="small">{t('profile.tasteColors')}</T>
                    <View style={styles.swatches}>
                      {prefs.colors.map((c) => (
                        <View key={c} style={styles.swatchItem}>
                          <View style={[styles.swatch, { backgroundColor: COLORS[c]?.hex ?? '#ccc' }]} />
                          <T variant="small">{COLORS[c]?.name[loc] ?? c}</T>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
                <Button title={t('profile.tasteReset')} variant="secondary" small onPress={resetTaste} />
              </>
            )}
          </Card>

          <View style={styles.rows}>
            <Row label={t('settings.title')} onPress={() => router.push('/settings')} />
            <Row
              label={t('profile.ownClothes')}
              value={t('home.pieceCount', { count: wardrobe.length })}
              onPress={() => router.navigate('/wardrobe')}
            />
          </View>

          {!isGuest && <Button title={t('profile.logout')} variant="secondary" onPress={signOut} />}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl },
    inner: {
      paddingHorizontal: spacing.page,
      paddingTop: spacing.xl,
      gap: spacing.xl,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    user: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
    avatar: {
      width: 56,
      height: 56,
      borderRadius: 28,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: { fontSize: 23, lineHeight: 29, color: colors.ink },
    section: { gap: spacing.md },
    prefBlock: { gap: spacing.sm },
    swatches: { flexDirection: 'row', gap: spacing.lg, flexWrap: 'wrap' },
    swatchItem: { alignItems: 'center', gap: 4 },
    swatch: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: colors.line,
    },
    rows: { borderTopWidth: 1, borderTopColor: colors.line },
  }),
);
