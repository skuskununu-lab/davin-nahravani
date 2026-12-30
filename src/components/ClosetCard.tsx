/**
 * „Meinen Kleiderschrank einbeziehen“ gut sichtbar oben auf der Startseite (Davin 26.12.). Angeschaltet darf die KI eigene
 * Teile mit neuen kombinieren; bis zu drei lassen sich fest auswählen.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { toggleOwn } from '@/services/closet';
import { useApp } from '@/state/AppState';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { ProductImage } from './ProductImage';
import { Card, T, tap } from './ui';

export function ClosetCard() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const { wardrobe, request, updateRequest } = useApp();
  const ownIds = request.ownItemIds ?? [];

  if (!wardrobe.length) {
    return (
      <Pressable
        onPress={() => {
          tap();
          router.navigate('/wardrobe');
        }}
        accessibilityRole="link"
        style={({ pressed }) => pressed && { opacity: 0.8 }}
      >
        <Card style={styles.card}>
          <View style={styles.row}>
            <View style={styles.text}>
              <T style={styles.title}>{t('home.ownSwitch')}</T>
              <T variant="small">{t('home.ownEmpty')}</T>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
          </View>
        </Card>
      </Pressable>
    );
  }
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.text}>
          <T style={styles.title}>{t('home.ownSwitch')}</T>
          <T variant="small">{t('home.ownSwitchHint', { count: wardrobe.length })}</T>
        </View>
        <Switch
          value={!!request.useWardrobe}
          onValueChange={(v) => updateRequest(v ? { useWardrobe: true } : { useWardrobe: false, ownItemIds: [] })}
          trackColor={{ true: colors.accent, false: colors.line }}
          accessibilityLabel={t('home.ownSwitch')}
        />
      </View>
      {request.useWardrobe && (
        <View style={{ gap: spacing.sm }}>
          <T variant="small">{t('home.ownHint')}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
            {wardrobe.map((item) => {
              const selected = ownIds.includes(item.id);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={item.name[locale]}
                  onPress={() => updateRequest({ ownItemIds: toggleOwn(ownIds, item, wardrobe) })}
                  style={[styles.tile, selected && styles.tileSelected]}
                >
                  <ProductImage product={item} artSize={40} style={StyleSheet.absoluteFill} cutout />
                  {selected && (
                    <View style={styles.check}>
                      <Ionicons name="checkmark" size={14} color={colors.onInk} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </Card>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    card: { marginTop: spacing.md, gap: spacing.md, padding: spacing.lg },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    text: { flex: 1, gap: 2 },
    title: { fontSize: 16, fontWeight: '600', color: colors.ink },
    tiles: { gap: spacing.sm, paddingVertical: 2 },
    tile: {
      width: 72,
      height: 88,
      borderRadius: radius.sm,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    tileSelected: { borderColor: colors.ink },
    check: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
  }),
);
