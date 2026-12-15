import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GarmentArt } from '@/components/GarmentArt';
import { Logo } from '@/components/Logo';
import { Button, T } from '@/components/ui';
import {
  AuthCancelledError,
  AuthNotReadyError,
  demoUser,
  isAppleAvailable,
  signInWithApple,
  signInWithGoogle,
} from '@/services/auth';
import { useApp } from '@/state/AppState';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

export default function LoginScreen() {
  const { t } = useTranslation();
  const { signIn } = useApp();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    isAppleAvailable().then(setAppleAvailable);
  }, []);

  const apple = async () => {
    setMessage(null);
    try {
      setBusy(true);
      await signIn(await signInWithApple());
    } catch (error) {
      if (!(error instanceof AuthCancelledError)) setMessage(t('login.failed'));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setMessage(null);
    try {
      await signIn(await signInWithGoogle());
    } catch (error) {
      setMessage(error instanceof AuthNotReadyError ? t('login.googleNotReady') : t('login.failed'));
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.hero}>
          <View style={styles.collage}>
            <View style={{ transform: [{ rotate: '-8deg' }], marginRight: -18 }}>
              <GarmentArt type="coat" color="#C29B6C" size={120} />
            </View>
            <View style={{ transform: [{ rotate: '6deg' }], marginTop: 30 }}>
              <GarmentArt type="sweater" color="#EAE0CC" size={100} />
            </View>
            <View style={{ transform: [{ rotate: '-4deg' }], marginLeft: -12, marginTop: 70 }}>
              <GarmentArt type="loafers" color="#6E4B36" size={80} />
            </View>
          </View>
          <Logo size={38} />
          <T variant="body" style={styles.tagline}>
            {t('login.tagline')}
          </T>
        </View>

        <View style={styles.buttons}>
          {appleAvailable && (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={26}
              style={styles.appleButton}
              onPress={apple}
            />
          )}
          <Button
            title={t('login.google')}
            variant="secondary"
            icon={<Ionicons name="logo-google" size={18} color={colors.ink} />}
            onPress={google}
            disabled={busy}
          />
          <Button title={t('login.demo')} variant="ghost" onPress={() => signIn(demoUser())} disabled={busy} />
          {message && (
            <T variant="small" style={styles.message}>
              {message}
            </T>
          )}
          <T variant="small" style={styles.legal}>
            {t('login.legal')}
          </T>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: {
    flex: 1,
    padding: spacing.xl,
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  collage: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.lg },
  tagline: { textAlign: 'center', maxWidth: 300, fontSize: 16, lineHeight: 23 },
  buttons: { gap: spacing.md, paddingBottom: spacing.md },
  appleButton: { height: 52, width: '100%' },
  message: {
    textAlign: 'center',
    color: colors.inkSoft,
    backgroundColor: colors.accentSoft,
    padding: spacing.md,
    borderRadius: 12,
  },
  legal: { textAlign: 'center' },
});
