import {
  isContentElement,
  type BoardElement,
  type ContentElement,
  type NodeId,
  type ProcessId,
} from '@nodeinfinite/contracts';

import { t } from '../../i18n/t';
import type { BoardSnapshot } from '../board/model/board-store';
import type { FlowSnapshot } from './flow-store';

/** Lectura combinada del tablero y del flujo de un proceso (docs/12-vista-tecnica.md §9.2). */

const MAX_ELEMENT_LABEL_LENGTH = 80;

/** Elementos de contenido del marco del proceso. */
export function processElements(board: BoardSnapshot, processId: ProcessId): readonly ContentElement[] {
  return board.elements.filter(
    (element): element is ContentElement => isContentElement(element) && element.frameId === processId,
  );
}

/** Primera línea del texto, recortada a 80. Un marco usa su título o «Proceso sin nombre». */
export function elementLabel(element: BoardElement): string {
  if (!isContentElement(element)) return element.title.trim() || t('ui.flow.unnamedProcess');
  const firstLine = element.text.trim().split(/\r?\n/, 1)[0] ?? '';
  return firstLine.trim().slice(0, MAX_ELEMENT_LABEL_LENGTH);
}

/** Elementos de contenido del marco que son pasos: tienen un conector o están vinculados (doc 05). */
export function processSteps(
  board: BoardSnapshot,
  processId: ProcessId,
  bound: ReadonlySet<string>,
): readonly ContentElement[] {
  const connected = new Set<string>();
  for (const connector of board.connectors) {
    connected.add(connector.from);
    connected.add(connector.to);
  }
  return processElements(board, processId).filter(
    (element) => connected.has(element.id) || bound.has(element.id),
  );
}

/** Label del elemento del tablero al que está vinculado cada nodo. Los vínculos a elementos que no existen se omiten. */
export function bindingLabels(board: BoardSnapshot, flow: FlowSnapshot): ReadonlyMap<NodeId, string> {
  const labels = new Map<NodeId, string>();
  for (const binding of flow.definition.bindings) {
    const element = board.elementsById.get(binding.elementId);
    if (!element) continue;
    const label = elementLabel(element);
    for (const nodeId of binding.nodeIds) if (!labels.has(nodeId)) labels.set(nodeId, label);
  }
  return labels;
}
