/**
 * Zentraler Zustand der App: wer angemeldet ist, Formular, Chat, Outfits,
 * gespeicherte Outfits, eigener Kleiderschrank und das gelernte Stil-Profil.
 *
 * Formular und Chat sind unabhängig:
 *  - Das Formular baut Outfits genau nach deinen Angaben.
 *  - Der Chat startet mit deinen Formular-Angaben, aber was du im Chat
 *    sagst, gilt vor dem Formular – und das Formular bleibt unverändert.
 */
import { AppState as DeviceAppState, Platform } from 'react-native';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { COLORS } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import i18n, { deviceLocale } from '@/i18n';
import {
  askStylist,
  budgetAskTexts,
  checkPhoto,
  fetchServerStatus,
  type OwnItemPayload,
  type StylistResponseBody,
} from '@/services/ai';
import { euroText, outfitTotal, raisedBudget } from '@/services/products/budget';
import type { BudgetAsk } from '@/services/ai/protocol';
import { newId } from '@/services/ai/engine';
import { adoptGuestData, deleteAccountRemote, mergeById, pushAccount, syncAccount, toBlob } from '@/services/account/sync';
import { clearSessionToken } from '@/services/account/token';
import { appleCodeForDeletion } from '@/services/auth';
import { ownedTypes } from '@/services/ai/intent';
import { buildClosetOutfits } from '@/services/closet';
import { wardrobeFor } from '@/services/ownPieces';
import { localDay, rememberForDaily } from '@/services/daily';
import { withStyleWords } from '@/services/niches';
import { smallTalk } from '@/services/smallTalk';
import { track } from '@/services/stats';
import { forgetBadLinks } from '@/services/products/badLinks';
import { applyFresh, fetchFresh, freshOutfit, needsRefresh, type Fresh } from '@/services/products/fresh';
import { forgetVerdicts } from '@/services/products/photoVerdicts';
import { completeLook } from '@/services/products/pieceKind';
import { remoteProvider } from '@/services/products/remote';
import { piecesApart, showable } from '@/services/products/substitute';
import { ADD_ITEM_ID } from '@/services/products/types';
import { clearAdminCode } from '@/services/admin';
import { addFavourite, favouritesToStore, findFavourite } from '@/services/favourites';
import { forgetTryOns, pinTryOns, tryOnKey } from '@/services/tryon/tryonCache';
import { restBudget, restoreOwnAndWished, toggleWishList, wishPayload, type WishItem } from '@/services/wishlist';
import {
  learnFromChoices,
  learnFromLooks,
  learnFromProducts,
  learnFromRating,
  learnFromSave,
  learnFromSwap,
  learnFromText,
  type Rating,
} from '@/services/taste';
import { changedSince, keepEdits, withRaisedBudget } from '@/state/looks';
import { prepareFirst, prepareRest } from '@/state/prepareImages';
import { startProgress, type ProgressStep } from '@/state/progress';
import { createRunGuard } from '@/state/runGuard';
import {
  MAX_CHAT_PHOTOS,
  MAX_REF_PHOTOS,
  defaultRequest,
  emptyPreferences,
  emptyTaste,
  normalizeRequest,
  type ChatMessage,
  type Locale,
  type Outfit,
  type OutfitRequest,
  type Preferences,
  type Product,
  type ReferenceImage,
  type Slot,
  type TasteProfile,
  type User,
  type WardrobeItem,
} from '@/services/types';
import { setHapticsEnabled } from '@/components/ui';
import { cutoutKeysOf, pinCutouts } from '@/utils/cutoutPins';
import { base64FromDataUri } from '@/utils/images';

import { keys, loadJson, loadJsonSplit, removeAllAppData, removeKey, saveJson, saveJsonSplit } from './storage';

export type AiMode = 'claude' | 'gemini' | 'demo' | 'offline' | 'unknown';

/** Läuft eine echte KI (Claude oder Gemini)? */
export const isRealAi = (mode: AiMode) => mode === 'claude' || mode === 'gemini';
export type ProductMode = 'channel3' | 'demo';

/** offene Budget-Frage mit allem, was man nach dem „Ja“ zum Suchen braucht */
type OpenAsk = BudgetAsk & Required<Pick<Round, 'request' | 'images' | 'history' | 'wishItems'>>;

/** Was der Stylist für eine Runde bekommt; „Neu mischen“ fragt mit genau demselben noch einmal */
interface Round {
  request: OutfitRequest;
  message?: string;
  images?: ReferenceImage[];
  /** nur im Chat: was davor gesagt wurde */
  history?: { role: 'user' | 'assistant'; text: string }[];
  ownIds?: string[];
  /** Teil von der Merkliste, um das die Outfits gebaut werden */
  wishItems?: Product[];
}

/** Meldungen des Ablaufs → Schritt im Fortschritts-Balken */
const PROGRESS_STEP: Record<'search' | 'photos' | 'looks', ProgressStep> = {
  search: 'search',
  photos: 'check',
  looks: 'build',
};

/** Allgemeine Einstellungen (für alle Konten auf dem Gerät) */
/** Outfit, in dem getauscht wird; mit `items` achtet die App auf den aktuellen Preis */
type SwapTarget = Pick<Outfit, 'id' | 'request'> & Partial<Pick<Outfit, 'items'>>;

export interface AppSettings {
  haptics: boolean;
}

export type { WishItem };

interface AppState {
  ready: boolean;
  user: User | null;
  locale: Locale;
  /** Formular auf der Startseite */
  request: OutfitRequest;
  /** Wünsche im Chat (null = noch nichts im Chat gesagt → Formular gilt) */
  chatRequest: OutfitRequest | null;
  /** zuletzt erstellte Outfits (auch nach einem Neustart der App) */
  outfits: Outfit[];
  messages: ChatMessage[];
  saved: Outfit[];
  /** Merkliste: einzelne Teile aus Outfits (Davin 20.12.) */
  wishlist: WishItem[];
  /** Daumen hoch/runter je Outfit (Davin 21.12.) */
  ratings: Record<string, Rating>;
  wardrobe: WardrobeItem[];
  /** aktive Referenzfotos im Chat – gehen bei jeder Nachricht mit */
  chatRefs: ReferenceImage[];
  /** eigene Teile, um die der Chat gerade Outfits baut */
  chatOwnIds: string[];
  taste: TasteProfile;
  busy: boolean;
  aiMode: AiMode;
  productMode: ProductMode;
  tryOnReady: boolean;
  lastNotice: string | null;
  /** Outfit 1 wird schon gezeigt, so viele Looks kommen noch („kommt gleich“) */
  pendingLooks: number;
  /** kein Outfit im Budget: offene Frage „Budget um bis zu 10 % erhöhen?“ (Davin 21.12.) */
  budgetAsk: BudgetAsk | null;
  /** Antwort auf die Budget-Frage: true = um bis zu 10 % erhöhen. Gibt zurück, ob Outfits da sind. */
  answerBudgetAsk(yes: boolean): Promise<boolean>;
  /** eigene Vorlieben aus den Einstellungen */
  preferences: Preferences;
  /** Stil-Quiz beim ersten Start erledigt? */
  onboarded: boolean;
  /** Referenzfotos auf der Startseite (gehen bei „Outfits erstellen" mit) */
  formRefs: ReferenceImage[];
  settings: AppSettings;

