/**
 * Unsichtbare Seite, die eigene Schrank-Fotos freistellt (public/freisteller): kostenlos, ohne KI-Dienst, das Foto
 * bleibt auf dem Gerät. Sie läuft auf dem Handy in einer WebView und im Browser in einem iframe (CutoutMaker).
 */
import type { PhotoCheck, Shade } from '@/services/scan';

export interface CutoutJob {
  id: number;
  /** Foto als data-URI */
  photo: string;
}

export interface CutoutMakerProps {
  /** Foto, das freigestellt werden soll; ohne Foto lädt die Seite nur schon das Modell */
  job: CutoutJob | null;
  /** Licht und Schärfe des Fotos, gemessen noch vor dem Freistellen */
  onCheck?(id: number, check: PhotoCheck): void;
  /** freigestelltes Bild (PNG als data-URI) und seine Farben, oder null, wenn es nicht geklappt hat */
  onDone(id: number, cut: string | null, colors: Shade[]): void;
}

/** lädt noch · nimmt Fotos an · geht nicht (nicht erreichbar oder vom Handy beendet) */
export type CutoutPageState = 'loading' | 'ready' | 'broken';

export const CUTOUT_PAGE = `<!doctype html><meta charset="utf-8"><script>
function tell(message) {
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
  else window.parent.postMessage(JSON.stringify(message), '*');
}
</script><script type="module" src="/freisteller/freisteller.js" onerror="tell({ state: 'broken' })"></script>`;

/** Auftrag für die Seite (JavaScript-Zeile) */
export const cutoutCall = (job: CutoutJob) => `freistellen(${job.id}, ${JSON.stringify(job.photo)}); true;`;

interface PageMessage {
  state?: CutoutPageState;
  /** Messung zu Foto `photo` */
  photo?: number;
  check?: PhotoCheck;
  /** fertiges Bild zu Foto `id` */
  id?: number;
  uri?: string | null;
  colors?: Shade[];
}

/** Antwort der Seite: ihr Zustand, eine Messung oder ein fertiges Bild; null = nicht von der Seite */
export function readCutoutMessage(
  text: unknown,
): { state: CutoutPageState } | { id: number; check: PhotoCheck } | { id: number; cut: string | null; colors: Shade[] } | null {
  try {
    const data = JSON.parse(String(text)) as PageMessage;
    if (data.state) return { state: data.state };
    if (typeof data.photo === 'number' && data.check) return { id: data.photo, check: data.check };
    if (typeof data.id !== 'number') return null;
    return { id: data.id, cut: data.uri?.startsWith('data:image/png') ? data.uri : null, colors: data.colors ?? [] };
  } catch {
    return null;
  }
}
