/**
 * „Zik rennt“ (Davin 22.12.): kleines Spiel zum Warten, während die KI die Outfits zusammenstellt.
 * Läuft nur auf dem Handy (kein Netz, keine KI, keine Kosten) und auf dem Grafik-Thread, damit es
 * auch dann flüssig bleibt, wenn die App nebenbei Outfits lädt.
 *
 * Ist das erste Outfit da, hält das Spiel an und fragt: ansehen oder weiter spielen.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedReaction,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { tap } from '@/components/ui';
import { loadJson, saveJson } from '@/state/storage';
import { radius, shadowStrong } from '@/theme';

import { Backdrop, Dust, FIELD_H, GROUND, LandPiece, Obstacle } from './Desert';
import { newWorld, press, scoreOf, step, type World } from './engine';
import { Zik } from './Zik';

const BEST_KEY = 'ob.game.best';
/** so lange liegt Zik am Boden, bevor „Nochmal“ kommt (Sekunden) */
const FALL = 0.55;
const KINDS = newWorld(1).slots.map((s) => s.kind);
const LANDS = newWorld(1).land.map((l) => l.land);

type Phase = 'start' | 'run' | 'over';

function Score({ world }: { world: SharedValue<World> }) {
  const [score, setScore] = useState(0);
  useAnimatedReaction(
    () => scoreOf(world.get()),
    (now, before) => {
      if (now !== before) scheduleOnRN(setScore, now);
    },
  );
  return <Text style={styles.score}>{score}</Text>;
}

export function AlienGame({
  width,
  focused,
  ready,
  onView,
  onKeep,
  onClose,
}: {
  width: number;
  /** false = eine andere Seite ist offen, das Spiel hält an */
  focused: boolean;
  /** ask = das erste Outfit ist gerade fertig (Spiel hält an und fragt), later = fertig, es wird aber weiter gespielt */
  ready: 'no' | 'ask' | 'later';
  onView: () => void;
  onKeep: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('start');
  const [paused, setPaused] = useState(false);
  const [best, setBest] = useState(0);
  const [last, setLast] = useState(0);
  // immer .get()/.set() statt .value: sonst liest der React Compiler den Wert bei jedem Zeichnen mit
  const world = useSharedValue<World>(newWorld(1));
  const running = useSharedValue(false);

  const asking = ready === 'ask';
  const run = phase === 'run' && !paused && !asking && focused;

  useEffect(() => {
    loadJson<number>(BEST_KEY, 0).then(setBest);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') setPaused(true);
    });
    return () => sub.remove();
  }, []);

  const finish = (score: number) => {
    setLast(score);
    setPhase('over');
    if (score > best) {
      setBest(score);
      saveJson(BEST_KEY, score);
    }
  };

  const loop = useFrameCallback((frame) => {
    'worklet';
    // nach Start und Pause eine Sekunde lang in Zeitlupe anlaufen, damit niemand überrascht wird
    const pace = Math.min(1, 0.25 + frame.timeSinceFirstFrame / 1200);
    const dt = ((frame.timeSincePreviousFrame ?? 0) / 1000) * pace;
    world.modify((w) => {
      'worklet';
      const lying = w.crashed && w.sinceCrash < FALL;
      if (step(w, dt)) scheduleOnRN(tap);
      if (lying && w.sinceCrash >= FALL) scheduleOnRN(finish, scoreOf(w));
      return w;
    });
  }, false);

  useEffect(() => {
    running.set(run);
    loop.setActive(run);
  }, [run, running, loop]);

  const onTap = () => {
    if (asking || run) return;
    tap();
    if (phase !== 'run') {
      world.set(newWorld(Date.now()));
      setPhase('run');
    }
    setPaused(false);
  };

  // schon beim Berühren springen, nicht erst beim Loslassen
  const gesture = useTapGesture({
    maxDuration: 100_000,
    onBegin: () => {
      'worklet';
      if (running.get()) {
        world.modify((w) => {
          'worklet';
          press(w);
          return w;
        }, false);
      } else {
        scheduleOnRN(onTap);
      }
    },
  });

  // die Kamera geht mit, wenn es hinauf oder hinunter geht; ein Rest bleibt sichtbar. Bei hohen Sprüngen schaut sie mit nach oben.
  const camera = useAnimatedStyle(() => {
    const w = world.get();
    const base = w.view * 0.85;
    return { transform: [{ translateY: base + Math.max(0, w.y - base - 52) * 0.7 }] };
  });

  return (
    <Animated.View entering={FadeInDown.duration(260)} exiting={FadeOut.duration(160)} style={[styles.shadow, shadowStrong, { width }]}>
      <View style={styles.field}>
        <GestureDetector gesture={gesture}>
          <View style={StyleSheet.absoluteFill} accessible accessibilityRole="button" accessibilityLabel={t('game.start')}>
            <View style={StyleSheet.absoluteFill}>
              <Backdrop world={world} width={width} />
            </View>
            <Animated.View style={[StyleSheet.absoluteFill, camera]}>
              {KINDS.map((kind, i) => (
                <Obstacle key={i} world={world} index={i} kind={kind} />
              ))}
              {LANDS.map((land, i) => (
                <LandPiece key={i} world={world} index={i} land={land} />
              ))}
              <Dust world={world} />
              <Zik world={world} ground={GROUND} />
            </Animated.View>
          </View>
        </GestureDetector>

        <View style={styles.hud} pointerEvents="none">
          <Score world={world} />
          {best > 0 && <Text style={styles.best}>{t('game.best', { n: best })}</Text>}
        </View>

        {!run && !asking && focused && (
          <Animated.View entering={FadeIn.duration(150)} pointerEvents="none" style={styles.center}>
            <View style={styles.hint}>
              <Text style={styles.hintText}>
                {phase === 'over' ? t(last > 0 && last >= best ? 'game.record' : 'game.over', { n: last }) : t(paused ? 'game.paused' : 'game.start')}
              </Text>
              {phase === 'over' && <Text style={styles.hintSmall}>{t('game.again')}</Text>}
            </View>
          </Animated.View>
        )}

        {asking && (
          <Animated.View entering={FadeIn.duration(200)} style={[styles.center, styles.veil]}>
            <Text style={styles.readyText}>{t('game.ready')}</Text>
            <View style={styles.readyRow}>
              <Pressable onPress={onView} accessibilityRole="button" style={({ pressed }) => [styles.view, pressed && styles.pressed]}>
                <Text style={styles.viewText}>{t('game.view')}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  tap();
                  onKeep();
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.keep, pressed && styles.pressed]}
              >
                <Text style={styles.keepText}>{t('game.keep')}</Text>
              </Pressable>
            </View>
          </Animated.View>
        )}

        {ready === 'later' && (
          <Pressable
            onPress={onView}
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [styles.later, pressed && styles.pressed]}
          >
            <Text style={styles.laterText}>{t('game.view')}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('game.close')}
          hitSlop={8}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={17} color="#fff" />
        </Pressable>
      </View>
    </Animated.View>
  );
}

