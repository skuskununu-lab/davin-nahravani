/**
 * Echtes Wetter am Ort des Nutzers (für das Outfit des Tages, Davin 20.12.).
 * Quelle: Bright Sky (api.brightsky.dev) = offene Daten des Deutschen Wetterdienstes, kostenlos, ohne Schlüssel.
 * Der Ort wird nur ungefähr verwendet (auf ~10 km gerundet) und nur, wenn der Nutzer es erlaubt hat.
 * Das Ergebnis wird 3 Stunden auf dem Handy gespeichert – so gibt es kaum Abfragen.
 * Außerhalb von Deutschland (keine Station in der Nähe) gibt es kein Wetter → die App nimmt wie bisher den Wert aus dem Formular.
 */
import * as Location from 'expo-location';
import { Platform } from 'react-native';

import type { OutfitRequest } from '@/services/types';
import { loadJson, saveJson } from '@/state/storage';

export type WeatherKind = 'dry' | 'rain' | 'snow';

export interface LocalWeather {
  /** gerundete Durchschnitts-Temperatur für den Rest des Tages (bis 21 Uhr) */
  temperature: number;
  min: number;
  max: number;
  kind: WeatherKind;
  /** Ortsname, wenn das Handy ihn kennt (z. B. „Hamburg“) */
  place?: string;
  /** Zeitpunkt der Abfrage (ms) */
  at: number;
}

export interface BrightSkyHour {
  timestamp: string;
  temperature: number | null;
  precipitation: number | null;
  precipitation_probability?: number | null;
  condition: string | null;
}

/** Mittel je Monat über Tag und Nacht in Deutschland, 1991–2020 (Deutscher Wetterdienst) */
const MONTH_MEANS = [0.9, 1.5, 4.6, 9.0, 13.1, 16.4, 18.3, 18.0, 13.8, 9.4, 4.8, 1.8];
/** so viel wärmer als im Mittel über Tag und Nacht ist es etwa am Tag */
export const WARMER_BY_DAY = 3;

/** so warm ist es am Tag um diese Jahreszeit etwa */
export const seasonTemperature = (at = new Date()) => Math.round(MONTH_MEANS[at.getMonth()] + WARMER_BY_DAY);

const CACHE_KEY = 'ob.weather.v1';
const CACHE_MS = 3 * 60 * 60 * 1000;
const WET = new Set(['rain', 'sleet', 'hail', 'thunderstorm']);

export const isWet = (h: BrightSkyHour) =>
  WET.has(h.condition ?? '') || (h.precipitation ?? 0) >= 0.3 || (h.precipitation_probability ?? 0) >= 50;

/** Stunde (0–23) aus einem Zeitstempel wie „2026-12-20T14:00:00+01:00“ (Ortszeit der Abfrage) */
function hourOf(ts: string): number {
  return Number(ts.slice(11, 13));
}

/**
 * Fasst die Stundenwerte von heute zusammen: Temperatur für den Tag (ab jetzt, 7–21 Uhr) und ob es nass wird.
 * Reine Funktion (getestet).
 */
export function summarizeWeather(hours: BrightSkyHour[], nowHour: number, at = Date.now()): LocalWeather | null {
  const from = Math.min(Math.max(nowHour, 7), 21);
  const day = hours.filter((h) => {
    const hr = hourOf(h.timestamp);
    return hr >= from && hr <= 21 && typeof h.temperature === 'number';
  });
  if (!day.length) return null;
  const temps = day.map((h) => h.temperature as number);
  const avg = temps.reduce((a, b) => a + b, 0) / temps.length;
  const snowy = day.filter((h) => h.condition === 'snow').length;
  const wetHours = day.filter(isWet).length;
  const kind: WeatherKind = snowy >= 2 ? 'snow' : wetHours >= 2 ? 'rain' : 'dry';
  return {
    temperature: Math.round(avg),
    min: Math.round(Math.min(...temps)),
    max: Math.round(Math.max(...temps)),
    kind,
    at,
  };
}

