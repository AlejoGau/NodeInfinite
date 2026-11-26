import type { StickyColor } from '@nodeinfinite/contracts';
import { createContext, useContext } from 'react';

import type { Rect } from '../model/geometry';

/** Acciones y estado de edición que necesitan los nodos del lienzo. */
export type BoardUi = {
  editingId: string | null;
  connectFromId: string | null;
  startEditing: (id: string) => void;
  stopEditing: () => void;
  commitText: (id: string, text: string) => void;
  setColor: (id: string, color: StickyColor) => void;
  resize: (id: string, rect: Rect) => void;
  remove: (id: string) => void;
  startConnecting: (id: string) => void;
};

export const BoardUiContext = createContext<BoardUi | null>(null);

export function useBoardUi(): BoardUi {
  const ui = useContext(BoardUiContext);
  if (!ui) throw new Error('useBoardUi debe usarse dentro del lienzo');
  return ui;
}
