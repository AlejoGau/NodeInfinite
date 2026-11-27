import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';

/** Sin escribir durante este tiempo, el borrador se guarda solo. */
export const FIELD_DRAFT_DELAY_MS = 600;

export type FieldDraftOptions<T> = {
  /** El valor guardado (el del documento). */
  readonly value: T;
  /** Guarda el borrador. Devuelve false si no se pudo: el borrador queda y el campo lo dice. */
  readonly onCommit: (draft: T) => boolean;
  readonly equals?: (a: T, b: T) => boolean;
  readonly delayMs?: number;
  /** Un campo de una línea guarda con Enter. */
  readonly commitOnEnter?: boolean;
};

export type FieldDraft<T> = {
  /** Lo que muestra el campo: el borrador si hay cambios propios; si no, el valor guardado. */
  readonly draft: T;
  readonly dirty: boolean;
  /** El último guardado falló (el documento lo rechazó). */
  readonly failed: boolean;
  readonly setDraft: (next: T) => void;
  /** Guarda ya, si hay cambios propios. */
  readonly commit: () => void;
  /** Descarta los cambios propios. */
  readonly reset: () => void;
  readonly onBlur: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
};

type DraftState<T> = { readonly dirty: false } | { readonly dirty: true; readonly draft: T; readonly failed: boolean };

/**
 * Borrador de un campo (docs/12-vista-tecnica.md §10.6): guarda al salir, con Enter (una línea) o tras 600 ms sin
 * escribir. Sin cambios propios, el campo muestra siempre el valor guardado, así que un cambio que llega de afuera se
 * adopta solo; con cambios propios, gana el local al guardar.
 *
 * No hay setState en efectos: el valor de afuera no se copia al estado, se lee directo mientras no haya borrador.
 */
export function useFieldDraft<T>({
  value,
  onCommit,
  equals = Object.is,
  delayMs = FIELD_DRAFT_DELAY_MS,
  commitOnEnter = false,
}: FieldDraftOptions<T>): FieldDraft<T> {
  const [state, setState] = useState<DraftState<T>>({ dirty: false });
  const pending = useRef<{ draft: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ value, onCommit, equals });

  useEffect(() => {
    latest.current = { value, onCommit, equals };
  });

  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const commit = useCallback(() => {
    clearTimer();
    const current = pending.current;
    if (current === null) return;
    const { value: saved, onCommit: save, equals: same } = latest.current;
    if (same(current.draft, saved)) {
      pending.current = null;
      setState({ dirty: false });
      return;
    }
    if (save(current.draft)) {
      pending.current = null;
      setState({ dirty: false });
    } else {
      setState({ dirty: true, draft: current.draft, failed: true });
    }
  }, [clearTimer]);

  const setDraft = useCallback(
    (next: T) => {
      pending.current = { draft: next };
      setState({ dirty: true, draft: next, failed: false });
      clearTimer();
      timer.current = setTimeout(commit, delayMs);
    },
    [clearTimer, commit, delayMs],
  );

  const reset = useCallback(() => {
    clearTimer();
    pending.current = null;
    setState({ dirty: false });
  }, [clearTimer]);

  // Al desmontar (se cierra el inspector, cambia el nodo), lo que quedaba pendiente se guarda.
  useEffect(() => () => commit(), [commit]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (commitOnEnter && event.key === 'Enter' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        commit();
      }
    },
    [commit, commitOnEnter],
  );

  return {
    draft: state.dirty ? state.draft : value,
    dirty: state.dirty,
    failed: state.dirty && state.failed,
    setDraft,
    commit,
    reset,
    onBlur: commit,
    onKeyDown,
  };
}