// Farben fest: gehören zur Wüstenwelt, nicht zum hellen oder dunklen Design der App
const styles = StyleSheet.create({
  shadow: { borderRadius: radius.lg, backgroundColor: '#2a1438', marginBottom: 8 },
  field: { height: FIELD_H, borderRadius: radius.lg, overflow: 'hidden' },
  hud: { position: 'absolute', left: 14, top: 9, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  score: { color: '#fff', fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  best: { color: 'rgba(255,255,255,0.75)', fontSize: 11.5, fontWeight: '600' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  hint: { backgroundColor: 'rgba(28,14,40,0.62)', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center' },
  hintText: { color: '#fff', fontSize: 14.5, fontWeight: '700' },
  hintSmall: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '500' },
  veil: { backgroundColor: 'rgba(28,14,40,0.58)', gap: 12 },
  readyText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  readyRow: { flexDirection: 'row', gap: 10 },
  view: { backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 20, height: 40, justifyContent: 'center' },
  viewText: { color: '#2a1438', fontSize: 14.5, fontWeight: '700' },
  keep: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: radius.pill, paddingHorizontal: 18, height: 40, justifyContent: 'center' },
  keepText: { color: '#fff', fontSize: 14.5, fontWeight: '600' },
  close: {
    position: 'absolute',
    right: 9,
    top: 9,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(28,14,40,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  later: { position: 'absolute', right: 45, top: 9, height: 28, borderRadius: 14, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: '#fff' },
  laterText: { color: '#2a1438', fontSize: 12.5, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
