/** Unbekannte Adresse (nur im Web zu sehen): zurück in die App statt auf die englische Seite von Expo */
import { Redirect } from 'expo-router';

import { useApp } from '@/state/AppState';

export default function NotFound() {
  const { user, onboarded } = useApp();
  return <Redirect href={!user ? '/login' : onboarded ? '/' : '/onboarding'} />;
}
