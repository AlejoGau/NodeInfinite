import {
  err,
  ok,
  type CatalogLookup,
  type FlowDefinition,
  type PortRef,
  type Result,
} from '@nodeinfinite/contracts';

import { buildFlowGraph, wouldCreateCycle, type FlowGraph } from './graph';
import { resolvePorts } from './ports';

export type ConnectRejection =
  | 'SAME_NODE'
  | 'NODE_NOT_FOUND'
  | 'UNKNOWN_SOURCE_PORT'
  | 'UNKNOWN_TARGET_PORT'
  | 'TARGET_IS_TRIGGER'
  | 'DUPLICATE'
  | 'WOULD_CREATE_CYCLE';

/** El editor consulta muchas veces seguidas sobre la misma definición (al arrastrar): el grafo se arma una vez. */
const graphCache = new WeakMap<FlowDefinition, FlowGraph>();
function graphOf(definition: FlowDefinition): FlowGraph {
  let graph = graphCache.get(definition);
  if (graph === undefined) {
    graph = buildFlowGraph(definition);
    graphCache.set(definition, graph);
  }
  return graph;
}

/**
 * Lo que el editor consulta antes de conectar (al arrastrar y en "Conectar con…"). El orden de los rechazos va de
 * lo más evidente a lo más costoso: un disparador se informa como tal, no como "esa entrada no existe".
 */
export function checkConnection(
  definition: FlowDefinition,
  catalog: CatalogLookup,
  source: PortRef,
  target: PortRef,
): Result<void, ConnectRejection> {
  if (source.nodeId === target.nodeId) return err('SAME_NODE');
  const sourceNode = definition.nodes.find((node) => node.id === source.nodeId);
  const targetNode = definition.nodes.find((node) => node.id === target.nodeId);
  if (sourceNode === undefined || targetNode === undefined) return err('NODE_NOT_FOUND');

  const sourceType = catalog.getNodeType(sourceNode.type, sourceNode.typeVersion);
  const targetType = catalog.getNodeType(targetNode.type, targetNode.typeVersion);
  if (targetType?.category === 'trigger') return err('TARGET_IS_TRIGGER');
  const sourcePorts = sourceType === undefined ? [] : resolvePorts(sourceType, sourceNode).outputs;
  if (!sourcePorts.some((port) => port.name === source.port)) return err('UNKNOWN_SOURCE_PORT');
  const targetPorts = targetType === undefined ? [] : resolvePorts(targetType, targetNode).inputs;
  if (!targetPorts.some((port) => port.name === target.port)) return err('UNKNOWN_TARGET_PORT');

  const isDuplicate = definition.edges.some(
    (edge) =>
      edge.source.nodeId === source.nodeId &&
      edge.source.port === source.port &&
      edge.target.nodeId === target.nodeId &&
      edge.target.port === target.port,
  );
  if (isDuplicate) return err('DUPLICATE');
  if (wouldCreateCycle(graphOf(definition), source.nodeId, target.nodeId)) return err('WOULD_CREATE_CYCLE');
  return ok(undefined);
}
