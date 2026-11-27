import type * as Y from 'yjs';

/**
 * Una historia de deshacer que el UndoCoordinator puede ordenar junto a otras (docs/12-vista-tecnica.md §9.6, D7):
 * el tablero y la historia "desde el tablero" de cada flujo.
 */
export type UndoStackEvent = 'added' | 'cleared';

export interface UndoTarget {
  readonly id: string;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  /** 'added' solo para acciones nuevas del usuario: no se emite mientras el propio target deshace o rehace. */
  onStackEvent(listener: (event: UndoStackEvent) => void): () => void;
}

/**
 * Adapta un Y.UndoManager a UndoTarget.
 *
 * - `stack-item-added` y `stack-item-updated` son una acción nueva solo si van a la pila de deshacer (`type: 'undo'`)
 *   y el manager no está rehaciendo: al deshacer, Yjs agrega el paso a la pila de rehacer, y al rehacer, a la de
 *   deshacer; ninguno de los dos es algo nuevo que hizo el usuario.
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
      const onItem = (event: { readonly type: 'undo' | 'redo' }) => {
        if (event.type === 'undo' && !manager.redoing) listener('added');
      };
      const onCleared = () => listener('cleared');
      manager.on('stack-item-added', onItem);
      manager.on('stack-item-updated', onItem);
      manager.on('stack-cleared', onCleared);
      return () => {
        manager.off('stack-item-added', onItem);
        manager.off('stack-item-updated', onItem);
        manager.off('stack-cleared', onCleared);
      };
    },
  };
}
