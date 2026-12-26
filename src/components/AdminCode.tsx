/** Admin-Code eingeben (Profil: 5-mal auf den runden Buchstaben tippen). Prüfen tut ihn nur der Server. */
import React, { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, T } from '@/components/ui';
import { clearAdminCode, saveAdminCode } from '@/services/admin';
import { refreshQuota, useQuota } from '@/services/quota';
import { makeStyles, radius, spacing, useColors } from '@/theme';

export function AdminCode() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  // am Model-Limit zu sehen: Outfits können auch für alle ohne Limit sein (limits.ts)
  const active = !!useQuota().quota?.model?.unlimited;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const check = async () => {
    setBusy(true);
    setProblem(null);
    await saveAdminCode(code);
    const quota = await refreshQuota();
    if (!quota?.model.unlimited) {
      await clearAdminCode();
      setProblem(t(quota ? 'admin.wrong' : 'admin.offline'));
    }
    setCode('');
    setBusy(false);
  };
  const off = async () => {
    await clearAdminCode();
    await refreshQuota();
  };

  return (
    <Card style={styles.card}>
      <T variant="heading">{t('admin.title')}</T>
      <T variant="small">{t(active ? 'admin.active' : 'admin.hint')}</T>
      {active ? (
        <Button title={t('admin.off')} variant="secondary" small onPress={off} />
      ) : (
        <>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder={t('admin.placeholder')}
            placeholderTextColor={colors.muted}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            accessibilityLabel={t('admin.placeholder')}
            style={styles.input}
          />
          <Button title={t('admin.check')} variant="primary" small loading={busy} disabled={!code.trim()} onPress={check} />
        </>
      )}
      {!!problem && (
        <T variant="small" style={{ color: colors.accent }}>
          {problem}
        </T>
      )}
    </Card>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    card: { gap: spacing.md },
    input: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      fontSize: 16,
      color: colors.ink,
      backgroundColor: colors.background,
    },
  }),
);
