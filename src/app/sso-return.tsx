/**
 * Rücksprung-Adresse (…/sso-return) nach „Mit Google/Apple anmelden“ im Browser-Fenster.
 * Der Name steht absichtlich hinter „login“/„onboarding“ im Alphabet: Expo Router nimmt beim Start die erste
 * erlaubte Seite – das soll nie diese hier sein.
 * Web: gibt das Ergebnis an das App-Fenster zurück und schließt sich. Android: führt zurück in die App.
 */
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { useApp } from '@/state/AppState';

WebBrowser.maybeCompleteAuthSession();

export default function AuthReturn() {
  const { ready, user, onboarded } = useApp();
  useEffect(() => {
    if (!ready) return;
    // Weiter dorthin, wo die App gerade hin darf (sonst blockiert der Schutz die Seite)
    router.replace(!user ? '/login' : onboarded ? '/' : '/onboarding');
  }, [ready, user, onboarded]);
  return <View />;
}
