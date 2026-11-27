import { FLOW_SCHEMA_VERSION, type FlowDefinition } from '@nodeinfinite/contracts';

/** Un flujo sin nodos: lo que tiene un proceso antes de su primera conversión. */
export function emptyFlowDefinition(): FlowDefinition {
  return { schemaVersion: FLOW_SCHEMA_VERSION, nodes: [], edges: [], bindings: [], settings: {} };
}
