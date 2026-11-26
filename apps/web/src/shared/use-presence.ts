import { useEffect, useState } from 'react';

import { prefersReducedMotion } from './dom';

export type PresenceState = 'entering' | 'leaving';

/**
 * Mantiene montado un elemento mientras corre su animación de salida.
 * Con movimiento reducido, sale al instante.
 */
export function usePresence(open: boolean, exitMs: number): { mounted: boolean; state: PresenceState } {
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState<PresenceState>('entering');

  useEffect(() => {
    if (open) {
      const frame = requestAnimationFrame(() => {
        setMounted(true);
        setState('entering');
      });
      return () => cancelAnimationFrame(frame);
    }
    const frame = requestAnimationFrame(() => setState('leaving'));
    const timer = window.setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : exitMs);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [open, exitMs]);

  return { mounted: mounted || open, state: open ? 'entering' : state };
}
