// API pública del contrato de nodos (docs/12 §7). Los dobles de test están en el subpath `./testing`.

export { z, parameterMetadata, expr, field } from './parameters';
export type { ParameterJsonMeta, FieldMeta } from './parameters';
export { REQUIRED_WHEN_SHOWN_ISSUE } from './conditional';
export type * from './context';
export { DEFAULT_MAX_DYNAMIC_PORTS, defineNode, defineTrigger } from './define-node';
export type {
  AnyNodeType,
  DynamicOutputDefinition,
  DynamicPortsDefinition,
  NodeDefinition,
  NodeParametersSchema,
  PortDefinition,
  PortsDefinition,
  TriggerDefinition,
} from './define-node';
export { buildCatalog, stableHash, toCatalogNodeType } from './catalog';
export type { CatalogBuildIssue } from './catalog';
export { NodeRegistry } from './registry';
export { CONTRACT_ISSUE_CODES, checkNodeContract } from './contract';
export type { ContractIssue, ContractIssueCode } from './contract';
