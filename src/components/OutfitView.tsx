/**
 * Ein Outfit im Detail:
 *  oben die Übersicht (alle Teile zusammengelegt, nummeriert),
 *  darunter die Liste der Teile mit Preis, Shop-Link und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { checkMorePhotos } from '@/services/ai';
import { alternativesFor } from '@/services/ai/engine';
import { similarCheaper } from '@/services/cheaper';
import { keepDailyChanges } from '@/services/daily';
import { needsSwapOptions, searchSwapOptions } from '@/services/swapOptions';
import { outfitTotal } from '@/services/products/budget';
import { deviceVerdicts, knownVerdict } from '@/services/products/photoVerdicts';
import { remoteProvider } from '@/services/products/remote';
import { ADD_ITEM_ID, withoutMark } from '@/services/products/types';
import { keyedImageUri } from '@/utils/keyedImage';
import { canShareImage } from '@/utils/shareImage';
import type { Locale, Outfit, Product } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

import { ClosetBuys } from './ClosetBuys';
import { OutfitBoard } from './OutfitBoard';
import { PieceList } from './PieceList';
import { ShareSheet } from './ShareSheet';
import { SwapSheet } from './SwapSheet';
import { TryOnView } from './TryOnView';
import { Badge, Button, T, formatPrice, tap } from './ui';

interface Props {
  outfit: Outfit;
  onRefine?: () => void;
  /** "Neu mischen": ein neues Outfit mit denselben Wünschen */
  onShuffle?: () => void;
  shuffling?: boolean;
}

