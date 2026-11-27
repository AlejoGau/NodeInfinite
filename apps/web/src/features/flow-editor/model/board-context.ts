import type { BoardElementKind, ProcessId } from '@nodeinfinite/contracts';
import type { BoardContext } from '@nodeinfinite/flow-rules';

import type { BoardSnapshot } from '../../board/model/board-store';

/** Lo que la validación necesita saber del tablero: qué elementos existen, de qué clase son y en qué marco están. */
export function buildBoardContext(board: BoardSnapshot, processId: ProcessId): BoardContext {
  const elements = new Map<string, { readonly kind: BoardElementKind; readonly frameId: string | null }>();
  for (const element of board.elements) {
    elements.set(element.id, {
      kind: element.kind,
      frameId: element.kind === 'frame' ? null : (element.frameId ?? null),
    });
  }
  return { processId, elements };
}
