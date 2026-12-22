/**
 * Freundliche Erinnerung für Gäste (Davin 20.12.): erst wenn schon etwas gespeichert ist,
 * nie als Sperre. „Später“ blendet sie für 7 Tage aus.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/state/AppState';
import { keys, loadJson, saveJson } from '@/state/storage';
import { makeStyles, spacing } from '@/theme';

import { AccountSheet } from './AccountSheet';
import { Button, T } from './ui';

const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

export function GuestReminder() {
  const styles = useStyles();
  const { t } = useTranslation();
  const { user, saved, wishlist } = useApp();
  // null = noch nicht geladen; true = „Später“ gilt noch
  const [snoozed, setSnoozed] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    loadJson<number>(keys.guestReminder, 0).then((until) => setSnoozed(until > Date.now()));
  }, []);

  const hasSomething = saved.length + wishlist.length > 0;
  if (user?.provider !== 'demo' || !hasSomething || snoozed !== false) return null;

  const later = () => {
    setSnoozed(true);
    saveJson(keys.guestReminder, Date.now() + SNOOZE_MS);
  };

  return (
    <View style={styles.box}>
      <T variant="heading">{t('account.reminderTitle')}</T>
      <T>{t('account.reminderText')}</T>
      <View style={styles.row}>
        <Button title={t('account.create')} variant="primary" small onPress={() => setOpen(true)} />
        <Button title={t('account.later')} variant="ghost" small onPress={later} />
      </View>
      <AccountSheet visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    box: { gap: spacing.sm, paddingBottom: spacing.xl, borderBottomWidth: 1, borderBottomColor: colors.line },
    row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  }),
);
