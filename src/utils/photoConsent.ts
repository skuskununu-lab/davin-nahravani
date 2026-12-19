/**
 * Frage vor dem ersten Foto für die KI (Davin 17.12., M5; Apple verlangt das: Regel 5.1.2(i)).
 * Fotos gehen zur Auswertung an Google (Gemini). Die Antwort merkt sich das Handy;
 * nach „Alle Daten löschen“ wird wieder gefragt.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';

import i18n from '@/i18n';

const KEY = 'ob.aiPhotoConsent.v1';

/** true = Fotos dürfen an die KI; fragt nur, solange noch nicht erlaubt */
export async function askPhotoConsent(): Promise<boolean> {
  try {
    if ((await AsyncStorage.getItem(KEY)) === 'yes') return true;
  } catch {
    // Speicher nicht lesbar → fragen
  }
  const title = i18n.t('chat.consentTitle');
  const text = i18n.t('chat.consentText');
  const ok =
    Platform.OS === 'web'
      ? typeof window !== 'undefined' && window.confirm(`${title}\n\n${text}`)
      : await new Promise<boolean>((resolve) =>
          Alert.alert(
            title,
            text,
            [
              { text: i18n.t('chat.consentNo'), style: 'cancel', onPress: () => resolve(false) },
              { text: i18n.t('chat.consentYes'), onPress: () => resolve(true) },
            ],
            { cancelable: true, onDismiss: () => resolve(false) },
          ),
        );
  if (ok) {
    try {
      await AsyncStorage.setItem(KEY, 'yes');
    } catch {
      // dann wird beim nächsten Mal wieder gefragt
    }
  }
  return ok;
}
