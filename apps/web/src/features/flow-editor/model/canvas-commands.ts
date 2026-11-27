import {
  MAIN_PORT,
  err,
  nodeIdSchema,
  ok,
  type CatalogIndex,
  type CatalogNodeType,
  type EdgeId,
  type FlowPosition,
  type NodeId,
  type PortRef,
  type Result,
} from '@nodeinfinite/contracts';
import {
  checkConnection,
  instantiateNode,
  resolvePorts,
  type ConnectRejection,
} from '@nodeinfinite/flow-rules';

import type { ShowToast } from '../../../components/ui/toast';
import { undoToastAction } from '../../../components/ui/undo-toast-action';
import { t, type MessageParams } from '../../../i18n/t';
import type { MessageKey } from '../../../i18n/es';
import { newId } from '../../../shared/ids';
import type { EditSurface, FlowStore, FlowWriteError } from '../../flow-document';
import { placeAfter, placeNear, snapToGrid } from './placement';

/** Comandos del lienzo técnico (docs/12-vista-tecnica.md §9.9). Las reglas son de flow-rules; acá solo se combinan. */

export type CommandFailure = ConnectRejection | FlowWriteError['code'];

/** Id provisorio del nodo que todavía no existe, para preguntar a checkConnection antes de crearlo. */
const PENDING_NODE_ID = nodeIdSchema.parse('nf-pending-node');

export function addNodeOfType(
  store: FlowStore,
  catalog: CatalogIndex,
  nodeType: CatalogNodeType,
  placement: { position: FlowPosition; connectFrom?: PortRef },
): Result<{ nodeId: NodeId; edgeId: EdgeId | null }, CommandFailure> {
  const snapshot = store.getSnapshot();
  if (snapshot.readOnly) return err('READ_ONLY');
  const node = instantiateNode(nodeType, {
    position: snapToGrid(placement.position),
    existingKeys: new Set(snapshot.definition.nodes.map((existing) => existing.key)),
    generateId: newId,
  });

  const source = placement.connectFrom;
  if (source === undefined) {
    const created = store.addNode(node);
    return created.ok ? ok(created.value) : err(created.error.code);
  }

  const targetPort = resolvePorts(nodeType, node).inputs[0]?.name ?? MAIN_PORT;
  const check = checkConnection(
    { ...snapshot.definition, nodes: [...snapshot.definition.nodes, { ...node, id: PENDING_NODE_ID }] },
    catalog,
    source,
    { nodeId: PENDING_NODE_ID, port: targetPort },
  );
  if (!check.ok) return err(check.error);
  const created = store.addNode(node, { connectFrom: source, targetPort });
  return created.ok ? ok(created.value) : err(created.error.code);
}

export function connectPorts(
  store: FlowStore,
  catalog: CatalogIndex,
  source: PortRef,
  target: PortRef,
  surface: EditSurface = 'flowEditor',
): Result<EdgeId, CommandFailure> {
  const snapshot = store.getSnapshot();
  if (snapshot.readOnly) return err('READ_ONLY');
  const check = checkConnection(snapshot.definition, catalog, source, target);
  if (!check.ok) return err(check.error);
  const connected = store.connect(source, target, surface);
  return connected.ok ? ok(connected.value) : err(connected.error.code);
}

/** Qué pidió la paleta, para decidir dónde va el nodo y desde qué salida se conecta (docs/12 §10.4). */
export type PalettePlacementRequest =
  | { readonly kind: 'add' }
  | { readonly kind: 'addTrigger' }
  | { readonly kind: 'after'; readonly source: PortRef };

/**
 * Agrega el tipo elegido en la paleta: en modo «después de», a la derecha de esa salida y conectado; con un único nodo
 * seleccionado que tiene una sola salida, igual desde esa salida; si no, cerca del centro de la vista.
 */
export function addNodeFromPalette(
  store: FlowStore,
  catalog: CatalogIndex,
  nodeType: CatalogNodeType,
  request: PalettePlacementRequest,
  context: { readonly selectedNodeIds: readonly NodeId[]; readonly viewCenter: FlowPosition },
): Result<{ nodeId: NodeId; edgeId: EdgeId | null }, CommandFailure> {
  const snapshot = store.getSnapshot();
  const nodes = snapshot.definition.nodes;
  const source = sourceForPlacement(store, catalog, nodeType, request, context.selectedNodeIds);
  if (source === null)
    return addNodeOfType(store, catalog, nodeType, { position: placeNear(context.viewCenter, nodes) });

  const sourceNode = snapshot.nodesById.get(source.nodeId);
  const sourceType = sourceNode && catalog.getNodeType(sourceNode.type, sourceNode.typeVersion);
  if (sourceNode === undefined || sourceType === undefined) return err('NODE_NOT_FOUND');
  const outputs = resolvePorts(sourceType, sourceNode).outputs;
  const index = Math.max(
    0,
    outputs.findIndex((port) => port.name === source.port),
  );
  return addNodeOfType(store, catalog, nodeType, {
    position: placeAfter(sourceNode, index, outputs.length, nodes),
    connectFrom: source,
  });
}

