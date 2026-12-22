/**
 * Startseite:
 *  - Hero-Karte mit Foto ("Dein KI-Stylist")
 *  - Anlass (Davin 20.12.: Schnellstart + Anlass zusammengelegt): ein Tipp auf eine Kachel = Anlass wählen und
 *    sofort 3 Outfits mit allen Wünschen darunter; der gewählte Anlass bleibt markiert und gilt auch für „Outfits erstellen“
 *  - Formular (Für, Anlass, Style, Budget-Regler, Wetter, Stoffe, eigene Teile)
 *  - Ideen-Feed mit Fotos
 *  - Knopf "Outfits erstellen" bleibt unten immer sichtbar
 * Der KI-Chat hat einen eigenen Tab.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlienGame } from '@/components/game/AlienGame';
import { InspirationCard } from '@/components/InspirationCard';
import { Logo } from '@/components/Logo';
import { ProductImage } from '@/components/ProductImage';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { MiniLook } from '@/components/MiniLook';
import { RefPhotos } from '@/components/RefPhotos';
import { AGE_STOPS, BUDGET_STOPS, budgetFineStep, SIZE_STOPS, STYLES } from '@/data/options';
import { StepSlider } from '@/components/StepSlider';
import { Stepper } from '@/components/Stepper';
import { Badge, Button, Card, Chip, ChipRow, T, formatPrice, tap } from '@/components/ui';
import { CLOTHING_SIZES } from '@/data/age';
import { inspirationsFor } from '@/data/inspiration';
import { MOOD_PHOTOS, OCCASION_PHOTOS } from '@/data/photos';
import { liveDailyOutfit, localDay, weatherBucket } from '@/services/daily';
import { outfitTotal } from '@/services/products/budget';
import type { Audience, FabricId, OccasionId, Outfit, Slot } from '@/services/types';
import { localWeather, locationState, type LocalWeather } from '@/services/weather';
import { quotaHit, useQuota } from '@/services/quota';
import { track } from '@/services/stats';
import { isRealAi, useApp } from '@/state/AppState';
import { fonts, makeStyles, MAX_CONTENT_WIDTH, radius, shadowStrong, spacing, useColors } from '@/theme';
import { cutoutKeysOf, pinCutouts } from '@/utils/cutoutPins';

const GENDERS: Audience[] = ['women', 'men'];
const MAX_OWN = 3;

/** Feste Schritte für die Budget-Regler; ganz rechts = kein Limit */

/** Feste Cremetöne (hell und dunkel gleich) – wirkt ruhig und hochwertig wie ein Modemagazin (Davin 17.12.) */
const CREAM = {
  card: '#F4EEE4',
  espresso: '#2B241E',
  espressoSoft: '#5C5045',
  taupe: '#8C7A66',
  rule: '#D8CCBA',
};

const QUICK: {
  occasion: OccasionId;
  bg: string;
  fg: string;
}[] = [
  // Cremetöne (Davin 17.12.) – jetzt Grundfarbe, solange das Bild lädt (Bilder: OCCASION_PHOTOS)
  // Reihenfolge (Davin 21.12.): Party, Sport, Everyday zuerst – die Bilder mit den meisten Emotionen
  { occasion: 'party', bg: '#E9E2EC', fg: CREAM.espresso },
  { occasion: 'sport', bg: '#F4E4D0', fg: CREAM.espresso },
  { occasion: 'everyday', bg: '#F5EBD3', fg: CREAM.espresso },
  { occasion: 'office', bg: '#E5E8DA', fg: CREAM.espresso },
  { occasion: 'date', bg: '#F3E2DB', fg: CREAM.espresso },
  { occasion: 'wedding', bg: '#F6F1E6', fg: CREAM.espresso },
  { occasion: 'travel', bg: '#E0E8EA', fg: CREAM.espresso },
  { occasion: 'interview', bg: '#E6E3DA', fg: CREAM.espresso },
];

const LOADING_KEYS = ['home.loading1', 'home.loading2', 'home.loading3', 'home.loading4'];
const FABRICS: FabricId[] = ['cotton', 'linen', 'wool', 'cashmere', 'silk', 'denim', 'leather', 'technical'];
const PIECE_SLOTS: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

