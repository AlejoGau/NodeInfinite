import type { ProcessId } from '@nodeinfinite/contracts';

import type { BoardSnapshot } from '../board/model/board-store';
import { processOfElement } from './process-list';

/**
 * Qué muestra el panel del paso (ADR-0017): un paso dentro de un proceso, o el proceso (su marco). `id` es el elemento
 * del tablero que se seleccionó.
 */
export type StepPanelTarget =
  | { readonly kind: 'step'; readonly id: string; readonly processId: ProcessId }
  | { readonly kind: 'process'; readonly id: ProcessId; readonly processId: ProcessId };

/** Con un solo elemento seleccionado y dentro de un proceso (o el marco mismo); si no, no hay panel. */
export function stepPanelTargetFor(
  board: BoardSnapshot,
  selectedElementIds: readonly string[],
): StepPanelTarget | null {
  const [elementId] = selectedElementIds;
  if (selectedElementIds.length !== 1 || elementId === undefined) return null;
  const element = board.elementsById.get(elementId);
  const processId = processOfElement(board, elementId);
  if (!element || processId === null) return null;
  return element.kind === 'frame'
    ? { kind: 'process', id: processId, processId }
    : { kind: 'step', id: element.id, processId };
}

export function sameStepPanelTarget(a: StepPanelTarget | null, b: StepPanelTarget | null): boolean {
  return a?.kind === b?.kind && a?.id === b?.id && a?.processId === b?.processId;
}
