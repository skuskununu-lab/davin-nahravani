/**
 * KI-Chat (eigener Tab): schreiben, bis zu 3 Referenzfotos schicken,
 * Outfits verfeinern, Outfits um eigene Teile bauen.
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
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MiniLook } from '@/components/MiniLook';
import { Chip, T, tap } from '@/components/ui';
import type { ChatMessage, ReferenceImage } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';
import { shrinkImage } from '@/utils/images';

const MAX_PHOTOS = 3;

function OutfitPreview({ message }: { message: ChatMessage }) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { findOutfit } = useApp();
  const outfits = (message.outfitIds ?? []).map(findOutfit).filter((o) => !!o);
  if (!outfits.length) return null;
  return (
    <Pressable
      onPress={() => router.push('/results')}
      accessibilityRole="button"
      style={({ pressed }) => [styles.preview, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.previewRow}>
        {outfits.map((o) => (
          <MiniLook key={o.id} items={o.items} width={78} height={128} max={3} />
        ))}
      </View>
      <View style={styles.previewCta}>
        <T style={styles.previewCtaText}>{t('chat.showOutfits')}</T>
        <Ionicons name="arrow-forward" size={16} color={colors.accent} />
      </View>
    </Pressable>
  );
}

function Bubble({ message, showOutfits }: { message: ChatMessage; showOutfits: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const mine = message.role === 'user';
  return (
    <View style={[styles.bubbleWrap, mine ? styles.right : styles.left]}>
      {!!message.imageUris?.length && (
        <View style={styles.bubbleImages}>
          {message.imageUris.map((uri) => (
            <Image key={uri} source={{ uri }} style={styles.bubbleImage} contentFit="cover" />
          ))}
        </View>
      )}
      {!!message.text && (
        <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
          <T style={[styles.bubbleText, mine && { color: colors.onInk }]} selectable>
            {message.text}
          </T>
        </View>
      )}
      {!mine && showOutfits && <OutfitPreview message={message} />}
    </View>
  );
}

export default function ChatScreen() {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const { messages, sendChat, busy, chatRefs, removeChatRef, newChat, wardrobe, chatOwnIds, removeChatOwnItem } = useApp();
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
    const id = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(id);
  }, [messages.length, busy]);

  const pickPhotos = async () => {
    setHint(null);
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
  const quickChips = replySuggestions.length
    ? replySuggestions
    : (['warmer', 'cheaper', 'elegant', 'casual'] as const).map((k) => t(`chat.suggestions.${k}`));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <View style={styles.avatar}>
            <Ionicons name="sparkles" size={16} color={colors.white} />
          </View>
          <T variant="heading">{t('chat.title')}</T>
        </View>
        <Pressable
          onPress={() => {
            tap();
            setText('');
            setPhotos([]);
            newChat();
          }}
          disabled={busy}
          hitSlop={10}
          style={styles.newChat}
          accessibilityRole="button"
        >
          <Ionicons name="create-outline" size={18} color={colors.ink} />
          <T style={styles.newChatText}>{t('chat.newChat')}</T>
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
          {messages.length === 1 && (
            <T variant="small" style={styles.formHint}>
              {t('chat.formHint')}
            </T>
          )}
          {messages.map((m) => (
            // Nur die neueste Antwort zeigt Outfits – ältere wurden durch neue Vorschläge ersetzt.
            <Bubble key={m.id} message={m} showOutfits={m.id === latestWithOutfits} />
          ))}
          {busy && (
            <View style={[styles.bubbleWrap, styles.left]}>
              <View style={[styles.bubble, styles.bubbleTheirs, styles.thinking]}>
                <ActivityIndicator size="small" color={colors.muted} />
                <T style={styles.bubbleText}>{t('chat.thinking')}</T>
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

          <View style={styles.inputRow}>
            <Pressable
              onPress={pickPhotos}
              disabled={slotsLeft <= 0 || preparing}
              style={[styles.iconBtn, (slotsLeft <= 0 || preparing) && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel={t('chat.addPhoto')}
            >
              <Ionicons name="image-outline" size={22} color={colors.ink} />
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
              style={[styles.sendBtn, !canSend && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel={t('chat.send')}
            >
              <Ionicons name="arrow-up" size={20} color={colors.white} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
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
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    newChat: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    newChatText: { fontSize: 13, fontWeight: '600', color: colors.ink },
    messages: {
      padding: spacing.lg,
      gap: spacing.md,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    formHint: { textAlign: 'center', marginBottom: spacing.xs },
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
    thinking: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    preview: {
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: spacing.md,
      gap: spacing.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    previewRow: { flexDirection: 'row', gap: spacing.sm },
    previewCta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    previewCtaText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
    composer: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.line,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      gap: spacing.sm,
      backgroundColor: colors.background,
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
    inputRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    iconBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    input: {
      flex: 1,
      minHeight: 42,
      maxHeight: 120,
      backgroundColor: colors.surface,
      borderRadius: 21,
      borderWidth: 1,
      borderColor: colors.line,
      paddingHorizontal: spacing.lg,
      paddingTop: 11,
      paddingBottom: 11,
      fontSize: 15,
      color: colors.ink,
    },
    sendBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
  }),
);
