/**
 * Outfit als Bild teilen (Davin 20.12.): eine Karte mit der unveränderten Ausgelegt-Ansicht
 * (gleiche Teile, gleiche Freisteller, ohne Nummern), Titel, Gesamtpreis und kleinem Logo.
 * Zwei Formate: Story 9:16 (Instagram/TikTok/WhatsApp-Status) und Post 4:5 (Feed, Chats).
 * Wichtiges bleibt in der Story-Mitte, oben und unten liegen dort die Knöpfe von Instagram.
 * Es wird nichts neu erzeugt – kein KI-Aufruf.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { packshotOf } from '@/data/photos';
import { outfitTotal } from '@/services/products/budget';
import type { Outfit } from '@/services/types';
import { track } from '@/services/stats';
import { fonts, makeStyles, spacing, useColors } from '@/theme';
import { cutoutUri } from '@/utils/api';
import { needsKeying } from '@/utils/keyCutout';
import { keyedImageUri } from '@/utils/keyedImage';
import { shareImage } from '@/utils/shareImage';

import { Logo } from './Logo';
import { OutfitBoard } from './OutfitBoard';
import { Button, Chip, ChipRow, T, formatPrice } from './ui';

type Format = 'story' | 'post';
const RATIO: Record<Format, number> = { story: 16 / 9, post: 5 / 4 };
const BASE = 360;

export function ShareSheet({
  outfit,
  visible,
  onClose,
  onShareText,
}: {
  outfit: Outfit;
  visible: boolean;
  onClose: () => void;
  onShareText: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const { width: winW, height: winH } = useWindowDimensions();
  const [format, setFormat] = useState<Format>('story');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  // Erst fotografieren, wenn die Ausgelegt-Ansicht fertig ist: alle Freisteller da (dieselben wie im
  // Ergebnis, nichts wird doppelt gemacht) und die Teile eingeblendet (~1 s). Gilt auch nach Story/Post.
  const [readyFor, setReadyFor] = useState<Format | null>(null);
  useEffect(() => {
    if (visible) track('share_opened');
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    let id: ReturnType<typeof setTimeout> | undefined;
    const cuts = outfit.items.flatMap((p) => {
      const uri = packshotOf(p) ? null : cutoutUri(p);
      return uri && needsKeying(p.source) ? [keyedImageUri(uri, p.slot === 'shoes')] : [];
    });
    const slow = new Promise((r) => setTimeout(r, 8000)); // nie ewig warten
    void Promise.race([Promise.all(cuts), slow]).then(() => {
      if (alive) id = setTimeout(() => setReadyFor(format), 1200);
    });
    return () => {
      alive = false;
      if (id) clearTimeout(id);
      setReadyFor(null);
    };
  }, [visible, format, outfit.items]);
  const ready = visible && readyFor === format;

  // Die Karte hat immer dieselbe Größe (360 Punkte breit = 1080 Pixel auf den meisten Handys, scharf für Stories)
  // und wird für die Vorschau nur kleiner angezeigt – so sieht das Bild auf jedem Handy gleich aus.
  const ratio = RATIO[format];
  const W = BASE;
  const H = Math.round(W * ratio);
  const shown = Math.min(winW - spacing.lg * 2, (winH - 290) / ratio, 400);
  const scale = shown / W;
  const pad = Math.round(W * 0.07);
  const boardW = W - pad * 2;
  const story = format === 'story';
  // Story: oben ~11 % frei (Instagram-Leiste), Brett in natürlicher Höhe; Post: Brett füllt den Rest
  const top = story ? Math.round(H * 0.11) : pad;
  const headH = Math.round(W * (story ? 0.27 : 0.2));
  const footH = Math.round(W * 0.14);
  const boardH = story ? Math.round(boardW * 1.3) : H - top - headH - footH - pad;
  const own = outfit.items.every((p) => p.source === 'own');
  const total = outfitTotal(outfit.items);

  const onShare = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await shareImage(card, t('share.dialogTitle'));
    setBusy(false);
    if (!ok) setFailed(true);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <T variant="title" style={{ flex: 1 }}>
            {t('share.title')}
          </T>
          <Button title={t('common.close')} variant="secondary" small onPress={onClose} />
        </View>
        <View style={styles.formats}>
          <ChipRow>
            {(['story', 'post'] as Format[]).map((f) => (
              <Chip
                key={f}
                label={t(`share.format_${f}`)}
                selected={format === f}
                onPress={() => {
                  setFormat(f);
                  setFailed(false);
                }}
              />
            ))}
          </ChipRow>
        </View>

        <View style={styles.stage}>
          {/* Das hier wird als Bild geteilt (der Rahmen außen gehört nicht dazu) */}
          <View style={[styles.frame, { width: shown, height: shown * ratio }]}>
            <View
              ref={card}
              collapsable={false}
              style={[
                styles.card,
                {
                  width: W,
                  height: H,
                  paddingHorizontal: pad,
                  paddingTop: top,
                  left: (shown - W) / 2,
                  top: (shown * ratio - H) / 2,
                  transform: [{ scale }],
                },
              ]}
            >
              <View style={{ height: headH, justifyContent: 'flex-end', paddingBottom: Math.round(W * 0.04) }}>
                <Logo size={Math.round(W * 0.05)} />
                <T
                  numberOfLines={2}
                  style={[styles.cardTitle, { fontSize: Math.round(W * 0.072), lineHeight: Math.round(W * 0.088) }]}
                >
                  {outfit.title}
                </T>
              </View>
              <OutfitBoard items={outfit.items} width={boardW} height={boardH} numbered={false} />
              <View style={[styles.cardFoot, { height: footH }]}>
                {!own && (
                  <T style={[styles.cardPrice, { fontSize: Math.round(W * 0.05) }]}>
                    {t('share.total', { price: formatPrice(total, locale) })}
                  </T>
                )}
                <T style={[styles.cardNote, { fontSize: Math.max(9, Math.round(W * 0.032)) }]}>{t('share.madeWith')}</T>
              </View>
            </View>
          </View>
        </View>

        {failed && (
          <T variant="small" style={styles.failed}>
            {t('share.failed')}
          </T>
        )}
        <View style={styles.buttons}>
          <Button
            title={t('share.shareImage')}
            variant="accent"
            loading={busy || !ready}
            icon={<Ionicons name="share-outline" size={18} color={colors.onAccent} />}
            onPress={onShare}
          />
          <Button title={t('share.shareText')} variant="ghost" small onPress={onShareText} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
    },
    formats: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
    stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md },
    frame: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, overflow: 'hidden' },
    card: { position: 'absolute', backgroundColor: colors.background },
    cardTitle: { fontFamily: fonts.serifBold, color: colors.ink, marginTop: 6 },
    cardFoot: { justifyContent: 'center', gap: 2 },
    cardPrice: { fontWeight: '700', color: colors.ink },
    cardNote: { color: colors.muted },
    failed: { textAlign: 'center', color: colors.muted, paddingHorizontal: spacing.lg },
    buttons: { gap: spacing.xs, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  }),
);
