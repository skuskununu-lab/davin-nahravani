/**
 * Limit (Davin 21.12., seit 29.12. pro Monat): freundliche Meldung, wenn alle KI-Runden verbraucht sind.
 * Holt außerdem den Stand vom Server – beim Start, nach An-/Abmelden und wenn die App wieder nach vorne kommt.
 * Die Zahlen stehen zentral in services/limits.ts, entscheiden tut der Server.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { AppState as RNAppState, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { quotaMonth } from '@/services/limits';
import { refreshQuota, showQuotaHit, useQuota } from '@/services/quota';
import { useApp } from '@/state/AppState';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { Button, T } from './ui';

const REFRESH_MS = 10 * 60 * 1000;

export function LimitSheet() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { user } = useApp();
  const { quota, hit } = useQuota();
  const fetched = useRef({ at: 0, month: '' });

  // Stand holen: Start, anderes Konto, und beim Zurückkommen in die App (neuer Monat oder > 10 Min.)
  useEffect(() => {
    if (!user) return;
    const load = () => {
      fetched.current = { at: Date.now(), month: quotaMonth() };
      refreshQuota().catch(() => {});
    };
    load();
    const sub = RNAppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (fetched.current.month !== quotaMonth() || Date.now() - fetched.current.at > REFRESH_MS) load();
    });
    return () => sub.remove();
  }, [user]);

  const state = hit ? quota?.[hit] : undefined;
  const close = () => showQuotaHit(null);

  return (
    <Modal visible={!!hit} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t('common.close')}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.icon}>
            <Ionicons name="moon-outline" size={26} color={colors.accent} />
          </View>
          <T variant="title" style={styles.center}>
            {t(hit === 'model' ? 'limits.modelTitle' : 'limits.outfitsTitle')}
          </T>
          <T variant="body" style={styles.center}>
            {t(hit === 'model' ? 'limits.modelText' : 'limits.outfitsText', { count: state?.limit ?? 0 })}
          </T>
          <T variant="small" style={[styles.center, styles.free]}>
            {t('limits.stillFree')}
          </T>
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
      backgroundColor: 'rgba(22,21,26,0.38)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
    },
    card: {
      width: '100%',
      maxWidth: 380,
      backgroundColor: colors.background,
      borderRadius: radius.lg,
      padding: spacing.xl,
      gap: spacing.md,
      alignItems: 'stretch',
    },
    icon: {
      alignSelf: 'center',
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    center: { textAlign: 'center' },
    free: { color: colors.muted },
  }),
);
