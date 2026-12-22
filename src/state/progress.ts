/**
 * Ehrlicher Fortschritt beim Erstellen (Davin 22.12., Phase 5): 0–100 % aus den ECHTEN Schritten der Anfrage.
 * Jeder Schritt hat einen festen Anteil am Balken (so lang, wie er in der Live-Messung vom 21.12. ungefähr dauerte).
 * Zwischen zwei Meldungen darf der Balken langsam weiterlaufen, aber nie über den laufenden Teilschritt hinaus.
 * Eigener kleiner Speicher statt AppState: sonst würde bei jeder Meldung die ganze App neu gezeichnet.
 */
import { useSyncExternalStore } from 'react';

export const STEPS = ['style', 'search', 'check', 'build', 'images'] as const;
export type ProgressStep = (typeof STEPS)[number];

/** Anteil am Balken in Prozent (zusammen 100) */
const SHARE: Record<ProgressStep, number> = { style: 30, search: 20, check: 38, build: 7, images: 5 };
/** so lange läuft der Balken im laufenden Teilschritt höchstens langsam weiter */
const CREEP_MS: Record<ProgressStep, number> = { style: 14_000, search: 2_500, check: 5_000, build: 4_000, images: 1_500 };
/** so viele Teilschritte kommen üblicherweise, solange noch keine Meldung da ist */
const USUAL: Record<ProgressStep, number> = { style: 1, search: 12, check: 12, build: 3, images: 12 };
/** der Rest des Teilschritts bleibt frei, bis er wirklich fertig ist */
const CREEP_PART = 0.8;
const DONE_MS = 2_200;

export type StepState = Record<ProgressStep, { done: number; total: number }>;

export interface Progress {
  /** ein Balken wird gezeigt */
  active: boolean;
  step: ProgressStep | 'done';
  /** wirklich erledigt */
  percent: number;
  /** bis hierhin darf der Balken langsam weiterlaufen */
  limit: number;
  creepMs: number;
}

const IDLE: Progress = { active: false, step: 'style', percent: 0, limit: 0, creepMs: 0 };

export const emptySteps = (): StepState => ({
  style: { done: 0, total: 1 },
  search: { done: 0, total: 1 },
  check: { done: 0, total: 1 },
  build: { done: 0, total: 1 },
  images: { done: 0, total: 1 },
});

/** aus dem Stand aller Schritte wird der Balken (reine Rechnung, siehe progress.test.ts) */
export function progressOf(steps: StepState): Progress {
  const part = (s: ProgressStep) => Math.min(1, steps[s].done / Math.max(1, steps[s].total));
  const percent = STEPS.reduce((sum, s) => sum + SHARE[s] * part(s), 0);
  // der Text nennt den am weitesten angefangenen Schritt, der noch nicht fertig ist (geprüft wird schon während der Suche)
  const open = STEPS.filter((s) => part(s) < 1);
  if (!open.length) return { active: true, step: 'done', percent: 100, limit: 100, creepMs: 0 };
  const step = [...open].reverse().find((s) => steps[s].done > 0) ?? open[0];
  // laufen zwei Schritte gleichzeitig (Suchen + Prüfen), zählt die kleinere nächste Meldung
  const running = open.filter((s) => s === step || steps[s].done > 0);
  const chunk = Math.min(...running.map((s) => SHARE[s] / (steps[s].done ? steps[s].total : USUAL[s])));
  return { active: true, step, percent, limit: percent + chunk * CREEP_PART, creepMs: CREEP_MS[step] };
}

let now: Progress = IDLE;
let latest = 0;
const listeners = new Set<() => void>();
const set = (next: Progress) => {
  now = next;
  listeners.forEach((l) => l());
};

export interface ProgressReport {
  step(step: ProgressStep, done: number, total: number): void;
  /** Schritt ist ganz fertig (auch wenn weniger Teile gebraucht wurden als gedacht) */
  finish(step: ProgressStep): void;
  /** kein Ergebnis, Fehler oder abgebrochen: Balken weg */
  stop(): void;
}

/** neue Anfrage: der Balken fängt bei 0 an; Meldungen einer älteren Anfrage zählen ab jetzt nicht mehr */
export function startProgress(): ProgressReport {
  const run = ++latest;
  const steps = emptySteps();
  const mine = () => run === latest;
  const stop = () => {
    if (mine()) set(IDLE);
  };
  set(progressOf(steps));
  const step = (s: ProgressStep, done: number, total: number) => {
    // nie rückwärts: ein Schritt wird nur mehr
    if (!mine() || done / Math.max(1, total) <= steps[s].done / steps[s].total) return;
    steps[s] = { done, total: Math.max(1, total) };
    set(progressOf(steps));
    // „fertig“ kurz zeigen, dann ist der Balken weg
    if (now.step === 'done') setTimeout(stop, DONE_MS);
  };
  return {
    step,
    finish: (s) => step(s, 1, 1),
    stop,
  };
}

export const currentProgress = () => now;

export function useProgress(): Progress {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    currentProgress,
    currentProgress,
  );
}
