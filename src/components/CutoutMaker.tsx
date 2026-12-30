/** Browser: die Freisteller-Seite (cutoutPage.ts) in einem unsichtbaren iframe. Handy: CutoutMaker.native.tsx */
import React, { useEffect, useRef, useState } from 'react';

import { CUTOUT_PAGE, readCutoutMessage, type CutoutMakerProps, type CutoutPageState } from '@/utils/cutoutPage';

type Page = Window & { freistellen(id: number, photo: string): void };

export function CutoutMaker({ job, onCheck, onDone }: CutoutMakerProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<CutoutPageState>('loading');
  useEffect(() => {
    if (!job) return;
    if (state === 'ready') (frame.current?.contentWindow as Page | null)?.freistellen(job.id, job.photo);
    if (state === 'broken') onDone(job.id, null, []);
  }, [state, job, onDone]);
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      const message = e.source === frame.current?.contentWindow ? readCutoutMessage(e.data) : null;
      if (!message) return;
      if ('state' in message) setState(message.state);
      else if ('check' in message) onCheck?.(message.id, message.check);
      else onDone(message.id, message.cut, message.colors);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [onCheck, onDone]);
  return <iframe ref={frame} srcDoc={CUTOUT_PAGE} hidden aria-hidden title="" />;
}
