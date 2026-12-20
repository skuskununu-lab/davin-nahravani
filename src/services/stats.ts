/**
 * Anonyme Nutzungsstatistik auf dem Handy: Ereignisse nur zählen und gesammelt (alle 20 s) schicken.
 * Bremst die App nicht (kein Warten, Fehler werden ignoriert). Siehe stats.shared.ts.
 */
import { Platform } from 'react-native';

import { postApi } from '@/services/api';
import type { StatEvent } from '@/services/stats.shared';

const FLUSH_MS = 20_000;
let pending: Partial<Record<StatEvent, number>> = {};
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const events = pending;
  pending = {};
  if (!Object.keys(events).length) return;
  try {
    await postApi('/api/stats', { platform: Platform.OS, events });
  } catch {
    // egal – Statistik ist nicht wichtig genug für einen zweiten Versuch
  }
}

export function track(event: StatEvent): void {
  if (process.env.NODE_ENV === 'test') return;
  pending[event] = (pending[event] ?? 0) + 1;
  timer ??= setTimeout(flush, FLUSH_MS);
}
