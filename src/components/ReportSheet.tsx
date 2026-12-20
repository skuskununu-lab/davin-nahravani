/**
 * „Bild melden“ für ein KI-Bild (Am Model). Grund wählen, optional ein Satz dazu, senden.
 * Die Meldung geht an den Posteingang auf unserem Server; das Bild wird danach auf dem Handy ausgeblendet.
 */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason } from '@/services/reportReasons';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

import { Button, Chip, T, tap } from './ui';

export function ReportSheet({
  visible,
  onClose,
  onSend,
}: {
  visible: boolean;
  onClose: () => void;
  /** true = Meldung angekommen */
  onSend: (reason: ReportReason, note: string) => Promise<boolean>;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'failed'>('idle');

  const close = () => {
    setReason(null);
    setNote('');
    setState('idle');
    onClose();
  };

  const send = async () => {
    if (!reason) return;
    tap();
    setState('sending');
    const ok = await onSend(reason, note.trim());
    if (ok) close();
    else setState('failed');
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={close}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <T variant="title" style={{ flex: 1 }}>
              {t('report.title')}
            </T>
            <Button title={t('common.cancel')} variant="secondary" small onPress={close} />
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <T variant="small">{t('report.text')}</T>
            <View style={styles.reasons} accessibilityRole="radiogroup">
              {REPORT_REASONS.map((r) => (
                <Chip key={r} label={t(`report.reason_${r}`)} selected={reason === r} onPress={() => setReason(r)} />
              ))}
            </View>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder={t('report.notePlaceholder')}
              placeholderTextColor={colors.muted}
              style={styles.input}
              multiline
              maxLength={REPORT_NOTE_MAX}
              accessibilityLabel={t('report.notePlaceholder')}
            />
            {state === 'failed' && (
              <T variant="small" style={styles.failed}>
                {t('report.failed')}
              </T>
            )}
            <Button
              title={t('report.send')}
              onPress={send}
              disabled={!reason}
              loading={state === 'sending'}
            />
            <T variant="small" style={styles.privacy}>
              {t('report.privacy')}
            </T>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    body: {
      gap: spacing.md,
      padding: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    input: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      fontSize: 15,
      color: colors.ink,
      minHeight: 88,
      textAlignVertical: 'top',
    },
    failed: { color: colors.inkSoft, backgroundColor: colors.accentSoft, padding: spacing.md, borderRadius: 12 },
    privacy: { color: colors.muted },
  }),
);
