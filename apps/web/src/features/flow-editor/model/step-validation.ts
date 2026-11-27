import type { FlowDiagnostic, NodeId } from '@nodeinfinite/contracts';
import type { FlowValidationResult } from '@nodeinfinite/flow-rules';

/**
 * Los problemas de un paso, para el panel del paso (ADR-0017): los de sus nodos y los de su vínculo. Los del flujo
 * entero (por ejemplo, que falta un disparador) y los de las conexiones quedan para el proceso y para «Abrir en grande».
 */
export function stepValidation(
  validation: FlowValidationResult,
  step: { readonly elementId: string; readonly nodeIds: readonly NodeId[] },
): FlowValidationResult {
  const nodeIds = new Set<NodeId>(step.nodeIds);
  const belongs = (diagnostic: FlowDiagnostic): boolean => {
    const { target } = diagnostic;
    if (target.kind === 'node') return nodeIds.has(target.nodeId);
    return target.kind === 'binding' && target.elementId === step.elementId;
  };
  const diagnostics = validation.diagnostics.filter(belongs);
  const byNodeId = new Map<NodeId, readonly FlowDiagnostic[]>();
  for (const [nodeId, list] of validation.byNodeId) if (nodeIds.has(nodeId)) byNodeId.set(nodeId, list);
  const byElementId = new Map<string, readonly FlowDiagnostic[]>();
  const bindingDiagnostics = validation.byElementId.get(step.elementId);
  if (bindingDiagnostics !== undefined) byElementId.set(step.elementId, bindingDiagnostics);
  const errorCount = diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length;
  return {
    ...validation,
    diagnostics,
    errorCount,
    warningCount: diagnostics.length - errorCount,
    flowLevel: [],
    byNodeId,
    byEdgeId: new Map(),
    byElementId,
  };
}
