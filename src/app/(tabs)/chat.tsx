/**
 * KI-Chat (eigener Tab): schreiben, bis zu 5 Referenzfotos schicken,
 * Outfits verfeinern, Outfits um eigene Teile bauen.
 * Aufbau (Davin 22.12.): der Text steht frei vor dem schwebenden Maßband, die Frage klein und grau,
 * die Antwort groß; neue Antworten erscheinen Wort für Wort. Unten eine einzige Eingabezeile.
 *
 * Tastatur: Die Eingabe bleibt immer über der Tastatur sichtbar
 * (KeyboardAvoidingView aus react-native-keyboard-controller misst die
 * echte Position auf dem Bildschirm – das klappt auch über der Tab-Leiste).
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import Animated, {
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatBackdrop } from '@/components/ChatBackdrop';
import { MiniLook } from '@/components/MiniLook';
import { StepSlider } from '@/components/StepSlider';
import { useCropped, useSubstitute } from '@/components/useSubstitute';
import { Chip, Row, T } from '@/components/mono';
import { formatPrice, tap } from '@/components/ui';
import { BUDGET_STOPS, budgetFineStep } from '@/data/options';
import { euroText, outfitTotal } from '@/services/products/budget';
import { MAX_CHAT_PHOTOS, type ChatMessage, type ReferenceImage } from '@/services/types';
import { isRealAi, useApp } from '@/state/AppState';
import { fonts, makeStyles, MAX_CONTENT_WIDTH, MonoTheme, spacing, useColors } from '@/theme';
import { shrinkImage } from '@/utils/images';
import { askPhotoConsent } from '@/utils/photoConsent';

const LOOK_W = 136;
const LOOK_H = 176;

function OutfitPreview({ message }: { message: ChatMessage }) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const { findOutfit, showLastLooks } = useApp();
  const substitute = useSubstitute();
  const replaceCropped = useCropped();
  const outfits = (message.outfitIds ?? []).map(findOutfit).filter((o) => !!o);
  if (!outfits.length) return null;
  return (
    <Animated.View entering={FadeInUp.delay(250).duration(500)} style={styles.preview}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.previewScroll}
        contentContainerStyle={styles.previewRow}
      >
        {outfits.map((o) => (
          <Pressable
            key={o.id}
            onPress={() => {
              tap();
              router.push(`/outfit/${o.id}`);
            }}
            accessibilityRole="button"
            accessibilityLabel={o.title}
            style={({ pressed }) => [styles.lookCard, pressed && { opacity: 0.85 }]}
          >
            <MiniLook items={o.items} width={LOOK_W} height={LOOK_H} max={6} onUncuttable={(p) => void substitute(o, p)} onCropped={replaceCropped(o)} />
            <T numberOfLines={1} style={styles.lookTitle}>
              {o.title}
            </T>
            <T variant="small">{formatPrice(outfitTotal(o.items), locale)}</T>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable
        onPress={() => {
          showLastLooks();
          router.push('/results');
        }}
        hitSlop={8}
        accessibilityRole="button"
        style={styles.previewCta}
      >
        <T style={styles.previewCtaText}>{t('chat.showOutfits')}</T>
      </Pressable>
    </Animated.View>
  );
}

/** „Ich schaue mir das an“, solange die KI nachdenkt – atmet ruhig, dazu wird das Licht im Raum heller */
function Thinking() {
  const styles = useStyles();
  const { t } = useTranslation();
  const calm = useReducedMotion();
  const v = useSharedValue(1);
  useEffect(() => {
    if (!calm) v.set(withRepeat(withTiming(0.35, { duration: 1100 }), -1, true));
  }, [calm, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.get() }));
  return (
    <Animated.View style={style}>
      <T style={styles.answerText}>{t('chat.thinking')}</T>
    </Animated.View>
  );
}

const WORD_MS = 45;

/** Antwort groß und frei; `reveal`: Wort für Wort (der Platz ist von Anfang an da, nichts springt) */
function Answer({ text, reveal }: { text: string; reveal: boolean }) {
  const styles = useStyles();
  const calm = useReducedMotion();
  // „100 €“ nie auf zwei Zeilen verteilen
  const words = text.replace(/ €/g, '\u00a0€').split(/(?<=\s)/);
  const [shown, setShown] = useState(reveal && !calm ? 0 : words.length);
  const done = shown >= words.length;
  const size = [styles.answerText, text.length > 180 && styles.answerLong];
  useEffect(() => {
    if (done) return;
    // lange Antworten zeigen mehrere Wörter auf einmal, nach spätestens 2 Sekunden steht alles da
    const step = Math.max(1, Math.ceil((words.length * WORD_MS) / 2000));
    const id = setTimeout(() => setShown((n) => n + step), WORD_MS);
    return () => clearTimeout(id);
  }, [done, shown, words.length]);
  return (
    <T style={size} selectable>
      {words.slice(0, shown).join('')}
      {!done && <T style={[size, styles.hidden]}>{words.slice(shown).join('')}</T>}
    </T>
  );
}

