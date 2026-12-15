/**
 * Startseite: Formular (Für, Anlass, Style, Budget, Wetter, Stoffe, eigene Teile) + Ideen-Feed.
 * Der KI-Chat hat einen eigenen Tab.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InspirationCard } from '@/components/InspirationCard';
import { Logo } from '@/components/Logo';
import { ProductImage } from '@/components/ProductImage';
import { Stepper } from '@/components/Stepper';
import { Badge, Button, Card, Chip, ChipRow, T } from '@/components/ui';
import { INSPIRATIONS } from '@/data/inspiration';
import type { Audience, FabricId, OccasionId, StyleId } from '@/services/types';
import { useApp } from '@/state/AppState';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

const GENDERS: Audience[] = ['women', 'men'];
const OCCASIONS: OccasionId[] = ['everyday', 'office', 'date', 'party', 'wedding', 'travel', 'sport', 'interview'];
const STYLES: StyleId[] = ['oldmoney', 'minimal', 'streetwear', 'smartcasual', 'classic', 'sporty', 'boho', 'avantgarde'];
const MAX_OWN = 3;

/** größere Schritte bei größeren Beträgen */
const moneyStep = (v: number) => (v < 100 ? 10 : v < 500 ? 25 : v < 2000 ? 50 : 250);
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
  const { t, i18n } = useTranslation();
  const { user, request, updateRequest, resetRequest, createOutfits, sendInspiration, busy, aiMode, productMode, wardrobe, lastNotice } =
    useApp();
  const [failed, setFailed] = useState(false);
  const ownIds = request.ownItemIds ?? [];

  const onCreate = async () => {
    setFailed(false);
    const ok = await createOutfits();
    if (ok) router.push('/results');
    else setFailed(true);
  };

  const firstName = user?.name?.split(' ')[0] ?? '';
  const locale = i18n.language === 'en' ? 'en' : 'de';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAwareScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bottomOffset={24}>
        <View style={styles.inner}>
          <View style={styles.topBar}>
            <Logo size={24} />
            <View style={styles.badges}>
              {aiMode !== 'unknown' && (
                <Badge label={t(`home.aiMode_${aiMode}`)} tone={aiMode === 'claude' ? 'accent' : 'muted'} />
              )}
              <Badge label={t(`home.products_${productMode}`)} tone={productMode === 'channel3' ? 'gold' : 'muted'} />
            </View>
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
              <View style={styles.budgetGrid}>
                <View style={styles.budgetItem}>
                  <T variant="small">{t('home.budgetOutfit')}</T>
                  <Stepper
                    value={request.maxBudget}
                    onChange={(v) => updateRequest({ maxBudget: v })}
                    step={moneyStep}
                    min={20}
                    max={50000}
                    start={300}
                    unit="€"
                    emptyLabel={t('home.budgetAny')}
                    clearBelowMin
                    accessibilityLabel={t('home.budgetOutfitLabel')}
                    decreaseLabel={`${t('home.budgetOutfitLabel')} −`}
                    increaseLabel={`${t('home.budgetOutfitLabel')} +`}
                    inputWidth={64}
                  />
                </View>
                <View style={styles.budgetItem}>
                  <T variant="small">{t('home.budgetItem')}</T>
                  <Stepper
                    value={request.maxItemPrice}
                    onChange={(v) => updateRequest({ maxItemPrice: v })}
                    step={moneyStep}
                    min={10}
                    max={20000}
                    start={100}
                    unit="€"
                    emptyLabel={t('home.budgetAny')}
                    clearBelowMin
                    accessibilityLabel={t('home.budgetItemLabel')}
                    decreaseLabel={`${t('home.budgetItemLabel')} −`}
                    increaseLabel={`${t('home.budgetItemLabel')} +`}
                    inputWidth={64}
                  />
                </View>
              </View>
              {(request.maxBudget !== null || request.maxItemPrice !== null) && (
                <T variant="small">{t('home.budgetHint')}</T>
              )}
            </Section>

            <Section label={t('home.weather')}>
              <View style={styles.weatherRow}>
                <Stepper
                  value={request.temperature}
                  onChange={(v) => updateRequest({ temperature: v })}
                  step={() => 1}
                  min={-30}
                  max={45}
                  start={15}
                  unit="°C"
                  allowNegative
                  accessibilityLabel={t('home.temperature')}
                  decreaseLabel={t('home.colder')}
                  increaseLabel={t('home.warmer')}
                  inputWidth={44}
                />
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

            <Section label={t('home.own')}>
              {wardrobe.length ? (
                <>
                  <T variant="small">{t('home.ownHint')}</T>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ownRow}>
                    {wardrobe.map((item) => {
                      const selected = ownIds.includes(item.id);
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          accessibilityLabel={item.name[locale]}
                          onPress={() =>
                            updateRequest({
                              ownItemIds: selected ? ownIds.filter((x) => x !== item.id) : [...ownIds, item.id].slice(-MAX_OWN),
                            })
                          }
                          style={[styles.ownTile, selected && styles.ownTileSelected]}>
                          <ProductImage product={item} artSize={40} style={StyleSheet.absoluteFill} />
                          {selected && (
                            <View style={styles.ownCheck}>
                              <Ionicons name="checkmark" size={14} color={colors.white} />
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </>
              ) : (
                <Pressable onPress={() => router.navigate('/wardrobe')} style={styles.ownEmpty}>
                  <Ionicons name="shirt-outline" size={20} color={colors.inkSoft} />
                  <T variant="small" style={{ flex: 1 }}>
                    {t('home.ownEmpty')}
                  </T>
                  <T style={styles.link}>{t('home.ownOpen')}</T>
                </Pressable>
              )}
            </Section>

            {failed && !busy && (
              <View style={styles.notice}>
                <T variant="small" style={{ color: colors.inkSoft }}>
                  {lastNotice ?? t('home.nothingFound')}
                </T>
              </View>
            )}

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
                router.navigate('/chat');
                sendInspiration(item);
              }}
            />
          ))}
        </ScrollView>
      </KeyboardAwareScrollView>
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
  badges: { flexDirection: 'row', gap: 6, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  weatherRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  budgetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  budgetItem: { gap: spacing.xs },
  ownRow: { gap: spacing.sm, paddingVertical: 2 },
  ownTile: {
    width: 72,
    height: 88,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  ownTileSelected: { borderColor: colors.ink },
  ownCheck: {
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
  ownEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  link: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  notice: { backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: spacing.md },
  feedHeader: { marginTop: spacing.xxl, marginBottom: spacing.md, gap: 2 },
  feed: { paddingHorizontal: spacing.lg, gap: spacing.md },
});
