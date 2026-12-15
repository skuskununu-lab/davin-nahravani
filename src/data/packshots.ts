/**
 * Freigestellte Produktfotos (KI-Beispielbilder, flach ausgelegt) – fest in der App,
 * damit sie auch ohne Server sofort da sind. Erzeugt mit scripts/packshots/cutout.py.
 * aspect = Höhe / Breite
 */
export const PACKSHOTS: Record<string, { source: number; aspect: number }> = {};