function Message({ message, showOutfits, reveal }: { message: ChatMessage; showOutfits: boolean; reveal: boolean }) {
  const styles = useStyles();
  const mine = message.role === 'user';
  return (
    <View style={mine ? styles.question : styles.answer}>
      {!!message.imageUris?.length && (
        <View style={styles.images}>
          {message.imageUris.map((uri) => (
            <Image key={uri} source={{ uri }} style={styles.image} contentFit="cover" />
          ))}
        </View>
      )}
      {!!message.text &&
        (mine ? (
          <T style={styles.questionText} selectable>
            {message.text}
          </T>
        ) : (
          <Answer text={message.text} reveal={reveal} />
        ))}
      {showOutfits && <OutfitPreview message={message} />}
    </View>
  );
}

/** Budget hat nicht gereicht: gleich hier ändern und neu suchen (Davin 25.12.) */
function BudgetAsk({ start, onAsk, onSliding }: { start: number; onAsk(text: string, budget?: number): void; onSliding(on: boolean): void }) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const [value, setValue] = useState<number | null>(start);
  const n = value === null ? '' : euroText(value, locale);
  return (
    <Animated.View entering={FadeInUp.delay(400).duration(500)} style={styles.budget}>
      <T variant="small">{t('chat.budgetLabel')}</T>
      <StepSlider
        stops={BUDGET_STOPS}
        fineStep={budgetFineStep}
        value={value}
        onChange={setValue}
        format={(v) => (v === null ? t('home.budgetNone') : euroText(v, locale))}
        accessibilityLabel={t('chat.budgetLabel')}
        onSlidingChange={onSliding}
      />
      <Pressable
        onPress={() => onAsk(value === null ? t('chat.budgetMessageNone') : t('chat.budgetMessage', { n }), value ?? undefined)}
        hitSlop={8}
        accessibilityRole="button"
        style={styles.previewCta}
      >
        <T style={styles.previewCtaText}>
          {value === null ? t('chat.budgetSearchNone') : t('results.budgetMissRetry', { n })}
        </T>
      </Pressable>
    </Animated.View>
  );
}

/** Der Berater bleibt Weiß und Schwarz mit dem Maßband, auch neben den warmen Farben der App (Davin 22.12. abends) */
export default function ChatTab() {
  return (
    <MonoTheme>
      <ChatScreen />
    </MonoTheme>
  );
}

function ChatScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const {
    messages,
    sendChat,
    busy,
    chatRefs,
    removeChatRef,
    chatLook,
    discussOutfit,
    newChat,
    wardrobe,
    chatOwnIds,
    removeChatOwnItem,
    aiMode,
  } = useApp();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<ReferenceImage[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [sliding, setSliding] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  // Scrollen bewegt die Kamera im Raum
  const scrolled = useSharedValue(0);
  // nur Antworten, die gerade erst kommen, erscheinen Wort für Wort
  const [known] = useState(() => new Set(messages.map((m) => m.id)));
  const latestWithOutfits = [...messages].reverse().find((m) => m.outfitIds?.length)?.id;
  const last = messages[messages.length - 1];
  const replySuggestions = !busy && last?.role === 'assistant' ? (last.suggestions ?? []) : [];
  const ownItems = wardrobe.filter((w) => chatOwnIds.includes(w.id));
  const slotsLeft = MAX_CHAT_PHOTOS - photos.length;

  useEffect(() => {
    if (messages.length <= 1 && !busy) return; // Start-Karten: oben bleiben
    const id = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(id);
  }, [messages.length, busy]);

  const pickPhotos = async () => {
    setHint(null);
    if (!(await askPhotoConsent())) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: slotsLeft,
        quality: 1,
      });
      if (result.canceled) return;
      setPreparing(true);
      // Fotos verkleinern: schneller, günstiger, und HEIC wird zu JPEG
      const picked = await Promise.all(
        result.assets.slice(0, slotsLeft).map(async (a) => {
          const small = await shrinkImage(a.uri, 1024, 0.7, {
            width: a.width,
            height: a.height,
          });
          return {
            uri: small.uri,
            base64: small.base64,
            mimeType: small.mimeType,
          } satisfies ReferenceImage;
        }),
      );
      setPhotos((prev) => [...prev, ...picked].slice(0, MAX_CHAT_PHOTOS));
    } catch (error) {
      console.warn('[chat] photo failed', error);
      setHint(error instanceof Error && /permission/i.test(error.message) ? t('chat.photoPermission') : t('chat.photoError'));
    } finally {
      setPreparing(false);
    }
  };

  const send = async (override?: string, newBudget?: number) => {
    const typed = (override ?? text).trim();
    if ((!typed && !photos.length) || busy || preparing) return;
    const message = typed || t('chat.photosOnly');
    tap();
    const images = photos;
    if (!override) setText('');
    setPhotos([]);
    await sendChat(message, images, newBudget);
  };

  const canSend = !busy && !preparing && (!!text.trim() || photos.length > 0);
  const fresh = messages.length <= 1 && !busy;
  // der Text beginnt unter dem schwebenden Band (Lage: advisorTape.ts)
  const below = Math.max(spacing.md, useWindowDimensions().height * 0.33 - useSafeAreaInsets().top - 76);
  const quickChips = replySuggestions.length
    ? replySuggestions
    : fresh && !chatLook
      ? []
      : (['warmer', 'cheaper', 'elegant', 'casual'] as const).map((k) => t(`chat.suggestions.${k}`));
  const starters = [
    { key: 'office', onPress: () => send(t('chat.starters.officeMessage')) },
    { key: 'date', onPress: () => send(t('chat.starters.dateMessage')) },
    { key: 'own', onPress: () => router.push('/wardrobe') },
    { key: 'photo', onPress: pickPhotos },
  ] as const;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ChatBackdrop active={busy} fresh={fresh} scroll={scrolled} />
      <View style={styles.header}>
        <T style={styles.headerText}>
          {t('tabs.chat')}
          {__DEV__ ? ` · ${isRealAi(aiMode) ? t('chat.status_claude') : t('chat.status_demo')}` : ''}
        </T>
        {!fresh && (
          <Pressable
            onPress={() => {
              tap();
              setText('');
              setPhotos([]);
              newChat();
            }}
            disabled={busy}
            hitSlop={12}
            style={({ pressed }) => (busy || pressed) && { opacity: 0.4 }}
            accessibilityRole="button"
            accessibilityLabel={t('chat.newChat')}
          >
            <T style={[styles.headerText, { color: colors.ink }]}>{t('chat.new')}</T>
          </Pressable>
        )}
      </View>

      <KeyboardAvoidingView behavior="padding" automaticOffset style={styles.flex}>
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onScroll={(e) => scrolled.set(e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={32}
          scrollEnabled={!sliding}
        >
          {fresh ? (
            <View style={[styles.empty, { paddingTop: below }]}>
              <T variant="hero">{t('chat.startTitle')}</T>
              <T variant="body" style={{ color: colors.muted }}>
                {t('chat.startText')}
              </T>
              <View style={styles.starters}>
                {starters.map((st) => (
                  <Row key={st.key} label={t(`chat.starters.${st.key}`)} onPress={st.onPress} />
                ))}
              </View>
            </View>
          ) : (
            messages
              .filter((m) => m.id !== 'welcome')
              .map((m) => (
                // Nur die neueste Antwort zeigt Outfits – ältere wurden durch neue Vorschläge ersetzt.
                <Message key={m.id} message={m} showOutfits={m.id === latestWithOutfits} reveal={!known.has(m.id)} />
              ))
          )}
          {busy && <Thinking />}
          {!busy && !!last?.tryBudget && (
            <BudgetAsk key={last.id} start={last.tryBudget} onAsk={send} onSliding={setSliding} />
          )}
        </ScrollView>

        <View style={styles.composer}>
          {chatLook && (
            <View style={styles.contextRow}>
              <T variant="small" style={styles.contextLabel}>
                {t('chat.lookActive')}
              </T>
              <View>
                <MiniLook items={chatLook.items} width={48} height={62} max={6} />
                <Pressable
                  style={styles.photoRemove}
                  onPress={() => discussOutfit(null)}
                  disabled={busy}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('wardrobe.remove')}
                >
                  <Ionicons name="close" size={11} color={colors.onInk} />
                </Pressable>
              </View>
            </View>
          )}
          {ownItems.length > 0 && (
            <View style={styles.contextRow}>
              <T variant="small" style={styles.contextLabel}>
                {t('chat.ownActive')}
              </T>
              {ownItems.map((item) => (
                <View key={item.id}>
                  <Image source={{ uri: item.imageUrl }} style={styles.contextThumb} contentFit="cover" />
                  <Pressable
                    style={styles.photoRemove}
                    onPress={() => removeChatOwnItem(item.id)}
                    hitSlop={8}
                    accessibilityLabel={t('wardrobe.remove')}
                  >
                    <Ionicons name="close" size={11} color={colors.onInk} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          {chatRefs.length > 0 && (
            <View style={styles.contextRow}>
              <T variant="small" style={styles.contextLabel}>
                {t('chat.refsActive')}
              </T>
              {chatRefs.map((r) => (
                <View key={r.uri}>
                  <Image source={{ uri: r.uri }} style={styles.contextThumb} contentFit="cover" />
                  <Pressable
                    style={styles.photoRemove}
                    onPress={() => removeChatRef(r.uri)}
                    hitSlop={8}
                    accessibilityLabel={t('wardrobe.remove')}
                  >
                    <Ionicons name="close" size={11} color={colors.onInk} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {quickChips.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.suggestions}
              keyboardShouldPersistTaps="handled"
            >
              {quickChips.map((label) => (
                <Chip key={label} label={label} onPress={() => send(label)} />
              ))}
            </ScrollView>
          )}

          {(photos.length > 0 || preparing) && (
            <View style={styles.photoRow}>
              {photos.map((p) => (
                <View key={p.uri}>
                  <Image source={{ uri: p.uri }} style={styles.photo} contentFit="cover" />
                  <Pressable
                    style={styles.photoRemove}
                    onPress={() => setPhotos((prev) => prev.filter((x) => x.uri !== p.uri))}
                    hitSlop={8}
                    accessibilityLabel={t('wardrobe.remove')}
                  >
                    <Ionicons name="close" size={12} color={colors.onInk} />
                  </Pressable>
                </View>
              ))}
              {preparing && <ActivityIndicator color={colors.muted} />}
              <T variant="small" style={{ alignSelf: 'center' }}>
                {photos.length}/{MAX_CHAT_PHOTOS}
              </T>
            </View>
          )}
          {hint && (
            <T variant="small" style={styles.hint}>
              {hint}
            </T>
          )}

          <View style={styles.inputBar}>
            <Pressable
              onPress={pickPhotos}
              disabled={slotsLeft <= 0 || preparing}
              hitSlop={6}
              style={(slotsLeft <= 0 || preparing) && { opacity: 0.4 }}
              accessibilityRole="button"
              accessibilityLabel={t('chat.addPhoto')}
            >
              <Ionicons name="add" size={26} color={colors.ink} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('chat.placeholder')}
              placeholderTextColor={colors.muted}
              style={styles.input}
              multiline
              rows={1}
              onSubmitEditing={() => send()}
              submitBehavior="submit"
              returnKeyType="send"
              accessibilityLabel={t('chat.placeholder')}
            />
            <Pressable
              onPress={() => send()}
              disabled={!canSend}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('chat.send')}
            >
              <Ionicons name="arrow-up" size={25} color={canSend ? colors.ink : colors.muted} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.page,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
    },
    headerText: { color: colors.muted },
    messages: {
      paddingHorizontal: spacing.page,
      paddingTop: spacing.xl,
      paddingBottom: spacing.xl,
      gap: spacing.xxl,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    empty: { gap: spacing.sm },
    starters: { marginTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.line },
    question: { gap: spacing.sm, marginBottom: -spacing.md },
    questionText: { color: colors.muted },
    answer: { gap: spacing.lg },
    answerText: { fontFamily: fonts.light, fontSize: 27, lineHeight: 35, letterSpacing: -0.3, color: colors.ink },
    answerLong: { fontFamily: fonts.regular, fontSize: 19, lineHeight: 28, letterSpacing: 0 },
    hidden: { color: 'transparent' },
    images: { flexDirection: 'row', gap: 6 },
    image: { width: 84, height: 108, backgroundColor: colors.surfaceMuted },
    preview: { gap: spacing.lg },
    // die Karten laufen bis an den rechten Bildschirmrand
    previewScroll: { marginHorizontal: -spacing.page },
    previewRow: { gap: spacing.md, paddingHorizontal: spacing.page },
    lookCard: { width: LOOK_W },
    lookTitle: { color: colors.ink, marginTop: 10 },
    previewCta: { alignSelf: 'flex-start' },
    budget: { gap: spacing.md },
    previewCtaText: { color: colors.ink, textDecorationLine: 'underline', textDecorationColor: colors.ink },
    composer: {
      gap: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.lg,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    contextRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.page,
      flexWrap: 'wrap',
    },
    contextLabel: { flexShrink: 1 },
    contextThumb: { width: 34, height: 42, backgroundColor: colors.surfaceMuted },
    suggestions: { paddingHorizontal: spacing.page, gap: 22 },
    photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.page, alignItems: 'center' },
    photo: { width: 54, height: 68, backgroundColor: colors.surfaceMuted },
    photoRemove: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.ink,
      alignItems: 'center',
      justifyContent: 'center',
    },
    hint: { paddingHorizontal: spacing.page },
    inputBar: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.md,
      marginHorizontal: spacing.page,
      paddingBottom: 9,
      borderBottomWidth: 1.5,
      borderBottomColor: colors.ink,
    },
    input: {
      flex: 1,
      maxHeight: 120,
      padding: 0,
      fontFamily: fonts.regular,
      fontSize: 18,
      lineHeight: 25,
      color: colors.ink,
    },
  }),
);
