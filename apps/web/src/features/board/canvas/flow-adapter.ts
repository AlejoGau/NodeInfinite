import type { BoardElement, BoardElementKind, Connector, ElementSide } from '@nodeinfinite/contracts';
import { MarkerType, type Edge, type Node } from '@xyflow/react';

import { elementKindLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';

/**
 * Adaptador entre nuestro documento y xyflow. La librería solo dibuja (ADR-0007):
 * si mañana se cambia, se reescribe este archivo y los componentes de nodo, no el modelo.
 */

export type BoardNodeData = { element: BoardElement };
export type BoardNode = Node<BoardNodeData, BoardElementKind>;
export type BoardEdge = Edge;

/** Los marcos se arrastran desde su barra de título, para poder seleccionar lo de adentro. */
export const FRAME_DRAG_HANDLE_CLASS = 'nf-frame-handle';

const DEFAULT_FROM_SIDE: ElementSide = 'right';
const DEFAULT_TO_SIDE: ElementSide = 'left';

export function describeElement(element: BoardElement): string {
  const text = element.kind === 'frame' ? element.title : element.text;
  return t('board.aria.node', { kind: elementKindLabels[element.kind], text: text || '—' });
}

/**
 * Arma los nodos a partir del documento conservando lo que es solo de la vista (selección, medidas).
 * `forcedSelection` reemplaza la selección: por ejemplo, para seleccionar lo que se acaba de crear.
 */
export function toFlowNodes(
  elements: readonly BoardElement[],
  previous: readonly BoardNode[],
  forcedSelection: ReadonlySet<string> | null,
): BoardNode[] {
  const previousById = new Map(previous.map((node) => [node.id, node]));

  return elements.map((element) => {
    const prior = previousById.get(element.id);
    const selected = forcedSelection ? forcedSelection.has(element.id) : (prior?.selected ?? false);
    const node: BoardNode = {
      id: element.id,
      type: element.kind,
      position: { x: element.geometry.x, y: element.geometry.y },
      width: element.geometry.width,
      height: element.geometry.height,
      data: { element },
      ariaLabel: describeElement(element),
      selected,
    };
    if (element.kind === 'frame') {
      node.dragHandle = `.${FRAME_DRAG_HANDLE_CLASS}`;
    } else if (element.frameId) {
      node.parentId = element.frameId;
    }
    if (prior?.measured) node.measured = prior.measured;
    return node;
  });
}

export function toFlowEdges(connectors: readonly Connector[], previous: readonly BoardEdge[]): BoardEdge[] {
  const selected = new Set(previous.filter((edge) => edge.selected).map((edge) => edge.id));
  return connectors.map((connector) => ({
    id: connector.id,
    source: connector.from,
    target: connector.to,
    sourceHandle: connector.fromSide ?? DEFAULT_FROM_SIDE,
    targetHandle: connector.toSide ?? DEFAULT_TO_SIDE,
    type: 'smoothstep',
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: 'var(--canvas-stroke)' },
    selected: selected.has(connector.id),
  }));
}

export function isElementSide(value: string | null | undefined): value is ElementSide {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left';
}
