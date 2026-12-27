/**
 * Startseite (Davin 22.12. abends: Aufbau und Farben vom ersten Design, dazu alles Neue, etwas ruhiger):
 *  - Hero-Karte mit Begrüßung und einem ruhigen Kleidungsbild
 *  - Anlass: ein Tipp auf eine Kachel wählt nur aus, noch ein Tipp nimmt die Wahl zurück; erstellt wird mit dem Knopf unten
 *  - Schalter „Meinen Kleiderschrank einbeziehen“ gleich darunter (Davin 26.12.)
 *  - Formular: Stil und Budget sind Pflicht, Stil-Beispiele freiwillig, Wetter von selbst; der Rest unter „Weitere Optionen“
 *  - Knopf "Outfits erstellen" bleibt unten immer sichtbar
 * Der KI-Chat hat einen eigenen Tab.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlienGame } from '@/components/game/AlienGame';
import { ClosetCard } from '@/components/ClosetCard';
import { ColorSwatches, type ColorMode } from '@/components/ColorSwatches';
import { ExcludePicker } from '@/components/ExcludePicker';
import { HoldButton } from '@/components/HoldButton';
import { ProgressBar } from '@/components/ProgressBar';
import { Logo } from '@/components/Logo';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { MiniLook } from '@/components/MiniLook';
import { RefPhotos } from '@/components/RefPhotos';
import { AGE_STOPS, BUDGET_STOPS, budgetFineStep, SHOE_STOPS, SIZE_STOPS } from '@/data/options';
import { StepSlider } from '@/components/StepSlider';
import { StylePicker } from '@/components/StylePicker';
import { WeatherPicker, weatherMode } from '@/components/WeatherPicker';
import { Badge, Button, Card, Chip, ChipRow, Field, T, formatPrice, tap } from '@/components/ui';
import { CLOTHING_SIZES } from '@/data/age';
import { COLORS } from '@/data/catalog';
import { FABRICS, findFabrics } from '@/data/fabrics';
import { homeStyles, isPicked, styleLabel, togglePick } from '@/data/moreStyles';
import { MOOD_PHOTOS, OCCASION_PHOTOS } from '@/data/photos';
import { pieceGroups } from '@/data/pieceGroups';
import { liveDailyOutfit, localDay, weatherBucket } from '@/services/daily';
import { outfitTotal } from '@/services/products/budget';
import { withStyleWords } from '@/services/niches';
import { EXTRA_MAX, missingFields, STYLE_TEXT_MAX, type Audience, type OccasionId, type Outfit } from '@/services/types';
import { localWeather, locationState, seasonTemperature, type LocalWeather } from '@/services/weather';
import { quotaHit, useQuota } from '@/services/quota';
import { track } from '@/services/stats';
import { isRealAi, useApp } from '@/state/AppState';
import { fonts, makeStyles, MAX_CONTENT_WIDTH, radius, shadowStrong, spacing, useColors } from '@/theme';
import { cutoutKeysOf, pinCutouts } from '@/utils/cutoutPins';

const GENDERS: Audience[] = ['women', 'men'];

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
}[] = [
  // Cremetöne (Davin 17.12.) – jetzt Grundfarbe, solange das Bild lädt (Bilder: OCCASION_PHOTOS)
  // Reihenfolge (Davin 21.12.): Party, Sport, Everyday zuerst – die Bilder mit den meisten Emotionen
  { occasion: 'party', bg: '#E9E2EC' },
  { occasion: 'sport', bg: '#F4E4D0' },
  { occasion: 'everyday', bg: '#F5EBD3' },
  { occasion: 'office', bg: '#E5E8DA' },
  { occasion: 'date', bg: '#F3E2DB' },
  { occasion: 'wedding', bg: '#F6F1E6' },
  { occasion: 'travel', bg: '#E0E8EA' },
  { occasion: 'interview', bg: '#E6E3DA' },
];

const toggle = <T,>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

interface SectionProps {
  label: string;
  /** Pflichtangabe: dezenter Stern */
  required?: boolean;
  /** Pflichtangabe, die beim Erstellen noch gefehlt hat */
  missing?: boolean;
  children: React.ReactNode;
}

function Section({ label, required, missing, children }: SectionProps) {
  const colors = useColors();
  return (
    <View style={{ gap: spacing.md }}>
      <T variant="label" style={missing && { color: colors.danger }}>
        {label}
        {required && ' *'}
      </T>
      {children}
    </View>
  );
}

