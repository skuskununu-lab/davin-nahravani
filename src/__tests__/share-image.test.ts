/**
 * Outfit als Bild teilen (Davin 20.12.): Bild der Karte aufnehmen und ins Teilen-Menü geben.
 * Klappt etwas nicht, meldet die Funktion false – dann teilt die App als Text.
 */
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import { shareImage } from '@/utils/shareImage.native';

jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => 'file:///tmp/card.png') }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => {}) }));

const ref = { current: {} } as never;

it('nimmt die Karte als PNG auf und öffnet das Teilen-Menü', async () => {
  expect(await shareImage(ref, 'Outfit teilen')).toBe(true);
  expect(captureRef).toHaveBeenCalledWith(ref, expect.objectContaining({ format: 'png', result: 'tmpfile' }));
  expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///tmp/card.png', expect.objectContaining({ mimeType: 'image/png' }));
});

it('ohne Teilen-Menü oder bei Fehlern: false (App teilt als Text)', async () => {
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);
  expect(await shareImage(ref, 'x')).toBe(false);
  (captureRef as jest.Mock).mockRejectedValueOnce(new Error('kaputt'));
  expect(await shareImage(ref, 'x')).toBe(false);
  expect(await shareImage({ current: null } as never, 'x')).toBe(false);
});
