/**
 * Anonyme Nutzungsstatistik auf dem Handy: Ereignisse nur zählen und gesammelt (alle 20 s) schicken.
 * Bremst die App nicht (kein Warten, Fehler werden ignoriert). Siehe stats.shared.ts.
 */
import { Platform } from 'react-native';

import { postApi } from '@/services/api';
import type { StatEvent } from '@/services/stats.shared';
import { onTimingKept, takeTimingsForStats, timingBusy } from '@/services/timing';

const FLUSH_MS = 20_000;
let pending: Partial<Record<StatEvent, number>> = {};
let timer: ReturnType<typeof setTimeout> | null = null;

/** wie oft eine Sendung schon auf eine laufende Zeitmessung gewartet hat (höchstens 2× – nie endlos) */
let waited = 0;

async function flush() {
  timer = null;
  // läuft gerade eine Outfit-Anfrage, kurz warten: ihre Zeitmessung reist dann in derselben Sendung mit
  if (timingBusy() && waited < 2) {
    waited += 1;
    timer = setTimeout(flush, FLUSH_MS);
    return;
  }
  waited = 0;
  const events = pending;
  pending = {};
  const timings = takeTimingsForStats();
  if (!Object.keys(events).length && !timings.length) return;
  try {
    await postApi('/api/stats', { platform: Platform.OS, events, ...(timings.length ? { timings } : {}) });
  } catch {
    // egal – Statistik ist nicht wichtig genug für einen zweiten Versuch
  }
}

// fertige Zeitmessung: mit der nächsten Statistik-Sendung verschicken (keine eigene Anfrage, wenn eh eine geplant ist)
onTimingKept(() => {
  if (process.env.NODE_ENV === 'test') return;
  timer ??= setTimeout(flush, FLUSH_MS);
});

export function track(event: StatEvent): void {
  if (process.env.NODE_ENV === 'test') return;
  pending[event] = (pending[event] ?? 0) + 1;
  timer ??= setTimeout(flush, FLUSH_MS);
}
