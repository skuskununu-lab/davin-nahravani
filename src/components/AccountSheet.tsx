/** „Konto anlegen“ für Gäste: Apple oder Google – alles, was du als Gast gespeichert hast, kommt mit. */
import React from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { SignInButtons } from './SignInButtons';
import { Button, T } from './ui';

export function AccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { signIn } = useApp();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <T variant="title" style={{ flex: 1 }}>
            {t('account.title')}
          </T>
          <Button title={t('common.close')} variant="secondary" small onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <T variant="body">{t('account.text')}</T>
          <SignInButtons
            onUser={async (u) => {
              await signIn(u);
              onClose();
            }}
          />
          <T variant="small">{t('account.keep')}</T>
        </ScrollView>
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
      paddingHorizontal: spacing.page,
      paddingVertical: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    body: {
      paddingHorizontal: spacing.page,
      paddingVertical: spacing.lg,
      gap: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
  }),
);
