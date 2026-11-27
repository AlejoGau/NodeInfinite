import { useCallback, useMemo, useState } from 'react';

export type BoardConversion = {
  /** El elemento que se está convirtiendo; null si el diálogo está cerrado. */
  readonly elementId: string | null;
  start(elementId: string): void;
  close(): void;
};

/** Qué elemento tiene abierto el diálogo de conversión. Lo comparten el tablero y la vista técnica (Pendientes). */
export function useBoardConversion(): BoardConversion {
  const [elementId, setElementId] = useState<string | null>(null);
  const start = useCallback((id: string) => setElementId(id), []);
  const close = useCallback(() => setElementId(null), []);
  return useMemo(() => ({ elementId, start, close }), [elementId, start, close]);
}
