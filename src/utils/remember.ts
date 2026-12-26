/**
 * Ergebnis je Schlüssel merken. Beim Zusammenstellen werden dieselben Namen und Farben sehr oft verglichen, und auf dem
 * iPhone rechnet die App dabei im selben Strang wie die Anzeige (Davin 24.12.: „Die Ladezeit darf nicht steigen“).
 * Das Gemerkte nie verändern, es wird mehrfach herausgegeben.
 */
export function remember<T>(make: (key: string) => T, max = 2000): (key: string) => T {
  const known = new Map<string, T>();
  return (key) => {
    if (!known.has(key)) {
      if (known.size >= max) known.clear();
      known.set(key, make(key));
    }
    return known.get(key)!;
  };
}
