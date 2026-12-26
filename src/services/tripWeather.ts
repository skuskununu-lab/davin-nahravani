/**
 * Wetter für eine Reise (Davin 26.12.): anderer Ort, anderer Zeitraum. Kostenlos und ohne Schlüssel:
 *  - „in den nächsten Tagen“: Vorhersage von Bright Sky (Deutscher Wetterdienst), weltweit für viele Orte
 *  - ein Monat, oder keine Vorhersage für den Ort: Mittelwerte der letzten Jahrzehnte von NASA POWER (gemeinfrei)
 * Den Ort sucht das Handy selbst (Apple/Google auf dem Gerät), an die Wetterdienste geht er nur auf ~10 km gerundet.
 */
import * as Location from 'expo-location';
import { Platform } from 'react-native';

import type { Trip } from './types';
import { isWet, withTimeout, type BrightSkyHour } from './weather';

const STEP_MS = 8000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** so viele Tage zählen als „in den nächsten Tagen“ */
const DAYS = 7;
/** ab so viel Niederschlag am Tag (mm, Monatsmittel) gilt ein Monat als regnerisch */
const RAINY_MONTH = 4;
/** so viel wärmer als im Mittel über Tag und Nacht ist es etwa am Tag */
const WARMER_BY_DAY = 3;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

async function getJson<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STEP_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type Weather = Pick<Trip, 'temperature' | 'rain'>;

/** Vorhersage-Stunden → Temperatur am Tag (9 bis 20 Uhr dort) und ob es an mindestens jedem dritten Tag nass ist */
export function summarizeDays(hours: BrightSkyHour[], lon: number): Weather | null {
  const day = hours.flatMap((h) => {
    if (typeof h.temperature !== 'number') return [];
    const local = new Date(Date.parse(h.timestamp) + (lon / 15) * 60 * 60 * 1000);
    const hour = local.getUTCHours();
    return hour >= 9 && hour <= 20 ? [{ h, date: local.toISOString().slice(0, 10) }] : [];
  });
  if (!day.length) return null;
  const dates = [...new Set(day.map((d) => d.date))];
  const wet = dates.filter((date) => day.filter((d) => d.date === date && isWet(d.h)).length >= 2);
  return {
    temperature: Math.round(day.reduce((sum, d) => sum + d.h.temperature!, 0) / day.length),
    rain: wet.length * 3 >= dates.length,
  };
}

interface Climate {
  properties?: { parameter?: Record<string, Record<string, number>> };
}

/** Monatsmittel (Tag und Nacht) → Temperatur am Tag */
export function summarizeMonth(data: Climate | null, month: number): Weather | null {
  const value = (name: string) => data?.properties?.parameter?.[name]?.[MONTHS[month - 1]];
  const [mean, rain] = ['T2M', 'PRECTOTCORR'].map(value);
  // -999 heißt dort: keine Daten
  if (typeof mean !== 'number' || mean < -90) return null;
  return { temperature: Math.round(mean + WARMER_BY_DAY), rain: typeof rain === 'number' && rain >= RAINY_MONTH };
}

/** Ort suchen und Wetter dafür holen; null = Ort unbekannt oder gerade nichts abrufbar */
export async function lookUpTrip(place: string, month: number | null, now = new Date()): Promise<Trip | null> {
  try {
    // Android sucht Orte nur mit Standort-Erlaubnis
    if (Platform.OS === 'android' && !(await Location.requestForegroundPermissionsAsync()).granted) return null;
    const [spot] = (await withTimeout(Location.geocodeAsync(place), STEP_MS)) ?? [];
    if (!spot) return null;
    const [found] = (await withTimeout(Location.reverseGeocodeAsync(spot), STEP_MS).catch(() => null)) ?? [];
    const lat = Math.round(spot.latitude * 10) / 10;
    const lon = Math.round(spot.longitude * 10) / 10;
    const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    const forecast = month
      ? null
      : await getJson<{ weather?: BrightSkyHour[] }>(
          `https://api.brightsky.dev/weather?lat=${lat}&lon=${lon}&date=${date(now.getTime())}&last_date=${date(now.getTime() + DAYS * DAY_MS)}`,
        );
    const weather =
      summarizeDays(forecast?.weather ?? [], lon) ??
      summarizeMonth(
        await getJson<Climate>(
          `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=T2M,PRECTOTCORR&community=RE&longitude=${lon}&latitude=${lat}&format=JSON`,
        ),
        month ?? now.getMonth() + 1,
      );
    if (!weather) return null;
    const name = [found?.city ?? found?.subregion ?? found?.region, found?.country].filter(Boolean).join(', ');
    return { place: name || place.trim(), month, ...weather };
  } catch {
    return null;
  }
}
