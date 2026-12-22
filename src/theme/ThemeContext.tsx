/**
 * Hell / Dunkel / wie das Handy.
 * Die Wahl wird auf dem Gerät gespeichert. Komponenten holen sich Farben mit
 * `useColors()` und Styles mit `makeStyles(...)`.
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { loadJson, saveJson } from '@/state/storage';

import { darkColors, lightColors, monoDark, monoLight, type Palette } from './palette';

export type ThemePref = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

const KEY = 'ob.theme';

interface ThemeValue {
  pref: ThemePref;
  scheme: Scheme;
  colors: Palette;
  setPref(pref: ThemePref): void;
}

const ThemeContext = createContext<ThemeValue>({
  pref: 'system',
  scheme: 'light',
  colors: lightColors,
  setPref: () => {},
});

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');

  useEffect(() => {
    loadJson<ThemePref>(KEY, 'system').then((p) => {
      if (p === 'light' || p === 'dark' || p === 'system') setPrefState(p);
    });
  }, []);

  const value = useMemo<ThemeValue>(() => {
    const scheme: Scheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
    return {
      pref,
      scheme,
      colors: scheme === 'dark' ? darkColors : lightColors,
      setPref: (p) => {
        setPrefState(p);
        saveJson(KEY, p);
      },
    };
  }, [pref, system]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** alles darin in Schwarz und Weiß statt in den warmen Farben: Berater und Spiel */
export function MonoTheme({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const value = useMemo(() => ({ ...theme, colors: theme.scheme === 'dark' ? monoDark : monoLight }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}

export function useColors(): Palette {
  return useContext(ThemeContext).colors;
}

/**
 * Styles, die sich mit dem Design (hell/dunkel) ändern:
 *   const useStyles = makeStyles((colors) => StyleSheet.create({ ... }));
 *   const styles = useStyles();
 */
export function makeStyles<S>(factory: (colors: Palette) => S): () => S {
  const cache = new Map<Palette, S>();
  return function useStyles() {
    const colors = useColors();
    const cached = cache.get(colors);
    if (cached) return cached;
    const styles = factory(colors);
    cache.set(colors, styles);
    return styles;
  };
}