  signIn(user: User): Promise<void>;
  signOut(): Promise<void>;
  setLocale(locale: Locale): void;
  updateRequest(patch: Partial<OutfitRequest>): void;
  resetRequest(): void;
  /** onFirst: Outfit 1 ist schon fertig (die anderen kommen noch) – z. B. schon zur Ergebnis-Seite wechseln */
  createOutfits(override?: Partial<OutfitRequest>, onFirst?: () => void): Promise<boolean>;
  /** "Neu mischen": neue Outfits mit denselben Wünschen wie beim letzten Mal (Formular oder Chat) oder wie bei `like` */
  shuffleOutfits(like?: Outfit | null, onFirst?: () => void): Promise<boolean>;
  /** geöffnetes „Outfit des Tages“ (/results?today=1); `outfits` sind immer die zuletzt erstellten */
  today: Outfit | null;
  showDaily(outfit: Outfit): void;
  /** neue Fassung des „Outfit des Tages“ (z. B. andere Größe); hat man es inzwischen selbst geändert, bleibt es so */
  updateDaily(before: Outfit | null, outfit: Outfit): void;
  /** vor dem Öffnen der zuletzt erstellten Outfits: eine offene Budget-Frage oder alte Meldung verdeckt sie nicht */
  showLastLooks(): void;
  sendChat(text: string, newImages?: ReferenceImage[]): Promise<void>;
  removeChatRef(uri: string): void;
  newChat(): void;
  startWardrobeChat(itemIds: string[]): Promise<void>;
  /** Outfits nur aus dem eigenen Schrank; `previous` = gerade gezeigte (für „Neu mischen“) */
  createClosetOutfits(previous?: Outfit[]): Promise<{ ok: boolean; missing: Slot[] }>;
  removeChatOwnItem(id: string): void;
  saveOutfit(outfit: Outfit): void;
  removeSaved(outfitId: string): void;
  restoreSaved(outfit: Outfit, index: number): void;
  /** der gespeicherte Favorit zu diesem Outfit (gleiche ID oder gleiche Teile) */
  favouriteOf(outfit: Outfit): Outfit | undefined;
  /** Teil auf die Merkliste setzen oder wieder herunternehmen */
  toggleWish(product: Product): void;
  isWished(productId: string): boolean;
  /** 3 neue Outfits rund um ein Teil von der Merkliste */
  outfitsWithPiece(product: Product): Promise<boolean>;
  /** tauscht ein Teil; gibt bei Erfolg null zurück, sonst den Grund (z. B. kein Paar-Foto) */
  /** learn: false = automatischer Tausch (z. B. Foto ließ sich nicht freistellen), nicht als Geschmack merken */
  swapItem(outfit: SwapTarget, oldItem: Product, newItem: Product, opts?: { learn?: boolean }): Promise<string | null>;
  /** Daumen hoch (1) / runter (-1); dieselbe Bewertung noch mal = zurücknehmen. Die KI lernt daraus den Geschmack. */
  rateOutfit(outfit: Outfit, rating: 1 | -1): void;
  /** nachgeladene Tausch-Auswahl an ein Outfit hängen (z. B. Outfit des Tages ohne Tausch-Listen) */
  addSwapOptions(outfitId: string, slot: Slot, products: Product[]): void;
  /** Preis und Verfügbarkeit der angezeigten Teile nachsehen (kostenlos, im Hintergrund, Fehler ändern nichts) */
  refreshOutfit(outfit: Outfit): Promise<void>;
  /** neuer Stand (Preis, Link, ausverkauft) für ein Teil – überall, wo es vorkommt */
  updateProduct(productId: string, fresh: Fresh): void;
  /** Merkliste: Preise und Verfügbarkeit nachsehen (kostenlos, höchstens 24 auf einmal) */
  refreshWishlist(): Promise<void>;
  findOutfit(outfitId: string): Outfit | undefined;
  /** die anderen Outfits derselben Auswahl, neuester Stand (leer: es ist nicht in der aktuellen Auswahl) */
  looksBeside(outfitId: string): Outfit[];
  resetTaste(): void;
  addWardrobeItem(item: WardrobeItem): void;
  updateWardrobeItem(id: string, patch: Partial<WardrobeItem>): void;
  removeWardrobeItem(id: string): void;
  setPreferences(patch: Partial<Preferences>): void;
  /** Stil-Quiz abschließen: Angaben ins Formular, Vorlieben + Fotos speichern */
  completeOnboarding(form: Partial<OutfitRequest>, prefs: Partial<Preferences>, refs: ReferenceImage[]): void;
  addFormRefs(refs: ReferenceImage[]): void;
  removeFormRef(uri: string): void;
  updateSettings(patch: Partial<AppSettings>): void;
  /** Konto und alle Daten auf diesem Gerät löschen */
  deleteAllData(): Promise<void>;
  /** Apple-/Google-Konto ganz löschen (Cloud + Gerät). 'cancelled' = Apple-Bestätigung abgebrochen */
  deleteAccount(): Promise<'ok' | 'failed' | 'cancelled'>;
}

const Ctx = createContext<AppState | null>(null);

function welcomeMessage(): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    text: i18n.t('chat.welcome'),
    createdAt: Date.now(),
  };
}

function assistantMessage(result: StylistResponseBody): ChatMessage {
  return {
    id: newId('msg'),
    role: 'assistant',
    // Hinweis nicht doppelt zeigen (Tageslimit: Antwort und Hinweis sind derselbe Satz); ohne Outfits ist die Antwort leer
    text: [...new Set([result.reply, result.notice])].filter(Boolean).join('\n\n'),
    outfitIds: result.outfits.map((o) => o.id),
    suggestions: result.suggestions,
    createdAt: Date.now(),
  };
}

/** Eigene Teile aus einer Chat-Nachricht mit Foto ("mit meinen Schuhen" + Foto). */
function ownFromChat(text: string, images: ReferenceImage[], wardrobe: WardrobeItem[], ownIds: string[]): WardrobeItem[] {
  const photos = images.filter((i) => i.base64);
  if (!photos.length) return [];
  const taken = new Set(wardrobe.filter((w) => ownIds.includes(w.id)).map((w) => w.slot));
  const items: WardrobeItem[] = [];
  ownedTypes(text).forEach(({ type, color }, i) => {
    const info = GARMENTS[type];
    const photo = photos[Math.min(i, photos.length - 1)];
    if (taken.has(info.slot)) return;
    taken.add(info.slot);
    const c = COLORS[color ?? ''] ?? null;
    const name = (l: Locale) => `${info.name[l].split(' / ')[0]}${c ? ` (${c.name[l]})` : ''}`;
    items.push({
      id: newId('own'),
      name: { de: name('de'), en: name('en') },
      brand: '',
      slot: info.slot,
      type,
      gender: 'unisex',
      colorName: c?.name ?? { de: '', en: '' },
      colorHex: c?.hex ?? '#9C968E',
      fabrics: [],
      warmth: info.warmth,
      formality: info.formality,
      styles: [],
      occasions: [],
      price: 0,
      currency: 'EUR',
      tier: 'mid',
      shop: '',
      url: '',
      source: 'own',
      imageUrl: `data:${photo.mimeType ?? 'image/jpeg'};base64,${photo.base64}`,
      addedAt: Date.now(),
      fit: 'regular',
    });
  });
  return items;
}

