/** Handy: die Freisteller-Seite (cutoutPage.ts) in einer unsichtbaren WebView. Browser: CutoutMaker.tsx */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { CUTOUT_PAGE, cutoutCall, readCutoutMessage, type CutoutMakerProps, type CutoutPageState } from '@/utils/cutoutPage';

export function CutoutMaker({ job, onCheck, onDone }: CutoutMakerProps) {
  const page = useRef<WebView<object>>(null);
  const [state, setState] = useState<CutoutPageState>('loading');
  useEffect(() => {
    if (!job) return;
    if (state === 'ready') page.current?.injectJavaScript(cutoutCall(job));
    if (state === 'broken') onDone(job.id, null, []);
  }, [state, job, onDone]);
  return (
    <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object>
        ref={page}
        source={{ html: CUTOUT_PAGE, baseUrl: `${window.location.origin}/` }}
        onMessage={(e) => {
          const message = readCutoutMessage(e.nativeEvent.data);
          if (!message) return;
          if ('state' in message) setState(message.state);
          else if ('check' in message) onCheck?.(message.id, message.check);
          else onDone(message.id, message.cut, message.colors);
        }}
        // Speicher voll: das Handy beendet nur die Seite. Die App läuft weiter und das Foto bleibt, wie es ist.
        onContentProcessDidTerminate={() => setState('broken')}
        onRenderProcessGone={() => setState('broken')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
