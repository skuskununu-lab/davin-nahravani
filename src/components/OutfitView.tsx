/**
 * Ein Outfit im Detail:
 *  oben Titel, Preis und Knöpfe, dann die Ansicht (Ausgelegt oder Am Model),
 *  darunter die Liste der Teile mit Preis, Shop-Link und "Tauschen".
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { similarCheaper } from '@/services/cheaper';
import { keepDailyChanges } from '@/services/daily';
import { needsSwapOptions, noteShown, searchSwapOptions, shownSoFar, swapChoices, swapList } from '@/services/swapOptions';
import { outfitTotal } from '@/services/products/budget';
import { findMoreOptions } from '@/services/products/moreOptions';
import { checkedVersion, deviceVerdicts, knownVerdict, turnedPhoto } from '@/services/products/photoVerdicts';
import { remoteProvider } from '@/services/products/remote';
import { boughtIn, otherPieces } from '@/services/products/samePiece';
import { inSize } from '@/services/products/sizes';
import { ADD_ITEM_ID, withoutMark } from '@/services/products/types';
import { canShareImage } from '@/utils/shareImage';
import type { Locale, Outfit, Product } from '@/services/types';
import { useApp } from '@/state/AppState';
import { makeStyles, MAX_CONTENT_WIDTH, radius, spacing, useColors } from '@/theme';

import { OutfitBoard } from './OutfitBoard';
import { PieceList } from './PieceList';
import { ShareSheet } from './ShareSheet';
import { SwapSheet } from './SwapSheet';
import { TryOnView } from './TryOnView';
import { Badge, Button, T, formatPrice, tap } from './ui';
import { useCropped, useSubstitute } from './useSubstitute';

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
  const { saveOutfit, removeSaved, favouriteOf, swapItem, addSwapOptions, refreshOutfit, taste, ratings, rateOutfit, looksBeside } = useApp();
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH) - spacing.lg * 2;
  const [swapTarget, setSwapTarget] = useState<Product | null>(null);
  const [view, setView] = useState<'flat' | 'model'>('flat');

  // Tauschen: das Fenster bleibt offen, bis das Foto geprüft ist; passt es nicht, steht es dort (Davin 16.12.: „tauscht einfach nicht“)
  const [checkingId, setCheckingId] = useState<string | null>(null);
  // der Hinweis gehört nur zu dem Teil, bei dem er kam (die Prüfung läuft weiter, wenn man das Fenster schließt)
  const [swapNote, setSwapNote] = useState<{ id: string; text: string } | null>(null);
  const swapMessage = swapNote && swapNote.id === swapTarget?.id ? swapNote.text : null;
  // Hinweis vom letzten Spar-Tipp gehört nur zu dem Outfit, bei dem er kam
  const [pieceNote, setPieceNote] = useState<{ outfitId: string; text: string | null } | null>(null);
  const saving = useRef(false);
  const pieceMessage = pieceNote?.outfitId === outfit.id ? pieceNote.text : null;
  const [rejected, setRejected] = useState<Set<string>>(() => new Set());
  const [verdictTick, setVerdictTick] = useState(0);
  // Teile, für die gerade weitere geprüft werden (man kann inzwischen ein anderes Teil öffnen)
  const [loadingMore, setLoadingMore] = useState<string[]>([]);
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
  // was schon unter den ersten Vorschlägen stand (Stand beim Öffnen, damit sich die offene Liste nicht verschiebt)
  const [shown, setShown] = useState(shownSoFar);
  const openSwap = (p: Product) => {
    setSwapNote(null);
    setShown(shownSoFar());
    setSwapTarget(p);
    const k = `${outfit.id}|${p.slot}`;
    const needed = needsSwapOptions(outfit, p, taste, rejected);
    if (!needed || searched.current.has(k)) return;
    searched.current.add(k);
    const waiting = needed === 'now';
    if (waiting) setSearching(true);
    void searchSwapOptions(outfit, p, remoteProvider(), taste, rejected).then(async (found) => {
      addSwapOptions(outfit.id, p.slot, found);
      if (!waiting) return;
      setSearching(false);
      // steht beim nächsten Tippen immer noch nichts zur Wahl (kein Netz, alle Fotos abgelehnt), wird noch einmal gesucht
      searched.current.delete(k);
      // die passendsten zuerst; ohne Tippen nur 1 Prüf-Paket (ca. 0,5 ct), und keins, wenn genug schon geprüft sind
      if (found.length) await checkMore(found, p, 4);
    });
  };
  // Outfit ohne Schuhe (kein Paar-Foto gefunden): Schuhe aus der geprüften Auswahl hinzufügen (Regel 6i)
  const shoeOptions = outfit.options?.shoes ?? [];
  const canAddShoes = !outfit.items.some((p) => p.slot === 'shoes') && shoeOptions.length > 0;
  const adding = swapTarget?.id === ADD_ITEM_ID;
  // Teile, deren Foto schon einmal durchgefallen ist, gar nicht erst anbieten; schon geprüfte mit ihrem geprüften Foto
  const offered = (p: Product): Product | null => {
    return rejected.has(p.id) ? null : checkedVersion(p);
  };
  // gerade neu gefundene Schuhe stehen ganz oben (sonst tauchen sie irgendwo in der Liste auf)
  const [freshIds, setFreshIds] = useState<string[]>([]);
  // stark gedrehtes Paar (Notlösung): wählbar erst, wenn „Weitere Schuhe prüfen“ es bringt; bis dahin zählt es als ungeprüft
  const lastResort = (p: Product): Product | null => {
    const url = rejected.has(p.id) ? null : turnedPhoto(p);
    if (!url) return null;
    return freshIds.includes(p.id) ? { ...p, imageUrl: withoutMark(url), photoOk: true } : p;
  };
  // Live-Teile in der Tausch-Liste nur mit geprüftem Foto: Schuhe seit 16.12. (nur Paar von vorne), alle anderen Teile
  // seit Davin 21.12. („keine Produkte vorschlagen, wo es keine richtigen Bilder gibt“). Ungeprüfte erst nach „Weitere prüfen“.
  const swapShoes = swapTarget?.slot === 'shoes';
  const { ready: alternatives, open: unchecked } = useMemo(
    () =>
      swapTarget
        ? swapList(
            swapTarget,
            swapChoices(swapTarget, outfit, taste, rejected).flatMap(({ p, points }) => {
              const piece = offered(p) ?? lastResort(p);
              return piece ? [{ p: piece, points }] : [];
            }),
            { fresh: freshIds, shown, elsewhere: boughtIn(looksBeside(outfit.id)) },
          )
        : { ready: [], open: [] },
    // verdictTick: nach „Weitere Schuhe prüfen“ neu rechnen
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [swapTarget, outfit, taste, rejected, verdictTick, freshIds, shown],
  );
  const checkMore = async (open: Product[], target: Product, max?: number) => {
    setLoadingMore((ids) => [...ids, target.id]);
    setSwapNote(null);
    // jedes Ergebnis wird gespeichert und kostet nie wieder; neue Teile stehen sofort oben
    const { found, refused, gone, down } = await findMoreOptions(
      open,
      outfit.request,
      (ids) => {
        setFreshIds((before) => [...ids, ...before]);
        setVerdictTick((n) => n + 1);
      },
      max,
    );
    setLoadingMore((ids) => ids.filter((id) => id !== target.id));
    setRejected((r) => new Set([...r, ...gone]));
    setVerdictTick((n) => n + 1);
    // die App hat von selbst nachgesehen (max) und etwas gefunden: das steht schon da
    if (found && max) return;
    // sagen, was herauskam (vorher passierte scheinbar nichts, Davin 17.12.)
    const kind = target.slot === 'shoes' ? 'Shoes' : 'Pieces';
    const text = found
      ? t(`results.more${kind}Found`, { n: found })
      : down
        ? t('results.photoCheckDown')
        : t(`results.more${kind}None`, { n: refused });
    setSwapNote({ id: target.id, text });
  };
  // Shopfoto lässt sich nicht freistellen: kein gerahmtes Foto (Regel 6p), sondern ein anderes geprüftes Teil
  // derselben Art nehmen, dessen Foto sich freistellen lässt. Kostet nichts (nur schon geprüfte Teile).
  // Gibt es keins, steht unter dem Bild, welches Teil fehlt (sonst sieht das Outfit unvollständig aus, Davin 23.12.).
  const substitute = useSubstitute();
  const replaceCropped = useCropped();
  const [notShown, setNotShown] = useState<string[]>([]);
  const replaceUncuttable = async (p: Product) => {
    if (!(await substitute(outfit, p))) setNotShown((ids) => [...ids, p.id]);
  };
  // Inzwischen ausverkauft oder nicht mehr in der eigenen Größe da (Davin 24.12.): genauso kostenlos ersetzen.
  // Gemerkte Outfits bleiben, wie sie sind; dort steht es beim Teil.
  const kept = !!favouriteOf(outfit);
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (kept) return;
    for (const p of outfit.items) {
      if (p.source === 'own' || !(p.soldOut || inSize(p, outfit.request) === false) || tried.current.has(p.id)) continue;
      tried.current.add(p.id);
      void substitute(outfit, p);
    }
  }, [kept, outfit, substitute]);
  const missingInPicture = outfit.items.filter((p) => notShown.includes(p.id)).map((p) => p.name[locale]);
  // Spar-Tipp bei Live-Teilen nur mit geprüftem Foto (Schuhe: Paar von vorne) – nie ein Teil ohne richtiges Bild vorschlagen
  const twinFor = (p: Product) =>
    similarCheaper(p, outfit, taste, (q) => {
      // nie ein Teil aus einem der anderen Outfits
      if (!otherPieces([q], boughtIn(looksBeside(outfit.id))).length) return null;
      if (p.source !== 'channel3') return q;
      const c = offered(q);
      return c?.photoOk ? c : null;
    });
  const pick = async (p: Product) => {
    if (!swapTarget || checkingId) return;
    const target = swapTarget;
    setSwapNote(null);
    setCheckingId(p.id);
    const problem = await swapItem(outfit, target, p);
    setCheckingId(null);
    if (!problem) {
      noteShown(target, alternatives);
      // inzwischen für ein anderes Teil geöffnet: dann offen lassen
      setSwapTarget((now) => (now?.id === target.id ? null : now));
      return;
    }
    setSwapNote({ id: target.id, text: problem });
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
        <T variant="title">{outfit.title}</T>
        <T variant="body">{outfit.description}</T>
      </View>

      <View style={styles.summary}>
        <T style={styles.total}>{outfit.closet ? t('closet.ownTotal') : formatPrice(total, locale)}</T>
        {budget && (
          <T style={[styles.budgetText, !budget.ok && { color: colors.accent }]}>
            {budget.ok ? t('results.budgetOk') : t('results.budgetOver')} ·{' '}
            {t('results.budgetOf', {
              max: formatPrice(budget.max, locale),
            })}
          </T>
        )}
        {/* Davin 17.12. (F6): „erstellt von Gemini“ nur beim Entwickeln */}
        {__DEV__ && !outfit.closet && (
          <Badge label={t(`results.by_${outfit.generatedBy}`)} tone={outfit.generatedBy === 'demo' ? 'muted' : 'accent'} />
        )}
      </View>

      <View style={styles.actions}>
        <Button
          title={favourite ? t('results.saved') : t('results.save')}
          variant={favourite ? 'secondary' : 'primary'}
          icon={
            <Ionicons name={favourite ? 'heart' : 'heart-outline'} size={18} color={favourite ? colors.accent : colors.onInk} />
          }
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

      <View style={styles.toggle}>
        {(['flat', 'model'] as const).map((v) => (
          <Pressable
            key={v}
            onPress={() => {
              tap();
              setView(v);
              setNotShown([]); // das Bild versucht es beim nächsten Anzeigen noch einmal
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
        <View style={{ gap: spacing.sm }}>
          <OutfitBoard items={outfit.items} width={pageWidth} numbered={false} onUncuttable={replaceUncuttable} onCropped={replaceCropped(outfit)} />
          {missingInPicture.map((name) => (
            <T key={name} variant="small">
              {t('results.notInPicture', { name })}
            </T>
          ))}
        </View>
      ) : (
        <TryOnView outfit={outfit} width={pageWidth} />
      )}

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

      <PieceList
        items={outfit.items}
        wish={outfit.request}
        onSwap={openSwap}
        saving={twinFor}
        onSave={async (from, to) => {
          if (saving.current) return; // doppelt getippt
          saving.current = true;
          const text = await swapItem(outfit, from, to);
          saving.current = false;
          setPieceNote({ outfitId: outfit.id, text });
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
          if (swapTarget) noteShown(swapTarget, alternatives);
          setSwapTarget(null);
          setSwapNote(null);
        }}
        onPick={pick}
        checkingId={checkingId}
        message={swapMessage}
        moreCount={unchecked.length}
        shoes={swapShoes}
        onMore={() => swapTarget && checkMore(unchecked, swapTarget)}
        loadingMore={!!swapTarget && loadingMore.includes(swapTarget.id)}
        searching={searching}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { gap: spacing.lg },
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
    summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.md },
    total: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.ink, letterSpacing: -0.3 },
    actions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
    rateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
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
    budgetText: { fontSize: 13, fontWeight: '600', color: colors.success },
  }),
);
