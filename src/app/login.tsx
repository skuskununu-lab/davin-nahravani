import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Image } from 'expo-image';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import { Logo } from '@/components/Logo';
import { MOOD_PHOTOS } from '@/data/photos';
import { Button, T } from '@/components/ui';
import {
  AuthCancelledError,
  AuthNotReadyError,
  demoUser,
  isAppleAvailable,
  isGoogleReady,
  signInWithApple,
  signInWithGoogle,
} from '@/services/auth';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

export default function LoginScreen() {
  const styles = useStyles();
  const colors = useColors();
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
          <Animated.View entering={FadeInDown.duration(600)} style={styles.mosaic}>
            <Image source={{ uri: MOOD_PHOTOS.quietLuxury }} style={[styles.tile, styles.tileTall]} contentFit="cover" />
            <View style={styles.mosaicCol}>
              <Image source={{ uri: MOOD_PHOTOS.officeSharp }} style={[styles.tile, { flex: 1 }]} contentFit="cover" />
              <Image source={{ uri: MOOD_PHOTOS.dateNight }} style={[styles.tile, { flex: 1 }]} contentFit="cover" />
            </View>
            <LinearGradient
              colors={['rgba(246,243,238,0)', colors.background]}
              locations={[0.55, 1]}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
          </Animated.View>
          <Animated.View entering={FadeInUp.delay(200).duration(500)} style={styles.brand}>
            <Logo size={40} />
            <T variant="body" style={styles.tagline}>
              {t('login.tagline')}
            </T>
          </Animated.View>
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
          {/* Davin 17.12. (F3): Knopf nur zeigen, wenn Google-Login eingerichtet ist – sonst lehnt Apple die App ab */}
          {isGoogleReady() && (
            <Button
              title={t('login.google')}
              variant="secondary"
              icon={<Ionicons name="logo-google" size={18} color={colors.ink} />}
              onPress={google}
              disabled={busy}
            />
          )}
          <Button title={t('login.demo')} variant="ghost" onPress={() => signIn(demoUser())} disabled={busy} />
          {message && (
            <T variant="small" style={styles.message}>
              {message}
            </T>
          )}
          <T variant="small" style={styles.legal}>
            {t('login.legal')}
          </T>
          <View style={styles.legalLinks}>
            <T variant="small" style={styles.link} onPress={() => router.push('/legal/privacy')} accessibilityRole="link">
              {t('legal.privacy')}
            </T>
            <T variant="small" style={styles.link} onPress={() => router.push('/legal/imprint')} accessibilityRole="link">
              {t('legal.imprint')}
            </T>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    container: {
      flex: 1,
      padding: spacing.xl,
      justifyContent: 'space-between',
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    hero: { flex: 1, justifyContent: 'center', gap: spacing.md },
    mosaic: {
      flexDirection: 'row',
      gap: spacing.sm,
      height: 360,
      maxHeight: '62%',
    },
    mosaicCol: { flex: 1, gap: spacing.sm },
    tile: { borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
    tileTall: { flex: 1.15 },
    brand: { alignItems: 'center', gap: spacing.sm, marginTop: -spacing.xl },
    tagline: {
      textAlign: 'center',
      maxWidth: 300,
      fontSize: 16,
      lineHeight: 23,
    },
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
    legalLinks: { flexDirection: 'row', justifyContent: 'center', gap: spacing.lg },
    link: { textDecorationLine: 'underline' },
  }),
);
