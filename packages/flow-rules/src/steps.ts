import type {
  AutomationRequest,
  Binding,
  CatalogLookup,
  FlowNode,
  NodeCategory,
  NodeId,
  StepStatus,
} from '@nodeinfinite/contracts';

export type StepStatusInput = {
  readonly binding: Binding | undefined;
  readonly automationRequest: AutomationRequest | undefined;
  /** Nodos de la versión activa; null mientras no haya versiones publicadas (hoy, siempre). */
  readonly activeNodeIds: ReadonlySet<NodeId> | null;
  readonly live?: { readonly openTasks: number; readonly recentFailures: number };
};

/** binding → inProgress (sin versión activa o con nodos fuera de ella); con live: withProblems > waitingForPerson > automated.
 *  Sin binding: automationRequest → automationRequested; si no, documentation. El vínculo gana sobre el pedido. */
export function deriveStepStatus(input: StepStatusInput): StepStatus {
  const { binding, activeNodeIds, live } = input;
  if (binding === undefined)
    return input.automationRequest === undefined ? 'documentation' : 'automationRequested';
  if (activeNodeIds === null || binding.nodeIds.some((nodeId) => !activeNodeIds.has(nodeId)))
    return 'inProgress';
  if (live !== undefined && live.recentFailures > 0) return 'withProblems';
  if (live !== undefined && live.openTasks > 0) return 'waitingForPerson';
  return 'automated';
}

/** Categoría del primer nodo vinculado que existe (para el ícono del paso). */
export function stepCategory(
  binding: Binding,
  nodesById: ReadonlyMap<NodeId, FlowNode>,
  catalog: CatalogLookup,
): NodeCategory | undefined {
  for (const nodeId of binding.nodeIds) {
    const node = nodesById.get(nodeId);
    if (node !== undefined) return catalog.getNodeType(node.type, node.typeVersion)?.category;
  }
  return undefined;
}
