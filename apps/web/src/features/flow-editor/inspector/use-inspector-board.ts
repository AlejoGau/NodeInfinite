import type { CatalogIndex, NodeId, ProcessId } from '@nodeinfinite/contracts';
import { suggestEdgesFromConnectors } from '@nodeinfinite/flow-rules';
import { useMemo } from 'react';

import type { BoardSnapshot } from '../../board/model/board-store';
import { elementLabel, processSteps, type FlowSnapshot } from '../../flow-document';
import type { NodeInspectorProps } from './NodeInspector';

export type UnboundStep = { readonly id: string; readonly label: string };

/**
 * Lo que el inspector necesita del tablero (los textos de los pasos, los pasos sin lógica y las conexiones sugeridas
 * por las flechas del paso del nodo inspeccionado). Lo usan la vista técnica y el panel del paso.
 */
export function useInspectorBoard(input: {
  readonly board: BoardSnapshot;
  readonly snapshot: FlowSnapshot;
  readonly processId: ProcessId;
  readonly catalog: CatalogIndex;
  readonly inspectorNodeId: NodeId | null;
}): { readonly unboundSteps: readonly UnboundStep[]; readonly inspectorBoard: NodeInspectorProps['board'] } {
  const { board, snapshot, processId, catalog, inspectorNodeId } = input;
  const unboundSteps = useMemo(() => {
    const bound = new Set(snapshot.definition.bindings.map((binding) => binding.elementId));
    return processSteps(board, processId, bound)
      .filter((element) => !bound.has(element.id))
      .map((element) => ({ id: element.id, label: elementLabel(element) }));
  }, [board, snapshot, processId]);
  const inspectedBinding =
    inspectorNodeId === null ? undefined : snapshot.bindingByNodeId.get(inspectorNodeId);
  const inspectorBoard = useMemo(
    () => ({
      label: (elementId: string) => {
        const element = board.elementsById.get(elementId);
        return element ? elementLabel(element) : undefined;
      },
      unboundSteps,
      suggestedEdges: inspectedBinding
        ? suggestEdgesFromConnectors({
            elementId: inspectedBinding.elementId,
            connectors: board.connectors,
            definition: snapshot.definition,
            catalog,
          })
        : [],
    }),
    [board, unboundSteps, inspectedBinding, snapshot, catalog],
  );
  return { unboundSteps, inspectorBoard };
}
