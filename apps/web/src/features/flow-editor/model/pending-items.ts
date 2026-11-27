import { isContentElement, type NodeId, type ProcessId } from '@nodeinfinite/contracts';
import type { FlowValidationResult } from '@nodeinfinite/flow-rules';

import type { BoardSnapshot } from '../../board/model/board-store';
import { elementLabel, processElements, type FlowSnapshot } from '../../flow-document';

export type OrphanReason = 'elementMissing' | 'elementOutsideProcess' | 'elementIsFrame' | 'nodesMissing';

export type PendingItem =
  | {
      readonly kind: 'automationRequest';
      readonly elementId: string;
      readonly label: string;
      readonly note?: string;
      readonly requestedAt: string;
    }
  | {
      readonly kind: 'orphanBinding';
      readonly elementId: string;
      readonly nodeIds: readonly NodeId[];
      readonly reason: OrphanReason;
    }
  | {
      readonly kind: 'stepInProgress';
      readonly elementId: string;
      readonly label: string;
      readonly nodeIds: readonly NodeId[];
      readonly errorCount: number;
    };

/**
 * Lo que queda por hacer en el proceso (docs/12-vista-tecnica.md §10.7), en tres grupos y en este orden: pedidos de
 * automatización sin vincular (en el orden del tablero), vínculos huérfanos y pasos en construcción (en el orden de
 * los vínculos).
 */
export function computePendingItems(input: {
  board: BoardSnapshot;
  flow: FlowSnapshot;
  processId: ProcessId;
  validation: FlowValidationResult;
}): readonly PendingItem[] {
  const { board, flow, processId, validation } = input;
  const requests: PendingItem[] = [];
  const orphans: PendingItem[] = [];
  const steps: PendingItem[] = [];

  for (const element of processElements(board, processId)) {
    const request = element.automationRequest;
    if (request === undefined || flow.bindingByElementId.has(element.id)) continue;
    requests.push({
      kind: 'automationRequest',
      elementId: element.id,
      label: elementLabel(element),
      requestedAt: request.requestedAt,
      ...(request.note !== undefined && request.note.trim() !== '' ? { note: request.note } : {}),
    });
  }

  for (const binding of flow.definition.bindings) {
    const element = board.elementsById.get(binding.elementId);
    const reason: OrphanReason | null =
      element === undefined
        ? 'elementMissing'
        : !isContentElement(element)
          ? 'elementIsFrame'
          : element.frameId !== processId
            ? 'elementOutsideProcess'
            : binding.nodeIds.some((nodeId) => !flow.nodesById.has(nodeId))
              ? 'nodesMissing'
              : null;
    if (reason !== null) {
      orphans.push({ kind: 'orphanBinding', elementId: binding.elementId, nodeIds: binding.nodeIds, reason });
      continue;
    }
    if (element === undefined) continue;
    steps.push({
      kind: 'stepInProgress',
      elementId: binding.elementId,
      label: elementLabel(element),
      nodeIds: binding.nodeIds,
      errorCount: binding.nodeIds.reduce(
        (total, nodeId) =>
          total +
          (validation.byNodeId.get(nodeId) ?? []).filter((diagnostic) => diagnostic.severity === 'error')
            .length,
        0,
      ),
    });
  }

  return [...requests, ...orphans, ...steps];
}

/** El contador de Pendientes suma los pedidos y los vínculos huérfanos (los pasos en construcción no cuentan). */
export function pendingCount(items: readonly PendingItem[]): number {
  return items.filter((item) => item.kind !== 'stepInProgress').length;
}
