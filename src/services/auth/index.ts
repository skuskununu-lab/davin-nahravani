/**
 * Anmeldung (Davin 20.12.): Mit Apple, mit Google oder als Gast – alle drei sichtbar und echt.
 * - Apple: Apple-Fenster auf dem iPhone/iPad → unser Server prüft das Token → Anmelde-Ausweis.
 * - Google (und Apple auf Android/Web): Browser-Fenster → Anbieter → unser Server → zurück in die App.
 * - Gast: alles bleibt auf dem Gerät. Später anmelden übernimmt alle Gast-Daten ins Konto.
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { saveSessionToken } from '@/services/account/token';
import { postApi } from '@/services/api';
import type { User } from '@/services/types';

export class AuthNotReadyError extends Error {}
export class AuthCancelledError extends Error {}

/** Adresse unseres Servers für das Google-Fenster (muss vollständig sein) */
export const SERVER_ORIGIN =
  Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://outfitbuilder.expo.app';

export async function isAppleAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Apple: auf dem iPhone/iPad das Apple-Fenster, sonst (Android, Web) über unseren Server im Browser-Fenster */
export async function signInWithApple(): Promise<User> {
  if (Platform.OS !== 'ios') return signInWithBrowser('apple');
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (error) {
    if ((error as { code?: string })?.code === 'ERR_REQUEST_CANCELED') throw new AuthCancelledError();
    throw error;
  }
  const res = await postApi('/api/auth/apple', { identityToken: credential.identityToken });
  if (res.status === 501) throw new AuthNotReadyError('apple sign-in not configured on server');
  if (!res.ok) throw new Error(`apple sign-in ${res.status}`);
  const data = (await res.json()) as { token: string; uid: string; email?: string };
  await saveSessionToken(data.token);
  // Apple schickt den Namen nur beim allerersten Login mit
  const name = credential.fullName?.givenName ?? '';
  return { id: data.uid, name, email: data.email ?? credential.email ?? undefined, provider: 'apple' };
}

/** Frischer Apple-Code zum Widerrufen beim Konto-Löschen (Apple-Regel). null = abgebrochen/nicht möglich */
export async function appleCodeForDeletion(): Promise<string | null> {
  try {
    const c = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return c.authorizationCode ?? null;
  } catch {
    return null;
  }
}

export function parseAuthReturn(url: string): Record<string, string> {
  const hash = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '';
  return Object.fromEntries(new URLSearchParams(hash));
}

export function signInWithGoogle(): Promise<User> {
  return signInWithBrowser('google');
}

async function signInWithBrowser(provider: 'apple' | 'google'): Promise<User> {
  const back = Linking.createURL('sso-return');
  const start = `${SERVER_ORIGIN}/api/auth/${provider}/start?return=${encodeURIComponent(back)}`;
  const result = await WebBrowser.openAuthSessionAsync(start, back);
  if (result.type !== 'success') throw new AuthCancelledError();
  const data = parseAuthReturn(result.url);
  if (data.error === 'cancelled') throw new AuthCancelledError();
  if (data.error === 'not_configured') throw new AuthNotReadyError(`${provider} sign-in not configured on server`);
  if (!data.token || !data.uid?.startsWith(`${provider}:`)) throw new Error(`${provider} sign-in ${data.error ?? 'failed'}`);
  await saveSessionToken(data.token);
  return { id: data.uid, name: data.name ?? '', email: data.email, provider };
}

export function demoUser(): User {
  return { id: 'demo', name: 'Gast', provider: 'demo' };
}
