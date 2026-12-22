/**
 * Startseite (Davin 22.12., Design 1 „Eins“):
 *  - oben ein großes echtes Foto mit wechselnden Looks
 *  - Anlass als Wörter: ein Tipp wählt nur aus, noch ein Tipp nimmt die Wahl zurück (Davin 22.12.); erstellt wird mit dem Knopf unten
 *  - Stil (in eigenen Worten), Budget, Wetter und Stil-Beispiele als Zeilen, die beim Antippen aufgehen; der Rest unter „Mehr Wünsche“
 *  - Outfit des Tages, letzte Outfits, Schrank, Inspiration
 *  - Knopf "Outfits erstellen" bleibt unten immer sichtbar
 * Der KI-Chat hat einen eigenen Tab.
 */
import { router, useIsFocused } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlienGame } from '@/components/game/AlienGame';
import { HeroLooks } from '@/components/HeroLooks';
import { HoldButton } from '@/components/HoldButton';
import { ProgressBar } from '@/components/ProgressBar';
import { InspirationCard } from '@/components/InspirationCard';
import { ProductImage } from '@/components/ProductImage';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { MiniLook } from '@/components/MiniLook';
import { RefPhotos } from '@/components/RefPhotos';
import { AGE_STOPS, BUDGET_STOPS, budgetFineStep, SIZE_STOPS } from '@/data/options';
import { StepSlider } from '@/components/StepSlider';
import { Stepper } from '@/components/Stepper';
import { Badge, Chip, ChipRow, Field, Row, T, formatPrice, tap } from '@/components/ui';
import { CLOTHING_SIZES } from '@/data/age';
import { FABRICS, findFabrics } from '@/data/fabrics';
import { inspirationsFor, type Inspiration } from '@/data/inspiration';
import { liveDailyOutfit, localDay, weatherBucket } from '@/services/daily';
import { outfitTotal } from '@/services/products/budget';
import { stylesInText } from '@/services/niches';
import { STYLE_TEXT_MAX, type Audience, type OccasionId, type Outfit, type Slot } from '@/services/types';
import { localWeather, locationState, type LocalWeather } from '@/services/weather';
import { quotaHit, useQuota } from '@/services/quota';
import { track } from '@/services/stats';
import { isRealAi, useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';
import { cutoutKeysOf, pinCutouts } from '@/utils/cutoutPins';

const GENDERS: Audience[] = ['women', 'men'];
const MAX_OWN = 3;

const MAX_REFS = 3;

// Reihenfolge (Davin 21.12.): Party, Sport, Alltag zuerst
const OCCASIONS: OccasionId[] = ['party', 'sport', 'everyday', 'office', 'date', 'wedding', 'travel', 'interview'];
const PIECE_SLOTS: Slot[] = ['head', 'outer', 'top', 'bottom', 'shoes', 'accessory'];

function toggle<T>(list: T[], value: T, max = 99): T[] {
  if (list.includes(value)) return list.filter((v) => v !== value);
  return [...list, value].slice(-max);
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <T variant="label">{label}</T>
      {children}
    </View>
  );
}

/** Zeile, die beim Antippen aufgeht */
function Fold({
  label,
  value,
  open,
  onToggle,
  children,
}: {
  label: string;
  value: string;
  open: boolean;
  onToggle(): void;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View>
      <Row label={label} value={value} open={open} onPress={onToggle} />
      {open && (
        <Animated.View entering={FadeInDown.duration(220)} style={styles.foldBody}>
          {children}
        </Animated.View>
      )}
    </View>
  );
}

