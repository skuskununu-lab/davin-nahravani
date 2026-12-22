/**
 * „Zik rennt“ (Davin 22.12.): kleines Spiel zum Warten, während die KI die Outfits zusammenstellt.
 * Läuft nur auf dem Handy (kein Netz, keine KI, keine Kosten) und auf dem Grafik-Thread, damit es
 * auch dann flüssig bleibt, wenn die App nebenbei Outfits lädt.
 *
 * Ist das erste Outfit da, hält das Spiel an und fragt: ansehen oder weiter spielen.
 */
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

import { T } from '@/components/mono';
import { tap } from '@/components/ui';
import { loadJson, saveJson } from '@/state/storage';
import { fonts, makeStyles, radius, spacing } from '@/theme';

import { Backdrop, Dust, FIELD_H, GROUND, LandPiece, Obstacle, TapHint, Zone } from './Desert';
import { newWorld, press, step, type World } from './engine';
import { Zik } from './Zik';

/** seit dem Umbau zählt ein Punkt je geschafftem Hindernis, alte Rekorde passen nicht mehr dazu */
const BEST_KEY = 'ob.game.best.2';
/** so lange liegt Zik am Boden, bevor „Nochmal“ kommt (Sekunden) */
const FALL = 0.55;
const KINDS = newWorld(1).items.map((i) => i.kind);
const LAND = newWorld(1).land.map((_, i) => i);

type Phase = 'start' | 'run' | 'over';

function Score({ world, best }: { world: SharedValue<World>; best: number }) {
  const { t } = useTranslation();
  const [score, setScore] = useState(0);
  useAnimatedReaction(
    () => world.get().score,
    (now, before) => {
      if (now !== before) scheduleOnRN(setScore, now);
    },
  );
  return (
    <T variant="label">
      {t('game.points', { count: score })}
      {best > 0 && ` · ${t('game.best', { n: best })}`}
    </T>
  );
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
  const styles = useStyles();
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('start');
  const [paused, setPaused] = useState(false);
  const [best, setBest] = useState(0);
  const [last, setLast] = useState(0);
  const [crash, setCrash] = useState<World['crash']>('');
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

  const finish = (score: number, reason: World['crash']) => {
    setLast(score);
    setCrash(reason);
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
      const lying = !!w.crash && w.sinceCrash < FALL;
      if (step(w, dt)) scheduleOnRN(tap);
      if (lying && w.sinceCrash >= FALL) scheduleOnRN(finish, w.score, w.crash);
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
      // wer noch nie einen Punkt geholt hat, bekommt den ersten Sprung gezeigt
      world.set(newWorld(Date.now(), best === 0));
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

  // die Kamera geht mit, wenn es hinauf oder hinunter geht; bei hohen Sprüngen von oben schaut sie mit nach oben
  const camera = useAnimatedStyle(() => {
    const w = world.get();
    return { transform: [{ translateY: w.view + Math.max(0, w.y - w.view - 84) }] };
  });

  const why = crash === 'early' ? 'game.early' : 'game.late';
  return (
    <Animated.View entering={FadeInDown.duration(260)} exiting={FadeOut.duration(160)} style={[styles.card, { width }]}>
      <View style={styles.bar}>
        <Score world={world} best={best} />
        <View style={styles.words}>
          {ready === 'later' && (
            <Pressable
              onPress={onView}
              accessibilityRole="button"
              hitSlop={12}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <T variant="heading" style={styles.show}>
                {t('game.view')}
              </T>
            </Pressable>
          )}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('game.close')}
            hitSlop={12}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <T variant="label">{t('game.closeShort')}</T>
          </Pressable>
        </View>
      </View>
      <View style={styles.field}>
        <GestureDetector gesture={gesture}>
          <View style={StyleSheet.absoluteFill} accessible accessibilityRole="button" accessibilityLabel={t('game.start')}>
            <View style={StyleSheet.absoluteFill}>
              <Backdrop world={world} width={width} />
            </View>
            <Animated.View style={[StyleSheet.absoluteFill, camera]}>
              {LAND.map((i) => (
                <LandPiece key={i} world={world} index={i} />
              ))}
              {KINDS.map((kind, i) => (
                <Obstacle key={i} world={world} index={i} kind={kind} />
              ))}
              {KINDS.map((_, i) => (
                <Zone key={i} world={world} index={i} />
              ))}
              <Dust world={world} />
              <Zik world={world} ground={GROUND} />
              <TapHint world={world}>
                <Text style={styles.nowText}>{t('game.now')}</Text>
              </TapHint>
            </Animated.View>
          </View>
        </GestureDetector>

        {!run && !asking && focused && (
          <Animated.View entering={FadeIn.duration(150)} pointerEvents="none" style={styles.message}>
            {phase === 'over' ? (
              <>
                <Text style={styles.title}>{t(last > 0 && last >= best ? 'game.record' : 'game.points', { count: last })}</Text>
                <Text style={styles.text}>{`${t(why)} ${t('game.again')}`}</Text>
              </>
            ) : (
              <>
                <Text style={styles.title}>{t(paused ? 'game.paused' : 'game.start')}</Text>
                <Text style={styles.text}>{t(paused ? 'game.resume' : 'game.rule')}</Text>
              </>
            )}
          </Animated.View>
        )}

        {asking && (
          <Animated.View entering={FadeIn.duration(200)} style={[styles.message, styles.veil]}>
            <Text style={styles.title}>{t('game.ready')}</Text>
            <View style={styles.readyRow}>
              <Pressable
                onPress={onView}
                accessibilityRole="button"
                style={({ pressed }) => [styles.view, pressed && styles.pressed]}
              >
                <Text style={styles.viewText}>{t('game.view')}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  tap();
                  onKeep();
                }}
                accessibilityRole="button"
                hitSlop={8}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Text style={styles.keepText}>{t('game.keep')}</Text>
              </Pressable>
            </View>
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    // Schwarz und Weiß auf einer eigenen Karte, die Seite dahinter ist warm (Davin 22.12. abends)
    card: {
      overflow: 'hidden',
      marginBottom: spacing.md,
      paddingTop: spacing.md,
      backgroundColor: colors.background,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.page, paddingBottom: spacing.sm },
    field: { height: FIELD_H, overflow: 'hidden' },
    message: { position: 'absolute', left: 0, right: 0, top: 0, paddingTop: 24, paddingHorizontal: spacing.page, gap: 2 },
    title: { fontFamily: fonts.light, fontSize: 27, lineHeight: 33, letterSpacing: -0.4, color: colors.ink },
    text: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.ink },
    nowText: { fontFamily: fonts.regular, fontSize: 19, lineHeight: 26, color: colors.ink },
    veil: { bottom: 0, backgroundColor: `${colors.background}E6`, justifyContent: 'center', paddingTop: 0, gap: spacing.md },
    readyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
    view: { backgroundColor: colors.ink, borderRadius: radius.pill, paddingHorizontal: 20, height: 42, justifyContent: 'center' },
    viewText: { fontFamily: fonts.regular, fontSize: 16, color: colors.onInk },
    keepText: { fontFamily: fonts.regular, fontSize: 16, color: colors.ink, textDecorationLine: 'underline' },
    words: { flexDirection: 'row', gap: 20 },
    show: { fontSize: 16, lineHeight: 22, textDecorationLine: 'underline' },
    pressed: { opacity: 0.6 },
  }),
);
