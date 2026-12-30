import '@/i18n';

import { Jost_300Light, Jost_400Regular } from '@expo-google-fonts/jost';
import {
  PlayfairDisplay_500Medium_Italic,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
  useFonts,
} from '@expo-google-fonts/playfair-display';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { LimitSheet } from '@/components/LimitSheet';
import { AppProvider, useApp } from '@/state/AppState';
import { AppThemeProvider, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { ready, user, onboarded } = useApp();
  const { colors, scheme } = useTheme();
  const navTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: colors.background,
        card: colors.background,
        text: colors.ink,
        primary: colors.accent,
        border: colors.line,
      },
    };
  }, [colors, scheme]);
  // Schrift laden; bei einem Fehler geht es mit der Ersatzschrift weiter.
  const [fontsLoaded, fontError] = useFonts({
    PlayfairDisplay_500Medium_Italic,
    PlayfairDisplay_600SemiBold,
    PlayfairDisplay_700Bold,
    Jost_300Light,
    Jost_400Regular,
  });
  const done = ready && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (done) SplashScreen.hideAsync().catch(() => {});
  }, [done]);

  if (!done) return null;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={!!user && !onboarded}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
        <Stack.Protected guard={!!user && onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="wardrobe-add" options={{ presentation: 'modal' }} />
          <Stack.Screen name="results" />
          <Stack.Screen name="outfit/[id]" />
        </Stack.Protected>
        {/* Immer erreichbar (auch vor dem Login und im Web): Datenschutz/Impressum und der Rücksprung nach dem Login.
            Hinter den geschützten Bereichen, damit die App beim Start nicht hier landet. */}
        <Stack.Screen name="legal/[doc]" />
        <Stack.Screen name="sso-return" />
      </Stack>
      {/* Limit: Meldung „Für diesen Monat ist Schluss“ und Stand vom Server */}
      <LimitSheet />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <AppThemeProvider>
          <AppProvider>
            <RootNavigator />
          </AppProvider>
        </AppThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
