import type { CatalogLookup, CatalogNodeType, FlowEdge, FlowNode, NodeId } from '@nodeinfinite/contracts';
import { resolvePorts } from '@nodeinfinite/flow-rules';
import { MarkerType, type Edge, type Node } from '@xyflow/react';

import { nodeCategoryLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import type { FlowSnapshot } from '../../flow-document';
import type { NodeIssueSummary } from '../model/flow-validation-service';
import { NODE_BASE_HEIGHT, NODE_WIDTH, PORT_ROW_HEIGHT } from '../model/placement';

/**
 * Adaptador entre el documento del flujo y xyflow (ADR-0007): la librería solo dibuja. Conserva la identidad de los
 * nodos y conexiones que no cambiaron, así xyflow y React no vuelven a dibujarlos.
 */

/** ghost: un puerto que ya no existe pero tiene una conexión (se dibuja con borde punteado). */
export type CanvasPortOrigin = 'static' | 'dynamic' | 'error' | 'ghost';
export type CanvasPort = {
  readonly name: string;
  readonly label?: string;
  readonly origin: CanvasPortOrigin;
  readonly connected: boolean;
};

export type FlowCanvasNodeData = {
  readonly node: FlowNode;
  readonly nodeType: CatalogNodeType | undefined;
  readonly inputs: readonly CanvasPort[];
  readonly outputs: readonly CanvasPort[];
  /** Resume los puertos: si cambia, la tarjeta llama a updateNodeInternals. */
  readonly portsKey: string;
  readonly boundElementId: string | null;
  readonly issues: NodeIssueSummary;
  /** Recién creado en la sesión: entra con nf-pop. */
  readonly entering: boolean;
};
export type FlowCanvasNode = Node<FlowCanvasNodeData, 'flowNode'>;

export type FlowEdgeTone = 'normal' | 'error' | 'ghost';
export type FlowCanvasEdgeData = {
  readonly edge: FlowEdge;
  /** Solo si el origen tiene más de una salida. */
  readonly portLabel: string | null;
  readonly tone: FlowEdgeTone;
};
export type FlowCanvasEdge = Edge<FlowCanvasEdgeData, 'flowEdge'>;

const INPUT_PREFIX = 'in:';
const OUTPUT_PREFIX = 'out:';

export function inputHandleId(port: string): string {
  return `${INPUT_PREFIX}${port}`;
}

export function outputHandleId(port: string): string {
  return `${OUTPUT_PREFIX}${port}`;
}

/** El puerto de un handle (`in:main` → `main`), o null si no es del lado pedido. */
export function portFromHandle(handle: string | null | undefined, side: 'input' | 'output'): string | null {
  const prefix = side === 'input' ? INPUT_PREFIX : OUTPUT_PREFIX;
  return handle?.startsWith(prefix) === true && handle.length > prefix.length
    ? handle.slice(prefix.length)
    : null;
}

/** «2 errores, 1 advertencia», o vacío si no hay problemas. */
export function describeIssues(issues: NodeIssueSummary): string {
  const parts: string[] = [];
  if (issues.errors > 0)
    parts.push(
      issues.errors === 1
        ? t('flowEditor.issues.oneError')
        : t('flowEditor.issues.errors', { count: issues.errors }),
    );
  if (issues.warnings > 0)
    parts.push(
      issues.warnings === 1
        ? t('flowEditor.issues.oneWarning')
        : t('flowEditor.issues.warnings', { count: issues.warnings }),
    );
  return parts.join(', ');
}

/** Nombre accesible: «Enviar recordatorio, Enviar email (Acción). Clave: enviar_recordatorio. 2 errores.» */
export function describeNode(
  node: FlowNode,
  nodeType: CatalogNodeType | undefined,
  issues: NodeIssueSummary,
): string {
  const base = nodeType
    ? t('flowEditor.node.ariaLabel', {
        label: node.label,
        type: nodeType.display.name,
        category: nodeCategoryLabels[nodeType.category],
        key: node.key,
      })
    : t('flowEditor.node.ariaLabelUnknown', {
        label: node.label,
        type: node.type,
        version: node.typeVersion,
        key: node.key,
      });
  const issuesText = describeIssues(issues);
  return issuesText === '' ? base : `${base} ${issuesText}.`;
}

type PortUse = { readonly outgoing: ReadonlySet<string>; readonly incoming: ReadonlySet<string> };

function indexPortUse(snapshot: FlowSnapshot): ReadonlyMap<NodeId, PortUse> {
  const use = new Map<NodeId, { outgoing: Set<string>; incoming: Set<string> }>();
  const entry = (nodeId: NodeId) => {
    let current = use.get(nodeId);
    if (current === undefined) {
      current = { outgoing: new Set(), incoming: new Set() };
      use.set(nodeId, current);
    }
    return current;
  };
  for (const edge of snapshot.definition.edges) {
    if (!snapshot.nodesById.has(edge.source.nodeId) || !snapshot.nodesById.has(edge.target.nodeId)) continue;
    entry(edge.source.nodeId).outgoing.add(edge.source.port);
    entry(edge.target.nodeId).incoming.add(edge.target.port);
  }
  return use;
}

/**
 * Los puertos del tipo más los que solo existen por una conexión: si el tipo es conocido, esos son fantasmas; si no
 * está en el catálogo, sus puertos salen de las conexiones existentes.
 */
function buildPorts(
  resolved: readonly {
    readonly name: string;
    readonly label?: string;
    readonly origin: 'static' | 'dynamic' | 'error';
  }[],
  used: ReadonlySet<string>,
  knownType: boolean,
): readonly CanvasPort[] {
  const names = new Set(resolved.map((port) => port.name));
  const ports: CanvasPort[] = resolved.map((port) => ({
    name: port.name,
    origin: port.origin,
    connected: used.has(port.name),
    ...(port.label !== undefined ? { label: port.label } : {}),
  }));
  for (const name of [...used].sort()) {
    if (!names.has(name)) ports.push({ name, origin: knownType ? 'ghost' : 'static', connected: true });
  }
  return ports;
}

function portsKeyOf(inputs: readonly CanvasPort[], outputs: readonly CanvasPort[]): string {
  const part = (ports: readonly CanvasPort[]) =>
    ports
      .map((port) => `${port.name}:${port.origin}:${port.connected ? 1 : 0}:${port.label ?? ''}`)
      .join('|');
  return `${part(inputs)}>${part(outputs)}`;
}

export function estimatedNodeHeight(outputCount: number): number {
  return NODE_BASE_HEIGHT + Math.max(outputCount - 1, 0) * PORT_ROW_HEIGHT;
}

export function toCanvasNodes(input: {
  readonly snapshot: FlowSnapshot;
  readonly catalog: CatalogLookup;
  readonly previous: readonly FlowCanvasNode[];
  readonly getIssues: (nodeId: NodeId) => NodeIssueSummary;
  readonly entering: ReadonlySet<NodeId>;
  /** Id de la ayuda de teclado que describe a cada nodo. */
  readonly describedBy: string;
}): FlowCanvasNode[] {
  const { snapshot, catalog, getIssues, entering, describedBy } = input;
  const previousById = new Map(input.previous.map((node) => [node.id, node]));
  const portUse = indexPortUse(snapshot);
  const empty: ReadonlySet<string> = new Set();

  return snapshot.definition.nodes.map((node) => {
    const nodeType = catalog.getNodeType(node.type, node.typeVersion);
    const resolved = nodeType ? resolvePorts(nodeType, node) : { inputs: [], outputs: [] };
    const use = portUse.get(node.id);
    const inputs = buildPorts(resolved.inputs, use?.incoming ?? empty, nodeType !== undefined);
    const outputs = buildPorts(resolved.outputs, use?.outgoing ?? empty, nodeType !== undefined);
    const portsKey = portsKeyOf(inputs, outputs);
    const boundElementId = snapshot.bindingByNodeId.get(node.id)?.elementId ?? null;
    const issues = getIssues(node.id);
    const isEntering = entering.has(node.id);

    const prior = previousById.get(node.id);
    if (
      prior !== undefined &&
      prior.data.node === node &&
      prior.data.nodeType === nodeType &&
      prior.data.portsKey === portsKey &&
      prior.data.boundElementId === boundElementId &&
      prior.data.issues === issues &&
      prior.data.entering === isEntering &&
      prior.domAttributes?.['aria-describedby'] === describedBy
    ) {
      return prior;
    }

    const canvasNode: FlowCanvasNode = {
      id: node.id,
      type: 'flowNode',
      position: { x: node.position.x, y: node.position.y },
      data: { node, nodeType, inputs, outputs, portsKey, boundElementId, issues, entering: isEntering },
      ariaLabel: describeNode(node, nodeType, issues),
      domAttributes: {
        'aria-roledescription': t('flowEditor.node.roleDescription'),
        'aria-describedby': describedBy,
      },
      initialWidth: NODE_WIDTH,
      initialHeight: estimatedNodeHeight(outputs.length),
      selected: prior?.selected ?? false,
    };
    if (prior?.measured) canvasNode.measured = prior.measured;
    return canvasNode;
  });
}

export function toCanvasEdges(input: {
  readonly snapshot: FlowSnapshot;
  readonly nodes: readonly FlowCanvasNode[];
  readonly previous: readonly FlowCanvasEdge[];
}): FlowCanvasEdge[] {
  const nodesById = new Map(input.nodes.map((node) => [node.id, node]));
  const previousById = new Map(input.previous.map((edge) => [edge.id, edge]));

  return input.snapshot.definition.edges.flatMap((edge) => {
    const source = nodesById.get(edge.source.nodeId);
    const target = nodesById.get(edge.target.nodeId);
    if (source === undefined || target === undefined) return [];
    const sourcePort = source.data.outputs.find((port) => port.name === edge.source.port);
    const targetPort = target.data.inputs.find((port) => port.name === edge.target.port);
    const tone: FlowEdgeTone =
      sourcePort?.origin === 'ghost' || targetPort?.origin === 'ghost'
        ? 'ghost'
        : sourcePort?.origin === 'error'
          ? 'error'
          : 'normal';
    const portLabel =
      source.data.outputs.length > 1 ? (sourcePort?.label ?? sourcePort?.name ?? edge.source.port) : null;

    const prior = previousById.get(edge.id);
    if (
      prior?.data &&
      prior.data.edge === edge &&
      prior.data.portLabel === portLabel &&
      prior.data.tone === tone
    )
      return [prior];

    const canvasEdge: FlowCanvasEdge = {
      id: edge.id,
      type: 'flowEdge',
      source: edge.source.nodeId,
      target: edge.target.nodeId,
      sourceHandle: outputHandleId(edge.source.port),
      targetHandle: inputHandleId(edge.target.port),
      data: { edge, portLabel, tone },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 18,
        height: 18,
        color: tone === 'normal' ? 'var(--flow-edge)' : 'var(--danger)',
      },
      focusable: false,
      selected: prior?.selected ?? false,
    };
    return [canvasEdge];
  });
}
