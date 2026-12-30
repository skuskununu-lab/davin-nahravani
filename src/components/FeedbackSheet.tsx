/** Feedback senden (Einstellungen): Nachricht schreiben, sehen was mitgeschickt wird, senden. */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FEEDBACK_MAX, feedbackInfo, sendFeedback } from '@/services/feedback';
import { track } from '@/services/stats';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

import { Button, T, tap } from './ui';

export function FeedbackSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const info = feedbackInfo();

  const close = () => {
    if (state === 'sent') setMessage('');
    setState('idle');
    onClose();
  };

  const send = async () => {
    tap();
    setState('sending');
    const ok = await sendFeedback(message.trim(), i18n.language === 'en' ? 'en' : 'de');
    if (ok) track('feedback_sent');
    setState(ok ? 'sent' : 'failed');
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
              {t('feedback.title')}
            </T>
            <Button title={t('common.close')} variant="secondary" small onPress={close} />
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {state === 'sent' ? (
              <T variant="body">{t('feedback.thanks')}</T>
            ) : (
              <>
                <T variant="small">{t('feedback.text')}</T>
                <TextInput
                  value={message}
                  onChangeText={setMessage}
                  placeholder={t('feedback.placeholder')}
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                  multiline
                  autoFocus
                  maxLength={FEEDBACK_MAX}
                  accessibilityLabel={t('feedback.title')}
                />
                <T variant="small" style={styles.info}>
                  {t('feedback.attached', {
                    details: [`Outfitbuilder ${info.appVersion}`, info.os, info.model].filter(Boolean).join(' · '),
                  })}
                </T>
                {state === 'failed' && (
                  <T variant="small" style={styles.failed}>
                    {t('feedback.failed')}
                  </T>
                )}
                <Button
                  title={t('feedback.send')}
                  onPress={send}
                  disabled={message.trim().length < 2}
                  loading={state === 'sending'}
                />
              </>
            )}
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
    body: { gap: spacing.md, padding: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
    input: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      fontSize: 15,
      color: colors.ink,
      minHeight: 140,
      textAlignVertical: 'top',
    },
    info: { color: colors.muted },
    failed: { color: colors.inkSoft, backgroundColor: colors.accentSoft, padding: spacing.md, borderRadius: 12 },
  }),
);
