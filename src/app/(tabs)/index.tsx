/**
 * Startseite: Formular (Anlass, Style, Budget, Wetter, Stoffe) + Ideen-Feed.
 * Unten rechts: KI-Chat.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatFab } from '@/components/ChatFab';
import { InspirationCard } from '@/components/InspirationCard';
import { Logo } from '@/components/Logo';
import { Badge, Button, Card, Chip, ChipRow, T, tap } from '@/components/ui';
import { INSPIRATIONS } from '@/data/inspiration';
import type { FabricId, Gender, OccasionId, PriceTier, StyleId } from '@/services/types';
import { useApp } from '@/state/AppState';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

const GENDERS: Gender[] = ['women', 'men', 'unisex'];
const OCCASIONS: OccasionId[] = ['everyday', 'office', 'date', 'party', 'wedding', 'travel', 'sport', 'interview'];
const STYLES: StyleId[] = ['oldmoney', 'minimal', 'streetwear', 'smartcasual', 'classic', 'sporty', 'boho', 'avantgarde'];
const TIERS: { id: PriceTier; sign: string }[] = [
  { id: 'budget', sign: '€' },
  { id: 'mid', sign: '€€' },
  { id: 'premium', sign: '€€€' },
  { id: 'luxury', sign: '€€€€' },
];
const FABRICS: FabricId[] = ['cotton', 'linen', 'wool', 'cashmere', 'silk', 'denim', 'leather', 'technical'];

function toggle<T>(list: T[], value: T, max = 99): T[] {
  if (list.includes(value)) return list.filter((v) => v !== value);
  return [...list, value].slice(-max);
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <T variant="label">{label}</T>
      {children}
    </View>
  );
}

export default function HomeScreen() {
  const { t } = useTranslation();
  const { user, request, updateRequest, resetRequest, createOutfits, sendInspiration, busy, aiMode } = useApp();
  // Während des Tippens zeigen wir den getippten Text, sonst den Wert aus dem Formular
  // (der kann sich auch durch den Chat ändern, z. B. "wärmer").
  const [tempText, setTempText] = useState('');
  const [editingTemp, setEditingTemp] = useState(false);
  const tempValue = editingTemp ? tempText : request.temperature === null ? '' : String(request.temperature);

  const setTemperature = (value: number | null) => {
    updateRequest({ temperature: value });
  };

  const stepTemperature = (by: number) => {
    tap();
    setTemperature(Math.max(-30, Math.min(45, (request.temperature ?? 15) + by)));
  };

  const onCreate = async () => {
    const ok = await createOutfits();
    if (ok) router.push('/results');
  };

  const firstName = user?.name?.split(' ')[0] ?? '';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>
          <View style={styles.topBar}>
            <Logo size={24} />
            {aiMode !== 'unknown' && (
              <Badge label={t(`home.aiMode_${aiMode}`)} tone={aiMode === 'claude' ? 'accent' : 'muted'} />
            )}
          </View>

          <View style={styles.hello}>
            <T variant="small">{t('home.greeting', { name: firstName })}</T>
            <T variant="display">{t('home.title')}</T>
          </View>

          <Card style={styles.form}>
            <Section label={t('home.forWhom')}>
              <ChipRow>
                {GENDERS.map((g) => (
                  <Chip key={g} label={t(`gender.${g}`)} selected={request.gender === g} onPress={() => updateRequest({ gender: g })} />
                ))}
              </ChipRow>
            </Section>

            <Section label={t('home.occasion')}>
              <ChipRow>
                {OCCASIONS.map((o) => (
                  <Chip
                    key={o}
                    label={t(`occasions.${o}`)}
                    selected={request.occasion === o}
                    onPress={() => updateRequest({ occasion: request.occasion === o ? null : o })}
                  />
                ))}
              </ChipRow>
            </Section>

            <Section label={t('home.style')}>
              <ChipRow>
                {STYLES.map((s) => (
                  <Chip
                    key={s}
                    label={t(`styles.${s}`)}
                    selected={request.styles.includes(s)}
                    onPress={() => updateRequest({ styles: toggle(request.styles, s, 3) })}
                  />
                ))}
              </ChipRow>
            </Section>

            <Section label={t('home.budget')}>
              <ChipRow>
                {TIERS.map(({ id, sign }) => (
                  <Chip
                    key={id}
                    label={`${t(`tiers.${id}`)} ${sign}`}
                    selected={request.budget === id}
                    onPress={() => updateRequest({ budget: request.budget === id ? null : id })}
                  />
                ))}
              </ChipRow>
            </Section>

            <Section label={t('home.weather')}>
              <View style={styles.weatherRow}>
                <View style={styles.stepper}>
                  <Pressable onPress={() => stepTemperature(-1)} style={styles.stepBtn} hitSlop={6} accessibilityLabel="kälter">
                    <Ionicons name="remove" size={20} color={colors.ink} />
                  </Pressable>
                  <View style={styles.tempBox}>
                    <TextInput
                      value={tempValue}
                      onFocus={() => {
                        setTempText(request.temperature === null ? '' : String(request.temperature));
                        setEditingTemp(true);
                      }}
                      onBlur={() => setEditingTemp(false)}
                      onChangeText={(text) => {
                        setTempText(text);
                        const n = parseInt(text.replace(',', '.'), 10);
                        updateRequest({ temperature: Number.isFinite(n) ? Math.max(-30, Math.min(45, n)) : null });
                      }}
                      placeholder="–"
                      placeholderTextColor={colors.muted}
                      keyboardType="numbers-and-punctuation"
                      style={styles.tempInput}
                      maxLength={3}
                      accessibilityLabel={t('home.temperature')}
                    />
                    <T style={styles.tempUnit}>°C</T>
                  </View>
                  <Pressable onPress={() => stepTemperature(1)} style={styles.stepBtn} hitSlop={6} accessibilityLabel="wärmer">
                    <Ionicons name="add" size={20} color={colors.ink} />
                  </Pressable>
                </View>
                <Chip
                  label={t('home.rain')}
                  selected={request.rain}
                  onPress={() => updateRequest({ rain: !request.rain })}
                  leading={<Ionicons name="rainy-outline" size={15} color={request.rain ? colors.white : colors.inkSoft} />}
                />
              </View>
            </Section>

            <Section label={t('home.fabrics')}>
              <ChipRow>
                {FABRICS.map((f) => (
                  <Chip
                    key={f}
                    label={t(`fabrics.${f}`)}
                    selected={request.fabrics.includes(f)}
                    onPress={() => updateRequest({ fabrics: toggle(request.fabrics, f) })}
                  />
                ))}
              </ChipRow>
            </Section>

            <Button
              title={busy ? t('home.creating') : t('home.create')}
              variant="primary"
              loading={busy}
              icon={!busy ? <Ionicons name="sparkles" size={18} color={colors.white} /> : undefined}
              onPress={onCreate}
            />
            <Button
              title={t('home.reset')}
              variant="ghost"
              small
              onPress={() => {
                resetRequest();
              }}
            />
          </Card>

          <View style={styles.feedHeader}>
            <T variant="title">{t('home.feedTitle')}</T>
            <T variant="small">{t('home.feedSubtitle')}</T>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.feed}>
          {INSPIRATIONS.map((item) => (
            <InspirationCard
              key={item.id}
              item={item}
              onSend={() => {
                router.push('/chat');
                sendInspiration(item);
              }}
            />
          ))}
        </ScrollView>
      </ScrollView>

      <ChatFab label={t('chat.title')} onPress={() => router.push('/chat')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingBottom: 120 },
  inner: { paddingHorizontal: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  hello: { marginTop: spacing.lg, marginBottom: spacing.xl, gap: spacing.xs },
  form: { gap: spacing.xl, padding: spacing.xl },
  section: { gap: spacing.md },
  weatherRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 4,
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempBox: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md },
  tempInput: { fontSize: 20, fontWeight: '600', color: colors.ink, width: 44, textAlign: 'right', padding: 0 },
  tempUnit: { fontSize: 16, color: colors.muted, marginLeft: 2 },
  feedHeader: { marginTop: spacing.xxl, marginBottom: spacing.md, gap: 2 },
  feed: { paddingHorizontal: spacing.lg, gap: spacing.md },
});
