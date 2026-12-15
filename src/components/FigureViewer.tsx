/**
 * Die Figur zum Drehen: seitlich ziehen oder Pfeile tippen.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Product } from '@/services/types';
import { colors, radius, spacing } from '@/theme';

import { Figure, type FigureView } from './Figure';
import { T, tap } from './ui';

const ANGLES: { view: FigureView; mirrored?: boolean }[] = [
  { view: 'front' },
  { view: 'side' },
  { view: 'back' },
  { view: 'side', mirrored: true },
];

const STEP_PX = 45;

export function FigureViewer({ items, width, height }: { items: Product[]; width: number; height: number }) {
  const { t } = useTranslation();
  const [angle, setAngle] = useState(0);
  const startAngle = useRef(0);
  const startX = useRef(0);
  const angleRef = useRef(0);

  const turn = (by: number) => {
    const next = (((angleRef.current + by) % 4) + 4) % 4;
    angleRef.current = next;
    setAngle(next);
  };

  // Einfache Touch-Steuerung: seitlich ziehen = drehen (alle 45 px eine Ansicht weiter).
  const touch = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      startX.current = e.nativeEvent.pageX;
      startAngle.current = angleRef.current;
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const dx = e.nativeEvent.pageX - startX.current;
      const steps = Math.round(-dx / STEP_PX);
      const next = (((startAngle.current + steps) % 4) + 4) % 4;
      if (next !== angleRef.current) {
        angleRef.current = next;
        setAngle(next);
        tap();
      }
    },
  };

  const current = ANGLES[angle];
  const label = t(`results.views.${current.view}`);

  return (
    <View style={[styles.stage, { width, height }]}>
      <View {...touch} style={styles.figureArea}>
        <Figure items={items} view={current.view} mirrored={current.mirrored} height={height - 70} />
      </View>
      <View style={styles.controls}>
        <Pressable accessibilityLabel="links drehen" onPress={() => turn(-1)} style={styles.arrow} hitSlop={8}>
          <Ionicons name="chevron-back" size={18} color={colors.ink} />
        </Pressable>
        <View style={styles.labelBox}>
          <T variant="heading" style={{ fontSize: 14 }}>
            {label}
          </T>
          <T variant="small" style={{ fontSize: 11 }}>
            {t('results.rotateHint')}
          </T>
        </View>
        <Pressable accessibilityLabel="rechts drehen" onPress={() => turn(1)} style={styles.arrow} hitSlop={8}>
          <Ionicons name="chevron-forward" size={18} color={colors.ink} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    backgroundColor: colors.goldSoft,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    overflow: 'hidden',
  },
  figureArea: { flex: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  arrow: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelBox: { alignItems: 'center', minWidth: 110 },
});