function toggle<T>(list: T[], value: T, max = 99): T[] {
  if (list.includes(value)) return list.filter((v) => v !== value);
  return [...list, value].slice(-max);
}

function Section({ label, icon, children }: { label: string; icon: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={styles.sectionIcon}>
          <Ionicons name={icon} size={14} color={colors.accent} />
        </View>
        <T variant="label" style={{ color: colors.inkSoft }}>
          {label}
        </T>
      </View>
      {children}
    </View>
  );
}

/** Während die KI arbeitet: wechselnde Texte statt nur eines Kreisels. */
function LoadingCard() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % LOADING_KEYS.length), 1400);
    return () => clearInterval(id);
  }, []);
  return (
    <Animated.View entering={FadeIn.duration(200)} style={styles.loading}>
      <Ionicons name="sparkles" size={18} color={colors.white} />
      <Animated.Text key={i} entering={FadeInDown.duration(250)} style={styles.loadingText}>
        {t(LOADING_KEYS[i])}
      </Animated.Text>
    </Animated.View>
  );
}

export default function HomeScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const {
    user,
    request,
    updateRequest,
    resetRequest,
    createOutfits,
    sendInspiration,
    showOutfits,
    busy,
    aiMode,
    productMode,
    wardrobe,
    lastNotice,
    formRefs,
    addFormRefs,
    removeFormRef,
    saved,
    taste,
    outfits,
  } = useApp();
  const [failed, setFailed] = useState(false);
  const outfitsQuota = useQuota().quota?.outfits;
  const [more, setMore] = useState(false);
  const ownIds = request.ownItemIds ?? [];
  // Anlass-Kacheln auf dem iPad/Tablet bündig mit der Spalte darüber
  const { width } = useWindowDimensions();
  const rowPad = Math.max(spacing.lg, (width - MAX_CONTENT_WIDTH) / 2 + spacing.lg);

  // Spiel zum Warten (Davin 22.12.): kleiner Knopf nur, während Outfits entstehen
  const [offer, setOffer] = useState(false);
  const [game, setGame] = useState(false);
  const [gameReady, setGameReady] = useState<'no' | 'ask' | 'later'>('no');
  const focused = useIsFocused();
  const playing = useRef(false);
  useEffect(() => {
    playing.current = game && focused;
  }, [game, focused]);

  const onCreate = async (override?: { occasion: OccasionId }) => {
    setFailed(false);
    if (override) updateRequest(override);
    // Outfit 1 zuerst: sobald der erste Look fertig und geprüft ist, Ergebnisse zeigen (Davin 21.12.)
    let shown = false;
    const show = () => {
      shown = true;
      // Beim Spielen nicht einfach wegspringen: das Spiel hält an und fragt (Davin 22.12.)
      if (playing.current) {
        setGameReady('ask');
        return;
      }
      setGame(false);
      router.push('/results');
    };
    setOffer(true);
    setGameReady('no');
    const ok = await createOutfits(override, show);
    setOffer(false);
    if (ok && !shown) show();
    if (!ok && !shown) {
      setGame(false);
      // Tageslimit: dafür kommt schon die eigene Meldung (LimitSheet)
      if (!quotaHit()) setFailed(true);
    }
  };
  const closeGame = (view: boolean) => {
    tap();
    setGame(false);
    setGameReady('no');
    // Outfit ist schon da → nach dem Spiel gleich zeigen
    if (view) router.push('/results');
  };
  const money = (v: number | null) => (v === null ? t('home.budgetNone') : formatPrice(v, locale).replace(/[.,]00(?!\d)/, ''));

  // ohne echten Namen (Gast) nur „Hallo“
  const firstName = user?.provider === 'demo' ? '' : (user?.name?.split(' ')[0] ?? '');
  // Begrüßung nach Tageszeit (Davin 20.12.: freundlicher, auch für Gäste)
  const [hour] = useState(() => new Date().getHours());
  const dayPart = hour >= 5 && hour < 11 ? 'morning' : hour >= 17 && hour < 23 ? 'evening' : 'day';
  const locale = i18n.language === 'en' ? 'en' : 'de';

  // Kurze Zeile unter „Mehr Wünsche“: was dort gerade eingestellt ist
  const moreSummary = [
    t(`gender.${request.gender}`),
    request.age ? t('home.years', { n: request.age }) : null,
    request.size ?? null,
    (request.slots ?? []).length ? t('home.morePieces', { count: (request.slots ?? []).length }) : null,
    ...request.fabrics.map((f) => t(`fabrics.${f}`)),
    ownIds.length ? t('home.moreOwn', { count: ownIds.length }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Während ein Regler geschoben wird, darf die Seite nicht scrollen.
  const [sliding, setSliding] = useState(false);

  // Outfit des Tages: jeden Tag ein anderer Look aus echten Teilen (Live-Suche, Schuhe nur als geprüftes Paar).
  // Ohne Live-Suche oder ohne Paar-Foto gibt es heute keins (keine alten Beispiel-Fotos mit einzelnem Schuh).
  const today = localDay();
  const [dailyBase, setDaily] = useState<Outfit | null>(null);
  // Teile im Outfit des Tages getauscht (Davin 21.12.) → die Karte zeigt gleich die neue Fassung
  const daily = (dailyBase && outfits.find((o) => o.id === dailyBase.id)) || dailyBase;
  // freigestellte Bilder des Outfits des Tages auf dem Handy behalten (nach Neustart sofort da, gleiches Bild)
  useEffect(() => {
    if (daily) pinCutouts('daily', cutoutKeysOf(daily.items));
  }, [daily]);

  // Davin 20.12.: echtes Wetter am Ort (nur mit Erlaubnis; sonst wie bisher der Wert aus dem Formular)
  const [weather, setWeather] = useState<LocalWeather | null>(null);
  const [locState, setLocState] = useState<'granted' | 'ask' | 'denied' | 'unknown'>('unknown');
  const [weatherReady, setWeatherReady] = useState(false);
  useEffect(() => {
    let alive = true;
    // höchstens kurz aufs Wetter warten, dann kommt das Outfit des Tages auch ohne (z. B. kein Netz)
    const fallback = setTimeout(() => alive && setWeatherReady(true), 6000);
    (async () => {
      const state = await locationState();
      if (!alive) return;
      setLocState(state);
      if (state === 'granted') {
        const w = await localWeather();
        if (alive) setWeather(w);
      }
      if (alive) setWeatherReady(true);
    })();
    return () => {
      alive = false;
      clearTimeout(fallback);
    };
  }, []);
  const askLocation = async (fillForm = false) => {
    tap();
    const w = await localWeather(true);
    setLocState(await locationState());
    if (!w) return;
    setWeather(w);
    if (fillForm) updateRequest({ temperature: w.temperature, rain: w.kind !== 'dry' });
  };
  const dailyTemperature = weather ? weather.temperature : request.temperature;
  const dailyRain = weather ? weather.kind !== 'dry' : request.rain;
  const dailyWeatherKey = weatherBucket(dailyTemperature, dailyRain);

  useEffect(() => {
    if (productMode !== 'channel3' || !weatherReady) return;
    let alive = true;
    liveDailyOutfit(
      {
        ...request,
        occasion: null,
        // Davin 20.12.: passend zum Stil des Nutzers (Stile aus dem Einstieg) und zum Wetter
        styles: request.styles,
        temperature: dailyTemperature,
        rain: dailyRain,
        maxBudget: null,
        maxItemPrice: null,
        fabrics: [],
        ownItemIds: [],
        slots: [],
      },
      locale,
      today,
      saved,
      // gelernter Geschmack inkl. Nischen (Davin 21.12.) – gewählte Stile gehen vor
      taste,
    ).then((o) => alive && setDaily(o));
    return () => {
      alive = false;
    };
    // nur Geschlecht, Alter, Tag und Wetter-Stufe zählen – sonst ändert sich der Look bei jedem Tippen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, request.gender, request.age, locale, productMode, weatherReady, dailyWeatherKey]);

  const weatherLine = weather
    ? [
        t('home.dailyToday', { temp: weather.temperature }),
        weather.kind !== 'dry' ? t(`home.weather_${weather.kind}`) : null,
        weather.place ?? null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  const weatherIcon: keyof typeof Ionicons.glyphMap = !weather
    ? 'sunny'
    : weather.kind === 'snow'
      ? 'snow'
      : weather.kind === 'rain'
        ? 'rainy'
        : weather.temperature >= 18
          ? 'sunny'
          : 'partly-sunny';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.scroll, game && styles.scrollGame]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        scrollEnabled={!sliding}
      >
        <View style={styles.inner}>
          <View style={styles.topBar}>
            <Logo size={24} />
            {/* Davin 17.12. (F6): Test-Hinweise nur beim Entwickeln, nicht für Nutzer */}
            {__DEV__ && (
              <View style={styles.badges}>
                {aiMode !== 'unknown' && (
                  <Badge label={t(`home.aiMode_${aiMode}`)} tone={isRealAi(aiMode) ? 'accent' : 'muted'} />
                )}
                <Badge label={t(`home.products_${productMode}`)} tone={productMode === 'channel3' ? 'gold' : 'muted'} />
              </View>
            )}
          </View>

          {/* Hero wie ein Modemagazin: Creme, Serifen, edles Label (Davin 17.12.: hochwertiger, nicht billig) */}
          <Animated.View entering={FadeInDown.duration(450)} style={[styles.hero, shadowStrong]}>
            <View style={styles.heroTop}>
              <View style={styles.heroText}>
                <T style={styles.heroGreeting}>
                  {firstName ? t(`home.greeting_${dayPart}`, { name: firstName }) : t(`home.hello_${dayPart}`)}
                </T>
                <T style={styles.heroTitle}>
                  {t('home.titleStart')} <T style={styles.heroTitleItalic}>{t('home.titleItalic')}</T> {t('home.titleEnd')}
                </T>
              </View>
              <View style={styles.heroArch}>
                <Image
                  source={{ uri: MOOD_PHOTOS.homeHero }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={300}
                />
              </View>
            </View>

            {/* edler Hinweis auf „Outfits aus meinem Schrank“ */}
            <View style={styles.heroRule} />
            <Pressable
              onPress={() => {
                tap();
                router.navigate('/wardrobe');
              }}
              accessibilityRole="link"
              accessibilityLabel={t('home.closetLink')}
              style={({ pressed }) => [styles.closetPromo, pressed && { opacity: 0.7 }]}
            >
              <View style={styles.closetLinkRow}>
                <T style={styles.closetLink}>{t('home.closetLink')}</T>
                <Ionicons name="arrow-forward" size={14} color={CREAM.espresso} />
              </View>
            </Pressable>
          </Animated.View>

          <View style={styles.quickHead}>
            <T variant="title" style={{ fontSize: 21 }}>
              {t('home.occasion')}
            </T>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.quickRow, { paddingHorizontal: rowPad }]}
        >
          {QUICK.map((q, i) => (
            <Animated.View key={q.occasion} entering={FadeInDown.delay(80 + i * 50).duration(350)}>
              <Pressable
                disabled={busy}
                onPress={() => {
                  tap();
                  onCreate({ occasion: q.occasion });
                }}
                accessibilityRole="button"
                accessibilityLabel={t('home.occasionStart', { occasion: t(`occasions.${q.occasion}`) })}
                accessibilityState={{ selected: request.occasion === q.occasion }}
                style={({ pressed }) => [
                  styles.quick,
                  { backgroundColor: q.bg },
                  request.occasion === q.occasion && styles.quickActive,
                  pressed && { transform: [{ scale: 0.96 }] },
                ]}
              >
                {/* Szene mit Gefühl (Davin 21.12.): nur leicht warm getönt, Creme-Verlauf nur unten für den Namen */}
                <Image
                  source={{ uri: OCCASION_PHOTOS[q.occasion] }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={250}
                />
                <View style={styles.quickTint} />
                <LinearGradient
                  colors={['rgba(246,241,232,0)', 'rgba(246,241,232,0.85)', 'rgba(246,241,232,0.97)']}
                  locations={[0.55, 0.84, 1]}
                  style={StyleSheet.absoluteFill}
                />
                <T
                  style={[styles.quickText, { color: q.fg }, t(`occasions.${q.occasion}`).length > 8 && styles.quickTextLong]}
                  numberOfLines={1}
                >
                  {t(`occasions.${q.occasion}`)}
                </T>
              </Pressable>
            </Animated.View>
          ))}
        </ScrollView>

        <View style={styles.inner}>
          {daily && (
            <Animated.View entering={FadeInDown.delay(150).duration(400)}>
              <Pressable
                onPress={() => {
                  tap();
                  track('daily_opened');
                  showOutfits([daily]);
                  router.push('/results');
                }}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.dailyTitle')}: ${daily.title}`}
                style={({ pressed }) => [styles.daily, shadowStrong, pressed && { transform: [{ scale: 0.99 }] }]}
              >
                <MiniLook items={daily.items} width={112} height={150} max={4} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.dailyPill}>
                    <Ionicons name={weatherIcon} size={12} color={colors.gold} />
                    <T style={styles.dailyPillText}>{t('home.dailyTitle')}</T>
                  </View>
                  <T variant="title" style={{ fontSize: 20, lineHeight: 25 }} numberOfLines={2}>
                    {daily.title}
                  </T>
                  {weatherLine ? (
                    <View>
                      <T variant="small" style={styles.dailyWeather}>
                        {weatherLine}
                      </T>
                      <T style={styles.dailySource}>{t('home.weatherSource')}</T>
                    </View>
                  ) : locState === 'ask' ? (
                    <Pressable
                      onPress={() => askLocation()}
                      accessibilityRole="button"
                      hitSlop={6}
                      style={({ pressed }) => [styles.locChip, pressed && { opacity: 0.7 }]}
                    >
                      <Ionicons name="location-outline" size={13} color={colors.ink} />
                      <T style={styles.locChipText}>{t('home.useLocation')}</T>
                    </Pressable>
                  ) : (
                    <T variant="small">{t('home.dailySubtitle')}</T>
                  )}
                  <View style={styles.dailyBottom}>
                    <T style={styles.dailyPrice}>{formatPrice(outfitTotal(daily.items), locale)}</T>
                    <View style={styles.dailyCta}>
                      <T style={styles.dailyCtaText}>{t('home.dailyCta')}</T>
                      <Ionicons name="arrow-forward" size={13} color={colors.onInk} />
                    </View>
                  </View>
                </View>
              </Pressable>
            </Animated.View>
          )}

          <View style={styles.wishesHead}>
            <T variant="title" style={{ fontSize: 21 }}>
              {t('home.wishes')}
            </T>
          </View>

          <Card style={[styles.form, shadowStrong]}>
            <Section label={t('home.style')} icon="color-palette-outline">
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

            {/* Davin 21.12. abends: „Looks, die dir gefallen“ ist eins der wichtigsten Felder → direkt sichtbar, nicht eingeklappt */}
            <Section label={t('refs.title')} icon="images-outline">
              <RefPhotos photos={formRefs} onAdd={addFormRefs} onRemove={removeFormRef} size={84} />
              <T variant="small">{isRealAi(aiMode) ? t('refs.hintClaude') : t('refs.hintDemo')}</T>
            </Section>

            <Section label={t('home.budget')} icon="wallet-outline">
              <StepSlider
                onSlidingChange={setSliding}
                stops={BUDGET_STOPS}
                fineStep={budgetFineStep}
                value={request.maxBudget}
                onChange={(v) => updateRequest({ maxBudget: v, maxItemPrice: null })}
                format={money}
                accessibilityLabel={t('home.budgetOutfitLabel')}
              />
            </Section>

            <Section label={t('home.weather')} icon="partly-sunny-outline">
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
                {locState !== 'denied' && locState !== 'unknown' && (
                  <Chip
                    label={t('home.weatherHere')}
                    selected={
                      !!weather && request.temperature === weather.temperature && request.rain === (weather.kind !== 'dry')
                    }
                    onPress={() => askLocation(true)}
                    leading={<Ionicons name="location-outline" size={15} color={colors.inkSoft} />}
                  />
                )}
                <Chip
                  label={t('home.rain')}
                  selected={request.rain}
                  onPress={() => updateRequest({ rain: !request.rain })}
                  leading={<Ionicons name="rainy-outline" size={15} color={request.rain ? colors.onInk : colors.inkSoft} />}
                />
              </View>
            </Section>

            {/* Davin 20.12.: Formular ruhiger – Anlass, Stil, Budget und Wetter sofort sichtbar,
                alles andere unter „Mehr Wünsche“ (nichts entfernt, nur eingeklappt). */}
            <Pressable
              onPress={() => {
                tap();
                setMore((m) => !m);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: more }}
              style={({ pressed }) => [styles.moreRow, pressed && { opacity: 0.7 }]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <T style={styles.moreTitle}>{t('home.more')}</T>
                <T variant="small" numberOfLines={2}>
                  {moreSummary}
                </T>
              </View>
              <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={20} color={colors.inkSoft} />
            </Pressable>

            {more && (
              <Animated.View entering={FadeInDown.duration(220)} style={styles.moreBody}>
                <Section label={t('home.forWhom')} icon="person-outline">
                  <ChipRow>
                    {GENDERS.map((g) => (
                      <Chip
                        key={g}
                        label={t(`gender.${g}`)}
                        selected={request.gender === g}
                        onPress={() => updateRequest({ gender: g })}
                      />
                    ))}
                  </ChipRow>
                </Section>

                <Section label={t('home.aboutYou')} icon="happy-outline">
                  <View style={styles.budgetItem}>
                    <T variant="small" style={styles.budgetLabel}>
                      {t('home.age')}
                    </T>
                    <StepSlider
                      onSlidingChange={setSliding}
                      stops={AGE_STOPS}
                      fineStep={1}
                      value={request.age ?? null}
                      onChange={(v) => updateRequest({ age: v })}
                      format={(v) => (v === null ? t('home.any') : v === 80 ? '80+' : t('home.years', { n: v }))}
                      accessibilityLabel={t('home.ageLabel')}
                    />
                  </View>
                  <View style={styles.budgetItem}>
                    <T variant="small" style={styles.budgetLabel}>
                      {t('home.size')}
                    </T>
                    <StepSlider
                      onSlidingChange={setSliding}
                      stops={SIZE_STOPS}
                      value={request.size ? CLOTHING_SIZES.indexOf(request.size) : null}
                      onChange={(v) =>
                        updateRequest({
                          size: v === null ? null : CLOTHING_SIZES[v],
                        })
                      }
                      format={(v) => (v === null ? t('home.any') : CLOTHING_SIZES[v])}
                      accessibilityLabel={t('home.sizeLabel')}
                    />
                  </View>
                </Section>

                <Section label={t('home.pieces')} icon="shirt-outline">
                  <ChipRow>
                    {PIECE_SLOTS.map((s) => (
                      <Chip
                        key={s}
                        label={t(s === 'bottom' && request.gender === 'men' ? 'pieceChoice.bottom_men' : `pieceChoice.${s}`)}
                        selected={(request.slots ?? []).includes(s)}
                        onPress={() => updateRequest({ slots: toggle(request.slots ?? [], s) })}
                      />
                    ))}
                  </ChipRow>
                </Section>

                <Section label={t('home.fabrics')} icon="layers-outline">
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

                <Section label={t('home.own')} icon="shirt-outline">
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
                                  ownItemIds: selected
                                    ? ownIds.filter((x) => x !== item.id)
                                    : [...ownIds, item.id].slice(-MAX_OWN),
                                })
                              }
                              style={[styles.ownTile, selected && styles.ownTileSelected]}
                            >
                              <ProductImage product={item} artSize={40} style={StyleSheet.absoluteFill} />
                              {selected && (
                                <View style={styles.ownCheck}>
                                  <Ionicons name="checkmark" size={14} color={colors.onInk} />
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
              </Animated.View>
            )}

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
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.feed}>
          {/* nur Ideen für die gewählte Seite (Damen/Herren) und für alle */}
          {inspirationsFor(request.gender).map((item) => (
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

      <View style={styles.ctaBar} pointerEvents="box-none">
        {/* Davin 17.12. (F5): Meldung direkt über dem Knopf – weiter unten sah es aus, als passiert nichts */}
        {failed && !busy && (
          <Animated.View entering={FadeInDown.duration(250)} style={[styles.notice, styles.ctaNotice, shadowStrong]}>
            {/* antippen = ausblenden */}
            <Pressable onPress={() => setFailed(false)} accessibilityRole="button">
              <T variant="small" style={{ color: colors.ink }}>
                {lastNotice ?? t('home.nothingFound')}
              </T>
            </Pressable>
          </Animated.View>
        )}
        {/* Tageslimit sichtbar (Davin 21.12.): wie viele Runden heute noch gehen */}
        {!busy && outfitsQuota && (
          <View style={styles.quotaPill}>
            <T variant="small" style={styles.quotaText}>
              {outfitsQuota.unlimited
                ? t('limits.admin')
                : outfitsQuota.remaining > 0
                  ? t('limits.outfitsLeft', { count: outfitsQuota.remaining, limit: outfitsQuota.limit })
                  : t('limits.outfitsNone')}
            </T>
          </View>
        )}
        {game ? (
          <AlienGame
            width={Math.min(width, MAX_CONTENT_WIDTH) - spacing.lg * 2}
            focused={focused}
            ready={gameReady}
            onView={() => closeGame(true)}
            onKeep={() => setGameReady('later')}
            onClose={() => closeGame(gameReady !== 'no')}
          />
        ) : (
          offer && (
            <Animated.View entering={FadeIn.duration(300)} style={styles.gamePill}>
              <Pressable
                onPress={() => {
                  tap();
                  setGame(true);
                }}
                accessibilityRole="button"
                hitSlop={{ top: 8, bottom: 6, left: 10 }}
                style={({ pressed }) => [styles.gameChoice, pressed && { opacity: 0.6 }]}
              >
                <Ionicons name="game-controller" size={13} color={colors.ink} />
                <T style={styles.gameText}>{t('game.play')}</T>
              </Pressable>
              <View style={styles.gameLine} />
              <Pressable
                onPress={() => {
                  tap();
                  setOffer(false);
                }}
                accessibilityRole="button"
                hitSlop={{ top: 8, bottom: 6, right: 10 }}
                style={({ pressed }) => [styles.gameChoice, pressed && { opacity: 0.6 }]}
              >
                <T style={[styles.gameText, { color: colors.muted }]}>{t('game.wait')}</T>
              </Pressable>
            </Animated.View>
          )
        )}
        {busy ? (
          <LoadingCard />
        ) : (
          <Button
            title={t('home.create')}
            variant="accent"
            icon={<Ionicons name="sparkles" size={18} color={colors.onAccent} />}
            onPress={() => onCreate()}
            style={[styles.cta, shadowStrong]}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: 136 },
    scrollGame: { paddingBottom: 320 },
    inner: {
      paddingHorizontal: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.sm,
    },
    hero: {
      borderRadius: radius.lg + 6,
      overflow: 'hidden',
      marginTop: spacing.md,
      backgroundColor: CREAM.card,
      padding: spacing.xl,
      gap: spacing.md,
    },
    heroTop: { flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-end' },
    heroText: { flex: 1, gap: spacing.sm },
    heroGreeting: { fontFamily: fonts.serifItalic, fontSize: 16, color: CREAM.espressoSoft },
    heroTitle: { fontFamily: fonts.serifBold, fontSize: 34, lineHeight: 39, letterSpacing: -0.6, color: CREAM.espresso },
    heroTitleItalic: { fontFamily: fonts.serifItalic, fontSize: 34, lineHeight: 39, color: CREAM.espresso },
    heroArch: {
      width: 112,
      height: 158,
      borderTopLeftRadius: 56,
      borderTopRightRadius: 56,
      borderBottomLeftRadius: 6,
      borderBottomRightRadius: 6,
      overflow: 'hidden',
      backgroundColor: '#E6DCCC',
    },
    heroRule: { height: StyleSheet.hairlineWidth * 2, backgroundColor: CREAM.rule, marginVertical: spacing.xs },
    closetPromo: { gap: 6 },
    closetLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    closetLink: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1.8,
      textTransform: 'uppercase',
      color: CREAM.espresso,
      textDecorationLine: 'underline',
    },
    quickHead: { marginTop: spacing.xxl, marginBottom: spacing.md, gap: 2 },
    quickRow: {
      paddingHorizontal: spacing.lg,
      gap: spacing.sm,
      paddingBottom: 4,
    },
    quick: {
      width: 112,
      height: 140,
      borderRadius: radius.lg,
      padding: spacing.md,
      justifyContent: 'flex-end',
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: CREAM.rule,
    },
    // gleicher warmer Creme-Schleier über allen Bildern → wirken wie aus einem Guss
    quickTint: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(233,220,198,0.08)' },
    quickActive: { borderColor: colors.ink, borderWidth: 2 },
    quickText: { fontFamily: fonts.serif, fontSize: 15 },
    quickTextLong: { fontSize: 13 },
    wishesHead: { marginTop: spacing.xxl, marginBottom: spacing.md, gap: 2 },
    daily: {
      marginTop: spacing.xl,
      flexDirection: 'row',
      gap: spacing.lg,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      alignItems: 'center',
    },
    dailyPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      alignSelf: 'flex-start',
      backgroundColor: colors.goldSoft,
      borderRadius: radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    dailyWeather: { color: colors.inkSoft, fontWeight: '600' },
    dailySource: { fontSize: 10, lineHeight: 13, color: colors.muted, marginTop: 1 },
    locChip: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
    },
    locChipText: { fontSize: 12, fontWeight: '600', color: colors.ink },
    dailyPillText: {
      color: colors.gold,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.4,
    },
    dailyBottom: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: spacing.sm,
    },
    dailyPrice: { fontSize: 16, fontWeight: '800', color: colors.ink },
    dailyCta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.ink,
      borderRadius: radius.pill,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    dailyCtaText: { color: colors.onInk, fontSize: 12, fontWeight: '700' },
    form: { gap: spacing.xl, padding: spacing.xl, borderWidth: 0 },
    section: { gap: spacing.md },
    moreRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingTop: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
    },
    moreTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
    moreBody: { gap: spacing.xl },
    sectionHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    sectionIcon: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    budgetLabel: { color: colors.inkSoft, fontWeight: '600' },
    ctaBar: {
      position: 'absolute',
      left: spacing.lg,
      right: spacing.lg,
      bottom: spacing.md,
      alignItems: 'center',
    },
    cta: { width: '100%', maxWidth: MAX_CONTENT_WIDTH - spacing.lg * 2 },
    quotaPill: {
      marginBottom: 6,
      paddingHorizontal: spacing.md,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.background + 'E6',
    },
    quotaText: { color: colors.muted, fontSize: 12 },
    // klein und leicht durchsichtig, damit die Seite dahinter sichtbar bleibt
    gamePill: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 28,
      marginBottom: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.background + 'D9',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    gameChoice: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 11 },
    gameText: { fontSize: 12.5, lineHeight: 16, fontWeight: '600', color: colors.ink },
    gameLine: { width: StyleSheet.hairlineWidth, height: 14, backgroundColor: colors.line },
    ctaNotice: { width: '100%', maxWidth: MAX_CONTENT_WIDTH - spacing.lg * 2, marginBottom: spacing.sm },
    loading: {
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH - spacing.lg * 2,
      minHeight: 52,
      borderRadius: radius.pill,
      backgroundColor: colors.night,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.xl,
    },
    loadingText: { color: colors.white, fontSize: 15, fontWeight: '600' },
    badges: {
      flexDirection: 'row',
      gap: 6,
      flexShrink: 1,
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
    },
    weatherRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      flexWrap: 'wrap',
    },
    budgetItem: { gap: 2 },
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
    notice: {
      backgroundColor: colors.accentSoft,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    feedHeader: { marginTop: spacing.xxl, marginBottom: spacing.md, gap: 2 },
    feed: { paddingHorizontal: spacing.lg, gap: spacing.md },
  }),
);
