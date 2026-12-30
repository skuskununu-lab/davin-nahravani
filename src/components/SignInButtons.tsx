/**
 * Die Anmelde-Knöpfe „Mit Apple“ und „Mit Google“ (Login-Seite und „Konto anlegen“ für Gäste).
 * Apple: auf dem iPhone/iPad Apples eigener Knopf, sonst ein schwarzer Knopf (Login über den Browser).
 */
import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, T } from '@/components/ui';
import { AuthCancelledError, AuthNotReadyError, isAppleAvailable, signInWithApple, signInWithGoogle } from '@/services/auth';
import type { User } from '@/services/types';
import { makeStyles, spacing, useColors } from '@/theme';

export function SignInButtons({ onUser, disabled }: { onUser: (user: User) => Promise<void>; disabled?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const [nativeApple, setNativeApple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    isAppleAvailable().then(setNativeApple);
  }, []);

  const run = (provider: 'apple' | 'google') => async () => {
    setMessage(null);
    setBusy(true);
    try {
      await onUser(await (provider === 'apple' ? signInWithApple() : signInWithGoogle()));
    } catch (error) {
      if (error instanceof AuthCancelledError) return;
      if (error instanceof AuthNotReadyError) setMessage(t('login.notReady'));
      else setMessage(t('login.failed'));
    } finally {
      setBusy(false);
    }
  };

  const off = busy || disabled;
  return (
    <View style={styles.wrap}>
      {nativeApple ? (
        <View pointerEvents={off ? 'none' : 'auto'} style={off && { opacity: 0.55 }}>
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={26}
            style={styles.appleButton}
            onPress={run('apple')}
          />
        </View>
      ) : (
        <Button
          title={t('login.apple')}
          variant="primary"
          icon={<Ionicons name="logo-apple" size={19} color={colors.onInk} />}
          onPress={run('apple')}
          disabled={off}
        />
      )}
      <Button
        title={t('login.google')}
        variant="secondary"
        icon={<Ionicons name="logo-google" size={18} color={colors.ink} />}
        onPress={run('google')}
        disabled={off}
      />
      {message && (
        <T variant="small" style={styles.message}>
          {message}
        </T>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    wrap: { gap: spacing.md },
    appleButton: { height: 52, width: '100%' },
    message: {
      textAlign: 'center',
      color: colors.inkSoft,
      backgroundColor: colors.accentSoft,
      padding: spacing.md,
      borderRadius: 12,
    },
  }),
);