export function OutfitView({ outfit, onRefine, onShuffle, shuffling }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const locale = (i18n.language === 'en' ? 'en' : 'de') as Locale;
  const { saveOutfit, removeSaved, favouriteOf, swapItem, addSwapOptions, refreshOutfit, taste, ratings, rateOutfit } = useApp();
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const [swapTarget, setSwapTarget] = useState<Product | null>(null);
  const [view, setView] = useState<'flat' | 'model'>('flat');

  // Tauschen: das Fenster bleibt offen, bis das Foto geprüft ist; passt es nicht, steht es dort (Davin 16.12.: „tauscht einfach nicht“)
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [swapMessage, setSwapMessage] = useState<string | null>(null);
  // Hinweis vom letzten Spar-Tipp gehört nur zu dem Outfit, bei dem er kam
  const [pieceNote, setPieceNote] = useState<{ outfitId: string; text: string | null } | null>(null);
  const pieceMessage = pieceNote?.outfitId === outfit.id ? pieceNote.text : null;
  const [rejected, setRejected] = useState<Set<string>>(() => new Set());
  const [verdictTick, setVerdictTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // gespeicherte Foto-Prüfungen vom Handy laden (sonst fehlen nach einem Neustart geprüfte Schuhe in der Tausch-Liste)
  useEffect(() => {
    let alive = true;
    deviceVerdicts().then(() => alive && setVerdictTick((n) => n + 1));
    return () => {
      alive = false;
    };
  }, []);
  // Preis und Verfügbarkeit nachsehen, sobald ein Outfit gezeigt wird (kostenlos, im Hintergrund; Davin 21.12.).
  // Geprüfte Teile haben checkedAt → kein neuer Abruf; frisch Geprüftes kommt ohne Abfrage wieder drauf.
  useEffect(() => {
    void refreshOutfit(outfit);
  }, [outfit, refreshOutfit]);
  // Outfit des Tages: getauschte Teile (und nachgeladene Auswahl) für heute merken – sonst wäre beim nächsten Start alles wie vorher
  useEffect(() => {
    void keepDailyChanges(outfit);
  }, [outfit]);
  // Outfit ohne Tausch-Liste (z. B. Outfit des Tages aus dem Vorrat): einmal passend suchen, dann die ersten Fotos prüfen
  const [searching, setSearching] = useState(false);
  const rating = ratings[outfit.id] ?? 0;
  // kurzer Hinweis nach dem Tippen auf Daumen hoch/runter (nur für dieses Outfit)
  const [rateNote, setRateNote] = useState<{ id: string; r: 1 | -1 } | null>(null);
  const rateShown = rateNote?.id === outfit.id && rateNote.r === rating ? rateNote.r : null;
  const searched = useRef(new Set<string>());
  const openSwap = (p: Product) => {
    setSwapMessage(null);
    setSwapTarget(p);
    const k = `${outfit.id}|${p.slot}`;
    if (!needsSwapOptions(outfit, p) || searched.current.has(k)) return;
    searched.current.add(k);
    setSearching(true);
    void searchSwapOptions(outfit, p, remoteProvider()).then(async (found) => {
      addSwapOptions(outfit.id, p.slot, found);
      setSearching(false);
      const open = found.filter((q) => knownVerdict(q) === undefined).slice(0, 4);
      if (open.length) await checkBatch(open, p.slot === 'shoes');
      else setVerdictTick((n) => n + 1);
    });
  };
  // Outfit ohne Schuhe (kein Paar-Foto gefunden): Schuhe aus der geprüften Auswahl hinzufügen (Regel 6i)
  const shoeOptions = outfit.options?.shoes ?? [];
  const canAddShoes = !outfit.items.some((p) => p.slot === 'shoes') && shoeOptions.length > 0;
  const adding = swapTarget?.id === ADD_ITEM_ID;
  // Teile, deren Foto schon einmal durchgefallen ist, gar nicht erst anbieten; schon geprüfte mit ihrem geprüften Foto
  const checkedVersion = (p: Product): Product | null => {
    if (rejected.has(p.id)) return null;
    const url = knownVerdict(p);
    if (url === null) return null;
    return typeof url === 'string' && !p.photoOk ? { ...p, imageUrl: withoutMark(url), photoOk: true } : p;
  };
  const pool = useMemo(
    () =>
      swapTarget
        ? alternativesFor(swapTarget, outfit, taste)
            .map(checkedVersion)
            .filter((p): p is Product => !!p)
        : [],
    // verdictTick: nach „Weitere Schuhe prüfen“ neu rechnen
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [swapTarget, outfit, taste, rejected, verdictTick],
  );
  // Live-Teile in der Tausch-Liste nur mit geprüftem Foto: Schuhe seit 16.12. (nur Paar von vorne), alle anderen Teile
  // seit Davin 21.12. („keine Produkte vorschlagen, wo es keine richtigen Bilder gibt“). Ungeprüfte erst nach „Weitere prüfen“.
  const liveChecked = swapTarget?.source === 'channel3';
  const swapShoes = swapTarget?.slot === 'shoes';
  // gerade neu gefundene Schuhe stehen ganz oben (sonst tauchen sie irgendwo in der Liste auf)
  const [freshIds, setFreshIds] = useState<string[]>([]);
  const fresh = (p: Product) => (freshIds.includes(p.id) ? 0 : 1);
  const alternatives = liveChecked ? pool.filter((p) => p.photoOk).sort((a, b) => fresh(a) - fresh(b)) : pool;
  const unchecked = liveChecked ? pool.filter((p) => !p.photoOk) : [];
  const checkMore = () => checkBatch(unchecked.slice(0, 4), swapShoes);
  const checkBatch = async (batch: Product[], shoes: boolean) => {
    setLoadingMore(true);
    setSwapMessage(null);
    // 4 Schuhe = 1 Prüfung (ca. 0,5 ct); jedes Ergebnis wird gespeichert und kostet nie wieder
    const ok = await checkMorePhotos(batch);
    setLoadingMore(false);
    setVerdictTick((n) => n + 1);
    if (!ok) {
      setSwapMessage(t('results.photoCheckDown'));
      return;
    }
    // sagen, was herauskam (vorher passierte scheinbar nichts, Davin 17.12.)
    const found = batch.filter((p) => typeof knownVerdict(p) === 'string');
    setFreshIds((ids) => [...found.map((p) => p.id), ...ids]);
    const kind = shoes ? 'Shoes' : 'Pieces';
    setSwapMessage(
      found.length ? t(`results.more${kind}Found`, { n: found.length }) : t(`results.more${kind}None`, { n: batch.length }),
    );
  };
  // Shopfoto lässt sich nicht freistellen: kein gerahmtes Foto (Regel 6p), sondern ein anderes geprüftes Teil
  // derselben Art nehmen, dessen Foto sich freistellen lässt. Kostet nichts (nur schon geprüfte Teile).
  const replacing = useRef(new Set<string>());
  const replaceUncuttable = async (p: Product) => {
    if (replacing.current.has(p.id)) return;
    replacing.current.add(p.id);
    const candidates = alternativesFor(p, outfit, taste)
      .map(checkedVersion)
      .filter((q): q is Product => !!q?.photoOk && !!q.imageUrl && q.slot === p.slot)
      .slice(0, 4);
    for (const q of candidates) {
      if (await keyedImageUri(q.imageUrl!, q.slot === 'shoes')) {
        await swapItem(outfit.id, p, q, { learn: false });
        return;
      }
    }
  };
  // Spar-Tipp bei Live-Teilen nur mit geprüftem Foto (Schuhe: Paar von vorne) – nie ein Teil ohne richtiges Bild vorschlagen
  const twinFor = (p: Product) =>
    similarCheaper(p, outfit, taste, (q) => {
      if (p.source !== 'channel3') return q;
      const c = checkedVersion(q);
      return c?.photoOk ? c : null;
    });
  const pick = async (p: Product) => {
    if (!swapTarget || checkingId) return;
    setSwapMessage(null);
    setCheckingId(p.id);
    const problem = await swapItem(outfit.id, swapTarget, p);
    setCheckingId(null);
    if (!problem) {
      setSwapTarget(null);
      return;
    }
    setSwapMessage(problem);
    // Foto passt nicht → aus der Liste nehmen (ist die Prüfung nur kurz weg, bleibt es drin)
    if (knownVerdict(p) === null) setRejected((r) => new Set(r).add(p.id));
  };

  const total = outfitTotal(outfit.items);
  const favourite = favouriteOf(outfit);
  const hasDemo = outfit.items.some((p) => p.source === 'demo');
  const hasLive = outfit.items.some((p) => p.source === 'channel3' || p.source === 'affiliate');
  const budget = outfit.budget;

  // Davin 20.12.: Teilen als Bild (Handy); im Browser wie bisher als Text
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    const lines = outfit.items.map((p) =>
      p.source === 'own'
        ? `• ${t('results.ownItem')}: ${p.name[locale]} (${p.colorName[locale]})`
        : `• ${p.brand} – ${p.name[locale]}, ${formatPrice(p.price, locale, p.currency)}: ${p.url}`,
    );
    await Share.share({
      message: [t('results.shareText', { title: outfit.title }), ...lines].join('\n'),
    }).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <T variant="display">{outfit.title}</T>
        <T variant="body">{outfit.description}</T>
      </View>

      <View style={styles.summary}>
        {outfit.closet ? (
          <View style={styles.totalBox}>
            <T variant="heading">{t('closet.ownTotal')}</T>
          </View>
        ) : (
          <View style={styles.totalBox}>
            <T variant="label">{t('results.total')}</T>
            <T style={styles.total}>{formatPrice(total, locale)}</T>
          </View>
        )}
        <View style={styles.summaryRight}>
          {budget && (
            <View style={[styles.budget, !budget.ok && styles.budgetOver]}>
              <Ionicons
                name={budget.ok ? 'checkmark-circle' : 'alert-circle'}
                size={15}
                color={budget.ok ? colors.success : colors.accent}
              />
              <T style={[styles.budgetText, !budget.ok && { color: colors.accent }]}>
                {budget.ok ? t('results.budgetOk') : t('results.budgetOver')} ·{' '}
                {t('results.budgetOf', {
                  max: formatPrice(budget.max, locale),
                })}
              </T>
            </View>
          )}
          {outfit.closet ? (
            <Badge label={t('closet.badge')} tone="accent" />
          ) : (
            // Davin 17.12. (F6): „erstellt von Gemini“ nur beim Entwickeln
            __DEV__ && (
              <Badge label={t(`results.by_${outfit.generatedBy}`)} tone={outfit.generatedBy === 'demo' ? 'muted' : 'accent'} />
            )
          )}
        </View>
      </View>

      <View style={styles.actions}>
        <Button
          title={favourite ? t('results.saved') : t('results.save')}
          variant={favourite ? 'secondary' : 'primary'}
          icon={<Ionicons name={favourite ? 'heart' : 'heart-outline'} size={18} color={favourite ? colors.accent : colors.onInk} />}
          onPress={() => (favourite ? removeSaved(favourite.id) : saveOutfit(outfit))}
          style={{ flex: 1 }}
          small
        />
        {onShuffle && (
          <Button
            title={t('results.shuffle')}
            variant="secondary"
            loading={shuffling}
            icon={<Ionicons name="dice-outline" size={18} color={colors.ink} />}
            onPress={onShuffle}
            style={{ flex: 1 }}
            small
          />
        )}
        <Pressable
          onPress={() => {
            tap();
            if (canShareImage) setSharing(true);
            else share();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('results.share')}
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="share-outline" size={20} color={colors.ink} />
        </Pressable>
      </View>
      {/* Daumen hoch/runter (Davin 21.12.): die KI lernt daraus schneller, was gefällt */}
      <View style={styles.rateRow}>
        <T variant="small" style={[{ flex: 1 }, rateShown !== null && { color: colors.accent, fontWeight: '600' }]}>
          {t(rateShown === 1 ? 'results.likedNote' : rateShown === -1 ? 'results.dislikedNote' : 'results.rateQuestion')}
        </T>
        {([1, -1] as const).map((r) => {
          const on = rating === r;
          return (
            <Pressable
              key={r}
              onPress={() => {
                tap();
                rateOutfit(outfit, r);
                setRateNote(on ? null : { id: outfit.id, r });
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(r === 1 ? 'results.like' : 'results.dislike')}
              style={({ pressed }) => [styles.iconBtn, on && styles.iconBtnOn, pressed && { opacity: 0.8 }]}
            >
              <Ionicons
                name={r === 1 ? (on ? 'thumbs-up' : 'thumbs-up-outline') : on ? 'thumbs-down' : 'thumbs-down-outline'}
                size={19}
                color={on ? colors.onInk : colors.ink}
              />
            </Pressable>
          );
        })}
      </View>
      {sharing && (
        <ShareSheet
          outfit={outfit}
          visible={sharing}
          onClose={() => setSharing(false)}
          onShareText={() => {
            setSharing(false);
            share();
          }}
        />
      )}

      <View style={styles.sectionHead}>
        <T variant="title" style={{ fontSize: 21 }}>
          {t('results.overview')}
        </T>
      </View>
      <View style={styles.toggle}>
        {(['flat', 'model'] as const).map((v) => (
          <Pressable
            key={v}
            onPress={() => {
              tap();
              setView(v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: view === v }}
            style={[styles.toggleItem, view === v && styles.toggleItemActive]}
          >
            <T style={[styles.toggleText, view === v && styles.toggleTextActive]}>{t(`tryon.view_${v}`)}</T>
          </Pressable>
        ))}
      </View>
      {view === 'flat' ? (
        <OutfitBoard items={outfit.items} width={pageWidth} numbered={false} onUncuttable={replaceUncuttable} />
      ) : (
        <TryOnView outfit={outfit} width={pageWidth} />
      )}

      <View style={styles.sectionHead}>
        <T variant="title" style={{ fontSize: 21 }}>
          {t('results.piecesTitle')}
        </T>
      </View>
      <PieceList
        items={outfit.items}
        size={outfit.request?.size}
        onSwap={openSwap}
        saving={twinFor}
        onSave={async (from, to) => {
          setPieceNote({ outfitId: outfit.id, text: await swapItem(outfit.id, from, to) });
        }}
      />
      {canAddShoes && (
        <Button
          title={t('results.addShoes')}
          variant="secondary"
          icon={<Ionicons name="add" size={18} color={colors.ink} />}
          onPress={() => openSwap({ ...shoeOptions[0], id: ADD_ITEM_ID })}
        />
      )}
      {!!pieceMessage && (
        <T variant="small" style={{ color: colors.accent, fontWeight: '600' }}>
          {pieceMessage}
        </T>
      )}
      {outfit.closet && <ClosetBuys outfit={outfit} />}

      {onRefine && (
        <Button
          title={t('results.refine')}
          variant="secondary"
          icon={<Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.ink} />}
          onPress={onRefine}
        />
      )}
      {hasLive && (
        <T variant="small" style={styles.disclaimer}>
          {t('results.affiliate')}
        </T>
      )}
      {hasDemo && (
        <T variant="small" style={styles.disclaimer}>
          {t('results.demoProducts')}
        </T>
      )}

      <SwapSheet
        visible={!!swapTarget}
        current={adding ? null : swapTarget}
        alternatives={alternatives}
        onClose={() => {
          setSwapTarget(null);
          setSwapMessage(null);
        }}
        onPick={pick}
        checkingId={checkingId}
        message={swapMessage}
        moreCount={unchecked.length}
        shoes={swapShoes}
        onMore={checkMore}
        loadingMore={loadingMore}
        searching={searching}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { gap: spacing.lg },
    sectionHead: { gap: 2, marginTop: spacing.sm },
    toggle: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      padding: 4,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      alignSelf: 'flex-start',
    },
    toggleItem: { paddingHorizontal: spacing.lg, paddingVertical: 8, borderRadius: radius.pill },
    toggleItemActive: { backgroundColor: colors.ink },
    toggleText: { fontSize: 14, fontWeight: '600', color: colors.ink },
    toggleTextActive: { color: colors.onInk },
    header: { gap: spacing.sm },
    summary: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    totalBox: { gap: 4, flexShrink: 0 },
    summaryRight: { alignItems: 'flex-end', gap: 6, flexShrink: 1, marginLeft: spacing.md },
    total: {
      fontSize: 26,
      lineHeight: 32,
      fontWeight: '800',
      color: colors.ink,
      letterSpacing: -0.5,
    },
    actions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
    rateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: -spacing.xs },
    iconBtnOn: { backgroundColor: colors.ink, borderColor: colors.ink },
    iconBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    disclaimer: { textAlign: 'center', paddingHorizontal: spacing.lg },
    budget: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.successSoft,
      borderRadius: radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    budgetOver: { backgroundColor: colors.accentSoft },
    budgetText: { fontSize: 12, fontWeight: '700', color: colors.success },
  }),
);