function HeroLink({ label, onPress }: { label: string; onPress(): void }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      accessibilityRole="link"
      hitSlop={6}
      style={({ pressed }) => [styles.heroLink, pressed && { opacity: 0.6 }]}
    >
      <T style={styles.heroLinkText}>{label}</T>
      <Ionicons name="chevron-forward" size={16} color={CREAM.espressoSoft} />
    </Pressable>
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
    today: opened,
    showDaily,
    updateDaily,
    showLastLooks,
    busy,
    aiMode,
    productMode,
    lastNotice,
    formRefs,
    addFormRefs,
    removeFormRef,
    saved,
    taste,
    outfits,
    preferences,
  } = useApp();
  const [failed, setFailed] = useState(false);
  const outfitsQuota = useQuota().quota?.outfits;
  const [more, setMore] = useState(false);
  const [picking, setPicking] = useState(false);
  const [colorMode, setColorMode] = useState<ColorMode>('like');
  const needs = missingFields(request, formRefs.length > 0);
  const [asked, setAsked] = useState(false);
  const shown = asked ? needs : [];
  const page = useRef<KeyboardAwareScrollViewRef>(null);
  const tops = useRef({ page: 0, form: 0, style: 0, budget: 0 });
  const canStart = () => {
    setAsked(needs.length > 0);
    if (!needs.length) return true;
    const { page: top, form, [needs[0]]: field } = tops.current;
    page.current?.scrollTo({ y: Math.max(0, top + form + field - 60), animated: true });
    return false;
  };
  const [fabricQuery, setFabricQuery] = useState('');
  const [allFabrics, setAllFabrics] = useState(false);
  const foundFabrics = findFabrics(fabricQuery);
  // erst die häufigsten und die gewählten, der Rest auf Tippen oder über die Suche
  const fewFabrics = !allFabrics && !fabricQuery.trim();
  const fabricList = fewFabrics ? foundFabrics.filter((f, i) => i < 10 || request.fabrics.includes(f)) : foundFabrics;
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
  // Die Ergebnisse gehen gerade auf: bis die Seite wirklich da ist, bleibt der Balken stehen. Sonst steht für einen
  // Moment wieder „Outfits erstellen“ da und es sieht aus, als hätte es nicht geklappt (Davin 24.12.)
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (focused) return;
    // erst nach dem Seitenwechsel, sonst springt der Knopf noch während der Animation zurück
    const timer = setTimeout(() => setOpening(false), 800);
    return () => {
      clearTimeout(timer);
      setOpening(false);
    };
  }, [focused]);
  const openResults = () => {
    setOpening(true);
    router.push('/results');
  };

  const onCreate = async () => {
    setFailed(false);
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
      openResults();
    };
    setOffer(true);
    setGameReady('no');
    const ok = await createOutfits(undefined, show);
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
    if (view) openResults();
  };
  const money = (v: number | null) => (v === null ? t('home.budgetNone') : formatPrice(v, locale).replace(/[.,]00(?!\d)/, ''));

  // ohne echten Namen (Gast) nur „Hallo“
  const firstName = user?.provider === 'demo' ? '' : (user?.name?.split(' ')[0] ?? '');
  // Begrüßung nach Tageszeit (Davin 20.12.: freundlicher, auch für Gäste)
  // Die App bleibt oft tagelang offen: beim Zurückkommen gelten neue Tageszeit, neuer Tag und neues Wetter
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setNow(new Date()));
    return () => sub.remove();
  }, []);
  const hour = now.getHours();
  const dayPart = hour >= 5 && hour < 11 ? 'morning' : hour >= 17 && hour < 23 ? 'evening' : 'day';
  const locale = i18n.language === 'en' ? 'en' : 'de';

  // Kurze Zeile unter „Weitere Optionen“: was dort gerade eingestellt ist
  const excluded = pieceGroups(request.gender).filter((g) => g.types.every((type) => request.exclude?.includes(type)));
  const moreSummary = [
    excluded.length ? t('home.moreNoGo', { colors: excluded.map((g) => t(g.label)).join(', ') }) : null,
    request.age ? t('home.years', { n: request.age }) : null,
    request.size ?? null,
    request.shoeSize ? t('home.shoes', { n: request.shoeSize }) : null,
    ...request.fabrics.map((f) => FABRICS[f]?.name[locale]),
    preferences.avoidColors.length
      ? t('home.moreNoGo', { colors: preferences.avoidColors.map((c) => COLORS[c]?.name[locale] ?? c).join(', ') })
      : null,
    request.extra?.trim() || null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Während ein Regler geschoben wird, darf die Seite nicht scrollen.
  const [sliding, setSliding] = useState(false);
  // Outfit des Tages erst nach dem Loslassen an eine neue Größe anpassen, nicht bei jeder Größe dazwischen
  const sizes = `${request.size}|${request.shoeSize}`;
  const [dailySizes, setDailySizes] = useState(sizes);
  if (!sliding && dailySizes !== sizes) setDailySizes(sizes);
  // No-Go-Farben und Größen je Marke aus den Einstellungen gelten, sobald man wieder auf der Startseite ist. Werden hier
  // im Formular Farben angetippt, erst kurz nach der letzten: sonst sucht jede einzelne ein neues Outfit des Tages.
  const rules = JSON.stringify([preferences.avoidColors, preferences.brandSizes]);
  const [dailyRules, setDailyRules] = useState(rules);
  if (focused && !more && dailyRules !== rules) setDailyRules(rules);
  useEffect(() => {
    if (!focused) return;
    const timer = setTimeout(() => setDailyRules(rules), 4000);
    return () => clearTimeout(timer);
  }, [rules, focused]);

  // Outfit des Tages: jeden Tag ein anderer Look aus echten Teilen (Live-Suche, Schuhe nur als geprüftes Paar).
  // Ohne Live-Suche oder ohne Paar-Foto gibt es heute keins (keine alten Beispiel-Fotos mit einzelnem Schuh).
  const today = localDay(now);
  const [dailyFound, setDaily] = useState<Outfit | null>(null);
  // Damen/Herren umgestellt: das Outfit der anderen Seite nicht weiter zeigen, bis das neue da ist
  const dailyBase = dailyFound?.request.gender === request.gender ? dailyFound : null;
  // Teile im Outfit des Tages getauscht (Davin 21.12.) → die Karte zeigt gleich die neue Fassung
  const daily = dailyBase && opened?.id === dailyBase.id ? opened : dailyBase;
  // freigestellte Bilder des Outfits des Tages auf dem Handy behalten (nach Neustart sofort da, gleiches Bild)
  useEffect(() => {
    if (daily) pinCutouts('daily', cutoutKeysOf(daily.items));
  }, [daily]);

  // Davin 20.12.: echtes Wetter am Ort (nur mit Erlaubnis; sonst wie bisher der Wert aus dem Formular)
  const [weather, setWeather] = useState<LocalWeather | null>(null);
  const [locState, setLocState] = useState<'granted' | 'ask' | 'denied' | 'unknown'>('unknown');
  const [weatherReady, setWeatherReady] = useState(false);
  /** Ort erlaubt, aber es gibt gerade kein Wetter (kein Netz, keine Wetterstation in der Nähe) */
  const [noWeather, setNoWeather] = useState(false);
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
        // gerade nicht abrufbar: das Wetter von heute bleibt stehen, das von gestern nicht
        if (alive) setWeather((old) => w ?? (old && localDay(new Date(old.at)) === localDay(now) ? old : null));
      }
      if (alive) setWeatherReady(true);
    })();
    return () => {
      alive = false;
      clearTimeout(fallback);
    };
  }, [now]);
  const askLocation = async () => {
    tap();
    const w = await localWeather(true);
    const state = await locationState();
    setLocState(state);
    setNoWeather(!w && state === 'granted');
    if (w) setWeather(w);
  };
  const season = seasonTemperature(now);
  // für die Kleidung zählt die gefühlte Temperatur, wie in withWeather
  const dailyTemperature = weather ? weather.feels : (request.temperature ?? season);
  const dailyRain = weather ? weather.kind !== 'dry' : request.rain;
  const dailyWeatherKey = weatherBucket(dailyTemperature, dailyRain);

  useEffect(() => {
    if (productMode !== 'channel3' || !weatherReady) return;
    let alive = true;
    liveDailyOutfit(
      {
        // Davin 20.12.: passend zum Stil des Nutzers und zum Wetter
        ...withStyleWords(request, (s) => t(`styles.${s}`)),
        // No-Go-Farben und Größen je Marke aus den Einstellungen (fehlten hier bis 24.12.)
        preferences,
        occasion: null,
        temperature: dailyTemperature,
        rain: dailyRain,
        maxBudget: null,
        maxItemPrice: null,
        fabrics: [],
        ownItemIds: [],
        exclude: [],
        extra: null,
        trip: null,
      },
      locale,
      today,
      saved,
      // gelernter Geschmack inkl. Nischen (Davin 21.12.) – gewählte Stile gehen vor
      taste,
    ).then((o) => {
      if (!alive) return;
      setDaily(o);
      // war es schon offen, gilt auch dort die neue Fassung
      if (o) updateDaily(opened, o);
    });
    return () => {
      alive = false;
    };
    // nur Geschlecht, Alter, Größen, No-Go-Farben, Tag und Wetter-Stufe zählen – sonst ändert sich der Look bei jedem Tippen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, request.gender, request.age, dailySizes, dailyRules, locale, productMode, weatherReady, dailyWeatherKey]);

  // „gefühlt 3 °C“ nur, wenn der Wind spürbar etwas ausmacht
  const felt = ({ temperature, feels = temperature }: { temperature: number; feels?: number }) =>
    temperature - feels >= 2 ? t('weather.feels', { temp: feels }) : null;
  const weatherLine = weather
    ? [
        t('home.dailyToday', { temp: weather.temperature }),
        felt(weather),
        weather.kind !== 'dry' ? t(`home.weather_${weather.kind}`) : null,
        weather.place ?? null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  const autoText = weatherLine ?? t('weather.autoNone', { temp: season });
  // Womit die KI rechnet: selbst eingestellt, Reise oder das Wetter hier und heute
  const weatherBy = weatherMode(request);
  const canAsk = weatherBy === 'auto' && !weather && locState === 'ask';
  const degrees = (temperature: number, rain: boolean) => `${temperature} °C${rain ? `, ${t('home.rain')}` : ''}`;
  const weatherText = canAsk
    ? t('home.useLocation')
    : weatherBy === 'manual'
      ? t('weather.manualLine', { weather: degrees(request.temperature!, request.rain) })
      : request.trip
        ? [
            request.trip.place,
            t(request.trip.month ? `weather.month_${request.trip.month}` : 'weather.soon'),
            degrees(request.trip.temperature, request.trip.rain),
            felt(request.trip),
          ]
            .filter(Boolean)
            .join(' · ')
        : autoText;
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAwareScrollView
        ref={page}
        contentContainerStyle={[styles.scroll, game && styles.scrollGame]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        scrollEnabled={!sliding}
      >
        <View style={styles.inner}>
          <View style={styles.topBar}>
            <Logo size={24} />
            {/* Tageslimit sichtbar (Davin 21.12.): wie viele Runden heute noch gehen */}
            {outfitsQuota && (
              <T
                variant="small"
                accessibilityLabel={
                  outfitsQuota.unlimited
                    ? undefined
                    : t('limits.outfitsLeft', { count: outfitsQuota.remaining, limit: outfitsQuota.limit })
                }
              >
                {outfitsQuota.unlimited
                  ? t('limits.admin')
                  : outfitsQuota.remaining > 0
                    ? t('home.leftToday', { n: outfitsQuota.remaining })
                    : t('home.leftNone')}
              </T>
            )}
          </View>
          {/* Davin 17.12. (F6): Test-Hinweise nur beim Entwickeln, nicht für Nutzer */}
          {__DEV__ && (
            <Badge
              label={`${aiMode === 'unknown' ? '' : `${t(`home.aiMode_${aiMode}`)} · `}${t(`home.products_${productMode}`)}`}
            />
          )}

          {/* Hero wie ein Modemagazin: Creme, Serifen, edles Label (Davin 17.12.: hochwertiger, nicht billig) */}
          <Animated.View entering={FadeInDown.duration(450)} style={[styles.hero, shadowStrong]}>
            <View style={styles.heroTop}>
              <View style={styles.heroText}>
                <T style={styles.heroGreeting}>
                  {firstName ? t(`home.greeting_${dayPart}`, { name: firstName }) : t(`home.hello_${dayPart}`)}
                </T>
                <T style={[styles.heroTitle, width < 340 && styles.heroTitleSmall]}>
                  {t('home.titleStart')}{' '}
                  <T style={[styles.heroTitleItalic, width < 340 && styles.heroTitleSmall]}>{t('home.titleItalic')}</T> {t('home.titleEnd')}
                </T>
              </View>
              <View style={styles.heroArch}>
                <Image source={{ uri: MOOD_PHOTOS.homeHero }} style={StyleSheet.absoluteFill} contentFit="cover" transition={300} />
              </View>
            </View>

            <View style={styles.heroLinks}>
              {/* zuletzt erstellte Outfits wiederfinden, auch nach einem Neustart (Davin 22.12., Phase 3) */}
              {!busy && outfits.length > 0 && (
                <HeroLink
                  label={t('home.lastLooks')}
                  onPress={() => {
                    showLastLooks();
                    router.push('/results');
                  }}
                />
              )}
              <HeroLink label={t('home.closetLink')} onPress={() => router.navigate('/wardrobe')} />
            </View>
          </Animated.View>

          {/* Davin 22.12.: für wen das Outfit ist, steht ganz oben (vorher unter „Mehr Wünsche“) */}
          <View style={styles.gender}>
            {GENDERS.map((g) => (
              <Pressable
                key={g}
                onPress={() => {
                  tap();
                  updateRequest({ gender: g });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.forWhom')} ${t(`gender.${g}`)}`}
                accessibilityState={{ selected: request.gender === g }}
                style={[styles.genderItem, request.gender === g && styles.genderItemActive]}
              >
                <T style={[styles.genderText, request.gender === g && styles.genderTextActive]}>{t(`gender.${g}`)}</T>
              </Pressable>
            ))}
          </View>

          <ClosetCard />

          <View style={styles.quickHead}>
            <T variant="title" style={styles.headTitle}>
              {t('home.occasion')}
            </T>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.quickRow, { paddingHorizontal: rowPad }]}
        >
          {QUICK.map((q, i) => {
            const on = request.occasion === q.occasion;
            return (
              <Animated.View key={q.occasion} entering={FadeInDown.delay(80 + i * 50).duration(350)}>
                <Pressable
                  disabled={busy}
                  onPress={() => {
                    tap();
                    updateRequest({ occasion: on ? null : q.occasion });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t(`occasions.${q.occasion}`)}
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => [
                    styles.quick,
                    { backgroundColor: q.bg },
                    on && styles.quickActive,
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
                  {on && (
                    <View style={styles.quickCheck}>
                      <Ionicons name="checkmark" size={15} color={CREAM.espresso} />
                    </View>
                  )}
                  <T
                    style={[styles.quickText, t(`occasions.${q.occasion}`).length > 8 && styles.quickTextLong]}
                    numberOfLines={1}
                  >
                    {t(`occasions.${q.occasion}`)}
                  </T>
                </Pressable>
              </Animated.View>
            );
          })}
        </ScrollView>

        <View style={styles.inner} onLayout={(e) => (tops.current.page = e.nativeEvent.layout.y)}>
          {daily && (
            <Animated.View entering={FadeInDown.delay(150).duration(400)} style={[styles.daily, shadowStrong]}>
              <Pressable
                onPress={() => {
                  tap();
                  track('daily_opened');
                  showDaily(daily);
                  router.push('/results?today=1');
                }}
                accessibilityRole="button"
                accessibilityLabel={`${t('home.dailyTitle')}: ${daily.title}`}
                style={({ pressed }) => [styles.dailyRow, pressed && { opacity: 0.8 }]}
              >
                <MiniLook items={daily.items} width={112} height={150} max={4} />
                <View style={styles.dailyText}>
                  <T variant="label">{t('home.dailyTitle')}</T>
                  <T variant="title" style={styles.dailyName} numberOfLines={3}>
                    {daily.title}
                  </T>
                  {weatherLine && (
                    <View>
                      <T variant="small">{weatherLine}</T>
                      <T style={styles.dailySource}>{t('home.weatherSource')}</T>
                    </View>
                  )}
                  <T style={styles.dailyPrice}>{formatPrice(outfitTotal(daily.items), locale)}</T>
                </View>
              </Pressable>
              {!weatherLine && locState === 'ask' && (
                <Pressable
                  onPress={() => askLocation()}
                  accessibilityRole="button"
                  hitSlop={6}
                  style={({ pressed }) => [styles.locAsk, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons name="location-outline" size={14} color={colors.accent} />
                  <T style={styles.link}>{t('home.useLocation')}</T>
                </Pressable>
              )}
              {!weatherLine && noWeather && (
                <T variant="small" style={styles.locAsk}>
                  {t('home.weatherNone')}
                </T>
              )}
            </Animated.View>
          )}

          <View style={styles.quickHead}>
            <T variant="title" style={styles.headTitle}>
              {t('home.wishes')}
            </T>
          </View>

          <View onLayout={(e) => (tops.current.form = e.nativeEvent.layout.y)}>
          <Card style={[styles.form, shadowStrong]}>
            {/* Davin 26.12.: nur Stil und Budget müssen sein, alles andere entscheidet sonst die KI */}
            <View onLayout={(e) => (tops.current.style = e.nativeEvent.layout.y)}>
              <Section label={t('home.style')} required missing={shown.includes('style')}>
                <ChipRow>
                  {homeStyles(request).map((style) => (
                    <Chip
                      key={style.name}
                      label={styleLabel(style, locale)}
                      selected={isPicked(request, style)}
                      onPress={() => updateRequest(togglePick(request, style))}
                    />
                  ))}
                  <Chip
                    label={t('home.moreStyles')}
                    onPress={() => setPicking(true)}
                    leading={<Ionicons name="search" size={15} color={colors.inkSoft} />}
                  />
                </ChipRow>
                <Field
                  value={request.styleText ?? ''}
                  onChangeText={(text) => updateRequest({ styleText: text })}
                  placeholder={t('home.stylePlaceholder')}
                  accessibilityLabel={t('home.styleOwn')}
                  maxLength={STYLE_TEXT_MAX - 60} // Platz für die angetippten Richtungen
                  multiline
                  submitBehavior="blurAndSubmit"
                  returnKeyType="done"
                />
              </Section>
            </View>

            {/* Davin 21.12. abends: eins der wichtigsten Felder → direkt sichtbar, nicht eingeklappt */}
            <Section label={t('home.looks')}>
              <RefPhotos photos={formRefs} onAdd={addFormRefs} onRemove={removeFormRef} size={84} />
              <T variant="small">{isRealAi(aiMode) ? t('refs.hintClaude') : t('refs.hintDemo')}</T>
            </Section>

            <View onLayout={(e) => (tops.current.budget = e.nativeEvent.layout.y)}>
              <Section label={t('home.budget')} required missing={shown.includes('budget')}>
                <StepSlider
                  onSlidingChange={setSliding}
                  stops={BUDGET_STOPS}
                  fineStep={budgetFineStep}
                  value={request.maxBudget}
                  unset={needs.includes('budget') ? { label: t('home.budgetChoose'), start: 150 } : undefined}
                  onChange={(v) => updateRequest({ maxBudget: v, noLimit: v === null, maxItemPrice: null })}
                  format={money}
                  accessibilityLabel={t('home.budgetOutfitLabel')}
                />
              </Section>
            </View>

            {/* Wetter kommt von selbst; ändern lässt es sich unter „Weitere Optionen“ */}
            <Pressable
              onPress={() => {
                if (canAsk) void askLocation();
                else {
                  tap();
                  setMore(true);
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t('home.weather')}: ${weatherText}`}
              hitSlop={6}
              style={({ pressed }) => [styles.weatherRow, pressed && { opacity: 0.7 }]}
            >
              <Ionicons
                name={weatherBy === 'trip' ? 'airplane-outline' : canAsk ? 'location-outline' : 'partly-sunny-outline'}
                size={18}
                color={canAsk ? colors.accent : colors.inkSoft}
              />
              <T variant="small" style={[{ flex: 1 }, canAsk && styles.link]}>
                {weatherText}
              </T>
            </Pressable>

            {/* Davin 20.12.: Formular ruhiger – alles Freiwillige steht eingeklappt darunter */}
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
                  {moreSummary || t('home.moreHint')}
                </T>
              </View>
              <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={20} color={colors.inkSoft} />
            </Pressable>

            {more && (
              <Animated.View entering={FadeInDown.duration(220)} style={styles.moreBody}>
                <Section label={t('home.exclude')}>
                  <ExcludePicker
                    gender={request.gender}
                    exclude={request.exclude ?? []}
                    never={preferences.avoidTypes ?? []}
                    onChange={(exclude) => updateRequest({ exclude })}
                  />
                </Section>

                <Section label={t('home.weather')}>
                  <WeatherPicker value={request} onChange={updateRequest} autoText={autoText} />
                </Section>

                <Section label={t('home.aboutYou')}>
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
                  <View style={styles.budgetItem}>
                    <T variant="small" style={styles.budgetLabel}>
                      {t('home.shoeSize')}
                    </T>
                    <StepSlider
                      onSlidingChange={setSliding}
                      stops={SHOE_STOPS}
                      value={request.shoeSize ?? null}
                      onChange={(v) => updateRequest({ shoeSize: v })}
                      format={(v) => (v === null ? t('home.any') : String(v))}
                      accessibilityLabel={t('home.shoeSizeLabel')}
                    />
                  </View>
                </Section>

                {/* Davin 22.12.: alle Stoffe, mit Suche */}
                <Section label={t('home.fabrics')}>
                  <Field
                    value={fabricQuery}
                    onChangeText={setFabricQuery}
                    placeholder={t('home.fabricSearch')}
                    accessibilityLabel={t('home.fabricSearch')}
                    autoCorrect={false}
                    returnKeyType="search"
                    clearButtonMode="while-editing"
                  />
                  {fabricList.length ? (
                    <ChipRow>
                      {fabricList.map((f) => (
                        <Chip
                          key={f}
                          label={FABRICS[f].name[locale]}
                          selected={request.fabrics.includes(f)}
                          onPress={() => updateRequest({ fabrics: toggle(request.fabrics, f) })}
                        />
                      ))}
                    </ChipRow>
                  ) : (
                    <T variant="small">{t('home.fabricNone')}</T>
                  )}
                  {fewFabrics && (
                    <Pressable
                      onPress={() => setAllFabrics(true)}
                      hitSlop={8}
                      accessibilityRole="button"
                      style={styles.fabricAll}
                    >
                      <T style={styles.link}>{t('home.fabricAll')}</T>
                    </Pressable>
                  )}
                </Section>

                {/* Davin 25./26.12.: gleiche Auswahl wie in den Einstellungen; Wunsch und Verbot klar getrennt */}
                <Section label={t('settings.colors')}>
                  <ChipRow>
                    {(['like', 'avoid'] as ColorMode[]).map((mode) => (
                      <Chip
                        key={mode}
                        label={t(`settings.${mode}Colors`)}
                        selected={colorMode === mode}
                        onPress={() => setColorMode(mode)}
                        leading={
                          <Ionicons
                            name={mode === 'like' ? 'heart' : 'close'}
                            size={15}
                            color={colorMode === mode ? colors.onInk : mode === 'like' ? colors.success : colors.danger}
                          />
                        }
                      />
                    ))}
                  </ChipRow>
                  <T variant="small">{t(`settings.${colorMode}Hint`)}</T>
                  <ColorSwatches mode={colorMode} />
                </Section>

                <Section label={t('home.extra')}>
                  <Field
                    value={request.extra ?? ''}
                    onChangeText={(text) => updateRequest({ extra: text })}
                    placeholder={t('home.extraPlaceholder')}
                    accessibilityLabel={t('home.extra')}
                    maxLength={EXTRA_MAX}
                    multiline
                    submitBehavior="blurAndSubmit"
                    returnKeyType="done"
                  />
                </Section>
              </Animated.View>
            )}

            <T variant="small">{t('home.required')}</T>
            <Button
              title={t('home.reset')}
              variant="ghost"
              small
              onPress={() => {
                resetRequest();
                setAsked(false);
              }}
            />
          </Card>
          </View>
        </View>
      </KeyboardAwareScrollView>
      <StylePicker
        visible={picking}
        picks={request}
        onChange={updateRequest}
        onOwnWords={(text) =>
          updateRequest({ styleText: [request.styleText?.trim(), text].filter(Boolean).join(', ').slice(0, STYLE_TEXT_MAX - 60) })
        }
        onClose={() => setPicking(false)}
      />

      <View style={styles.ctaBar} pointerEvents="box-none">
        <LinearGradient
          pointerEvents="none"
          colors={[`${colors.background}00`, colors.background]}
          locations={[0, 0.45]}
          style={StyleSheet.absoluteFill}
        />
        {/* Davin 17.12. (F5): Meldung direkt über dem Knopf – weiter unten sah es aus, als passiert nichts */}
        {failed && !busy && (
          <Animated.View entering={FadeInDown.duration(250)} style={[styles.notice, shadowStrong]}>
            {/* antippen = ausblenden */}
            <Pressable onPress={() => setFailed(false)} accessibilityRole="button">
              <T variant="small" style={{ color: colors.ink }}>
                {lastNotice ?? t('home.nothingFound')}
              </T>
            </Pressable>
          </Animated.View>
        )}
        {shown.length > 0 && !busy && (
          <Animated.View entering={FadeInDown.duration(250)} style={[styles.notice, shadowStrong]}>
            <T variant="small" style={{ color: colors.ink }} accessibilityLiveRegion="polite">
              {t(`home.missing_${shown.length > 1 ? 'both' : shown[0]}`)}
            </T>
          </Animated.View>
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
        <View style={styles.cta}>
          {busy || opening ? (
            <ProgressBar variant="pill" />
          ) : (
            <HoldButton title={t('home.create')} hint={t('home.holding')} canStart={canStart} onHold={() => onCreate()} />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingBottom: 130 },
    scrollGame: { paddingBottom: 420 },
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
      marginTop: spacing.sm,
      backgroundColor: CREAM.card,
      padding: 20,
      gap: spacing.lg,
    },
    heroTop: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
    heroText: { flex: 1, gap: spacing.sm },
    heroGreeting: { fontFamily: fonts.serifItalic, fontSize: 16, color: CREAM.espressoSoft },
    heroTitle: { fontFamily: fonts.serifBold, fontSize: 32, lineHeight: 38, letterSpacing: -0.6, color: CREAM.espresso },
    heroTitleItalic: { fontFamily: fonts.serifItalic, fontSize: 32, lineHeight: 38, color: CREAM.espresso },
    // sehr schmale Handys: sonst bricht „wearing“ mitten im Wort um
    heroTitleSmall: { fontSize: 27, lineHeight: 33 },
    heroArch: {
      width: 136,
      height: 184,
      borderTopLeftRadius: 68,
      borderTopRightRadius: 68,
      borderBottomLeftRadius: 8,
      borderBottomRightRadius: 8,
      overflow: 'hidden',
    },
    heroLinks: { borderTopWidth: 1, borderTopColor: CREAM.rule, paddingTop: spacing.lg, gap: spacing.md },
    heroLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    heroLinkText: { fontSize: 15, fontWeight: '600', color: CREAM.espresso },
    // Form wie der Schalter „Ausgelegt / Am Model“, die Auswahl im Beige des Knopfes
    gender: {
      flexDirection: 'row',
      marginTop: spacing.xl,
      padding: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    genderItem: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radius.pill },
    genderItemActive: { backgroundColor: colors.accentFill },
    genderText: { fontSize: 15, fontWeight: '600', color: colors.inkSoft },
    genderTextActive: { color: colors.onAccent },
    quickHead: { marginTop: spacing.xxl, marginBottom: spacing.md },
    headTitle: { fontSize: 21 },
    quickRow: { gap: spacing.sm, paddingBottom: 4 },
    quick: {
      width: 112,
      height: 140,
      borderRadius: radius.lg,
      padding: spacing.md,
      justifyContent: 'flex-end',
      overflow: 'hidden',
    },
    // gleicher warmer Creme-Schleier über allen Bildern → wirken wie aus einem Guss
    quickTint: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(233,220,198,0.08)' },
    quickActive: { borderColor: colors.ink, borderWidth: 2, padding: spacing.md - 2 },
    quickCheck: {
      position: 'absolute',
      top: 8,
      right: 8,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: CREAM.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickText: { fontFamily: fonts.serif, fontSize: 15, color: CREAM.espresso },
    quickTextLong: { fontSize: 13 },
    daily: { marginTop: spacing.xl, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md },
    dailyRow: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
    dailyText: { flex: 1, gap: 6 },
    dailyName: { fontSize: 20, lineHeight: 25 },
    dailySource: { fontSize: 11, lineHeight: 14, color: colors.muted },
    dailyPrice: { fontWeight: '600', color: colors.ink },
    locAsk: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: spacing.md, marginLeft: 2 },
    form: { gap: spacing.xxl - 4, padding: spacing.xl - 4 },
    moreRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingTop: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
    },
    moreTitle: { fontSize: 16, fontWeight: '600', color: colors.ink },
    moreBody: { gap: spacing.xl },
    budgetLabel: { color: colors.inkSoft },
    budgetItem: { gap: 2 },
    weatherRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    fabricAll: { alignSelf: 'flex-start' },
    link: { color: colors.accent, fontWeight: '600', fontSize: 14 },
    ctaBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      paddingTop: 36,
      paddingBottom: spacing.md,
      paddingHorizontal: spacing.lg,
    },
    cta: { width: '100%', maxWidth: MAX_CONTENT_WIDTH - spacing.lg * 2 },
    notice: {
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH - spacing.lg * 2,
      marginBottom: spacing.sm,
      backgroundColor: colors.accentSoft,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    gamePill: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 32,
      marginBottom: spacing.sm,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    gameChoice: { height: 32, paddingHorizontal: 14, justifyContent: 'center' },
    gameText: { fontSize: 13, lineHeight: 17, fontWeight: '600', color: colors.ink },
    gameLine: { width: StyleSheet.hairlineWidth, height: 14, backgroundColor: colors.line },
  }),
);
