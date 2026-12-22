/**
 * Tageslimit (Davin 21.12.): freundliche Meldung, wenn alle KI-Runden für heute verbraucht sind.
 * Holt außerdem den Stand vom Server – beim Start, nach An-/Abmelden und wenn die App wieder nach vorne kommt.
 * Die Zahlen stehen zentral in services/limits.ts, entscheiden tut der Server.
 */
import React, { useEffect, useRef } from 'react';
import { AppState as RNAppState, Modal, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { quotaDay } from '@/services/limits';
import { refreshQuota, showQuotaHit, useQuota } from '@/services/quota';
import { useApp } from '@/state/AppState';
import { makeStyles, spacing } from '@/theme';

import { Button, T } from './ui';

const REFRESH_MS = 10 * 60 * 1000;

export function LimitSheet() {
  const styles = useStyles();
  const { t } = useTranslation();
  const { user } = useApp();
  const { quota, hit } = useQuota();
  const fetched = useRef({ at: 0, day: '' });

  // Stand holen: Start, anderes Konto, und beim Zurückkommen in die App (neuer Tag oder > 10 Min.)
  useEffect(() => {
    if (!user) return;
    const load = () => {
      fetched.current = { at: Date.now(), day: quotaDay() };
      refreshQuota().catch(() => {});
    };
    load();
    const sub = RNAppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (fetched.current.day !== quotaDay() || Date.now() - fetched.current.at > REFRESH_MS) load();
    });
    return () => sub.remove();
  }, [user]);

  const state = hit ? quota?.[hit] : undefined;
  const close = () => showQuotaHit(null);

  return (
    <Modal visible={!!hit} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t('common.close')}>
        <Pressable style={styles.card} onPress={() => {}}>
          <T variant="title">
            {t(hit === 'model' ? 'limits.modelTitle' : 'limits.outfitsTitle')}
          </T>
          <T>
            {t(hit === 'model' ? 'limits.modelText' : 'limits.outfitsText', { count: state?.limit ?? 0 })}
          </T>
          <T variant="small">{t('limits.stillFree')}</T>
          <Button title={t('limits.ok')} onPress={close} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
    },
    card: {
      width: '100%',
      maxWidth: 380,
      backgroundColor: colors.background,
      padding: spacing.page,
      gap: spacing.lg,
    },
  }),
);
