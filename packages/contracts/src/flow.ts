import { z } from 'zod';

import { jsonValueSchema } from './json';

/** Documento del flujo de un proceso (vista técnica). Ver docs/04-modelo-de-dominio.md y docs/12-vista-tecnica.md §3.3. */

export const FLOW_SCHEMA_VERSION = 1;
export const MAX_FLOW_NODES = 1000;
export const MAX_FLOW_EDGES = 4000;
export const MAX_BINDING_NODES = 50;
export const MAX_NODE_LABEL_LENGTH = 120;
export const MAX_NODE_KEY_LENGTH = 64;
/** Tamaño máximo de los parámetros de un nodo, en caracteres de JSON.stringify. */
export const MAX_NODE_PARAMETERS_JSON_LENGTH = 64_000;

/** snake_case: "recibir_turno". Lo verifica validateFlow, no el schema: un borrador puede ser inválido. */
export const NODE_KEY_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
/** "<namespace>.<nombre>": "core.sendEmail". */
export const NODE_TYPE_PATTERN = /^[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/;
/** "main", "true", "case:0190f1c2-…". */
export const PORT_NAME_PATTERN = /^[a-z][a-zA-Z0-9_:-]{0,79}$/;
export const MAIN_PORT = 'main';
/** Reservado: lo agrega onError 'continue'; ningún nodo lo declara (ADR-0016). */
export const ERROR_PORT = 'error';

const rawId = z.string().min(1).max(64);
export const nodeIdSchema = rawId.brand<'NodeId'>();
export const edgeIdSchema = rawId.brand<'EdgeId'>();
export const bindingIdSchema = rawId.brand<'BindingId'>();
export const processIdSchema = rawId.brand<'ProcessId'>();
export type NodeId = z.infer<typeof nodeIdSchema>;
export type EdgeId = z.infer<typeof edgeIdSchema>;
export type BindingId = z.infer<typeof bindingIdSchema>;
/** Hoy es el id del marco del tablero (ADR-0014). */
export type ProcessId = z.infer<typeof processIdSchema>;

export const flowPositionSchema = z.object({ x: z.number().finite(), y: z.number().finite() });
export type FlowPosition = z.infer<typeof flowPositionSchema>;

export const nodePolicySchema = z.object({
  retry: z
    .object({
      maxAttempts: z.int().min(1).max(10),
      backoff: z.enum(['fixed', 'exponential']),
      initialDelayMs: z.int().min(100).max(3_600_000),
    })
    .optional(),
  timeoutMs: z.int().min(1_000).max(86_400_000).optional(),
  onError: z.enum(['fail', 'continue']),
});
export type NodePolicy = z.infer<typeof nodePolicySchema>;

/**
 * Forma de un nodo. Permisiva en el contenido a propósito (clave vacía o mal formada, label vacío):
 * esas reglas las informa validateFlow. Lo que no cumple esta forma se ignora al leer.
 */
export const flowNodeSchema = z.object({
  id: nodeIdSchema,
  key: z.string().max(MAX_NODE_KEY_LENGTH),
  type: z.string().min(1).max(128),
  typeVersion: z.int().min(1),
  label: z.string().max(MAX_NODE_LABEL_LENGTH),
  parameters: z.record(z.string().min(1).max(64), jsonValueSchema),
  credentials: z.record(z.string(), z.string().min(1).max(64)).optional(),
  policy: nodePolicySchema.optional(),
  position: flowPositionSchema,
  parentId: nodeIdSchema.optional(),
  disabled: z.boolean().optional(),
});
export type FlowNode = z.infer<typeof flowNodeSchema>;

export const portRefSchema = z.object({ nodeId: nodeIdSchema, port: z.string().min(1).max(80) });
export type PortRef = z.infer<typeof portRefSchema>;

export const flowEdgeSchema = z.object({ id: edgeIdSchema, source: portRefSchema, target: portRefSchema });
export type FlowEdge = z.infer<typeof flowEdgeSchema>;

export const bindingSchema = z.object({
  id: bindingIdSchema,
  elementId: z.string().min(1).max(64),
  nodeIds: z.array(nodeIdSchema).min(1).max(MAX_BINDING_NODES),
});
export type Binding = z.infer<typeof bindingSchema>;

export const flowSettingsSchema = z.object({
  errorProcessId: processIdSchema.optional(),
  maxConcurrentExecutions: z.int().min(1).max(1000).optional(),
});
export type FlowSettings = z.infer<typeof flowSettingsSchema>;

export const flowMetaSchema = z.object({ schemaVersion: z.int().min(1), processId: processIdSchema });
export type FlowMeta = z.infer<typeof flowMetaSchema>;

/** Lo que se publica y se ejecuta. El borrador tiene la misma forma, sin la garantía de ser válido. */
export const flowDefinitionSchema = z.object({
  schemaVersion: z.literal(FLOW_SCHEMA_VERSION),
  nodes: z.array(flowNodeSchema).max(MAX_FLOW_NODES),
  edges: z.array(flowEdgeSchema).max(MAX_FLOW_EDGES),
  bindings: z.array(bindingSchema).max(MAX_FLOW_NODES),
  settings: flowSettingsSchema,
});
export type FlowDefinition = z.infer<typeof flowDefinitionSchema>;

/** Estados de un paso del tablero (doc 05). Hoy se alcanzan los tres primeros. */
export const STEP_STATUSES = [
  'documentation',
  'automationRequested',
  'inProgress',
  'automated',
  'waitingForPerson',
  'withProblems',
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];
