/** Ein einzelnes (z. B. gespeichertes) Outfit. */
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OutfitView } from '@/components/OutfitView';
import { ScreenHeader } from '@/components/ScreenHeader';
import { T } from '@/components/ui';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, spacing } from '@/theme';

export default function OutfitScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { findOutfit, discussOutfit } = useApp();
  const found = id ? findOutfit(id) : undefined;
  // Herz weggenommen: das Outfit bleibt hier offen (und lässt sich gleich wieder speichern), statt einer leeren Seite
  const [last, setLast] = useState(found);
  if (found && found !== last) setLast(found);
  const outfit = found ?? last;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={outfit ? '' : t('results.title')} />
      {outfit ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.inner}>
            <OutfitView
              outfit={outfit}
              onRefine={
                outfit.closet
                  ? undefined
                  : () => {
                      discussOutfit(outfit);
                      router.push('/chat');
                    }
              }
            />
          </View>
        </ScrollView>
      ) : (
        <View style={styles.empty}>
          <T>{t('results.empty')}</T>
        </View>
      )}
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: spacing.xxl * 2 },
    inner: {
      paddingHorizontal: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  }),
);
