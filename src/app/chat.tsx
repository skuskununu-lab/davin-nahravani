/**
 * KI-Chat: schreiben, 2–3 Referenzfotos schicken, Outfits verfeinern.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GarmentArt } from '@/components/GarmentArt';
import { Chip, T, tap } from '@/components/ui';
import type { ChatMessage, ReferenceImage } from '@/services/types';
import { useApp } from '@/state/AppState';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

const MAX_PHOTOS = 3;

function OutfitPreview({ message }: { message: ChatMessage }) {
  const { t } = useTranslation();
  const { findOutfit } = useApp();
  const outfits = (message.outfitIds ?? []).map(findOutfit).filter((o) => !!o);
  if (!outfits.length) return null;
  return (
    <Pressable
      onPress={() => router.push('/results')}
      style={({ pressed }) => [styles.preview, pressed && { opacity: 0.85 }]}>
      <View style={styles.previewRow}>
        {outfits.map((o) => (
          <View key={o.id} style={styles.previewTile}>
            {o.items
              .filter((p) => p.slot === 'top' || p.slot === 'outer' || p.slot === 'bottom' || p.slot === 'shoes')
              .slice(0, 3)
              .map((p, i) => (
                <View key={p.id} style={{ marginTop: i ? -8 : 0 }}>
                  <GarmentArt type={p.type} color={p.colorHex} size={34} />
                </View>
              ))}
          </View>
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
          <T style={[styles.bubbleText, mine && { color: colors.white }]}>{message.text}</T>
        </View>
      )}
      {!mine && showOutfits && <OutfitPreview message={message} />}
    </View>
  );
}

export default function ChatScreen() {
  const { t } = useTranslation();
  const { messages, sendChat, busy } = useApp();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<ReferenceImage[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const latestWithOutfits = [...messages].reverse().find((m) => m.outfitIds?.length)?.id;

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
        selectionLimit: MAX_PHOTOS - photos.length,
        quality: 0.4,
        base64: true,
      });
      if (result.canceled) return;
      const picked: ReferenceImage[] = result.assets.map((a) => ({
        uri: a.uri,
        base64: a.base64 ?? undefined,
        mimeType: a.mimeType ?? 'image/jpeg',
      }));
      setPhotos((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
    } catch {
      setHint(t('chat.photoPermission'));
    }
  };

  const send = async (override?: string) => {
    const typed = (override ?? text).trim();
    if ((!typed && !photos.length) || busy) return;
    const message = typed || t('chat.photosOnly');
    tap();
    const images = photos;
    setText('');
    setPhotos([]);
    await sendChat(message, images);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <View style={styles.avatar}>
            <Ionicons name="sparkles" size={16} color={colors.white} />
          </View>
          <T variant="heading">{t('chat.title')}</T>
        </View>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel={t('common.close')}>
          <Ionicons name="close" size={26} color={colors.ink} />
        </Pressable>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled">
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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestions} keyboardShouldPersistTaps="handled">
            {(['warmer', 'cheaper', 'elegant', 'casual'] as const).map((k) => (
              <Chip key={k} label={t(`chat.suggestions.${k}`)} onPress={() => send(t(`chat.suggestions.${k}`))} />
            ))}
          </ScrollView>

          {!!photos.length && (
            <View style={styles.photoRow}>
              {photos.map((p) => (
                <View key={p.uri}>
                  <Image source={{ uri: p.uri }} style={styles.photo} contentFit="cover" />
                  <Pressable
                    style={styles.photoRemove}
                    onPress={() => setPhotos((prev) => prev.filter((x) => x.uri !== p.uri))}
                    hitSlop={8}>
                    <Ionicons name="close" size={12} color={colors.white} />
                  </Pressable>
                </View>
              ))}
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
              disabled={photos.length >= MAX_PHOTOS}
              style={[styles.iconBtn, photos.length >= MAX_PHOTOS && { opacity: 0.4 }]}
              accessibilityLabel={t('chat.addPhoto')}>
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
            />
            <Pressable
              onPress={() => send()}
              disabled={busy || (!text.trim() && !photos.length)}
              style={[styles.sendBtn, (busy || (!text.trim() && !photos.length)) && { opacity: 0.4 }]}
              accessibilityLabel={t('chat.send')}>
              <Ionicons name="arrow-up" size={20} color={colors.white} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  bubbleTheirs: { backgroundColor: colors.surface, borderBottomLeftRadius: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  bubbleText: { fontSize: 15, lineHeight: 21, color: colors.ink },
  bubbleImages: { flexDirection: 'row', gap: 6 },
  bubbleImage: { width: 84, height: 108, borderRadius: 12, backgroundColor: colors.surfaceMuted },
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
  previewTile: {
    width: 64,
    height: 92,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  suggestions: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  photoRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  photo: { width: 54, height: 68, borderRadius: 10, backgroundColor: colors.surfaceMuted },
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
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.md },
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
});
