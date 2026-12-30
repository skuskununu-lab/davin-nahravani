/**
 * „Bild melden“ für KI-Bilder (Am Model) – Apple-Regel 1.2 und Google-Play-Regel für KI-Inhalte:
 * Meldung direkt in der App, ohne sie zu verlassen. Die Meldung geht an unseren Server (Posteingang für Davin),
 * das Bild wird auf dem Handy sofort ausgeblendet.
 */
import { postApi } from '@/services/api';
import type { ReportReason } from '@/services/reportReasons';

export interface TryOnReport {
  reason: ReportReason;
  note?: string;
  /** das gemeldete Bild (data:-Adresse oder https), damit Davin es prüfen kann */
  image: string;
  gender: 'women' | 'men';
  items: { name: string; brand?: string; url?: string }[];
}

/** true = Meldung ist angekommen */
export async function sendTryOnReport(report: TryOnReport): Promise<boolean> {
  try {
    const res = await postApi('/api/report', report);
    return res.ok;
  } catch {
    return false;
  }
}