function sourceForPlacement(
  store: FlowStore,
  catalog: CatalogIndex,
  nodeType: CatalogNodeType,
  request: PalettePlacementRequest,
  selectedNodeIds: readonly NodeId[],
): PortRef | null {
  if (request.kind === 'after') return request.source;
  if (request.kind !== 'add' || nodeType.category === 'trigger' || selectedNodeIds.length !== 1) return null;
  const [selectedId] = selectedNodeIds;
  const selected = selectedId === undefined ? undefined : store.getNode(selectedId);
  const selectedType = selected && catalog.getNodeType(selected.type, selected.typeVersion);
  if (selected === undefined || selectedType === undefined) return null;
  const outputs = resolvePorts(selectedType, selected).outputs;
  const [only] = outputs;
  return outputs.length === 1 && only ? { nodeId: selected.id, port: only.name } : null;
}

/**
 * Borra con aviso "Deshacer" (useToast) y devuelve lo que borró. Las conexiones de los nodos borrados se van con ellos;
 * las demás conexiones elegidas se suman al mismo paso, y "Deshacer" lo revierte entero (si sigue siendo el último). Con `bindingLabels`, borrar el
 * único nodo de un paso del tablero avisa que ese paso volvió a ser documentación (docs/12 §10.13).
 */
export function deleteWithUndo(
  store: FlowStore,
  selection: { nodeIds: readonly NodeId[]; edgeIds: readonly EdgeId[] },
  showToast: ShowToast,
  options: { readonly bindingLabels?: ReadonlyMap<NodeId, string> } = {},
): { removedNodes: number; removedEdges: number; unboundElementIds: readonly string[] } {
  const before = store.getSnapshot();
  const [firstId] = selection.nodeIds;
  const firstLabel = firstId === undefined ? undefined : before.nodesById.get(firstId)?.label;

  const removed = store.removeNodes(selection.nodeIds);
  const remainingEdges = selection.edgeIds.filter((id) => store.getSnapshot().edgesById.has(id));
  // Las conexiones sueltas se suman al paso de los nodos: un solo «Deshacer» (o Ctrl+Z) revierte el borrado entero.
  const nodesStep = removed.removedNodes > 0 ? store.latestStep('flowEditor') : null;
  const extraEdges = store.extendStep(nodesStep, () => store.removeEdges(remainingEdges));
  const result = {
    removedNodes: removed.removedNodes,
    removedEdges: removed.removedEdges + extraEdges,
    unboundElementIds: removed.unboundElementIds,
  };
  if (result.removedNodes === 0 && extraEdges === 0) return result;
  const step = store.latestStep('flowEditor');

  const unboundLabel =
    result.removedNodes === 1 && firstId !== undefined && removed.unboundElementIds.length > 0
      ? options.bindingLabels?.get(firstId)
      : undefined;
  const message =
    unboundLabel !== undefined
      ? t('workspace.toast.deletedBoundNode', { label: unboundLabel })
      : result.removedNodes === 1 && firstLabel !== undefined
        ? t('flowEditor.toast.deletedNode', { label: firstLabel })
        : result.removedNodes > 1
          ? t('flowEditor.toast.deletedNodes', { count: result.removedNodes })
          : result.removedEdges === 1
            ? t('flowEditor.toast.deletedEdge')
            : t('flowEditor.toast.deletedEdges', { count: result.removedEdges });
  showToast(message, {
    action: undoToastAction(t('flowEditor.toast.undo'), () => store.undoStep(step), showToast),
  });
  return result;
}

const FAILURE_MESSAGES: Readonly<Record<CommandFailure, MessageKey>> = {
  SAME_NODE: 'flowEditor.failure.sameNode',
  NODE_NOT_FOUND: 'flowEditor.failure.nodeNotFound',
  UNKNOWN_SOURCE_PORT: 'flowEditor.failure.unknownSourcePort',
  UNKNOWN_TARGET_PORT: 'flowEditor.failure.unknownTargetPort',
  TARGET_IS_TRIGGER: 'flowEditor.failure.targetIsTrigger',
  DUPLICATE: 'flowEditor.failure.duplicate',
  WOULD_CREATE_CYCLE: 'flowEditor.failure.cycle',
  READ_ONLY: 'flowEditor.failure.readOnly',
  KEY_TAKEN: 'flowEditor.failure.invalid',
  EDGE_SELF: 'flowEditor.failure.sameNode',
  EDGE_DUPLICATE: 'flowEditor.failure.duplicate',
  ELEMENT_ALREADY_BOUND: 'flowEditor.failure.invalid',
  NODE_ALREADY_BOUND: 'flowEditor.failure.invalid',
  LIMIT_EXCEEDED: 'flowEditor.failure.limit',
  INVALID_NODE: 'flowEditor.failure.invalid',
};

/** Texto de por qué no se pudo agregar o conectar: se muestra en un aviso o se anuncia. */
export function describeCommandFailure(failure: CommandFailure, params?: MessageParams): string {
  return t(FAILURE_MESSAGES[failure], params);
}
