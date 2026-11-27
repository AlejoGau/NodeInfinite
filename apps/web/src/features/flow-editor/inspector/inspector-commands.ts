import {
  err,
  ok,
  type CatalogLookup,
  type FlowDefinition,
  type FlowPosition,
  type JsonValue,
  type NodeId,
  type NodePolicy,
  type Result,
} from '@nodeinfinite/contracts';
import {
  checkConnection,
  planNodeKeyRename,
  removedOutputPorts,
  resolvePorts,
  type ConnectRejection,
  type KeyRenameError,
  type KeyRenamePlan,
  type ResolvedPort,
  type SuggestedEdge,
} from '@nodeinfinite/flow-rules';

import type { FlowStore, FlowWriteError } from '../../flow-document';

/**
 * Las escrituras del inspector (docs/12-vista-tecnica.md §10.6). El inspector no importa código del lienzo: lo que
 * necesita de las reglas (puertos que desaparecen, conexiones válidas) lo resuelve acá contra flow-rules.
 */

export type PortChangeOutcome = {
  readonly prunedEdges: number;
  /** Las salidas que desaparecieron, con su label de antes: para el aviso «Se quitó «Caso 2» y su conexión». */
  readonly removedPorts: readonly ResolvedPort[];
};

function withoutParameter(
  parameters: Readonly<Record<string, JsonValue>>,
  name: string,
): Record<string, JsonValue> {
  return Object.fromEntries(Object.entries(parameters).filter(([key]) => key !== name));
}

/** Cambia un parámetro de primer nivel y poda, en la misma transacción, las conexiones de las salidas que se van. */
export function updateParameter(
  store: FlowStore,
  catalog: CatalogLookup,
  nodeId: NodeId,
  name: string,
  value: JsonValue | undefined,
): Result<PortChangeOutcome, FlowWriteError> {
  const node = store.getNode(nodeId);
  if (node === undefined) return err({ code: 'NODE_NOT_FOUND', nodeId });
  const nodeType = catalog.getNodeType(node.type, node.typeVersion);
  let removedPorts: readonly ResolvedPort[] = [];
  if (nodeType !== undefined) {
    const before = resolvePorts(nodeType, node);
    const parameters =
      value === undefined ? withoutParameter(node.parameters, name) : { ...node.parameters, [name]: value };
    const after = resolvePorts(nodeType, { parameters, policy: node.policy });
    const removed = new Set(removedOutputPorts(before, after));
    removedPorts = before.outputs.filter((port) => removed.has(port.name));
  }
  const pruneOutputPorts = removedPorts.map((port) => port.name);
  const written = store.setParameter(nodeId, name, value, { pruneOutputPorts });
  if (!written.ok) return written;
  return ok({ prunedEdges: written.value.prunedEdges, removedPorts: connectedOnly(removedPorts, written.value.prunedEdges) });
}

/** Cambia la política; volver a «Detener» con la salida «error» conectada poda esa conexión en la misma transacción. */
export function updatePolicy(
  store: FlowStore,
  catalog: CatalogLookup,
  nodeId: NodeId,
  policy: NodePolicy | undefined,
): Result<PortChangeOutcome, FlowWriteError> {
  const node = store.getNode(nodeId);
  if (node === undefined) return err({ code: 'NODE_NOT_FOUND', nodeId });
  const nodeType = catalog.getNodeType(node.type, node.typeVersion);
  let removedPorts: readonly ResolvedPort[] = [];
  if (nodeType !== undefined) {
    const before = resolvePorts(nodeType, node);
    const after = resolvePorts(nodeType, { parameters: node.parameters, policy });
    const removed = new Set(removedOutputPorts(before, after));
    removedPorts = before.outputs.filter((port) => removed.has(port.name));
  }
  const written = store.setPolicy(nodeId, policy, { pruneOutputPorts: removedPorts.map((port) => port.name) });
  if (!written.ok) return written;
  return ok({ prunedEdges: written.value.prunedEdges, removedPorts: connectedOnly(removedPorts, written.value.prunedEdges) });
}

/** Sin conexiones podadas no hay nada que avisar. */
function connectedOnly(ports: readonly ResolvedPort[], prunedEdges: number): readonly ResolvedPort[] {
  return prunedEdges > 0 ? ports : [];
}

/** La vista previa del renombre, sin aplicar: «Se van a actualizar 3 referencias en 2 nodos». */
export function previewKeyRename(
  definition: FlowDefinition,
  nodeId: NodeId,
  newKey: string,
): Result<KeyRenamePlan, KeyRenameError> {
  return planNodeKeyRename(definition, nodeId, newKey);
}

export type RenameKeyError = KeyRenameError | FlowWriteError;

/** Cambia la clave y actualiza las referencias en una sola transacción (un paso de deshacer). */
export function renameKey(store: FlowStore, nodeId: NodeId, newKey: string): Result<KeyRenamePlan, RenameKeyError> {
  const plan = planNodeKeyRename(store.getSnapshot().definition, nodeId, newKey);
  if (!plan.ok) return plan;
  const written = store.applyNodeKeyRename(plan.value);
  if (!written.ok) return written;
  return ok(plan.value);
}

/** Conecta una conexión sugerida por el tablero, si las reglas la permiten. */
export function connectSuggested(
  store: FlowStore,
  catalog: CatalogLookup,
  edge: Pick<SuggestedEdge, 'source' | 'target'>,
): Result<void, ConnectRejection | FlowWriteError['code']> {
  const check = checkConnection(store.getSnapshot().definition, catalog, edge.source, edge.target);
  if (!check.ok) return check;
  const connected = store.connect(edge.source, edge.target, 'flowEditor');
  if (!connected.ok) return err(connected.error.code);
  return ok(undefined);
}

/** La posición de los campos X e Y, alineada a la grilla del lienzo. */
export const POSITION_STEP = 16;

export function snapPosition(position: FlowPosition): FlowPosition {
  return {
    x: Math.round(position.x / POSITION_STEP) * POSITION_STEP,
    y: Math.round(position.y / POSITION_STEP) * POSITION_STEP,
  };
}

export function moveNodeTo(store: FlowStore, nodeId: NodeId, position: FlowPosition): FlowPosition {
  const snapped = snapPosition(position);
  store.moveNodes([{ id: nodeId, position: snapped }]);
  return snapped;
}
