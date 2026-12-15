import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fonts, makeStyles } from '@/theme';

export function Logo({ size = 34 }: { size?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.15 }]}>Outfitbuilder</Text>
      <View
        style={[
          styles.dot,
          {
            width: size * 0.24,
            height: size * 0.24,
            marginBottom: size * 0.14,
          },
        ]}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'flex-end' },
    word: {
      fontFamily: fonts.serifBold,
      color: colors.ink,
      letterSpacing: -0.8,
    },
    dot: { borderRadius: 999, backgroundColor: colors.accent, marginLeft: 3 },
  }),
);
