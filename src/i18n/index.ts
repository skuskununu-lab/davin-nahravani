/**
 * Mehrsprachigkeit. Deutsch ist Standard, Englisch ist schon vorbereitet.
 * Weitere Sprache: Datei wie en.ts anlegen und unten in `resources` eintragen.
 */
import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import type { Locale } from '@/services/types';

import de from './de';
import en from './en';

export const SUPPORTED_LOCALES: Locale[] = ['de', 'en'];

export function deviceLocale(): Locale {
  const code = getLocales()[0]?.languageCode;
  return code === 'en' ? 'en' : 'de';
}

const i18n = createInstance();
if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: { de: { translation: de }, en: { translation: en } },
    lng: deviceLocale(),
    fallbackLng: 'de',
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}

export function currentLocale(): Locale {
  return i18n.language === 'en' ? 'en' : 'de';
}

export default i18n;
