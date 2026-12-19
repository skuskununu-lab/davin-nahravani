/**
 * "Am Model": macht aus dem ausgelegten Outfit ein realistisches Foto,
 * auf dem ein Model genau diese Teile trägt (FASHN, Modell "product-to-model").
 *
 * Kostet pro Bild ein paar Cent. Ohne FASHN_API_KEY in .env ist es aus,
 * die App zeigt dann nur die ausgelegte Ansicht.
 */
import { composeOutfit } from '@/services/cutout/cutout.server';

const FASHN_URL = 'https://api.fashn.ai/v1';
const POLL_MS = 2_000;
const MAX_WAIT_MS = 90_000;

export function hasTryOnKey(): boolean {
  return !!process.env.FASHN_API_KEY;
}

export interface TryOnPart {
  src: string;
  slot: string;
}

function prompt(gender: 'women' | 'men'): string {
  const who = gender === 'men' ? 'a man' : 'a woman';
  return `Full-body studio photo of ${who} wearing exactly this complete outfit, every piece visible, head to toe, neutral light background, natural pose.`;
}

async function fashn(pathName: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(`${FASHN_URL}${pathName}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.FASHN_API_KEY}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`fashn ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

/** Gibt die Adresse des fertigen Model-Fotos zurück oder wirft einen Fehler. */
export async function tryOn(parts: TryOnPart[], gender: 'women' | 'men'): Promise<string> {
  const flatLay = await composeOutfit(parts);
  const started = await fashn('/run', {
    method: 'POST',
    body: JSON.stringify({
      model_name: 'product-to-model',
      inputs: {
        product_image: `data:image/jpeg;base64,${flatLay.toString('base64')}`,
        prompt: prompt(gender),
        aspect_ratio: '3:4',
        output_format: 'jpeg',
      },
    }),
  });
  const id = String(started.id ?? '');
  if (!id) throw new Error('fashn: no id');

  const until = Date.now() + MAX_WAIT_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const status = await fashn(`/status/${id}`);
    if (status.status === 'completed') {
      const url = (status.output as string[] | undefined)?.[0];
      if (url) return url;
      throw new Error('fashn: empty output');
    }
    if (status.status === 'failed') throw new Error('fashn: failed');
  }
  throw new Error('fashn: timeout');
}
