/**
 * Browser: kein Bild-Teilen (dort gibt es kein Teilen-Menü für Bilder) – die App teilt wie bisher als Text.
 * Handy: siehe shareImage.native.ts.
 */
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

export const canShareImage = false;

export async function shareImage(_ref: RefObject<ComponentRef<typeof View> | null>, _dialogTitle: string): Promise<boolean> {
  return false;
}
