import type { CatalogNodeType, ContentElement } from '@nodeinfinite/contracts';
import { instantiateNode } from '@nodeinfinite/flow-rules';

import { newId } from '../../../shared/ids';
import type { EditSurface, FlowStore } from '../../flow-document';
import { placeForElement } from '../../flow-editor/model/placement';

/** Primera línea del texto, sin espacios en los bordes. instantiateNode la recorta a 120 y, vacía, usa el nombre del tipo. */
export function firstLineOf(text: string): string {
  return (text.trim().split(/\r?\n/, 1)[0] ?? '').trim();
}

/**
 * Convierte un elemento del tablero en un nodo vinculado (docs/12-vista-tecnica.md §10.13): label de la primera línea,
 * clave derivada, posición parecida a la del tablero (`placeForElement`) y nodo + vínculo en una sola transacción, así
 * un solo «Deshacer» de esa superficie los quita a los dos.
 */
export function convertElementToNode(input: {
  readonly store: FlowStore;
  readonly element: ContentElement;
  readonly nodeType: CatalogNodeType;
  readonly surface?: EditSurface;
  readonly generateId?: () => string;
}): ReturnType<FlowStore['convertElement']> {
  const { store, element, nodeType } = input;
  const { nodes } = store.getSnapshot().definition;
  const node = instantiateNode(nodeType, {
    position: placeForElement(element.geometry, nodes),
    label: firstLineOf(element.text),
    existingKeys: new Set(nodes.map((existing) => existing.key)),
    generateId: input.generateId ?? newId,
  });
  return store.convertElement({ elementId: element.id, node }, input.surface ?? 'board');
}
