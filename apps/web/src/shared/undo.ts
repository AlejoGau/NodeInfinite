import type * as Y from 'yjs';

/**
 * Una historia de deshacer que el UndoCoordinator puede ordenar junto a otras (docs/12-vista-tecnica.md §9.6, D7):
 * el tablero y la historia "desde el tablero" de cada flujo.
 */
/** 'updated': la última acción se agrandó (sigue siendo un solo paso de deshacer). */
export type UndoStackEvent = 'added' | 'updated' | 'cleared';

export interface UndoTarget {
  readonly id: string;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  /** 'added' y 'updated' solo para cambios nuevos del usuario: no se emiten mientras el propio target deshace o rehace. */
  onStackEvent(listener: (event: UndoStackEvent) => void): () => void;
}

/**
 * Adapta un Y.UndoManager a UndoTarget.
 *
 * - `stack-item-added` es una acción nueva ('added') y `stack-item-updated`, un cambio que se sumó al último paso
 *   ('updated'), solo si van a la pila de deshacer (`type: 'undo'`) y el manager no está rehaciendo: al deshacer, Yjs
 *   agrega el paso a la pila de rehacer, y al rehacer, a la de deshacer; ninguno de los dos es algo nuevo del usuario.
 * - `stack-cleared` emite 'cleared'.
 *
 * `undo` y `redo` permiten pasar por el dueño de la historia (que puede necesitar cortar la captura de cambios).
 */
export function undoManagerTarget(options: {
  readonly id: string;
  readonly manager: Y.UndoManager;
  readonly undo?: () => boolean;
  readonly redo?: () => boolean;
}): UndoTarget {
  const { id, manager } = options;
  const undo =
    options.undo ??
    (() => {
      if (!manager.canUndo()) return false;
      return manager.undo() !== null;
    });
  const redo =
    options.redo ??
    (() => {
      if (!manager.canRedo()) return false;
      return manager.redo() !== null;
    });

  return {
    id,
    undo,
    redo,
    canUndo: () => manager.canUndo(),
    canRedo: () => manager.canRedo(),
    onStackEvent(listener) {
      const isNew = (event: { readonly type: 'undo' | 'redo' }) => event.type === 'undo' && !manager.redoing;
      const onAdded = (event: { readonly type: 'undo' | 'redo' }) => {
        if (isNew(event)) listener('added');
      };
      const onUpdated = (event: { readonly type: 'undo' | 'redo' }) => {
        if (isNew(event)) listener('updated');
      };
      const onCleared = () => listener('cleared');
      manager.on('stack-item-added', onAdded);
      manager.on('stack-item-updated', onUpdated);
      manager.on('stack-cleared', onCleared);
      return () => {
        manager.off('stack-item-added', onAdded);
        manager.off('stack-item-updated', onUpdated);
        manager.off('stack-cleared', onCleared);
      };
    },
  };
}
