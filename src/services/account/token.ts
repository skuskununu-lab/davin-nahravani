/** Anmelde-Ausweis auf dem Handy: im sicheren Speicher (Schlüsselbund/Keystore), im Web im Browser-Speicher. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'ob.session.v1';

export async function saveSessionToken(token: string): Promise<void> {
  if (Platform.OS === 'web') await AsyncStorage.setItem(KEY, token);
  else await SecureStore.setItemAsync(KEY, token);
}

export async function loadSessionToken(): Promise<string | null> {
  try {
    return Platform.OS === 'web' ? await AsyncStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

export async function clearSessionToken(): Promise<void> {
  try {
    if (Platform.OS === 'web') await AsyncStorage.removeItem(KEY);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // schon weg
  }
}
