/** Datenschutz (/legal/privacy) und Impressum (/legal/imprint) – auch ohne Anmeldung und im Web erreichbar. */
import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ScreenHeader';
import { T } from '@/components/ui';
import { LEGAL_CONTACT, LEGAL_UPDATED, PRIVACY } from '@/data/legal';
import { makeStyles, MAX_CONTENT_WIDTH, spacing } from '@/theme';

export default function LegalScreen() {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const loc = i18n.language === 'en' ? 'en' : 'de';
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const imprint = doc === 'imprint';
  const missing = t('legal.missing');
  const contact = (
    <View style={styles.block}>
      <T variant="body">{LEGAL_CONTACT.name || missing}</T>
      <T variant="body">{LEGAL_CONTACT.address || missing}</T>
      <T variant="body">{t('legal.email', { email: LEGAL_CONTACT.email || missing })}</T>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={t(imprint ? 'legal.imprint' : 'legal.privacy')} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.inner}>
          {imprint ? (
            <>
              <T variant="label">{t('legal.imprintBy')}</T>
              {contact}
              <T variant="small">{t('legal.imprintNote')}</T>
            </>
          ) : (
            <>
              <T variant="label">{t('legal.controller')}</T>
              {contact}
              {PRIVACY.map((s) => (
                <View key={s.title.de} style={styles.block}>
                  <T variant="heading">{s.title[loc]}</T>
                  <T variant="body">{s.body[loc]}</T>
                </View>
              ))}
            </>
          )}
          <T variant="small">{t('legal.updated', { date: LEGAL_UPDATED[loc] })}</T>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl * 2 },
    inner: {
      paddingHorizontal: spacing.page,
      paddingTop: spacing.md,
      gap: spacing.xl,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    block: { gap: spacing.xs },
  }),
);
