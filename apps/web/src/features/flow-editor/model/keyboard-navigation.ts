import type { FlowDefinition, FlowNode, NodeId } from '@nodeinfinite/contracts';

import { NODE_WIDTH } from './placement';

export type Direction = 'left' | 'right' | 'up' | 'down';

/** Por unidades de código, igual en todos los entornos (no depende del idioma). */
function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** El de menor clave y, a igualdad, el de id menor. */
function pickBest(candidates: readonly FlowNode[], score: (node: FlowNode) => number): NodeId | null {
  let best: FlowNode | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const node of candidates) {
    const value = score(node);
    if (best === null || value < bestScore || (value === bestScore && compareIds(node.id, best.id) < 0)) {
      best = node;
      bestScore = value;
    }
  }
  return best?.id ?? null;
}

/**
 * right: destinos de sus salidas (el de menor y); left: orígenes; up/down: el más cercano en la misma columna
 * (|Δx| < NODE_WIDTH) y, si no hay, el más cercano en ese semiplano. Desempate por id.
 */
export function neighborInDirection(
  definition: FlowDefinition,
  fromId: NodeId,
  direction: Direction,
): NodeId | null {
  const nodesById = new Map(definition.nodes.map((node) => [node.id, node]));
  const from = nodesById.get(fromId);
  if (from === undefined) return null;

  if (direction === 'right' || direction === 'left') {
    const linked = new Map<NodeId, FlowNode>();
    for (const edge of definition.edges) {
      const [self, other] =
        direction === 'right'
          ? [edge.source.nodeId, edge.target.nodeId]
          : [edge.target.nodeId, edge.source.nodeId];
      if (self !== fromId || other === fromId) continue;
      const node = nodesById.get(other);
      if (node !== undefined) linked.set(node.id, node);
    }
    return pickBest([...linked.values()], (node) => node.position.y);
  }

  const sign = direction === 'down' ? 1 : -1;
  const inHalfPlane = definition.nodes.filter(
    (node) => node.id !== fromId && (node.position.y - from.position.y) * sign > 0,
  );
  const sameColumn = inHalfPlane.filter((node) => Math.abs(node.position.x - from.position.x) < NODE_WIDTH);
  if (sameColumn.length > 0)
    return pickBest(sameColumn, (node) => Math.abs(node.position.y - from.position.y));
  return pickBest(inHalfPlane, (node) =>
    Math.hypot(node.position.x - from.position.x, node.position.y - from.position.y),
  );
}
