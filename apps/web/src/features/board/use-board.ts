import { useEffect, useState, useSyncExternalStore } from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';

import { BoardStore, type BoardSnapshot } from './model/board-store';

export function useBoardSnapshot(store: BoardStore): BoardSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export type BoardStorageStatus = 'loading' | 'ready' | 'unavailable';

const LOAD_TIMEOUT_MS = 4000;

/** Algunos navegadores bloquean IndexedDB (modo privado, iframes aislados); el solo acceso puede fallar. */
function canUseIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

/**
 * Lienzo guardado en este navegador (IndexedDB). Sin registro ni servidor por ahora:
 * para colaborar en tiempo real alcanza con sumar un proveedor de red al mismo documento.
 */
export function useLocalBoardStore(workspaceId: string): { store: BoardStore; status: BoardStorageStatus } {
  const [store] = useState(() => new BoardStore());
  const [status, setStatus] = useState<BoardStorageStatus>('loading');

  useEffect(() => {
    let cancelled = false;
    let persistence: IndexeddbPersistence | null = null;
    const markUnavailable = () => {
      if (!cancelled) setStatus((current) => (current === 'loading' ? 'unavailable' : current));
    };

    if (!canUseIndexedDb()) {
      // Sin almacenamiento el lienzo funciona igual, en memoria; se avisa que no se va a guardar.
      queueMicrotask(markUnavailable);
      return () => {
        cancelled = true;
      };
    }

    const timeout = window.setTimeout(markUnavailable, LOAD_TIMEOUT_MS);
    try {
      persistence = new IndexeddbPersistence(`nodeinfinite:workspace:${workspaceId}:board`, store.doc);
      persistence.whenSynced
        .then(() => {
          if (cancelled) return;
          window.clearTimeout(timeout);
          store.clearHistory();
          setStatus('ready');
        })
        .catch(markUnavailable);
    } catch {
      window.clearTimeout(timeout);
      markUnavailable();
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      void persistence?.destroy();
    };
  }, [store, workspaceId]);

  return { store, status };
}
