/**
 * Feedback aus den Einstellungen (Davin 20.12.): die Nachricht plus App-Version, System und Gerätemodell.
 * Geht an den Posteingang auf unserem Server – funktioniert auch ohne Mail-App (iPad, Android, Web).
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { postApi } from '@/services/api';

export const FEEDBACK_MAX = 2000;

export interface FeedbackInfo {
  appVersion: string;
  os: string;
  model: string | null;
}

/** Was automatisch mitgeschickt wird (wird dem Nutzer vorher angezeigt). Keine Namen, keine Geräte-Nummer. */
export function feedbackInfo(): FeedbackInfo {
  const osName = Platform.OS === 'ios' ? (Device.osName ?? 'iOS') : Platform.OS === 'android' ? 'Android' : 'Web';
  const osVersion = Device.osVersion ?? String(Platform.Version ?? '');
  return {
    appVersion: Constants.expoConfig?.version ?? '1.0.0',
    os: `${osName} ${osVersion}`.trim(),
    model: Device.modelName ?? null,
  };
}

/** true = angekommen */
export async function sendFeedback(message: string, locale: 'de' | 'en'): Promise<boolean> {
  try {
    const res = await postApi('/api/feedback', { message: message.slice(0, FEEDBACK_MAX), locale, ...feedbackInfo() });
    return res.ok;
  } catch {
    return false;
  }
}
