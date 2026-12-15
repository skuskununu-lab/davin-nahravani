/**
 * Anmeldung.
 *
 * - Apple: funktioniert schon jetzt echt auf dem iPhone (auch in Expo Go).
 * - Google: braucht eine eigene App-Version ("Development Build") plus
 *   Zugangsdaten aus der Google Cloud Console. Schritte stehen im README.
 *   Bis dahin meldet diese Funktion "noch nicht eingerichtet".
 * - Demo: lokales Test-Konto ohne Anmeldung.
 *
 * Für echte Konten mit Cloud-Speicher kommt später ein Auth-Dienst dazu
 * (z. B. Supabase oder Firebase). Apple/Google-Login laufen dann darüber.
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';

import type { User } from '@/services/types';

export class AuthNotReadyError extends Error {}
export class AuthCancelledError extends Error {}

export async function isAppleAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

export async function signInWithApple(): Promise<User> {
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
    // Apple schickt den Namen nur beim allerersten Login mit.
    const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
    return {
      id: `apple:${credential.user}`,
      name: name || 'Apple-Nutzer',
      email: credential.email ?? undefined,
      provider: 'apple',
    };
  } catch (error) {
    if ((error as { code?: string })?.code === 'ERR_REQUEST_CANCELED') throw new AuthCancelledError();
    throw error;
  }
}

/** Ist Google-Login für diese App-Version eingerichtet? (Noch nicht im Prototyp.) */
export function isGoogleReady(): boolean {
  return false;
}

export async function signInWithGoogle(): Promise<User> {
  // Wird mit dem Development Build eingebaut (siehe README, Abschnitt "Google-Login").
  throw new AuthNotReadyError('google sign-in not configured');
}

export function demoUser(): User {
  return { id: 'demo', name: 'Gast', provider: 'demo' };
}
