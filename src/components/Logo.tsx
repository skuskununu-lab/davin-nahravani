import React from 'react';
import { StyleSheet, Text } from 'react-native';

import { fonts, makeStyles } from '@/theme';

export function Logo({ size = 34 }: { size?: number }) {
  const styles = useStyles();
  return <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.2 }]}>Outfitbuilder</Text>;
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    word: { fontFamily: fonts.light, color: colors.ink, letterSpacing: -0.6 },
  }),
);
