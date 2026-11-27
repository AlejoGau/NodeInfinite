import { vi } from 'vitest';

/**
 * Simula el ancho de la pantalla para useMediaQuery: responde `(min-width: N px)` y `(max-width: N px)` según `width`.
 * También pide movimiento reducido, así las animaciones de salida terminan enseguida. vi.unstubAllGlobals lo deshace.
 */
export function stubViewportWidth(width: number): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    const max = /max-width:\s*(\d+)px/.exec(query);
    const matches = min
      ? width >= Number(min[1])
      : max
        ? width <= Number(max[1])
        : query.includes('prefers-reduced-motion: reduce');
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  });
}
