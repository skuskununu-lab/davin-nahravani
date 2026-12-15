import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Inspiration } from '@/data/inspiration';
import type { Locale } from '@/services/types';
import { colors, radius, spacing } from '@/theme';

import { GarmentArt } from './GarmentArt';
import { Badge, T, tap } from './ui';

export function InspirationCard({ item, onSend }: { item: Inspiration; onSend(): void }) {
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  return (
    <Pressable
      onPress={() => {
        tap();
        onSend();
      }}
      style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={[styles.art, { backgroundColor: item.background }]}>
        {item.pieces.map((p, i) => (
          <View
            key={`${p.type}-${i}`}
            style={{
              marginTop: i === 0 ? 0 : -14,
              transform: [{ rotate: `${i % 2 === 0 ? -5 : 5}deg` }],
            }}>
            <GarmentArt type={p.type} color={p.color} size={item.pieces.length > 3 ? 56 : 66} />
          </View>
        ))}
        {item.sponsored && (
          <View style={styles.sponsored}>
            <Badge label={`${t('common.ad')} · ${item.sponsored.brand}`} tone="gold" />
          </View>
        )}
      </View>
      <View style={styles.body}>
        <T variant="heading" numberOfLines={1}>
          {item.title[locale]}
        </T>
        <T variant="small" numberOfLines={1}>
          {item.subtitle[locale]}
        </T>
        <View style={styles.send}>
          <Ionicons name="sparkles" size={14} color={colors.accent} />
          <T style={styles.sendText}>{t('home.sendToAi')}</T>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 176,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  art: { height: 210, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md },
  sponsored: { position: 'absolute', top: 10, left: 10 },
  body: { padding: spacing.md, gap: 2 },
  send: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: spacing.sm },
  sendText: { fontSize: 13, fontWeight: '700', color: colors.accent },
});
