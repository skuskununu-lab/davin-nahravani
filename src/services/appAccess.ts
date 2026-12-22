/**
 * Erkennungszeichen der App für den Server (Davin 17.12.: Server schützen).
 * Jede Anfrage der App trägt APP_TOKEN und eine zufällige Geräte-Nummer. Der Server lehnt Anfragen ohne ab
 * und zählt pro Gerät und Tag mit (Tageslimit). Kein Geheimnis wie ein API-Schlüssel – es hält nur
 * fremde Programme fern, die die Adresse kennen. Den echten Schutz gibt das Tageslimit.
 */
export const APP_HEADER = 'x-outfitbuilder-app';
export const DEVICE_HEADER = 'x-outfitbuilder-device';
/** Admin-Code, einmal von Davin in der App eingetippt (admin.ts, admin.server.ts) */
export const ADMIN_HEADER = 'x-outfitbuilder-admin';
/** „k7mx 4qpd-…“ → „K7MX4QPD…“ */
export const normalizeAdminCode = (text: string) => text.replace(/[^a-z0-9]/gi, '').toUpperCase();
export const APP_TOKEN = 'ob-app-2026-12';

/** Geräte-Nummer: 8–64 Zeichen, nur Buchstaben, Ziffern und Bindestrich */
export const DEVICE_ID_PATTERN = /^[a-z0-9-]{8,64}$/i;
