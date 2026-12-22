/**
 * KI-Chat (eigener Tab): schreiben, bis zu 3 Referenzfotos schicken,
 * Outfits verfeinern, Outfits um eigene Teile bauen.
 * Aufbau wie moderne KI-Apps: leerer Chat = Start-Karten, Antworten ohne Blase,
 * Outfits als große Karten, Eingabe als eine runde Leiste.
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
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChatBackdrop } from '@/components/ChatBackdrop';
import { MiniLook } from '@/components/MiniLook';
import { Chip, T, formatPrice, tap } from '@/components/ui';
import { outfitTotal } from '@/services/products/budget';
import type { ChatMessage, ReferenceImage } from '@/services/types';
import { isRealAi, useApp } from '@/state/AppState';
import { fonts, makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';
import { shrinkImage } from '@/utils/images';
import { askPhotoConsent } from '@/utils/photoConsent';

const MAX_PHOTOS = 3;

function OutfitPreview({ message }: { message: ChatMessage }) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const { findOutfit } = useApp();
  const outfits = (message.outfitIds ?? []).map(findOutfit).filter((o) => !!o);
  if (!outfits.length) return null;
  return (
    <View style={styles.preview}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.previewRow}>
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
            <MiniLook items={o.items} width={136} height={176} max={6} />
            <T numberOfLines={1} style={styles.lookTitle}>
              {o.title}
            </T>
            <T variant="small">{formatPrice(outfitTotal(o.items), locale)}</T>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable onPress={() => router.push('/results')} hitSlop={8} accessibilityRole="button" style={styles.previewCta}>
        <T style={styles.previewCtaText}>{t('chat.showOutfits')}</T>
        <Ionicons name="arrow-forward" size={16} color={colors.accent} />
      </Pressable>
    </View>
  );
}

/** Drei hüpfende Punkte, während die KI nachdenkt */
function Dot({ delay }: { delay: number }) {
  const styles = useStyles();
  const v = useSharedValue(0.3);
  useEffect(() => {
    v.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(1, { duration: 350 }), withTiming(0.3, { duration: 350 })), -1),
    );
  }, [delay, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * 3 }] }));
  return <Animated.View style={[styles.dot, style]} />;
}

function Avatar() {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.avatar}>
      <Ionicons name="sparkles" size={13} color={colors.onAccent} />
    </View>
  );
}

