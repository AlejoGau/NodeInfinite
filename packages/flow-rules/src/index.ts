// API pública de las reglas del flujo: docs/12-vista-tecnica.md §6. Puras: sin React, Yjs ni DOM.

export { buildFlowGraph, computeAncestry, findCycles, topologicalOrder, wouldCreateCycle } from './graph';
export type { FlowAncestry, FlowGraph } from './graph';

export { effectivePolicy, removedOutputPorts, resolveOutputShape, resolvePorts } from './ports';
export type { ResolvedPort, ResolvedPorts } from './ports';

export {
  defaultParameters,
  isFieldRequired,
  isFieldVisible,
  listExpressionSites,
  parameterLabelAt,
  schemaAtPath,
  validateParameters,
} from './parameters';
export type { ExpressionSite, ParameterIssue, ParameterIssueCode } from './parameters';

export { deriveNodeKey, isValidNodeKey, nearestKey, planNodeKeyRename } from './keys';
export type { KeyRenameError, KeyRenamePlan } from './keys';

export { instantiateNode } from './instantiate';
export { checkConnection } from './connection';
export type { ConnectRejection } from './connection';

export { buildExpressionScope, completionProviderFor, shapeFields } from './scope';
export type { ScopeNode, ShapeField, ShapeFieldKind } from './scope';

export { DIAGNOSTIC_SEVERITY } from './severity';
export { createFlowValidator, validateFlow, validateFlowForPublish } from './validate';
export type {
  BoardContext,
  CredentialLookup,
  FlowValidationResult,
  FlowValidator,
  ValidateFlowOptions,
} from './validate';
export { emptyFlowDefinition } from './definition';

export { deriveStepStatus, stepCategory } from './steps';
export type { StepStatusInput } from './steps';
export { MAX_BUSINESS_SUMMARY_LENGTH, renderBusinessSummary } from './summary';
export { suggestEdgesFromConnectors } from './edge-suggestions';
export type { SuggestedEdge } from './edge-suggestions';