function toPayload(item: WardrobeItem): OwnItemPayload {
  const { imageUrl, addedAt: _addedAt, ...rest } = item;
  return { ...rest, imageBase64: base64FromDataUri(imageUrl) };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [locale, setLocaleState] = useState<Locale>(deviceLocale());
  const [request, setRequest] = useState<OutfitRequest>(defaultRequest());
  const [chatRequest, setChatRequest] = useState<OutfitRequest | null>(null);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  // Eigener Platz für das „Outfit des Tages“: in `outfits` liegen immer nur die zuletzt erstellten Outfits,
  // sonst zeigt „Ansehen“ das falsche Outfit (Davin 22.12.)
  const [today, setToday] = useState<Outfit | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage()]);
  const [saved, setSaved] = useState<Outfit[]>([]);
  const [wishlist, setWishlist] = useState<WishItem[]>([]);
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [chatRefs, setChatRefs] = useState<ReferenceImage[]>([]);
  const [chatOwnIds, setChatOwnIds] = useState<string[]>([]);
  const [taste, setTaste] = useState<TasteProfile>(emptyTaste());
  const [busy, setBusy] = useState(false);
  // immer nur eine KI-Anfrage gleichzeitig; nach Abmelden/Löschen zählt ihr Ergebnis nicht mehr
  const [runs] = useState(() => createRunGuard(setBusy));
  const [aiMode, setAiMode] = useState<AiMode>('unknown');
  const [productMode, setProductMode] = useState<ProductMode>('demo');
  const [tryOnReady, setTryOnReady] = useState(false);
  const [lastNotice, setLastNotice] = useState<string | null>(null);
  /** Outfit 1 wird schon gezeigt, so viele Looks kommen noch („kommt gleich“) */
  const [pendingLooks, setPendingLooks] = useState(0);
  const askRef = useRef<OpenAsk | null>(null);
  const [budgetAsk, setBudgetAsk] = useState<OpenAsk | null>(null);
  const [preferences, setPreferencesState] = useState<Preferences>(emptyPreferences());
  const [onboarded, setOnboarded] = useState(true);
  const [formRefs, setFormRefs] = useState<ReferenceImage[]>([]);
  const [settings, setSettings] = useState<AppSettings>({ haptics: true });
  // Konto: erst nach dem ersten Abgleich mit der Cloud wird hochgeladen (sonst überschreibt ein leeres Handy die Cloud)
  const [cloudReady, setCloudReady] = useState(false);
  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Immer die aktuellen Werte in async-Funktionen benutzen
  /** Runde der gezeigten Outfits (nach einem Neustart nur die Wünsche) */
  const lastRound = useRef<Round | null>(null);
  /** Formular bei der letzten Chat-Nachricht */
  const formAtChat = useRef<OutfitRequest | null>(null);
  const latest = useRef({
    request,
    chatRequest,
    messages,
    taste,
    locale,
    wardrobe,
    chatRefs,
    chatOwnIds,
    preferences,
    formRefs,
    outfits,
  });
  useEffect(() => {
    latest.current = {
      request: withStyleWords(request, (s) => i18n.t(`styles.${s}`)),
      chatRequest,
      messages,
      taste,
      locale,
      wardrobe,
      chatRefs,
      chatOwnIds,
      preferences,
      formRefs,
      outfits,
    };
  }, [request, chatRequest, messages, taste, locale, wardrobe, chatRefs, chatOwnIds, preferences, formRefs, outfits]);

  // ---- Start: gespeicherte Daten laden ----
  useEffect(() => {
    track('app_open');
    (async () => {
      const storedLocale = await loadJson<Locale | null>(keys.locale, null);
      if (storedLocale) {
        setLocaleState(storedLocale);
        await i18n.changeLanguage(storedLocale);
      }
      const storedSettings = await loadJson<AppSettings>(keys.settings, { haptics: true });
      setSettings(storedSettings);
      setHapticsEnabled(storedSettings.haptics);
      const storedUser = await loadJson<User | null>(keys.user, null);
      const apply = storedUser ? await readUserData(storedUser) : null;
      apply?.();
      setUser(storedUser);
      setMessages([welcomeMessage()]);
      setReady(true);
      // Konto: im Hintergrund mit der Cloud abgleichen (neue Outfits von einem anderen Handy dazunehmen)
      if (storedUser && storedUser.provider !== 'demo') {
        const merged = await syncAccount(storedUser.id);
        if (merged && userRef.current?.id === storedUser.id) {
          setSaved((prev) => mergeById(prev, merged.saved));
          setWishlist((prev) => mergeById(prev, merged.wishlist));
          if (merged.onboarded) setOnboarded(true);
          setCloudReady(true);
        }
      }
    })();
  }, []);

  // Was der Server gerade kann. Ohne Netz gestartet → beim Zurückkommen in die App noch einmal fragen,
  // sonst fehlen Outfit des Tages und „Am Model“ bis zum nächsten Neustart (Davin 23.12.: App nach Fehlern durchsehen)
  const statusKnown = aiMode !== 'unknown' && aiMode !== 'offline';
  useEffect(() => {
    if (statusKnown) return;
    const ask = () =>
      fetchServerStatus().then((s) => {
        setAiMode(s.ai);
        setProductMode(s.products);
        setTryOnReady(s.tryon);
      });
    void ask();
    const sub = DeviceAppState.addEventListener('change', (state) => state === 'active' && void ask());
    return () => sub.remove();
  }, [statusKnown]);

  /**
   * Erst alles lesen, dann in einem Schritt zusammen mit dem Nutzer setzen (Davin 22.12., Phase 3): sonst speichern die
   * Effekte unten beim Wechsel Gast → Konto die Daten des Kontos kurz unter dem Gast ab.
   */
  async function readUserData(u: User) {
    const savedOutfits = await loadJsonSplit<Outfit[]>(keys.saved(u.id), []);
    const data = {
      saved: savedOutfits,
      // unvollständige Outfits aus älteren Fassungen (z. B. zwei Paar Schuhe) nicht mehr zeigen; Gespeichertes bleibt unberührt
      looks: (await loadJsonSplit<Outfit[]>(keys.looks(u.id), [])).filter(
        (o) => o.items.every((p) => p.source === 'own') || completeLook(o.items, o.request.slots),
      ),
      wishlist: await loadJson<WishItem[]>(keys.wishlist(u.id), []),
      ratings: await loadJson<Record<string, Rating>>(keys.ratings(u.id), {}),
      taste: await loadJson<TasteProfile>(keys.taste(u.id), emptyTaste()),
      wardrobe: await loadJsonSplit<WardrobeItem[]>(keys.wardrobe(u.id), []),
      preferences: { ...emptyPreferences(), ...(await loadJson<Partial<Preferences>>(keys.prefs(u.id), {})) },
      // die Bild-Datei liegt nur im Zwischenspeicher (kann beim nächsten Start weg sein) → Vorschau aus dem gespeicherten Foto
      formRefs: (await loadJsonSplit<ReferenceImage[]>(keys.formRefs(u.id), [])).map((r) =>
        r.base64 ? { ...r, uri: `data:${r.mimeType ?? 'image/jpeg'};base64,${r.base64}` } : r,
      ),
      // „Budget pro Teil“ gibt es im Formular nicht mehr
      request: normalizeRequest({
        ...(await loadJson<Partial<OutfitRequest> | null>(keys.form(u.id), null)),
        maxItemPrice: null,
      }),
      // Wer schon Outfits gespeichert hat, ist kein neuer Nutzer → kein Quiz mehr
      onboarded: (await loadJson<boolean | null>(keys.onboarded(u.id), null)) ?? savedOutfits.length > 0,
    };
    return () => {
      setSaved(data.saved);
      setOutfits(data.looks);
      setToday(null);
      const shown = data.looks[0]?.request;
      lastRound.current = shown ? { request: shown, images: data.formRefs } : null;
      setWishlist(data.wishlist);
      setRatings(data.ratings);
      setTaste(data.taste);
      setWardrobe(data.wardrobe);
      setPreferencesState(data.preferences);
      setFormRefs(data.formRefs);
      setRequest(data.request);
      setOnboarded(data.onboarded);
    };
  }

  // ---- Speichern, wenn sich etwas ändert ----
  useEffect(() => {
    if (ready && user) saveJsonSplit(keys.saved(user.id), favouritesToStore(saved));
  }, [saved, user, ready]);
  // Zuletzt erstellte Outfits: bleiben da, auch wenn die App geschlossen wird (Davin 22.12., Phase 3)
  useEffect(() => {
    if (ready && user) saveJsonSplit(keys.looks(user.id), favouritesToStore(outfits));
  }, [outfits, user, ready]);
  // freigestellte Bilder gespeicherter Outfits auf dem Handy behalten (keyedImage.native.ts)
  useEffect(() => {
    if (!ready) return;
    pinCutouts('saved', cutoutKeysOf(saved.flatMap((o) => o.items)));
    // Am-Model-Fotos der Favoriten nicht wegräumen (sonst müsste das Foto neu bezahlt werden)
    pinTryOns(saved.map(tryOnKey));
  }, [saved, ready]);
  useEffect(() => {
    if (ready && user) saveJson(keys.wishlist(user.id), wishlist);
  }, [wishlist, user, ready]);
  useEffect(() => {
    if (ready && user) saveJson(keys.ratings(user.id), ratings);
  }, [ratings, user, ready]);
  useEffect(() => {
    if (ready && user) saveJson(keys.taste(user.id), taste);
  }, [taste, user, ready]);
  useEffect(() => {
    if (ready && user) saveJsonSplit(keys.wardrobe(user.id), wardrobe);
  }, [wardrobe, user, ready]);
  useEffect(() => {
    if (ready && user) saveJson(keys.prefs(user.id), preferences);
  }, [preferences, user, ready]);
  useEffect(() => {
    if (ready && user) saveJsonSplit(keys.formRefs(user.id), formRefs.map((r) => (r.base64 ? { ...r, uri: '' } : r)));
  }, [formRefs, user, ready]);
  useEffect(() => {
    // Formular merken (ohne eigene Teile – die können gelöscht werden)
    if (ready && user) saveJson(keys.form(user.id), { ...request, ownItemIds: [] });
  }, [request, user, ready]);

  const resetChatState = useCallback(() => {
    setMessages([welcomeMessage()]);
    setChatRequest(null);
    setChatRefs([]);
    setChatOwnIds([]);
  }, []);

  const signIn = useCallback(async (u: User) => {
    // Gast → Konto: alles vom Gast übernehmen (Outfits, Merkliste, Schrank, Vorlieben), nichts geht verloren.
    // Ohne Gast-Daten passiert nichts.
    if (u.provider !== 'demo') await adoptGuestData(u.id);
    // Name vom ersten Apple-Login behalten (Apple schickt ihn nur einmal)
    const known = await loadJson<User | null>(keys.user, null);
    const user = !u.name && known?.id === u.id ? { ...u, name: known.name } : u;
    await saveJson(keys.user, user);
    track(user.provider === 'apple' ? 'login_apple' : user.provider === 'google' ? 'login_google' : 'login_guest');
    const synced = user.provider !== 'demo' ? await syncAccount(user.id) : null;
    const apply = await readUserData(user);
    apply();
    // „Als Gast“ startet immer mit den Startfragen
    if (user.provider === 'demo') setOnboarded(false);
    setCloudReady(!!synced);
    setUser(user);
  }, []);

  const signOut = useCallback(async () => {
    // eine laufende Anfrage gehört noch zum alten Nutzer → ihr Ergebnis kommt nicht mehr an
    runs.drop();
    setPendingLooks(0);
    await removeKey(keys.user);
    await clearSessionToken();
    setCloudReady(false);
    setUser(null);
    setSaved([]);
    setWishlist([]);
    setRatings({});
    setWardrobe([]);
    setTaste(emptyTaste());
    setOutfits([]);
    setToday(null);
    askRef.current = null;
    setBudgetAsk(null);
    lastRound.current = null;
    setRequest(defaultRequest());
    setPreferencesState(emptyPreferences());
    setFormRefs([]);
    setOnboarded(true);
    resetChatState();
  }, [resetChatState, runs]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    i18n.changeLanguage(l);
    saveJson(keys.locale, l);
    setMessages((prev) => prev.map((m) => (m.id === 'welcome' ? welcomeMessage() : m)));
  }, []);

  const updateRequest = useCallback((patch: Partial<OutfitRequest>) => {
    setRequest((r) => ({ ...r, ...patch }));
  }, []);

  const resetRequest = useCallback(() => {
    setRequest((r) => ({ ...defaultRequest(), gender: r.gender }));
  }, []);

  /** gemeinsamer Weg für Formular und Chat */
  const runStylist = useCallback(
    async (
      opts: Round & {
        askFirst?: boolean;
        /** Budget schon nach „Ja“ um bis zu 10 % erhöht → nicht noch einmal fragen */
        budgetRaised?: boolean;
        /** Outfit 1 zuerst zeigen (Formular, Neu mischen); wird aufgerufen, sobald es mit allen Bildern da ist */
        onFirst?: () => void;
      },
    ): Promise<StylistResponseBody | null> => {
      // null = Anfrage zählt nicht mehr (z. B. inzwischen abgemeldet)
      const run = runs.current();
      const progress = startProgress();
      const { taste: tst, locale: loc, wardrobe: wr, preferences: prefs } = latest.current;
      const images = (opts.images ?? [])
        .filter((i) => i.base64)
        .map((i) => ({
          base64: i.base64!,
          mimeType: i.mimeType ?? 'image/jpeg',
        }));
      const ownIds = opts.ownIds ?? opts.request.ownItemIds ?? [];
      const ownItems = wr.filter((w) => ownIds.includes(w.id));
      const wishItems = opts.wishItems ?? [];
      const fromWardrobe = wardrobeFor({ ...opts.request, ownItemIds: ownIds, preferences: prefs }, wr, tst);
      const restore = (list: Outfit[]) =>
        restoreOwnAndWished(list, wr, wishItems, wishItems.length ? opts.request.maxBudget : undefined);
      // Outfit 1 zuerst (Davin 21.12. abends): Look 2 und 3 stehen als „kommt gleich“ da. Gezeigt wird erst, wenn die
      // Bilder von Look 1 da sind (Davin 24.12.); was in der Zeit noch fertig wird, kommt gleich mit.
      // fertige Looks: sofort zeigen; ein Tausch in der Zwischenzeit bleibt
      let early: Outfit[] = [];
      let ready: Outfit[] = [];
      let coming = 0;
      let opening: Promise<void> | null = null;
      const put = () => {
        const before = early;
        const list = ready;
        early = list;
        const shownIds = before.map((o) => o.id);
        setOutfits((shown) => piecesApart(keepEdits(shown, before, list), shownIds, tst));
        setPendingLooks(coming);
      };
      const show = (list: Outfit[], pending: number): Promise<void> => {
        ready = list;
        coming = pending;
        if (early.length) put();
        return (opening ??= prepareFirst(list[0], progress).then(() => {
          if (!runs.isCurrent(run)) return;
          put();
          setLastNotice(null);
          // eine alte Budget-Frage darf den neuen Look nicht verdecken
          askRef.current = null;
          setBudgetAsk(null);
          progress.finish('images');
          opts.onFirst?.();
        }));
      };
      const showFirst = opts.onFirst
        ? (first: Outfit[], pending: number) => {
            const restored = restore(first);
            if (restored.length && runs.isCurrent(run)) void show(restored, pending);
          }
        : undefined;
      const result = await askStylist(
        {
          locale: loc,
          request: {
            ...opts.request,
            // gemerktes Teil kostet Geld → der Stylist bekommt nur den Rest des Budgets
            ...(wishItems.length ? { maxBudget: restBudget(opts.request.maxBudget, wishItems) } : {}),
            ownItemIds: [...ownItems.map((w) => w.id), ...wishItems.map((p) => p.id)],
            preferences: prefs,
          },
          message: opts.message,
          history: opts.history,
          images,
          ownItems: [...ownItems.map(toPayload), ...wishItems.map(wishPayload)],
          // Schalter „Meinen Kleiderschrank einbeziehen“: nur Text, die Fotos bleiben auf dem Handy
          ...(fromWardrobe.length && { wardrobe: fromWardrobe.map((w) => ({ ...toPayload(w), imageBase64: undefined })) }),
          askFirst: opts.askFirst,
          taste: tst,
          seed: Date.now(),
          budgetRaised: opts.budgetRaised,
        },
        showFirst,
        (e) => {
          if (e.stage === 'plan') progress.finish('style');
          else progress.step(PROGRESS_STEP[e.stage], e.done, e.total);
        },
        // die noch nicht gezeigten zuerst
        latest.current.outfits
          .flatMap((o) => [...(o.options?.shoes ?? []), ...o.items])
          .filter((p) => p.slot === 'shoes' && p.source === 'channel3' && p.photoOk),
      )
        .catch((error) => {
          progress.stop();
          throw error;
        })
        .finally(() => {
          coming = 0;
          if (runs.isCurrent(run)) setPendingLooks(0);
        });
      // Eigene Teile kommen ohne Foto zurück – das Foto liegt ja auf dem Handy
      // Teile von der Merkliste wieder als echtes Shop-Teil einsetzen (Foto, Link, Preis) und Preis neu rechnen
      const withOwnPhotos = restore(result.outfits);
      if (runs.isCurrent(run)) {
        if (withOwnPhotos.length) await show(withOwnPhotos, 0);
        else await opening;
      }
      if (!runs.isCurrent(run)) {
        progress.stop();
        return null;
      }
      if (!early.length) progress.stop();
      prepareRest(withOwnPhotos);
      // die Anfrage, wie die Person sie gestellt hat (mit dem, was der Chat verstanden hat; ohne den Umweg der Merkliste)
      const asked: OutfitRequest = wishItems.length
        ? {
            ...result.request,
            maxBudget: opts.request.maxBudget,
            ownItemIds: (result.request.ownItemIds ?? []).filter((id) => !wishItems.some((w) => w.id === id)),
          }
        : result.request;
      // Budget-Frage: nur die neueste Anfrage zählt. Mit gemerktem Teil geht es um das ganze Budget, nicht um den Rest.
      const wholeBudget = wishItems.length ? opts.request.maxBudget : null;
      const nextAsk: OpenAsk | null = result.budgetAsk
        ? {
            ...result.budgetAsk,
            ...(wholeBudget ? { max: wholeBudget, raised: raisedBudget(wholeBudget) } : {}),
            outfits: restore(result.budgetAsk.outfits),
            request: asked,
            images: opts.images ?? [],
            history: opts.history ?? [],
            wishItems,
          }
        : null;
      askRef.current = nextAsk;
      setBudgetAsk(nextAsk);
      if (withOwnPhotos.length) {
        const { request: wished, message, images: photos, history, ownIds: mine } = opts;
        lastRound.current = { request: wished, message, images: photos, history, ownIds: mine, wishItems };
        // auf neuen Fotos erkannter Stil: nur Namen und Merkmale kommen ins Stil-Profil, nie das Foto
        if (result.seenLook) setTaste((t) => learnFromLooks(t, result.seenLook!));
        // gute Live-Outfits merken: daraus kann später kostenlos ein „Outfit des Tages“ werden
        if (result.products === 'channel3') rememberForDaily(withOwnPhotos, localDay()).catch(() => {});
      }
      setLastNotice(result.notice ?? null);
      // Tageslimit: KI war gar nicht gefragt → Zustand der KI bleibt, wie er war
      if (result.limitReached) {
        track('limit_reached');
        return { ...result, outfits: withOwnPhotos };
      }
      if (result.notice && result.mode === 'demo') setAiMode((m) => (isRealAi(m) ? m : 'offline'));
      else setAiMode(result.mode);
      if (result.products) setProductMode(result.products);
      return { ...result, outfits: withOwnPhotos };
    },
    [runs],
  );

  const showDaily = useCallback((outfit: Outfit) => {
    setToday(outfit);
    setLastNotice(null);
  }, []);

  const updateDaily = useCallback((before: Outfit | null, outfit: Outfit) => {
    setToday((o) => (o === before && o?.id === outfit.id ? outfit : o));
  }, []);

  // im Chat bleibt die Budget-Frage offen (askRef), dort steht sie als Nachricht
  const showLastLooks = useCallback(() => {
    setLastNotice(null);
    setBudgetAsk(null);
  }, []);

  const shuffleOutfits = useCallback(
    async (like?: Outfit | null, onFirst?: () => void) => {
      const run = runs.begin();
      if (!run) return false;
      try {
        const { request: form, formRefs: photos } = latest.current;
        // Neu mischen mit denselben Fotos und Worten wie eben (auch nach dem Chat), sonst kommt ein ganz anderer Style
        const round = like ? { request: like.request, images: photos } : (lastRound.current ?? { request: form, images: photos });
        const result = await runStylist({
          ...round,
          request: normalizeRequest(round.request),
          onFirst: onFirst ?? (() => {}),
        });
        return !!result && (result.outfits.length > 0 || !!result.budgetAsk);
      } catch {
        if (runs.isCurrent(run)) setLastNotice(i18n.t('common.error'));
        return false;
      } finally {
        runs.end(run);
      }
    },
    [runStylist, runs],
  );

  /** „Ja“ zur Budget-Frage, und es gibt schon Outfits bis +10 %: sofort zeigen, keine neuen Kosten */
  const showRaised = useCallback((ask: OpenAsk) => {
    const list = withRaisedBudget(ask.outfits, ask.raised);
    setOutfits(list);
    askRef.current = null;
    setBudgetAsk(null);
    setLastNotice(null);
    const { images, history, wishItems } = ask;
    lastRound.current = { request: { ...ask.request, maxBudget: ask.raised }, images, history, wishItems };
    return list;
  }, []);

  const answerBudgetAsk = useCallback(
    async (yes: boolean) => {
      const ask = budgetAsk;
      if (!ask) return false;
      const euro = (v: number) => euroText(v, latest.current.locale);
      if (!yes) {
        // ohne „Ja“ bleibt das Budget, wie es ist
        askRef.current = null;
        setBudgetAsk(null);
        setLastNotice(i18n.t('results.budgetKept', { max: euro(ask.max) }));
        return false;
      }
      track('budget_raised');
      if (ask.outfits.length) {
        showRaised(ask);
        return true;
      }
      const run = runs.begin();
      if (!run) return false;
      try {
        const raised = { ...ask.request, maxBudget: ask.raised };
        const { images, history, wishItems } = ask;
        const result = await runStylist({ request: raised, images, history, wishItems, budgetRaised: true });
        if (!result) return false;
        if (!result.outfits.length && !result.limitReached)
          setLastNotice(i18n.t('results.budgetRaisedNone', { raised: euro(ask.raised), max: euro(ask.max) }));
        return result.outfits.length > 0;
      } catch {
        if (runs.isCurrent(run)) setLastNotice(i18n.t('common.error'));
        return false;
      } finally {
        runs.end(run);
      }
    },
    [budgetAsk, runStylist, runs, showRaised],
  );

  const createOutfits = useCallback(
    async (override?: Partial<OutfitRequest>, onFirst?: () => void) => {
      const run = runs.begin();
      if (!run) return false;
      try {
        const req = normalizeRequest({
          ...latest.current.request,
          ...override,
        });
        // Referenzfotos von der Startseite gehen mit (die echte KI sucht dann im selben Stil)
        const result = await runStylist({ request: req, images: latest.current.formRefs, onFirst });
        if (!result) return false;
        // wiederkehrende Entscheidungen merken (Stile, Farben aus dem Formular) – nur wenn wirklich Outfits kamen
        if (result.outfits.length) setTaste((t) => learnFromText(learnFromChoices(t, req), req.styleText ?? '', 0.2));
        if (!result.limitReached) track(result.outfits.length > 0 ? 'outfits_created' : 'outfits_failed');
        // Budget-Frage offen → Ergebnis-Seite zeigt sie (Davin 21.12.)
        return result.outfits.length > 0 || !!result.budgetAsk;
      } catch {
        if (runs.isCurrent(run)) setLastNotice(i18n.t('common.error'));
        return false;
      } finally {
        runs.end(run);
      }
    },
    [runStylist, runs],
  );

  const chatTurn = useCallback(
    async (opts: {
      text: string;
      images?: ReferenceImage[];
      request?: OutfitRequest;
      askFirst?: boolean;
      shownImages?: string[];
    }) => {
      const run = runs.begin();
      if (!run) return;
      const userMsg: ChatMessage = {
        id: newId('msg'),
        role: 'user',
        text: opts.text,
        imageUris: opts.shownImages,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      // Nischen-Stile aus der Nachricht lernen („was im Gorpcore-Stil“), kostet nichts
      setTaste((t) => learnFromText(t, opts.text));
      try {
        const { request: form, chatRequest: chatReq, messages: before } = latest.current;
        // was im Chat steht, gilt nur im Chat: im Formular zählen Fotos und Knöpfe (alte Chat-Wünsche verwässerten den Stil)
        const history = before.filter((m) => m.id !== 'welcome').map((m) => ({ role: m.role, text: m.text }));
        // Es gilt das zuletzt Gesagte: was seit der letzten Chat-Nachricht im Formular geändert wurde
        // (z. B. Damen → Herren), kommt zu den Wünschen aus dem Chat dazu
        const base = opts.request ?? (chatReq ? { ...chatReq, ...changedSince(formAtChat.current, form) } : form);
        formAtChat.current = form;
        // "Outfit mit meinen Schuhen" + Foto → das Foto ist ein eigenes Teil:
        // kommt in den Schrank und in jedes Outfit, es werden keine zweiten Schuhe vorgeschlagen.
        const added = ownFromChat(opts.text, opts.images ?? [], latest.current.wardrobe, latest.current.chatOwnIds);
        if (added.length) {
          const ids = [...latest.current.chatOwnIds, ...added.map((i) => i.id)];
          latest.current.wardrobe = [...added, ...latest.current.wardrobe];
          latest.current.chatOwnIds = ids;
          setWardrobe((prev) => [...added, ...prev]);
          setChatOwnIds(ids);
        }
        const ownIds = latest.current.chatOwnIds;
        // Antwort auf die Budget-Frage im Chat (Davin 21.12.): „Ja“ = einmal mit bis zu 10 % mehr suchen, „Nein“ = Budget bleibt
        const ask = askRef.current;
        const askTexts = ask ? budgetAskTexts(latest.current.locale, ask) : null;
        if (ask && askTexts && opts.text.trim() === askTexts.no) {
          askRef.current = null;
          setBudgetAsk(null);
          const kept = i18n.t('results.budgetKept', { max: euroText(ask.max, latest.current.locale) });
          setMessages((prev) => [...prev, { id: newId('msg'), role: 'assistant', text: kept, createdAt: Date.now() }]);
          return;
        }
        const raise = !!ask && !!askTexts && opts.text.trim() === askTexts.yes;
        if (raise) track('budget_raised');
        if (raise && ask!.outfits.length) {
          const list = showRaised(ask!);
          const text = i18n.t('chat.budgetRaised', { raised: euroText(ask!.raised, latest.current.locale) });
          setMessages((prev) => [
            ...prev,
            { id: newId('msg'), role: 'assistant', text, outfitIds: list.map((o) => o.id), createdAt: Date.now() },
          ]);
          return;
        }
        const result = await runStylist({
          request: base,
          message: opts.text,
          // Fotos, die eigene Teile sind, sind keine Stil-Vorlagen
          images: added.length ? [] : opts.images,
          history,
          ownIds: ownIds.length ? ownIds : base.ownItemIds,
          askFirst: opts.askFirst,
          ...(raise ? { request: { ...ask!.request, maxBudget: ask!.raised }, budgetRaised: true, message: undefined } : {}),
        });
        if (!result) return;
        setChatRequest(result.request);
        const reply = assistantMessage(result);
        if (added.length)
          reply.text = `${i18n.t('chat.ownAdded', { names: added.map((a) => a.name[latest.current.locale]).join(', ') })}\n\n${reply.text}`;
        setMessages((prev) => [...prev, reply]);
      } catch {
        if (!runs.isCurrent(run)) return;
        setMessages((prev) => [
          ...prev,
          {
            id: newId('msg'),
            role: 'assistant',
            text: i18n.t('common.error'),
            createdAt: Date.now(),
          },
        ]);
      } finally {
        runs.end(run);
      }
    },
    [runStylist, runs, showRaised],
  );

  const sendChat = useCallback(
    async (text: string, newImages?: ReferenceImage[]) => {
      let refs = latest.current.chatRefs;
      if (newImages?.length) {
        refs = [...newImages, ...refs].slice(0, MAX_CHAT_PHOTOS);
        setChatRefs(refs);
        latest.current.chatRefs = refs;
      }
      track('chat_message');
      // „Danke“ oder „Hallo“ ist kein Wunsch: sofort antworten, die Outfits bleiben. „Ok“ auf eine Frage ist eine Antwort.
      const last = latest.current.messages.at(-1);
      const talk = newImages?.length || askRef.current || runs.current() ? null : smallTalk(text);
      if (talk && !(talk === 'ok' && last?.text.includes('?'))) {
        const answer = talk === 'hello' ? welcomeMessage().text : i18n.t('chat.thanksReply');
        setMessages((prev) => [
          ...prev,
          { id: newId('msg'), role: 'user', text, createdAt: Date.now() },
          { id: newId('msg'), role: 'assistant', text: answer, createdAt: Date.now() },
        ]);
        return;
      }
      await chatTurn({
        text,
        images: refs,
        shownImages: newImages?.map((i) => i.uri),
      });
    },
    [chatTurn, runs],
  );

  const removeChatRef = useCallback((uri: string) => {
    setChatRefs((prev) => prev.filter((r) => r.uri !== uri));
  }, []);

  const newChat = useCallback(() => {
    resetChatState();
    // die Budget-Frage gehört zum alten Chat: sonst startet ein „Hallo“ im neuen eine Runde
    askRef.current = null;
    setLastNotice(null);
  }, [resetChatState]);

  const startWardrobeChat = useCallback(
    async (itemIds: string[]) => {
      const items = latest.current.wardrobe.filter((w) => itemIds.includes(w.id));
      // läuft schon eine Anfrage, bleibt der Chat, wie er ist
      if (!items.length || runs.current()) return;
      const loc = latest.current.locale;
      setMessages([welcomeMessage()]);
      setChatRefs([]);
      setChatOwnIds(items.map((i) => i.id));
      latest.current.chatOwnIds = items.map((i) => i.id);
      latest.current.messages = [welcomeMessage()];
      const base = normalizeRequest({
        ...latest.current.request,
        ownItemIds: items.map((i) => i.id),
      });
      setChatRequest(base);
      await chatTurn({
        text: i18n.t('chat.wardrobeMessage', {
          names: items.map((i) => i.name[loc]).join(', '),
        }),
        request: base,
        askFirst: true,
        shownImages: items.map((i) => i.imageUrl),
      });
    },
    [chatTurn, runs],
  );

  /** zuletzt gezeigte Schrank-Kombinationen (Teile-IDs, neueste zuerst): „Neu mischen“ soll wirklich etwas Neues bringen */
  const closetShown = useRef<string[][]>([]);
  const createClosetOutfits = useCallback(
    async (previous?: Outfit[]) => {
      const { wardrobe: wr, request: form, preferences: prefs, taste: tst, locale: loc } = latest.current;
      const run = runs.begin();
      if (!run) return { ok: false, missing: [] };
      try {
        // Anlass, Style, Wetter und Budget kommen von der Startseite
        const req = normalizeRequest({ ...form, ownItemIds: [], preferences: prefs });
        const idsOf = (list: Outfit[]) => list.filter((o) => o.closet).map((o) => o.items.map((p) => p.id));
        const avoid = [...closetShown.current, ...(closetShown.current.length ? [] : idsOf(previous ?? []))];
        const res = await buildClosetOutfits(wr, req, { locale: loc, taste: tst, avoid });
        if (!runs.isCurrent(run)) return { ok: false, missing: [] };
        if (res.outfits.length) {
          closetShown.current = [...idsOf(res.outfits), ...avoid].slice(0, 24);
          setOutfits(res.outfits);
          setLastNotice(null);
          askRef.current = null;
          setBudgetAsk(null);
          const { request: from } = res.outfits[0];
          lastRound.current = from ? { request: from, images: latest.current.formRefs } : null;
          track('closet_outfits');
        } else if (previous) setLastNotice(i18n.t('closet.failed'));
        return { ok: res.outfits.length > 0, missing: res.missing };
      } catch {
        if (previous && runs.isCurrent(run)) setLastNotice(i18n.t('closet.failed'));
        return { ok: false, missing: [] };
      } finally {
        runs.end(run);
      }
    },
    [runs],
  );

  const removeChatOwnItem = useCallback((id: string) => {
    setChatOwnIds((prev) => prev.filter((x) => x !== id));
    setChatRequest((r) => (r ? { ...r, ownItemIds: (r.ownItemIds ?? []).filter((x) => x !== id) } : r));
  }, []);

  /** für den Geschmack schon gezählt: Merken, Entfernen, wieder Merken zählt nur einmal */
  const learnedSaves = useRef(new Set<string>());
  const saveOutfit = useCallback((outfit: Outfit) => {
    track('outfit_saved');
    setSaved((prev) => addFavourite(prev, outfit));
    const key = tryOnKey(outfit);
    if (learnedSaves.current.has(key)) return;
    learnedSaves.current.add(key);
    setTaste((t) =>
      learnFromSave(
        t,
        outfit.items.filter((p) => p.source !== 'own'),
      ),
    );
  }, []);

  const rateOutfit = useCallback(
    (outfit: Outfit, rating: 1 | -1) => {
      const before: Rating = ratings[outfit.id] ?? 0;
      const after: Rating = before === rating ? 0 : rating;
      if (after) track(after === 1 ? 'outfit_liked' : 'outfit_disliked');
      setTaste((t) => learnFromRating(t, outfit.items, before, after));
      setRatings((prev) => {
        const { [outfit.id]: _old, ...rest } = prev;
        // nur die letzten 300 Bewertungen merken (die gelernten Zahlen im Geschmack bleiben)
        const kept = Object.fromEntries(Object.entries(rest).slice(-299)) as Record<string, Rating>;
        return after ? { ...kept, [outfit.id]: after } : kept;
      });
    },
    [ratings],
  );

  const removeSaved = useCallback((outfitId: string) => {
    setSaved((prev) => prev.filter((o) => o.id !== outfitId));
  }, []);

  /** „Rückgängig“ nach dem Entfernen: wieder an dieselbe Stelle */
  const restoreSaved = useCallback((outfit: Outfit, index: number) => {
    setSaved((prev) => (findFavourite(prev, outfit) ? prev : [...prev.slice(0, index), outfit, ...prev.slice(index)]));
  }, []);

  const favouriteOf = useCallback((outfit: Outfit) => findFavourite(saved, outfit), [saved]);

  const toggleWish = useCallback(
    (product: Product) => {
      // gemerktes Teil = gefällt (Davin 21.12.: häufig gewählte Teile, Farben, Marken lernen)
      if (!wishlist.some((w) => w.id === product.id)) setTaste((t) => learnFromProducts(t, [product], 0.7));
      setWishlist((prev) => toggleWishList(prev, product));
    },
    [wishlist],
  );

  const isWished = useCallback((productId: string) => wishlist.some((w) => w.id === productId), [wishlist]);

  const outfitsWithPiece = useCallback(
    async (product: Product) => {
      const run = runs.begin();
      if (!run) return false;
      try {
        const base = latest.current.request;
        const req = normalizeRequest({
          ...base,
          gender: product.forGender ?? base.gender,
          // nur dieses eine Teil fest; Rest wie im Formular
          ownItemIds: [],
          slots: [],
        });
        const result = await runStylist({ request: req, images: latest.current.formRefs, wishItems: [product] });
        if (!result) return false;
        if (result.outfits.length) track('wish_outfits');
        // Budget-Frage offen → die Ergebnis-Seite zeigt sie
        return result.outfits.length > 0 || !!result.budgetAsk;
      } catch {
        if (runs.isCurrent(run)) setLastNotice(i18n.t('common.error'));
        return false;
      } finally {
        runs.end(run);
      }
    },
    [runStylist, runs],
  );

  /** Änderung an einem Outfit überall übernehmen, wo es liegt */
  const patchOutfits = useCallback((update: (o: Outfit) => Outfit) => {
    setOutfits((prev) => prev.map(update));
    setSaved((prev) => prev.map(update));
    setToday((o) => o && update(o));
  }, []);

  const swapItem = useCallback(async (outfit: SwapTarget, oldItem: Product, picked: Product, opts?: { learn?: boolean }) => {
    const outfitId = outfit.id;
    // Ungeprüftes Live-Teil: erst das passende Foto suchen lassen (nur das Teil, ausgelegt, Schuhe als Paar)
    let newItem = picked;
    /** nicht mehr zu haben oder nicht zu zeigen: aus der Tausch-Liste nehmen */
    const drop = () =>
      patchOutfits((o) => {
        const list = o.id === outfitId ? o.options?.[picked.slot] : undefined;
        return list ? { ...o, options: { ...o.options, [picked.slot]: list.filter((q) => q.id !== picked.id) } } : o;
      });
    if (picked.source === 'channel3') {
      // Erst nachsehen, ob es das Teil noch gibt (kostenlos, Davin 23.12.: nur direkt Kaufbares), dann erst das Foto prüfen
      const now = (await remoteProvider().stock!([picked], outfit.request)).get(picked.id);
      if (now === null) {
        drop();
        return i18n.t('results.swapSoldOut');
      }
      // inzwischen teurer geworden: nie über das Budget
      const max = outfit.request.maxBudget;
      const rest = outfitTotal((outfit.items ?? []).filter((p) => p.id !== oldItem.id));
      if (max && now && now.price > picked.price && rest + now.price > max) {
        drop();
        return i18n.t('results.swapDearer', { price: euroText(now.price, i18n.language === 'en' ? 'en' : 'de') });
      }
      newItem = now ?? picked;
    }
    if (picked.source === 'channel3' && !picked.photoOk) {
      const url = await checkPhoto(picked);
      // Prüfung nicht erreichbar: ungeprüfte Teile kommen nicht ins Outfit (kein Model, Schuhe nur von vorne)
      if (url === undefined) return i18n.t('results.photoCheckDown');
      // Schuhe nur mit geprüftem Paar-Foto (beide Schuhe)
      if (!url) return i18n.t(picked.slot === 'shoes' ? 'results.noPairPhoto' : 'results.noFlatPhoto');
      newItem = { ...newItem, imageUrl: url, photoOk: true };
    }
    // sonst fehlt das Teil im Bild und würde gleich wieder ersetzt
    if ((await showable(newItem)) === false) {
      drop();
      return i18n.t('results.noCutPhoto');
    }
    const replace = (o: Outfit): Outfit => {
      if (o.id !== outfitId) return o;
      const adding = oldItem.id === ADD_ITEM_ID;
      // inzwischen schon getauscht oder ergänzt (z. B. doppelt getippt): nichts doppelt einsetzen, nie ein zweites Paar Schuhe
      if (adding ? o.items.some((p) => p.slot === newItem.slot) : !o.items.some((p) => p.id === oldItem.id)) return o;
      const items = adding ? [...o.items, newItem] : o.items.map((p) => (p.id === oldItem.id ? newItem : p));
      const rest = (o.options?.[oldItem.slot] ?? []).filter((p) => p.id !== newItem.id);
      const options = o.options ? { ...o.options, [oldItem.slot]: adding ? rest : [oldItem, ...rest] } : o.options;
      const total = items.filter((p) => p.source !== 'own').reduce((s, p) => s + p.price, 0);
      const budget = o.request.maxBudget
        ? {
            max: o.request.maxBudget,
            total,
            ok: total <= o.request.maxBudget,
          }
        : o.budget;
      return { ...o, items, options, budget };
    };
    patchOutfits(replace);
    if (oldItem.id !== ADD_ITEM_ID && opts?.learn !== false) setTaste((t) => learnFromSwap(t, oldItem, newItem));
    return null;
  }, [patchOutfits]);

  const addSwapOptions = useCallback((outfitId: string, slot: Slot, products: Product[]) => {
    const add = (o: Outfit): Outfit => {
      if (o.id !== outfitId) return o;
      const known = new Set((o.options?.[slot] ?? []).map((p) => p.id));
      const fresh = products.filter((p) => !known.has(p.id));
      return fresh.length ? { ...o, options: { ...o.options, [slot]: [...(o.options?.[slot] ?? []), ...fresh] } } : o;
    };
    patchOutfits(add);
  }, [patchOutfits]);

  // Outfits, deren Teile gerade nachgesehen werden (nie zweimal gleichzeitig)
  const refreshing = useRef(new Set<string>());
  const refreshOutfit = useCallback(async (outfit: Outfit) => {
    const todo = needsRefresh(outfit.items);
    if (!todo.length || refreshing.current.has(outfit.id)) return;
    refreshing.current.add(outfit.id);
    try {
      const fresh = await fetchFresh(todo);
      if (!fresh.size) return;
      const update = (o: Outfit) => (o.id === outfit.id ? freshOutfit(o, fresh) : o);
      patchOutfits(update);
    } finally {
      refreshing.current.delete(outfit.id);
    }
  }, [patchOutfits]);

  const updateProduct = useCallback((productId: string, fresh: Fresh) => {
    const map = new Map([[productId, fresh]]);
    patchOutfits((o) => freshOutfit(o, map));
    setWishlist((prev) => prev.map((w) => (w.id === productId ? (applyFresh(w, fresh) as WishItem) : w)));
  }, [patchOutfits]);

  const refreshWishlist = useCallback(async () => {
    const todo = needsRefresh(wishlist).slice(0, 24);
    if (!todo.length) return;
    const fresh = await fetchFresh(todo);
    if (fresh.size) setWishlist((prev) => prev.map((w) => applyFresh(w, fresh.get(w.id)) as WishItem));
  }, [wishlist]);

  const findOutfit = useCallback(
    (outfitId: string) => outfits.find((o) => o.id === outfitId) ?? saved.find((o) => o.id === outfitId),
    [outfits, saved],
  );

  const looksBeside = useCallback((outfitId: string) => {
    const looks = latest.current.outfits;
    return looks.some((o) => o.id === outfitId) ? looks.filter((o) => o.id !== outfitId) : [];
  }, []);

  const resetTaste = useCallback(() => setTaste(emptyTaste()), []);

  const addWardrobeItem = useCallback((item: WardrobeItem) => {
    setWardrobe((prev) => [item, ...prev]);
    setTaste((t) => learnFromProducts(t, [item], 0.5));
  }, []);

  const updateWardrobeItem = useCallback((id: string, patch: Partial<WardrobeItem>) => {
    setWardrobe((prev) => prev.map((w) => (w.id === id ? ({ ...w, ...patch } as WardrobeItem) : w)));
  }, []);

  const removeWardrobeItem = useCallback((id: string) => {
    setWardrobe((prev) => prev.filter((w) => w.id !== id));
    setRequest((r) => ({
      ...r,
      ownItemIds: (r.ownItemIds ?? []).filter((x) => x !== id),
    }));
    setChatOwnIds((prev) => prev.filter((x) => x !== id));
  }, []);

  const setPreferences = useCallback((patch: Partial<Preferences>) => {
    setPreferencesState((p) => ({ ...p, ...patch }));
  }, []);

  const addFormRefs = useCallback((refs: ReferenceImage[]) => {
    setFormRefs((prev) => [...prev, ...refs].slice(0, MAX_REF_PHOTOS));
  }, []);

  const removeFormRef = useCallback((uri: string) => {
    setFormRefs((prev) => prev.filter((r) => r.uri !== uri));
  }, []);

  const completeOnboarding = useCallback(
    (form: Partial<OutfitRequest>, prefs: Partial<Preferences>, refs: ReferenceImage[]) => {
      setRequest((r) => normalizeRequest({ ...r, ...form }));
      setPreferencesState((p) => ({ ...p, ...prefs }));
      if (refs.length) setFormRefs(refs.slice(0, MAX_REF_PHOTOS));
      setOnboarded(true);
      if (user) saveJson(keys.onboarded(user.id), true);
    },
    [user],
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveJson(keys.settings, next);
      setHapticsEnabled(next.haptics);
      return next;
    });
  }, []);

  const deleteAllData = useCallback(async () => {
    // Davin 17.12. (F4): wirklich alles – auch Am-Model-Fotos, Foto-Prüfungen, Outfit des Tages
    await signOut();
    await removeAllAppData();
    await clearAdminCode();
    forgetTryOns();
    forgetBadLinks();
    forgetVerdicts();
  }, [signOut]);

  // Konto: Änderungen nach kurzer Pause in die Cloud sichern
  useEffect(() => {
    if (!ready || !user || user.provider === 'demo' || !cloudReady) return;
    const timer = setTimeout(() => {
      pushAccount(
        toBlob({
          saved: favouritesToStore(saved),
          wishlist,
          taste,
          prefs: preferences,
          form: { ...request, ownItemIds: [] },
          onboarded,
        }),
      );
    }, 4000);
    return () => clearTimeout(timer);
  }, [ready, user, cloudReady, saved, wishlist, taste, preferences, request, onboarded]);

  const deleteAccount = useCallback(async (): Promise<'ok' | 'failed' | 'cancelled'> => {
    const u = userRef.current;
    if (!u || u.provider === 'demo') return 'failed';
    // Apple verlangt beim Löschen das Widerrufen der Anmeldung → kurz mit Face ID bestätigen
    let code: string | null = null;
    if (u.provider === 'apple' && Platform.OS === 'ios') {
      code = await appleCodeForDeletion();
      if (!code) return 'cancelled';
    }
    if (!(await deleteAccountRemote(code))) return 'failed';
    track('account_deleted');
    await deleteAllData();
    return 'ok';
  }, [deleteAllData]);

  const value = useMemo<AppState>(
    () => ({
      ready,
      user,
      locale,
      request,
      chatRequest,
      outfits,
      messages,
      saved,
      wishlist,
      ratings,
      wardrobe,
      chatRefs,
      chatOwnIds,
      taste,
      busy,
      aiMode,
      productMode,
      tryOnReady,
      lastNotice,
      pendingLooks,
      budgetAsk,
      answerBudgetAsk,
      preferences,
      onboarded,
      formRefs,
      settings,
      signIn,
      signOut,
      setLocale,
      updateRequest,
      resetRequest,
      createOutfits,
      shuffleOutfits,
      today,
      showDaily,
      updateDaily,
      showLastLooks,
      sendChat,
      removeChatRef,
      newChat,
      startWardrobeChat,
      createClosetOutfits,
      removeChatOwnItem,
      saveOutfit,
      removeSaved,
      restoreSaved,
      favouriteOf,
      toggleWish,
      isWished,
      outfitsWithPiece,
      swapItem,
      addSwapOptions,
      refreshOutfit,
      updateProduct,
      refreshWishlist,
      rateOutfit,
      findOutfit,
      looksBeside,
      resetTaste,
      addWardrobeItem,
      updateWardrobeItem,
      removeWardrobeItem,
      setPreferences,
      completeOnboarding,
      addFormRefs,
      removeFormRef,
      updateSettings,
      deleteAllData,
      deleteAccount,
    }),
    [
      setPreferences,
      completeOnboarding,
      addFormRefs,
      removeFormRef,
      updateSettings,
      deleteAllData,
      deleteAccount,
      ready,
      user,
      locale,
      request,
      chatRequest,
      outfits,
      messages,
      saved,
      wishlist,
      ratings,
      wardrobe,
      chatRefs,
      chatOwnIds,
      taste,
      busy,
      aiMode,
      productMode,
      tryOnReady,
      lastNotice,
      pendingLooks,
      budgetAsk,
      answerBudgetAsk,
      preferences,
      onboarded,
      formRefs,
      settings,
      signIn,
      signOut,
      setLocale,
      updateRequest,
      resetRequest,
      createOutfits,
      shuffleOutfits,
      today,
      showDaily,
      updateDaily,
      showLastLooks,
      sendChat,
      removeChatRef,
      newChat,
      startWardrobeChat,
      createClosetOutfits,
      removeChatOwnItem,
      saveOutfit,
      removeSaved,
      restoreSaved,
      favouriteOf,
      toggleWish,
      isWished,
      outfitsWithPiece,
      swapItem,
      addSwapOptions,
      refreshOutfit,
      updateProduct,
      refreshWishlist,
      rateOutfit,
      findOutfit,
      looksBeside,
      resetTaste,
      addWardrobeItem,
      updateWardrobeItem,
      removeWardrobeItem,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
