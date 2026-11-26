import { useCallback, useEffect, useState } from 'react';

import { readString, writeString } from '../shared/local-storage';

export type Theme = 'light' | 'dark';

const THEME_KEY = 'nodeinfinite.theme';

/** Modo claro por defecto (docs/11-diseno-ui-ux.md); el oscuro se elige y se recuerda. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (readString(THEME_KEY) === 'dark' ? 'dark' : 'light'));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writeString(THEME_KEY, theme);
  }, [theme]);

  const toggle = useCallback(() => setTheme((current) => (current === 'dark' ? 'light' : 'dark')), []);

  return { theme, toggle };
}