type FoldId = 'style' | 'budget' | 'weather' | 'refs' | 'fabrics' | 'age' | 'size';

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
    today: opened,
    showDaily,
    showLastLooks,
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
  // immer nur eine Zeile offen
  const [open, setOpen] = useState<FoldId | null>(null);
  const fold = (id: FoldId) => ({ open: open === id, onToggle: () => setOpen((o) => (o === id ? null : id)) });
  const ownIds = request.ownItemIds ?? [];
  const styleWords = request.styleText || request.styles.map((s) => t(`styles.${s}`)).join(', ');
  const [fabricQuery, setFabricQuery] = useState('');
  const fabricList = findFabrics(fabricQuery);
  // Inspiration auf dem iPad/Tablet bündig mit der Spalte darüber
  const { width, height } = useWindowDimensions();
  const rowPad = Math.max(spacing.page, (width - MAX_CONTENT_WIDTH) / 2 + spacing.page);

  // Spiel zum Warten (Davin 22.12.): kleiner Knopf nur, während Outfits entstehen
  const [offer, setOffer] = useState(false);
  const [game, setGame] = useState(false);
  const [gameReady, setGameReady] = useState<'no' | 'ask' | 'later'>('no');
  const focused = useIsFocused();
  const playing = useRef(false);
  useEffect(() => {
    playing.current = game && focused;
  }, [game, focused]);

  // Android: die Zurück-Taste schließt „Mehr Wünsche“
  useEffect(() => {
    if (!more || !focused) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setMore(false);
      return true;
    });
    return () => back.remove();
  }, [more, focused]);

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
      setMore(false);
      router.push('/results');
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
    if (view) {
      setMore(false);
      router.push('/results');
    }
  };
  const money = (v: number | null) => (v === null ? t('home.budgetNone') : formatPrice(v, locale).replace(/[.,]00(?!\d)/, ''));

  // ohne echten Namen (Gast) nur „Hallo“
  const firstName = user?.provider === 'demo' ? '' : (user?.name?.split(' ')[0] ?? '');
  // Begrüßung nach Tageszeit (Davin 20.12.: freundlicher, auch für Gäste)
  const [hour] = useState(() => new Date().getHours());
  const dayPart = hour >= 5 && hour < 11 ? 'morning' : hour >= 17 && hour < 23 ? 'evening' : 'day';
  const locale = i18n.language === 'en' ? 'en' : 'de';

  const weatherValue =
    [
      request.temperature === null ? null : `${request.temperature} °C`,
      request.rain ? t('home.rain') : request.temperature === null ? null : t('home.dry'),
    ]
      .filter(Boolean)
      .join(', ') || t('home.any');

  // „Mehr Wünsche“: was dort gerade eingestellt ist
  const moreSummary = [
    t(`gender.${request.gender}`),
    request.age ? t('home.years', { n: request.age }) : null,
    request.size ?? null,
    (request.slots ?? []).length ? t('home.morePieces', { count: (request.slots ?? []).length }) : null,
    ...request.fabrics.map((f) => FABRICS[f]?.name[locale]),
    ownIds.length ? t('home.moreOwn', { count: ownIds.length }) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const looks = inspirationsFor(request.gender);
  const sendLook = (item: Inspiration) => {
    router.navigate('/chat');
    sendInspiration(item);
  };

  // Während ein Regler geschoben wird, darf die Seite nicht scrollen.
  const [sliding, setSliding] = useState(false);

  // Outfit des Tages: jeden Tag ein anderer Look aus echten Teilen (Live-Suche, Schuhe nur als geprüftes Paar).
  // Ohne Live-Suche oder ohne Paar-Foto gibt es heute keins (keine alten Beispiel-Fotos mit einzelnem Schuh).
  const today = localDay();
  const [dailyBase, setDaily] = useState<Outfit | null>(null);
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

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* bleibt unter „Mehr Wünsche“ geladen, damit man danach an derselben Stelle weitermacht */}
      <View style={[styles.flex, more && styles.away]}>
        <KeyboardAwareScrollView
          contentContainerStyle={[styles.scroll, game && styles.scrollGame]}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
          scrollEnabled={!sliding}
        >
          <View style={[styles.inner, styles.top]}>
            <View style={styles.topBar}>
              <T variant="label">Outfitbuilder</T>
              {/* Tageslimit sichtbar (Davin 21.12.): wie viele Runden heute noch gehen */}
              {outfitsQuota && (
                <T
                  variant="label"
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
          </View>

          <HeroLooks
            looks={looks}
            height={Math.round(Math.min(height * 0.42, 460))}
            running={focused && !more && !busy}
            onSend={sendLook}
          />

          <View style={styles.inner}>
            <Animated.View entering={FadeInDown.duration(450)} style={styles.head}>
              <T variant="label">{firstName ? t(`home.greeting_${dayPart}`, { name: firstName }) : t(`home.hello_${dayPart}`)}</T>
              <T variant="hero" accessibilityRole="header">
                {t('home.title')}
              </T>
            </Animated.View>

            <View style={[styles.occasions, busy && { opacity: 0.4 }]}>
              {OCCASIONS.map((o, i) => (
                <Animated.View key={o} entering={FadeIn.delay(120 + i * 45).duration(350)}>
                  <Pressable
                    disabled={busy}
                    onPress={() => {
                      tap();
                      updateRequest({ occasion: request.occasion === o ? null : o });
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: request.occasion === o }}
                    style={({ pressed }) => [
                      styles.occasion,
                      request.occasion === o && styles.occasionOn,
                      pressed && { opacity: 0.5 },
                    ]}
                  >
                    <T style={[styles.occasionText, request.occasion === o && { color: colors.ink }]}>{t(`occasions.${o}`)}</T>
                  </Pressable>
                </Animated.View>
              ))}
            </View>

            <View style={styles.rows}>
              <Fold label={t('home.style')} value={styleWords || t('home.styleAsk')} {...fold('style')}>
                {/* Davin 22.12.: keine Liste mehr, man sagt der KI den Stil in eigenen Worten oder schickt Bilder */}
                <T variant="small">{t('home.styleHint')}</T>
                <Field
                  value={styleWords}
                  onChangeText={(text) => updateRequest({ styleText: text, styles: stylesInText(text) })}
                  placeholder={t('home.stylePlaceholder')}
                  accessibilityLabel={t('home.style')}
                  maxLength={STYLE_TEXT_MAX}
                  multiline
                  submitBehavior="blurAndSubmit"
                  returnKeyType="done"
                />
                <ChipRow>
                  <Chip label={t('home.stylePhotos')} onPress={() => setOpen('refs')} />
                  <Chip label={t('home.styleDone')} onPress={() => setOpen(null)} />
                </ChipRow>
              </Fold>

              <Fold
                label={t('home.budget')}
                value={request.maxBudget === null ? money(null) : t('home.budgetUpTo', { price: money(request.maxBudget) })}
                {...fold('budget')}
              >
                <StepSlider
                  onSlidingChange={setSliding}
                  stops={BUDGET_STOPS}
                  fineStep={budgetFineStep}
                  value={request.maxBudget}
                  onChange={(v) => updateRequest({ maxBudget: v, maxItemPrice: null })}
                  format={money}
                  accessibilityLabel={t('home.budgetOutfitLabel')}
                />
              </Fold>

              <Fold label={t('home.weather')} value={weatherValue} {...fold('weather')}>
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
                  <Chip label={t('home.rain')} selected={request.rain} onPress={() => updateRequest({ rain: !request.rain })} />
                  {locState !== 'denied' && locState !== 'unknown' && (
                    <Chip
                      label={t('home.weatherHere')}
                      selected={
                        !!weather && request.temperature === weather.temperature && request.rain === (weather.kind !== 'dry')
                      }
                      onPress={() => askLocation(true)}
                    />
                  )}
                </View>
              </Fold>

              {/* Davin 21.12. abends: „Looks, die dir gefallen“ ist eins der wichtigsten Felder → eigene Zeile auf der Startseite */}
              <Fold label={t('home.looks')} value={t('home.looksCount', { n: formRefs.length, max: MAX_REFS })} {...fold('refs')}>
                <RefPhotos photos={formRefs} onAdd={addFormRefs} onRemove={removeFormRef} size={84} />
                <T variant="small">{isRealAi(aiMode) ? t('refs.hintClaude') : t('refs.hintDemo')}</T>
              </Fold>

              <Row label={t('home.more')} value={moreSummary} onPress={() => setMore(true)} />
            </View>

            {daily && (
              <Animated.View entering={FadeIn.delay(150).duration(400)}>
                <Pressable
                  onPress={() => {
                    tap();
                    track('daily_opened');
                    showDaily(daily);
                    router.push('/results?today=1');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('home.dailyTitle')}: ${daily.title}`}
                  style={({ pressed }) => [styles.daily, pressed && { opacity: 0.8 }]}
                >
                  <MiniLook items={daily.items} width={112} height={150} max={4} />
                  <View style={styles.dailyText}>
                    <T variant="label">{t('home.dailyTitle')}</T>
                    <T variant="title" numberOfLines={3} style={styles.dailyName}>
                      {daily.title}
                    </T>
                    {weatherLine && (
                      <View>
                        <T variant="label">{weatherLine}</T>
                        <T style={styles.dailySource}>{t('home.weatherSource')}</T>
                      </View>
                    )}
                    <T variant="label">{formatPrice(outfitTotal(daily.items), locale)}</T>
                  </View>
                </Pressable>
                {!weatherLine && locState === 'ask' && (
                  <Pressable
                    onPress={() => askLocation()}
                    accessibilityRole="button"
                    hitSlop={8}
                    style={({ pressed }) => [styles.dailyAsk, pressed && { opacity: 0.5 }]}
                  >
                    <T variant="label" style={styles.link}>
                      {t('home.useLocation')}
                    </T>
                  </Pressable>
                )}
              </Animated.View>
            )}

            <View style={styles.links}>
              {/* zuletzt erstellte Outfits wiederfinden, auch nach einem Neustart (Davin 22.12., Phase 3) */}
              {!busy && outfits.length > 0 && (
                <Row
                  label={t('home.lastLooks')}
                  value={String(outfits.length)}
                  onPress={() => {
                    showLastLooks();
                    router.push('/results');
                  }}
                />
              )}
              <Row
                label={t('home.closetLink')}
                value={wardrobe.length ? t('home.pieceCount', { count: wardrobe.length }) : undefined}
                onPress={() => router.navigate('/wardrobe')}
              />
            </View>

            <T variant="title" style={styles.feedTitle}>
              {t('home.feedTitle')}
            </T>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.feed, { paddingHorizontal: rowPad }]}
          >
            {/* nur Ideen für die gewählte Seite (Damen/Herren) und für alle */}
            {looks.map((item) => (
              <InspirationCard key={item.id} item={item} onSend={() => sendLook(item)} />
            ))}
          </ScrollView>
        </KeyboardAwareScrollView>
      </View>

      {more && (
        <KeyboardAwareScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scroll, game && styles.scrollGame]}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
          scrollEnabled={!sliding}
        >
          <Animated.View entering={FadeInDown.duration(260)} style={styles.inner}>
            <View style={styles.topBar}>
              <Pressable
                onPress={() => {
                  tap();
                  setMore(false);
                }}
                accessibilityRole="button"
                hitSlop={12}
                style={({ pressed }) => pressed && { opacity: 0.5 }}
              >
                <T variant="label">{t('home.back')}</T>
              </Pressable>
              <Pressable
                onPress={() => {
                  tap();
                  resetRequest();
                }}
                accessibilityRole="button"
                hitSlop={12}
                style={({ pressed }) => pressed && { opacity: 0.5 }}
              >
                <T variant="label">{t('home.reset')}</T>
              </Pressable>
            </View>

            <View style={styles.moreBody}>
              <Section label={t('home.forWhom')}>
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

              <Section label={t('home.pieces')}>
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

              <View style={styles.rows}>
                {/* Davin 22.12.: alle Stoffe, mit Suche */}
                <Fold
                  label={t('home.fabrics')}
                  value={request.fabrics.map((f) => FABRICS[f]?.name[locale]).join(', ') || t('home.any')}
                  {...fold('fabrics')}
                >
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
                </Fold>
                <Fold
                  label={t('home.age')}
                  value={request.age ? (request.age === 80 ? '80+' : t('home.years', { n: request.age })) : t('home.any')}
                  {...fold('age')}
                >
                  <StepSlider
                    onSlidingChange={setSliding}
                    stops={AGE_STOPS}
                    fineStep={1}
                    value={request.age ?? null}
                    onChange={(v) => updateRequest({ age: v })}
                    format={(v) => (v === null ? t('home.any') : v === 80 ? '80+' : t('home.years', { n: v }))}
                    accessibilityLabel={t('home.ageLabel')}
                  />
                </Fold>
                <Fold label={t('home.size')} value={request.size ?? t('home.any')} {...fold('size')}>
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
                </Fold>
              </View>

              <Section label={t('home.own')}>
                {wardrobe.length ? (
                  <>
                    <T variant="small">{t('home.ownHint')}</T>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.ownScroll}
                      contentContainerStyle={styles.ownRow}
                    >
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
                            style={[styles.ownTile, selected && styles.ownTileSelected]}
                          >
                            <ProductImage product={item} artSize={40} style={StyleSheet.absoluteFill} />
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </>
                ) : (
                  <>
                    <T variant="small">{t('home.ownEmpty')}</T>
                    <Pressable onPress={() => router.navigate('/wardrobe')} accessibilityRole="link" hitSlop={8}>
                      <T style={styles.link}>{t('home.ownOpen')}</T>
                    </Pressable>
                  </>
                )}
              </Section>
            </View>
          </Animated.View>
        </KeyboardAwareScrollView>
      )}

      <View style={styles.ctaBar} pointerEvents="box-none">
        <LinearGradient
          pointerEvents="none"
          colors={[`${colors.background}00`, colors.background]}
          locations={[0, game ? 0.1 : busy ? 0.2 : 0.4]}
          style={StyleSheet.absoluteFill}
        />
        {/* Davin 17.12. (F5): Meldung direkt über dem Knopf – weiter unten sah es aus, als passiert nichts */}
        {failed && !busy && (
          <Animated.View entering={FadeInDown.duration(250)} style={styles.notice}>
            {/* antippen = ausblenden */}
            <Pressable onPress={() => setFailed(false)} accessibilityRole="button">
              <T style={{ color: colors.ink }}>{lastNotice ?? t('home.nothingFound')}</T>
            </Pressable>
          </Animated.View>
        )}
        {game ? (
          <AlienGame
            width={Math.min(width, MAX_CONTENT_WIDTH)}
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
                <T variant="small" style={{ color: colors.ink }}>
                  {t('game.play')}
                </T>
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
                <T variant="small">{t('game.wait')}</T>
              </Pressable>
            </Animated.View>
          )
        )}
        <View style={styles.cta}>
          {busy ? (
            <ProgressBar variant="big" />
          ) : (
            <HoldButton title={t('home.create')} hint={t('home.holding')} onHold={() => onCreate()} />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    away: { display: 'none' },
    scroll: { paddingBottom: 150 },
    scrollGame: { paddingBottom: 460 },
    inner: {
      paddingHorizontal: spacing.page,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
    },
    top: { paddingBottom: spacing.xs },
    // steht auf dem unteren, ausgeblendeten Teil des Fotos
    head: { gap: spacing.xs, marginTop: -74, marginBottom: spacing.lg },
    occasions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, rowGap: 6 },
    occasion: { paddingVertical: 5, borderBottomWidth: 1.5, borderBottomColor: 'transparent' },
    occasionOn: { borderBottomColor: colors.ink },
    occasionText: { fontSize: 22, lineHeight: 29, color: colors.muted },
    rows: { borderTopWidth: 1, borderTopColor: colors.line, marginTop: spacing.xl },
    foldBody: { gap: spacing.md, paddingBottom: spacing.xl, borderBottomWidth: 1, borderBottomColor: colors.line },
    weatherRow: { flexDirection: 'row', alignItems: 'center', columnGap: 22, rowGap: spacing.sm, flexWrap: 'wrap' },
    daily: { flexDirection: 'row', gap: 20, marginTop: 40 },
    dailyText: { flex: 1, justifyContent: 'flex-end', gap: spacing.xs },
    dailyName: { marginBottom: 2 },
    dailyAsk: { alignSelf: 'flex-start', marginTop: spacing.md },
    dailySource: { fontSize: 12.5, lineHeight: 17, color: colors.muted },
    link: { color: colors.ink, textDecorationLine: 'underline', textDecorationColor: colors.ink },
    links: { marginTop: 40, borderTopWidth: 1, borderTopColor: colors.line },
    feedTitle: { marginTop: 40, marginBottom: spacing.lg },
    feed: { gap: spacing.md },
    moreBody: { gap: spacing.xl, paddingTop: spacing.lg },
    // die Teile laufen bis an den Bildschirmrand
    ownScroll: { marginHorizontal: -spacing.page },
    ownRow: { gap: spacing.md, paddingHorizontal: spacing.page },
    ownTile: { width: 94, height: 94, backgroundColor: colors.surfaceMuted, borderWidth: 1.5, borderColor: 'transparent' },
    ownTileSelected: { borderColor: colors.ink },
    ctaBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      paddingTop: 44,
      paddingBottom: spacing.lg,
    },
    cta: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, paddingHorizontal: spacing.page },
    notice: {
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      paddingHorizontal: spacing.page,
      paddingTop: spacing.lg,
      paddingBottom: spacing.lg,
      backgroundColor: colors.background,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    gamePill: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.sm,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.background,
    },
    gameChoice: { paddingHorizontal: 16, paddingVertical: 7 },
    gameLine: { width: 1, height: 14, backgroundColor: colors.line },
  }),
);
