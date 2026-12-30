/**
 * iPhone/Android: die Teilen-Karte (mit der unveränderten Ausgelegt-Ansicht) als Bild aufnehmen
 * und über das normale Teilen-Menü schicken (Instagram, TikTok, WhatsApp …). Keine KI, keine Kosten.
 */
import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

export const canShareImage = true;

/** true = Teilen-Menü wurde geöffnet; false = ging nicht (dann teilt die App als Text) */
export async function shareImage(ref: RefObject<ComponentRef<typeof View> | null>, dialogTitle: string): Promise<boolean> {
  try {
    if (!ref.current || !(await Sharing.isAvailableAsync())) return false;
    // ohne feste Größe: in der echten Pixel-Auflösung des Handys (scharf, nicht hochgerechnet)
    const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
    await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle });
    return true;
  } catch {
    return false;
  }
}
