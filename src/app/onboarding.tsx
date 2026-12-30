/**
 * Stil-Quiz beim ersten Start: in 3 kurzen Schritten lernt die App dich kennen
 * (für wen, Lieblingsstile + Farben, Alter/Größe). Lieblingsschuhe, No-Gos, Marken und Look-Fotos
 * gibt es weiter in den Einstellungen und auf der Startseite.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StepSlider } from '@/components/StepSlider';
import { Button, Chip, ChipRow, T, tap } from '@/components/ui';
import { CLOTHING_SIZES } from '@/data/age';
import { markColor } from '@/components/ColorSwatches';
import { COLORS } from '@/data/catalog';
import { AGE_STOPS, PREF_COLORS, SHOE_STOPS, SIZE_STOPS, STYLES } from '@/data/options';
import { MOOD_PHOTOS } from '@/data/photos';
import type { Audience, ClothingSize, StyleId } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

const STEPS = 3;

export default function OnboardingScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const { request, preferences, completeOnboarding } = useApp();
  const [step, setStep] = useState(0);
  const [gender, setGender] = useState<Audience>(request.gender);
  const [age, setAge] = useState<number | null>(request.age ?? null);
  const [size, setSize] = useState<ClothingSize | null>(request.size ?? null);
  const [shoeSize, setShoeSize] = useState<number | null>(request.shoeSize ?? null);
  const [styleIds, setStyleIds] = useState<StyleId[]>(request.styles);
  const [likeColors, setLikeColors] = useState<string[]>(preferences.likeColors);
  const [sliding, setSliding] = useState(false);

  const finish = () => {
    tap();
    completeOnboarding({ gender, age, size, shoeSize, styles: styleIds }, { likeColors }, []);
  };
  const next = () => (step < STEPS - 1 ? setStep(step + 1) : finish());

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.top}>
        <View style={styles.progress}>
          {Array.from({ length: STEPS }).map((_, i) => (
            <View key={i} style={[styles.bar, i <= step && styles.barOn]} />
          ))}
        </View>
        <Pressable onPress={finish} hitSlop={10} accessibilityRole="button">
          <T style={styles.skip}>{t('onboarding.skip')}</T>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} scrollEnabled={!sliding}>
        <Animated.View key={step} entering={FadeInRight.duration(280)} style={styles.inner}>
          <T variant="label" style={{ color: colors.accent }}>
            {t('onboarding.step', { n: step + 1, total: STEPS })}
          </T>
          <T variant="display">{t(`onboarding.title${step}`)}</T>
          <T variant="body">{t(`onboarding.text${step}`)}</T>

          {step === 0 && (
            <View style={styles.genderRow}>
              {(['women', 'men'] as Audience[]).map((g) => (
                <Pressable
                  key={g}
                  onPress={() => {
                    tap();
                    setGender(g);
                    // Davin 20.12. (kürzer): ein Tipp auf Damen/Herren reicht, es geht gleich weiter
                    setTimeout(() => setStep((st) => (st === 0 ? 1 : st)), 260);
                  }}
                  style={[styles.genderCard, gender === g && styles.genderCardOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: gender === g }}
                >
                  <Image
                    source={{ uri: g === 'men' ? MOOD_PHOTOS.heroMen : MOOD_PHOTOS.heroWomen }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                  <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.7)']} style={StyleSheet.absoluteFill} />
                  <View style={styles.genderLabel}>
                    <T style={styles.genderText}>{t(`gender.${g}`)}</T>
                    {gender === g && <Ionicons name="checkmark-circle" size={22} color="#FFFFFF" />}
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          {step === 2 && (
            <View style={styles.block}>
              <T variant="small" style={styles.sliderLabel}>
                {t('home.age')}
              </T>
              <StepSlider
                onSlidingChange={setSliding}
                stops={AGE_STOPS}
                fineStep={1}
                value={age}
                onChange={setAge}
                format={(v) => (v === null ? t('home.any') : v === 80 ? '80+' : t('home.years', { n: v }))}
                accessibilityLabel={t('home.ageLabel')}
              />
              <T variant="small" style={styles.sliderLabel}>
                {t('home.size')}
              </T>
              <StepSlider
                onSlidingChange={setSliding}
                stops={SIZE_STOPS}
                value={size ? CLOTHING_SIZES.indexOf(size) : null}
                onChange={(v) => setSize(v === null ? null : CLOTHING_SIZES[v])}
                format={(v) => (v === null ? t('home.any') : CLOTHING_SIZES[v])}
                accessibilityLabel={t('home.sizeLabel')}
              />
              <T variant="small" style={styles.sliderLabel}>
                {t('home.shoeSize')}
              </T>
              <StepSlider
                onSlidingChange={setSliding}
                stops={SHOE_STOPS}
                value={shoeSize}
                onChange={setShoeSize}
                format={(v) => (v === null ? t('home.any') : String(v))}
                accessibilityLabel={t('home.shoeSizeLabel')}
              />
              <T variant="small" style={styles.later}>
                {t('onboarding.laterHint')}
              </T>
            </View>
          )}

          {step === 1 && (
            <View style={styles.block}>
              <T variant="label">{t('home.style')}</T>
              <ChipRow>
                {STYLES.map((s) => (
                  <Chip
                    key={s}
                    label={t(`styles.${s}`)}
                    selected={styleIds.includes(s)}
                    onPress={() =>
                      setStyleIds((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s].slice(-3)))
                    }
                  />
                ))}
              </ChipRow>
              <T variant="label" style={{ marginTop: spacing.md }}>
                {t('settings.likeColors')}
              </T>
              <View style={styles.swatches}>
                {PREF_COLORS.map((c) => {
                  const on = likeColors.includes(c);
                  return (
                    <Pressable
                      key={c}
                      onPress={() => {
                        tap();
                        setLikeColors((prev) => (on ? prev.filter((x) => x !== c) : [...prev, c]));
                      }}
                      style={styles.swatchItem}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={COLORS[c]?.name[locale]}
                    >
                      <View style={[styles.swatch, { backgroundColor: COLORS[c]?.hex }, on && styles.swatchOn]}>
                        {on && (
                          <Ionicons name="checkmark" size={16} color={markColor(c)} />
                        )}
                      </View>
                      <T style={styles.swatchText}>{COLORS[c]?.name[locale]}</T>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </Animated.View>
      </ScrollView>

      <View style={styles.bottom}>
        {step > 0 && (
          <Button title={t('onboarding.back')} variant="secondary" onPress={() => setStep(step - 1)} style={{ flex: 1 }} />
        )}
        <Button
          title={step === STEPS - 1 ? t('onboarding.done') : t('onboarding.next')}
          variant="accent"
          onPress={next}
          style={{ flex: 2 }}
        />
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    progress: { flex: 1, flexDirection: 'row', gap: 6 },
    bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line },
    barOn: { backgroundColor: colors.accent },
    skip: { color: colors.muted, fontWeight: '600' },
    scroll: { paddingBottom: spacing.xxl },
    inner: {
      padding: spacing.lg,
      gap: spacing.md,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    block: { gap: spacing.sm, marginTop: spacing.md },
    later: { color: colors.muted, marginTop: spacing.lg },
    sliderLabel: { fontWeight: '700', color: colors.inkSoft, marginTop: spacing.sm },
    genderRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
    genderCard: {
      flex: 1,
      height: 260,
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.night,
      borderWidth: 3,
      borderColor: 'transparent',
    },
    genderCardOn: { borderColor: colors.accent },
    genderLabel: {
      position: 'absolute',
      left: spacing.md,
      right: spacing.md,
      bottom: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    genderText: { color: '#FFFFFF', fontSize: 20, lineHeight: 26, fontWeight: '700' },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    swatchItem: { alignItems: 'center', gap: 4, width: 62 },
    swatch: {
      width: 42,
      height: 42,
      borderRadius: 21,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchOn: { borderWidth: 3, borderColor: colors.accent },
    swatchText: { fontSize: 11, lineHeight: 14, color: colors.muted, textAlign: 'center' },
    bottom: {
      flexDirection: 'row',
      gap: spacing.sm,
      padding: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
  }),
);