function Bubble({ message, showOutfits }: { message: ChatMessage; showOutfits: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const mine = message.role === 'user';
  const images = !!message.imageUris?.length && (
    <View style={styles.bubbleImages}>
      {message.imageUris!.map((uri) => (
        <Image key={uri} source={{ uri }} style={styles.bubbleImage} contentFit="cover" />
      ))}
    </View>
  );
  if (mine) {
    return (
      <View style={[styles.bubbleWrap, styles.right]}>
        {images}
        {!!message.text && (
          <View style={[styles.bubble, styles.bubbleMine]}>
            <T style={[styles.bubbleText, { color: colors.onInk }]} selectable>
              {message.text}
            </T>
          </View>
        )}
      </View>
    );
  }
  return (
    <View style={[styles.answer, styles.answerCard]}>
      <View style={styles.answerHead}>
        <Avatar />
        <T style={styles.answerName}>{t('chat.stylist')}</T>
      </View>
      {images}
      {!!message.text && (
        <T style={styles.answerText} selectable>
          {message.text}
        </T>
      )}
      {showOutfits && <OutfitPreview message={message} />}
    </View>
  );
}

export default function ChatScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { messages, sendChat, busy, chatRefs, removeChatRef, newChat, wardrobe, chatOwnIds, removeChatOwnItem, aiMode } =
    useApp();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<ReferenceImage[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const latestWithOutfits = [...messages].reverse().find((m) => m.outfitIds?.length)?.id;
  const last = messages[messages.length - 1];
  const replySuggestions = !busy && last?.role === 'assistant' ? (last.suggestions ?? []) : [];
  const ownItems = wardrobe.filter((w) => chatOwnIds.includes(w.id));
  const slotsLeft = MAX_PHOTOS - photos.length;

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
      setPhotos((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
    } catch (error) {
      console.warn('[chat] photo failed', error);
      setHint(error instanceof Error && /permission/i.test(error.message) ? t('chat.photoPermission') : t('chat.photoError'));
    } finally {
      setPreparing(false);
    }
  };

  const send = async (override?: string) => {
    const typed = (override ?? text).trim();
    if ((!typed && !photos.length) || busy || preparing) return;
    const message = typed || t('chat.photosOnly');
    tap();
    const images = photos;
    if (!override) setText('');
    setPhotos([]);
    await sendChat(message, images);
  };

  const canSend = !busy && !preparing && (!!text.trim() || photos.length > 0);
  const fresh = messages.length <= 1 && !busy;
  const quickChips = replySuggestions.length
    ? replySuggestions
    : fresh
      ? []
      : (['warmer', 'cheaper', 'elegant', 'casual'] as const).map((k) => t(`chat.suggestions.${k}`));
  const starters = [
    { key: 'office', icon: 'briefcase-outline', onPress: () => send(t('chat.starters.officeMessage')) },
    { key: 'date', icon: 'wine-outline', onPress: () => send(t('chat.starters.dateMessage')) },
    { key: 'own', icon: 'shirt-outline', onPress: () => router.push('/wardrobe') },
    { key: 'photo', icon: 'camera-outline', onPress: pickPhotos },
  ] as const;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* 3D-Hintergrund (Davin 21.12.) – hinter allem, nicht antippbar; weht schneller, solange die KI antwortet */}
      <ChatBackdrop active={busy} />
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <Avatar />
          <View>
            <View style={styles.kickerRow}>
              <View style={styles.kickerRule} />
              <T style={styles.kicker}>{t('chat.kicker')}</T>
            </View>
            <T style={styles.headerName}>{t('chat.title')}</T>
            {__DEV__ ? (
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, isRealAi(aiMode) ? { backgroundColor: colors.success } : null]} />
                <T variant="small" style={{ fontSize: 12 }}>
                  {isRealAi(aiMode) ? t('chat.status_claude') : t('chat.status_demo')}
                </T>
              </View>
            ) : null}
          </View>
        </View>
        <Pressable
          onPress={() => {
            tap();
            setText('');
            setPhotos([]);
            newChat();
          }}
          disabled={busy || fresh}
          hitSlop={10}
          style={({ pressed }) => [styles.newChat, (busy || fresh) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={t('chat.newChat')}
        >
          <Ionicons name="create-outline" size={20} color={colors.ink} />
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior="padding" automaticOffset style={styles.flex}>
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {fresh ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name="sparkles" size={24} color={colors.onAccent} />
              </View>
              <T style={[styles.center, styles.startTitle]}>{t('chat.startTitle')}</T>
              <T variant="body" style={[styles.center, { color: colors.inkSoft }]}>
                {t('chat.startText')}
              </T>
              <View style={styles.starters}>
                {starters.map((st) => (
                  <Pressable
                    key={st.key}
                    onPress={() => {
                      tap();
                      st.onPress();
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.starter, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}
                  >
                    <View style={styles.starterIcon}>
                      <Ionicons name={st.icon} size={17} color={colors.onAccent} />
                    </View>
                    <T style={styles.starterTitle}>{t(`chat.starters.${st.key}`)}</T>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            messages
              .filter((m) => m.id !== 'welcome')
              .map((m) => (
                // Nur die neueste Antwort zeigt Outfits – ältere wurden durch neue Vorschläge ersetzt.
                <Bubble key={m.id} message={m} showOutfits={m.id === latestWithOutfits} />
              ))
          )}
          {busy && (
            <View style={[styles.answer, styles.answerCard]}>
              <View style={styles.answerHead}>
                <Avatar />
                <T style={styles.answerName}>{t('chat.stylist')}</T>
              </View>
              <View style={styles.thinking}>
                <Dot delay={0} />
                <Dot delay={150} />
                <Dot delay={300} />
                <T variant="small" style={{ marginLeft: 6 }}>
                  {t('chat.thinking')}
                </T>
              </View>
            </View>
          )}
        </ScrollView>

        <View style={styles.composer}>
          {ownItems.length > 0 && (
            <View style={styles.contextRow}>
              <Ionicons name="shirt-outline" size={14} color={colors.inkSoft} />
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
              <Ionicons name="images-outline" size={14} color={colors.inkSoft} />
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
                {photos.length}/{MAX_PHOTOS}
              </T>
            </View>
          )}
          {hint && (
            <T variant="small" style={{ paddingHorizontal: spacing.lg }}>
              {hint}
            </T>
          )}

          <View style={styles.inputBar}>
            <Pressable
              onPress={pickPhotos}
              disabled={slotsLeft <= 0 || preparing}
              hitSlop={6}
              style={[styles.iconBtn, (slotsLeft <= 0 || preparing) && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel={t('chat.addPhoto')}
            >
              <Ionicons name="add" size={22} color={colors.ink} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('chat.placeholder')}
              placeholderTextColor={colors.muted}
              style={styles.input}
              multiline
              onSubmitEditing={() => send()}
              submitBehavior="submit"
              returnKeyType="send"
              accessibilityLabel={t('chat.placeholder')}
            />
            <Pressable
              onPress={() => send()}
              disabled={!canSend}
              style={[styles.sendBtn, !canSend && styles.sendOff]}
              accessibilityRole="button"
              accessibilityLabel={t('chat.send')}
            >
              <Ionicons name="arrow-up" size={18} color={canSend ? colors.onAccent : colors.muted} />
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
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    headerTitle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    avatar: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.accentFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    kickerRule: { width: 14, height: 1, backgroundColor: colors.accent },
    kicker: { fontSize: 10, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', color: colors.accent },
    headerName: { fontFamily: fonts.serifItalic, fontSize: 22, lineHeight: 28, color: colors.ink },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.muted },
    newChat: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    center: { textAlign: 'center' },
    empty: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.lg },
    startTitle: { fontFamily: fonts.serifItalic, fontSize: 28, lineHeight: 34, color: colors.ink },
    starterIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.accentFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.accentFill,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.xs,
    },
    starters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.md, width: '100%' },
    // Creme-Glas: hell, leicht durchscheinend über dem Hintergrund
    starter: {
      flexBasis: '47%',
      flexGrow: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surface + 'B8',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    starterTitle: { fontFamily: fonts.serif, fontSize: 15, color: colors.ink, flexShrink: 1 },
    answer: { gap: 8, alignSelf: 'stretch' },
    answerCard: {
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surface + 'A6',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    answerHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    answerName: { fontFamily: fonts.serifItalic, fontSize: 15, color: colors.ink },
    answerText: { fontSize: 15.5, lineHeight: 23, color: colors.ink },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.inkSoft },
    lookCard: { width: 136, gap: 4 },
    lookTitle: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 4 },
    messages: {
      padding: spacing.lg,
      gap: spacing.md,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    bubbleWrap: { maxWidth: '86%', gap: 6 },
    left: { alignSelf: 'flex-start' },
    right: { alignSelf: 'flex-end', alignItems: 'flex-end' },
    bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
    bubbleMine: { backgroundColor: colors.ink, borderBottomRightRadius: 6 },
    bubbleTheirs: {
      backgroundColor: colors.surface,
      borderBottomLeftRadius: 6,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    bubbleText: { fontSize: 15, lineHeight: 21, color: colors.ink },
    bubbleImages: { flexDirection: 'row', gap: 6 },
    bubbleImage: {
      width: 84,
      height: 108,
      borderRadius: 12,
      backgroundColor: colors.surfaceMuted,
    },
    thinking: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 38, paddingVertical: 4 },
    preview: { gap: spacing.sm, marginTop: 2 },
    previewRow: { gap: spacing.md, paddingRight: spacing.lg },
    previewCta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    previewCtaText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
    composer: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      gap: spacing.sm,
      backgroundColor: colors.background + 'EB',
    },
    contextRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      flexWrap: 'wrap',
    },
    contextLabel: { flexShrink: 1 },
    contextThumb: {
      width: 34,
      height: 42,
      borderRadius: 6,
      backgroundColor: colors.surfaceMuted,
    },
    suggestions: { paddingHorizontal: spacing.lg, gap: spacing.sm },
    photoRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      alignItems: 'center',
    },
    photo: {
      width: 54,
      height: 68,
      borderRadius: 10,
      backgroundColor: colors.surfaceMuted,
    },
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
    inputBar: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 6,
      marginHorizontal: spacing.md,
      padding: 5,
      borderRadius: 26,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    iconBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    input: {
      flex: 1,
      minHeight: 38,
      maxHeight: 120,
      paddingHorizontal: 6,
      paddingTop: 9,
      paddingBottom: 9,
      fontSize: 15,
      color: colors.ink,
    },
    sendBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.accentFill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendOff: { backgroundColor: colors.surfaceMuted },
  }),
);
