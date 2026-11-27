import {
  MAX_NODE_LABEL_LENGTH,
  type CatalogNodeType,
  type FlowNode,
  type FlowPosition,
} from '@nodeinfinite/contracts';

import { deriveNodeKey } from './keys';
import { defaultParameters } from './parameters';

/** Recorta sin dejar media letra: si el corte parte un par sustituto, se saca la mitad que sobra. */
function truncateLabel(label: string): string {
  if (label.length <= MAX_NODE_LABEL_LENGTH) return label;
  const cut = label.slice(0, MAX_NODE_LABEL_LENGTH);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/** label = options.label (recortado a 120) ?? display.name; key = deriveNodeKey; parameters = defaultParameters;
 *  typeVersion = nodeType.version; sin policy (se usa la del catálogo por defecto). Un label en blanco usa
 *  display.name. */
export function instantiateNode(
  nodeType: CatalogNodeType,
  options: {
    readonly position: FlowPosition;
    readonly label?: string;
    readonly existingKeys: ReadonlySet<string>;
    readonly generateId: () => string;
  },
): Omit<FlowNode, 'id'> {
  const requested = options.label?.trim() ?? '';
  const label = truncateLabel(requested === '' ? nodeType.display.name : requested);
  return {
    key: deriveNodeKey(label, options.existingKeys, nodeType.type),
    type: nodeType.type,
    typeVersion: nodeType.version,
    label,
    parameters: defaultParameters(nodeType.parameters, options.generateId),
    position: { x: options.position.x, y: options.position.y },
  };
}
