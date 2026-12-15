/**
 * Zentraler Zustand der App: wer angemeldet ist, Formular, Chat, Outfits,
 * gespeicherte Outfits und das gelernte Stil-Profil.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type { Inspiration } from '@/data/inspiration';
import i18n, { deviceLocale } from '@/i18n';
import { askStylist, fetchAiMode } from '@/services/ai';
import { newId } from '@/services/ai/engine';
import { learnFromSave, learnFromStyles, learnFromSwap } from '@/services/taste';
import {
  defaultRequest,
  emptyTaste,
  type ChatMessage,
  type Locale,
  type Outfit,
  type OutfitRequest,
  type Product,
  type ReferenceImage,
  type TasteProfile,
  type User,
} from '@/services/types';

import { keys, loadJson, removeKey, saveJson } from './storage';

export type AiMode = 'claude' | 'demo' | 'offline' | 'unknown';

interface AppState {
  ready: boolean;
  user: User | null;
  locale: Locale;
  request: OutfitRequest;
  outfits: Outfit[];
  messages: ChatMessage[];
  saved: Outfit[];
  taste: TasteProfile;
  busy: boolean;
  aiMode: AiMode;
  lastNotice: string | null;

  signIn(user: User): Promise<void>;
  signOut(): Promise<void>;
  setLocale(locale: Locale): void;
  updateRequest(patch: Partial<OutfitRequest>): void;
  resetRequest(): void;
  createOutfits(): Promise<boolean>;
  sendChat(text: string, images?: ReferenceImage[]): Promise<void>;
  sendInspiration(insp: Inspiration): Promise<void>;
  saveOutfit(outfit: Outfit): void;
  removeSaved(outfitId: string): void;
  isSaved(outfitId: string): boolean;
  swapItem(outfitId: string, oldItem: Product, newItem: Product): void;
  findOutfit(outfitId: string): Outfit | undefined;
  resetTaste(): void;
}

const Ctx = createContext<AppState | null>(null);

function welcomeMessage(): ChatMessage {
  return { id: 'welcome', role: 'assistant', text: i18n.t('chat.welcome'), createdAt: Date.now() };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [locale, setLocaleState] = useState<Locale>(deviceLocale());
  const [request, setRequest] = useState<OutfitRequest>(defaultRequest());
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage()]);
  const [saved, setSaved] = useState<Outfit[]>([]);
  const [taste, setTaste] = useState<TasteProfile>(emptyTaste());
  const [busy, setBusy] = useState(false);
  const [aiMode, setAiMode] = useState<AiMode>('unknown');
  const [lastNotice, setLastNotice] = useState<string | null>(null);

  // Immer die aktuellen Werte in async-Funktionen benutzen
  const latest = useRef({ request, messages, taste, locale });
  useEffect(() => {
    latest.current = { request, messages, taste, locale };
  }, [request, messages, taste, locale]);

  // ---- Start: gespeicherte Daten laden ----
  useEffect(() => {
    (async () => {
      const storedLocale = await loadJson<Locale | null>(keys.locale, null);
      if (storedLocale) {
        setLocaleState(storedLocale);
        await i18n.changeLanguage(storedLocale);
      }
      const storedUser = await loadJson<User | null>(keys.user, null);
      if (storedUser) await loadUserData(storedUser);
      setUser(storedUser);
      setMessages([welcomeMessage()]);
      setReady(true);
    })();
    fetchAiMode().then(setAiMode);
  }, []);

  async function loadUserData(u: User) {
    setSaved(await loadJson<Outfit[]>(keys.saved(u.id), []));
    setTaste(await loadJson<TasteProfile>(keys.taste(u.id), emptyTaste()));
  }

  // ---- Speichern, wenn sich etwas ändert ----
  useEffect(() => {
    if (ready && user) saveJson(keys.saved(user.id), saved);
  }, [saved, user, ready]);
  useEffect(() => {
    if (ready && user) saveJson(keys.taste(user.id), taste);
  }, [taste, user, ready]);

  const signIn = useCallback(async (u: User) => {
    await saveJson(keys.user, u);
    await loadUserData(u);
    setUser(u);
  }, []);

  const signOut = useCallback(async () => {
    await removeKey(keys.user);
    setUser(null);
    setSaved([]);
    setTaste(emptyTaste());
    setOutfits([]);
    setMessages([welcomeMessage()]);
    setRequest(defaultRequest());
  }, []);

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
    async (opts: { message?: string; images?: ReferenceImage[]; requestOverride?: OutfitRequest }) => {
      const { request: req, messages: msgs, taste: tst, locale: loc } = latest.current;
      const history = msgs
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, text: m.text }));
      const images = (opts.images ?? [])
        .filter((i) => i.base64)
        .map((i) => ({ base64: i.base64!, mimeType: i.mimeType ?? 'image/jpeg' }));
      const result = await askStylist({
        locale: loc,
        request: opts.requestOverride ?? req,
        message: opts.message,
        history,
        images,
        taste: tst,
        seed: Date.now(),
      });
      setRequest(result.request);
      setOutfits(result.outfits);
      setLastNotice(result.notice ?? null);
      if (result.notice) setAiMode(result.mode === 'claude' ? 'claude' : 'offline');
      else setAiMode(result.mode);
      return result;
    },
    [],
  );

  const createOutfits = useCallback(async () => {
    setBusy(true);
    try {
      const result = await runStylist({});
      setMessages((prev) => [
        ...prev,
        {
          id: newId('msg'),
          role: 'assistant',
          text: result.notice ? `${result.reply}\n\n${result.notice}` : result.reply,
          outfitIds: result.outfits.map((o) => o.id),
          createdAt: Date.now(),
        },
      ]);
      return result.outfits.length > 0;
    } finally {
      setBusy(false);
    }
  }, [runStylist]);

  const sendChat = useCallback(
    async (text: string, images?: ReferenceImage[], requestOverride?: OutfitRequest) => {
      const userMsg: ChatMessage = {
        id: newId('msg'),
        role: 'user',
        text,
        imageUris: images?.map((i) => i.uri),
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setBusy(true);
      try {
        const result = await runStylist({ message: text, images, requestOverride });
        setMessages((prev) => [
          ...prev,
          {
            id: newId('msg'),
            role: 'assistant',
            text: result.notice ? `${result.reply}\n\n${result.notice}` : result.reply,
            outfitIds: result.outfits.map((o) => o.id),
            createdAt: Date.now(),
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          { id: newId('msg'), role: 'assistant', text: i18n.t('common.error'), createdAt: Date.now() },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [runStylist],
  );

  const sendInspiration = useCallback(
    async (insp: Inspiration) => {
      const loc = latest.current.locale;
      setTaste((t) => learnFromStyles(t, insp.styles));
      const next: OutfitRequest = {
        ...latest.current.request,
        styles: insp.styles,
        occasion: insp.occasion,
        gender: insp.gender === 'unisex' ? latest.current.request.gender : insp.gender,
        inspirationId: insp.id,
      };
      setRequest(next);
      await sendChat(
        i18n.t('chat.inspirationMessage', { title: insp.title[loc], subtitle: insp.subtitle[loc] }),
        undefined,
        next,
      );
    },
    [sendChat],
  );

  const saveOutfit = useCallback((outfit: Outfit) => {
    setSaved((prev) => (prev.some((o) => o.id === outfit.id) ? prev : [outfit, ...prev]));
    setTaste((t) => learnFromSave(t, outfit.items));
  }, []);

  const removeSaved = useCallback((outfitId: string) => {
    setSaved((prev) => prev.filter((o) => o.id !== outfitId));
  }, []);

  const isSaved = useCallback((outfitId: string) => saved.some((o) => o.id === outfitId), [saved]);

  const swapItem = useCallback((outfitId: string, oldItem: Product, newItem: Product) => {
    const replace = (o: Outfit) =>
      o.id === outfitId ? { ...o, items: o.items.map((p) => (p.id === oldItem.id ? newItem : p)) } : o;
    setOutfits((prev) => prev.map(replace));
    setSaved((prev) => prev.map(replace));
    setTaste((t) => learnFromSwap(t, oldItem, newItem));
  }, []);

  const findOutfit = useCallback(
    (outfitId: string) => outfits.find((o) => o.id === outfitId) ?? saved.find((o) => o.id === outfitId),
    [outfits, saved],
  );

  const resetTaste = useCallback(() => setTaste(emptyTaste()), []);

  const value = useMemo<AppState>(
    () => ({
      ready,
      user,
      locale,
      request,
      outfits,
      messages,
      saved,
      taste,
      busy,
      aiMode,
      lastNotice,
      signIn,
      signOut,
      setLocale,
      updateRequest,
      resetRequest,
      createOutfits,
      sendChat: (text, images) => sendChat(text, images),
      sendInspiration,
      saveOutfit,
      removeSaved,
      isSaved,
      swapItem,
      findOutfit,
      resetTaste,
    }),
    [
      ready,
      user,
      locale,
      request,
      outfits,
      messages,
      saved,
      taste,
      busy,
      aiMode,
      lastNotice,
      signIn,
      signOut,
      setLocale,
      updateRequest,
      resetRequest,
      createOutfits,
      sendChat,
      sendInspiration,
      saveOutfit,
      removeSaved,
      isSaved,
      swapItem,
      findOutfit,
      resetTaste,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}