/** Hat der Nutzer den Ort schon erlaubt? 'granted' | 'ask' (noch nicht gefragt) | 'denied' */
export async function locationState(): Promise<'granted' | 'ask' | 'denied'> {
  try {
    const p = await Location.getForegroundPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain ? 'ask' : 'denied';
  } catch {
    return 'denied';
  }
}

/**
 * Wetter grundsätzlich automatisch (Davin 26.12.): selbst eingestellt geht vor, dann die Reise, sonst hier und heute.
 * Ohne Standort oder Netz gilt die Jahreszeit: vorher kam dann im Winter ein Outfit ohne Jacke.
 * Wartet nie lange darauf (die Startseite hat das Wetter meist schon geholt), fragt nie nach dem Standort.
 */
export async function withWeather(req: OutfitRequest): Promise<OutfitRequest> {
  if (req.temperature !== null) return req;
  if (req.trip) return { ...req, temperature: req.trip.temperature, rain: req.trip.rain };
  const now = await withTimeout(localWeather(), QUICK_MS);
  return now
    ? { ...req, temperature: now.temperature, rain: req.rain || now.kind !== 'dry' }
    : { ...req, temperature: seasonTemperature() };
}

/** Datum in Ortszeit (nicht UTC – sonst wäre zwischen 0 und 1 Uhr nachts noch „gestern“) */
function today(at: number) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Nie ewig warten (z. B. kein GPS im Keller, langsames Netz): nach `ms` aufgeben */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}
const STEP_MS = 8000;
const QUICK_MS = 1500;

/**
 * Wetter am Ort. ask = true fragt nach der Erlaubnis (nur nach einem Tipp des Nutzers).
 * Gibt null zurück, wenn es keine Erlaubnis, kein Netz oder keine Wetterstation in der Nähe gibt.
 */
export async function localWeather(ask = false): Promise<LocalWeather | null> {
  const cached = await loadJson<LocalWeather | null>(CACHE_KEY, null);
  const now = Date.now();
  if (!ask && cached && now - cached.at < CACHE_MS && today(cached.at) === today(now)) return cached;
  try {
    const perm = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const pos =
      (await withTimeout(Location.getLastKnownPositionAsync({ maxAge: 60 * 60 * 1000 }), STEP_MS)) ??
      (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }), STEP_MS));
    if (!pos) return null;
    // nur ungefähr: auf 0,1 Grad gerundet (~10 km) – genauer braucht das Wetter nicht
    const lat = Math.round(pos.coords.latitude * 10) / 10;
    const lon = Math.round(pos.coords.longitude * 10) / 10;
    const date = today(now);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), STEP_MS);
    const res = await fetch(`https://api.brightsky.dev/weather?lat=${lat}&lon=${lon}&date=${date}&tz=Europe/Berlin`, {
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    const data = (await res.json()) as { weather?: BrightSkyHour[] };
    // Handy-Uhrzeit = Ortszeit (die Wetterdaten kommen in deutscher Zeit)
    const hourNow = new Date(now).getHours();
    const summary = summarizeWeather(data.weather ?? [], hourNow, now);
    if (!summary) return null;
    // Ortsname über Apple bzw. Google (kostenlos); im Browser nicht verfügbar
    if (Platform.OS !== 'web') {
      try {
        // die beiden fragen dafür ihren eigenen Server: nur auf etwa 1 km genau, das reicht für den Namen der Stadt
        const about = (degrees: number) => Math.round(degrees * 100) / 100;
        const places = await withTimeout(
          Location.reverseGeocodeAsync({ latitude: about(pos.coords.latitude), longitude: about(pos.coords.longitude) }),
          STEP_MS,
        );
        const place = places?.[0];
        const name = place?.city ?? place?.subregion ?? place?.district ?? undefined;
        if (name) summary.place = name;
      } catch {
        // ohne Ortsname weiter
      }
    }
    await saveJson(CACHE_KEY, summary);
    return summary;
  } catch {
    return null;
  }
}
