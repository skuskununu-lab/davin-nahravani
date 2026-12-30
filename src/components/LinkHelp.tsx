/** kleine Zeile unter einem Teil, nachdem der Shop geöffnet wurde: „Link geht nicht? Anderen Shop suchen“ */
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { makeStyles } from '@/theme';

import { T, tap } from './ui';
import type { useShopLink } from './useShopLink';

export function LinkHelp({ link }: { link: ReturnType<typeof useShopLink> }) {
  const styles = useStyles();
  const { t } = useTranslation();
  if (link.state === 'new') return null;
  if (link.state === 'searched')
    return (
      <T variant="small" style={styles.line}>
        {t('results.linkSearched')}
      </T>
    );
  return (
    <Pressable
      onPress={() => {
        tap();
        void link.other();
      }}
      disabled={link.busy}
      hitSlop={8}
      accessibilityRole="button"
    >
      <T variant="small" style={[styles.line, styles.action]}>
        {t('results.linkBroken')}
      </T>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    line: { marginTop: 8, color: colors.muted },
    action: { color: colors.ink, textDecorationLine: 'underline' },
  }),
);
