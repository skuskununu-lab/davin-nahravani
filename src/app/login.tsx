import React, { useState } from 'react';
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
import { SignInButtons } from '@/components/SignInButtons';
import { demoUser } from '@/services/auth';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

export default function LoginScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { signIn } = useApp();
  const [busy, setBusy] = useState(false);

  const guest = async () => {
    setBusy(true);
    try {
      await signIn(demoUser());
    } finally {
      setBusy(false);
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
          <SignInButtons onUser={signIn} disabled={busy} />
          <Button title={t('login.guest')} variant="ghost" onPress={guest} disabled={busy} />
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
    legal: { textAlign: 'center' },
    legalLinks: { flexDirection: 'row', justifyContent: 'center', gap: spacing.lg },
    link: { textDecorationLine: 'underline' },
  }),
);
