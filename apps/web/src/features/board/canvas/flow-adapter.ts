import type { BoardElement, BoardElementKind, Connector, ElementSide } from '@nodeinfinite/contracts';
import { MarkerType, type Edge, type Node } from '@xyflow/react';

import { elementKindLabels, type MessageKey } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import type { BoardStepsApi, StepBadgeInfo, StepCoverage } from '../conversion';

/**
 * Adaptador entre nuestro documento y xyflow. La librería solo dibuja (ADR-0007):
 * si mañana se cambia, se reescribe este archivo y los componentes de nodo, no el modelo.
 */

export type BoardNodeData = {
  element: BoardElement;
  /** Estado del paso (insignia); null o ausente = documentación, cargando o tablero sin flujos. */
  step?: StepBadgeInfo | null;
  /** Solo en marcos: cuántos pasos están en construcción. */
  coverage?: StepCoverage | null;
  /** Este elemento tiene abierto el pedido de automatización. */
  requestingAutomation?: boolean;
};

/** Lo que el adaptador lee de los estados de los pasos. */
export type BoardStepsReader = Pick<
  BoardStepsApi,
  'getStatus' | 'getCoverage' | 'getAutomationRequestTarget'
>;

export const STEP_STATUS_LABELS: Readonly<Record<StepBadgeInfo['status'], MessageKey>> = {
  documentation: 'conversion.status.documentation',
  automationRequested: 'conversion.status.automationRequested',
  inProgress: 'conversion.status.inProgress',
  withProblems: 'conversion.status.withProblems',
  waitingForPerson: 'conversion.status.waitingForPerson',
  automated: 'conversion.status.automated',
};
export type BoardNode = Node<BoardNodeData, BoardElementKind>;
export type BoardEdge = Edge;

/** Los marcos se arrastran desde su barra de título, para poder seleccionar lo de adentro. */
export const FRAME_DRAG_HANDLE_CLASS = 'nf-frame-handle';

const DEFAULT_FROM_SIDE: ElementSide = 'right';
const DEFAULT_TO_SIDE: ElementSide = 'left';

/** «Nota: Le confirmo el horario. Estado: En construcción.»: el estado del paso llega al lector de pantalla. */
export function describeElement(element: BoardElement, step?: StepBadgeInfo | null): string {
  const text = element.kind === 'frame' ? element.title : element.text;
  const description = t('board.aria.node', { kind: elementKindLabels[element.kind], text: text || '—' });
  if (!step || step.status === 'documentation') return description;
  return t('conversion.aria.withStatus', { description, status: t(STEP_STATUS_LABELS[step.status]) });
}

/**
 * Arma los nodos a partir del documento conservando lo que es solo de la vista (selección, medidas).
 * `forcedSelection` reemplaza la selección: por ejemplo, para seleccionar lo que se acaba de crear.
 * `steps`, si viene, agrega a cada elemento el estado de su paso (y a cada marco su cobertura).
 */
export function toFlowNodes(
  elements: readonly BoardElement[],
  previous: readonly BoardNode[],
  forcedSelection: ReadonlySet<string> | null,
  steps: BoardStepsReader | null = null,
): BoardNode[] {
  const previousById = new Map(previous.map((node) => [node.id, node]));

  return elements.map((element) => {
    const prior = previousById.get(element.id);
    const selected = forcedSelection ? forcedSelection.has(element.id) : (prior?.selected ?? false);
    const step = steps && element.kind !== 'frame' ? steps.getStatus(element.id) : null;
    const fresh: BoardNodeData = { element };
    if (steps) {
      if (element.kind === 'frame') fresh.coverage = steps.getCoverage(element.id);
      else {
        fresh.step = step;
        fresh.requestingAutomation = steps.getAutomationRequestTarget() === element.id;
      }
    }
    // Los nodos están memorizados: si nada de lo que dibujan cambió, conservan su data y no se vuelven a dibujar.
    const data = prior && sameData(prior.data, fresh) ? prior.data : fresh;
    const node: BoardNode = {
      id: element.id,
      type: element.kind,
      position: { x: element.geometry.x, y: element.geometry.y },
      width: element.geometry.width,
      height: element.geometry.height,
      data,
      ariaLabel: describeElement(element, step),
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

function sameData(a: BoardNodeData, b: BoardNodeData): boolean {
  return (
    a.element === b.element &&
    (a.step ?? null) === (b.step ?? null) &&
    (a.coverage ?? null) === (b.coverage ?? null) &&
    (a.requestingAutomation ?? false) === (b.requestingAutomation ?? false)
  );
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
