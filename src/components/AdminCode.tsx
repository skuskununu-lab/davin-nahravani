/** Admin-Code eingeben (Profil: 5-mal auf den runden Buchstaben tippen). Prüfen tut ihn nur der Server. */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Card, Field, T } from '@/components/ui';
import { clearAdminCode, saveAdminCode } from '@/services/admin';
import { refreshQuota, useQuota } from '@/services/quota';
import { spacing } from '@/theme';

export function AdminCode() {
  const { t } = useTranslation();
  const active = !!useQuota().quota?.outfits?.unlimited;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const check = async () => {
    setBusy(true);
    setProblem(null);
    await saveAdminCode(code);
    const quota = await refreshQuota();
    if (!quota?.outfits.unlimited) {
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
    <Card style={{ gap: spacing.md }}>
      <T variant="heading">{t('admin.title')}</T>
      <T variant="small">{t(active ? 'admin.active' : 'admin.hint')}</T>
      {active ? (
        <Button title={t('admin.off')} variant="secondary" small onPress={off} />
      ) : (
        <>
          <Field
            value={code}
            onChangeText={setCode}
            placeholder={t('admin.placeholder')}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            accessibilityLabel={t('admin.placeholder')}
          />
          <Button title={t('admin.check')} small loading={busy} disabled={!code.trim()} onPress={check} />
        </>
      )}
      {!!problem && <T>{problem}</T>}
    </Card>
  );
}
