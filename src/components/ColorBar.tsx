/**
 * Farbleiste beim Kleidungs-Scan (Davin 26.12., Phase 4): alle Farben als fließender Verlauf. Der Knopf steht auf der
 * erkannten Farbe und zeigt den genauen Ton vom Foto; zum Korrigieren zieht man ihn oder tippt auf die Leiste.
 */
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useTranslation } from 'react-i18next';

import { barColor, COLOR_BAR } from '@/data/colorBar';
import type { PieceColor } from '@/services/scan';
import { makeStyles, radius } from '@/theme';

import { T, tap } from './ui';

const KNOB = 44;
const COLORS = COLOR_BAR.map((c) => c.hex) as [string, string, ...string[]];

interface Props {
  /** null = noch nicht erkannt */
  value: PieceColor | null;
  onChange(color: PieceColor): void;
  /** Während des Ziehens darf die Seite nicht scrollen */
  onSlidingChange(sliding: boolean): void;
}

export function ColorBar({ value, onChange, onSlidingChange }: Props) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const [width, setWidth] = useState(0);
  const start = useRef({ x: 0, page: 0 });
  const at = value ? COLOR_BAR.findIndex((c) => c.key === value.key) : -1;
  const last = COLOR_BAR.length - 1;
  const name = value ? barColor(value.key)!.name[locale] : t('scan.colorUnknown');

  const select = (i: number) => {
    const next = COLOR_BAR[Math.max(0, Math.min(last, i))];
    if (next.key === value?.key) return;
    tap();
    onChange({ key: next.key, hex: next.hex });
  };
  const selectAt = (x: number) => select(Math.round(((x - KNOB / 2) / Math.max(1, width - KNOB)) * last));

  return (
    <View style={styles.wrap}>
      <T variant="heading">{name}</T>
      <View
        style={styles.touch}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('wardrobe.color')}
        accessibilityValue={{ text: name }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => select(at + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e: GestureResponderEvent) => {
          onSlidingChange(true);
          start.current = { x: e.nativeEvent.locationX, page: e.nativeEvent.pageX };
          selectAt(start.current.x);
        }}
        onResponderMove={(e: GestureResponderEvent) => selectAt(start.current.x + e.nativeEvent.pageX - start.current.page)}
        onResponderRelease={() => onSlidingChange(false)}
        onResponderTerminate={() => onSlidingChange(false)}
      >
        <LinearGradient pointerEvents="none" colors={COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.bar} />
        {width > 0 && at >= 0 && (
          <View pointerEvents="none" style={[styles.knob, { left: ((width - KNOB) * at) / last, backgroundColor: value!.hex }]} />
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    wrap: { gap: 10 },
    touch: { height: KNOB, justifyContent: 'center', userSelect: 'none' } as object,
    bar: {
      height: 26,
      // die Mitte des Knopfes liegt am Rand genau über der ersten und letzten Farbe
      marginHorizontal: KNOB / 2 - 13,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
    },
    knob: {
      position: 'absolute',
      width: KNOB,
      height: KNOB,
      borderRadius: KNOB / 2,
      borderWidth: 4,
      borderColor: '#FFFFFF',
      shadowColor: '#000',
      shadowOpacity: 0.28,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 4,
    },
  }),
);
