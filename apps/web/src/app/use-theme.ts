import { useEffect, useSyncExternalStore } from 'react';

import { readString, writeString } from '../shared/local-storage';

export type Theme = 'light' | 'dark';

const THEME_KEY = 'nodeinfinite.theme';

/*
 * Store de módulo: todos los que usan useTheme ven el mismo tema (docs/12-vista-tecnica.md §9.6, D16).
 * Se lee de localStorage la primera vez que alguien lo pide, no al importar el módulo.
 */
let currentTheme: Theme | null = null;
const listeners = new Set<() => void>();

function readStoredTheme(): Theme {
  return readString(THEME_KEY) === 'dark' ? 'dark' : 'light';
}

function getTheme(): Theme {
  currentTheme ??= readStoredTheme();
  return currentTheme;
}

function getServerTheme(): Theme {
  return 'light';
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function toggle(): void {
  currentTheme = getTheme() === 'dark' ? 'light' : 'dark';
  for (const listener of listeners) listener();
}

/** Modo claro por defecto (docs/11-diseno-ui-ux.md); el oscuro se elige y se recuerda. */
export function useTheme(): { theme: Theme; toggle: () => void } {
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);

  // Idempotente: si varios componentes lo usan, todos escriben lo mismo.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writeString(THEME_KEY, theme);
  }, [theme]);

  return { theme, toggle };
}
