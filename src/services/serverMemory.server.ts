/**
 * Arbeitsspeicher eines Servers, den sich alle Wege teilen. Expo packt jeden Weg (api/…) mit einer eigenen Kopie aller
 * Dateien: eine normale Variable gäbe es dort je Weg einmal, und jeder Weg würde für sich zählen (Davin 30.12.).
 */
export function serverMemory<T extends object>(name: string, init: () => T): T {
  const all = ((globalThis as { __outfitbuilder?: Record<string, object> }).__outfitbuilder ??= {});
  return (all[name] ??= init()) as T;
}
