import type { CatalogLookup, EdgeId, FlowNode, NodeId } from '@nodeinfinite/contracts';
import {
  buildFlowGraph,
  resolvePorts,
  topologicalOrder,
  type FlowValidationResult,
} from '@nodeinfinite/flow-rules';

import type { FlowSnapshot } from '../../flow-document';

export type StepLink = {
  readonly edgeId: EdgeId;
  readonly nodeId: NodeId;
  readonly nodeLabel: string;
  /** La salida del origen; su etiqueta solo si el origen tiene más de una salida. */
  readonly port: string;
  readonly portLabel?: string;
};

export type StepRow = {
  readonly nodeId: NodeId;
  readonly label: string;
  readonly key: string;
  /** display.name del tipo, o el type tal cual si no está en el catálogo. */
  readonly typeName: string;
  readonly incoming: readonly StepLink[];
  readonly outgoing: readonly StepLink[];
  readonly errorCount: number;
  readonly warningCount: number;
};

function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function byPosition(a: FlowNode, b: FlowNode): number {
  return a.position.y - b.position.y || a.position.x - b.position.x || compareIds(a.id, b.id);
}

/**
 * El modelo de la lista de pasos (docs/12-vista-tecnica.md §10.7): los nodos en orden topológico (con ciclos, por
 * posición), con lo que entra y lo que sale de cada uno. Las conexiones a nodos que no existen no se muestran.
 */
export function buildStepsOutline(
  snapshot: FlowSnapshot,
  catalog: CatalogLookup,
  validation: FlowValidationResult,
): readonly StepRow[] {
  const { definition, nodesById } = snapshot;
  const graph = buildFlowGraph(definition);
  const order = topologicalOrder(graph) ?? [...definition.nodes].sort(byPosition).map((node) => node.id);

  const portLabels = new Map<
    NodeId,
    { readonly many: boolean; readonly labels: ReadonlyMap<string, string> }
  >();
  const outputsOf = (node: FlowNode) => {
    const cached = portLabels.get(node.id);
    if (cached) return cached;
    const nodeType = catalog.getNodeType(node.type, node.typeVersion);
    const outputs = nodeType === undefined ? [] : resolvePorts(nodeType, node).outputs;
    const entry = {
      many: outputs.length > 1,
      labels: new Map(outputs.map((port) => [port.name, port.label ?? port.name])),
    };
    portLabels.set(node.id, entry);
    return entry;
  };

  const link = (edgeId: EdgeId, source: FlowNode, other: FlowNode, port: string): StepLink => {
    const outputs = outputsOf(source);
    return {
      edgeId,
      nodeId: other.id,
      nodeLabel: other.label,
      port,
      ...(outputs.many ? { portLabel: outputs.labels.get(port) ?? port } : {}),
    };
  };

  return order.flatMap((nodeId) => {
    const node = nodesById.get(nodeId);
    if (node === undefined) return [];
    const incoming = (graph.incoming.get(nodeId) ?? []).flatMap((edge) => {
      const source = nodesById.get(edge.source.nodeId);
      return source ? [link(edge.id, source, source, edge.source.port)] : [];
    });
    const outgoing = (graph.outgoing.get(nodeId) ?? []).flatMap((edge) => {
      const target = nodesById.get(edge.target.nodeId);
      return target ? [link(edge.id, node, target, edge.source.port)] : [];
    });
    const diagnostics = validation.byNodeId.get(nodeId) ?? [];
    const errorCount = diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length;
    return [
      {
        nodeId,
        label: node.label,
        key: node.key,
        typeName: catalog.getNodeType(node.type, node.typeVersion)?.display.name ?? node.type,
        incoming,
        outgoing,
        errorCount,
        warningCount: diagnostics.length - errorCount,
      },
    ];
  });
}
