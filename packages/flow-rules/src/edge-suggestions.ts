import type {
  Binding,
  CatalogLookup,
  FlowDefinition,
  FlowNode,
  NodeId,
  PortRef,
} from '@nodeinfinite/contracts';

import { checkConnection } from './connection';
import { buildFlowGraph, compareIds, topologicalOrder } from './graph';
import { resolvePorts } from './ports';

export type SuggestedEdge = {
  readonly source: PortRef;
  readonly target: PortRef;
  readonly fromElementId: string;
  readonly toElementId: string;
};

type BindingEnds = { readonly first: FlowNode | undefined; readonly last: FlowNode | undefined };

/** Primer y último nodo existente del vínculo, por orden topológico (por id si el grafo tiene ciclos). */
function bindingEnds(
  binding: Binding,
  nodesById: ReadonlyMap<NodeId, FlowNode>,
  rank: ReadonlyMap<NodeId, number>,
): BindingEnds {
  const nodes = binding.nodeIds
    .map((nodeId) => nodesById.get(nodeId))
    .filter((node): node is FlowNode => node !== undefined)
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0) || compareIds(a.id, b.id));
  return { first: nodes[0], last: nodes[nodes.length - 1] };
}

/** Por cada conector del tablero entre el elemento y otro ya vinculado: del último nodo del vínculo de origen (por
 *  orden topológico) por su primera salida, a la primera entrada del primer nodo del vínculo de destino. Solo las
 *  que pasan checkConnection y no existen ya. Se sugieren; nunca se crean solas (doc 05). */
export function suggestEdgesFromConnectors(input: {
  readonly elementId: string;
  readonly connectors: readonly { readonly from: string; readonly to: string }[];
  readonly definition: FlowDefinition;
  readonly catalog: CatalogLookup;
}): readonly SuggestedEdge[] {
  const { elementId, connectors, definition, catalog } = input;
  const bindingByElement = new Map<string, Binding>();
  for (const binding of [...definition.bindings].sort((a, b) => compareIds(a.id, b.id))) {
    if (!bindingByElement.has(binding.elementId)) bindingByElement.set(binding.elementId, binding);
  }
  if (!bindingByElement.has(elementId)) return [];

  const graph = buildFlowGraph(definition);
  const order = topologicalOrder(graph) ?? graph.nodeIds;
  const rank = new Map(order.map((nodeId, index) => [nodeId, index]));
  const nodesById = new Map(definition.nodes.map((node) => [node.id, node]));

  const suggestions: SuggestedEdge[] = [];
  const seen = new Set<string>();
  for (const connector of connectors) {
    if (connector.from === connector.to) continue;
    if (connector.from !== elementId && connector.to !== elementId) continue;
    const fromBinding = bindingByElement.get(connector.from);
    const toBinding = bindingByElement.get(connector.to);
    if (fromBinding === undefined || toBinding === undefined) continue;

    const sourceNode = bindingEnds(fromBinding, nodesById, rank).last;
    const targetNode = bindingEnds(toBinding, nodesById, rank).first;
    if (sourceNode === undefined || targetNode === undefined) continue;
    const sourceType = catalog.getNodeType(sourceNode.type, sourceNode.typeVersion);
    const targetType = catalog.getNodeType(targetNode.type, targetNode.typeVersion);
    if (sourceType === undefined || targetType === undefined) continue;
    const sourcePort = resolvePorts(sourceType, sourceNode).outputs[0];
    const targetPort = resolvePorts(targetType, targetNode).inputs[0];
    if (sourcePort === undefined || targetPort === undefined) continue;

    const source: PortRef = { nodeId: sourceNode.id, port: sourcePort.name };
    const target: PortRef = { nodeId: targetNode.id, port: targetPort.name };
    const pair = JSON.stringify([source.nodeId, source.port, target.nodeId, target.port]);
    if (seen.has(pair) || !checkConnection(definition, catalog, source, target).ok) continue;
    seen.add(pair);
    suggestions.push({ source, target, fromElementId: connector.from, toElementId: connector.to });
  }
  return suggestions;
}
