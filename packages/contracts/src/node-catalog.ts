import { z } from 'zod';

import { NODE_TYPE_PATTERN, PORT_NAME_PATTERN, nodePolicySchema } from './flow';
import { objectParameterSchemaSchema, parameterSchemaSchema } from './parameter-schema';

/**
 * El catálogo serializable de tipos de nodo: lo genera nodes-core (buildCatalog) y lo sirve GET /catalog/node-types.
 * El front lo consume como dato, nunca como código (docs/12-vista-tecnica.md §3.6).
 */

export const NODE_CATEGORIES = ['trigger', 'action', 'logic', 'human', 'data', 'subprocess'] as const;
export type NodeCategory = (typeof NODE_CATEGORIES)[number];
export const SIDE_EFFECTS = ['none', 'idempotent', 'non-idempotent'] as const;
export type SideEffects = (typeof SIDE_EFFECTS)[number];
/** Íconos que el front conoce (nombres de Lucide). Uno desconocido se muestra con el ícono de su categoría. */
export const KNOWN_NODE_ICONS = [
  'hand',
  'webhook',
  'calendar-clock',
  'git-branch',
  'split',
  'merge',
  'hourglass',
  'user-check',
  'badge-check',
  'globe',
  'mail',
  'braces',
] as const;
export type KnownNodeIcon = (typeof KNOWN_NODE_ICONS)[number];
export const NODE_CATALOG_FORMAT_VERSION = 1;

export const catalogPortSchema = z.strictObject({
  name: z.string().regex(PORT_NAME_PATTERN),
  label: z.string().min(1).max(60).optional(),
});
export type CatalogPort = z.infer<typeof catalogPortSchema>;

export const portsDescriptorSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('static'), ports: z.array(catalogPortSchema).max(20) }),
  /** Una salida por ítem de una lista de parámetros (los casos del Switch): puerto = prefix + item[nameField]. */
  z.strictObject({
    kind: z.literal('fromParameter'),
    parameter: z.string().min(1),
    nameField: z.string().min(1),
    labelField: z.string().min(1),
    /** Si el label del ítem está vacío o es una expresión: "Caso {n}", con n desde 1. */
    fallbackLabel: z.string().min(1).max(60),
    prefix: z.string().regex(/^[a-z][a-z0-9_]*:$/),
    before: z.array(catalogPortSchema).max(10),
    after: z.array(catalogPortSchema).max(10),
    maxPorts: z.int().min(1).max(50),
  }),
]);
export type PortsDescriptor = z.infer<typeof portsDescriptorSchema>;

export const outputShapeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('static'), schema: parameterSchemaSchema }),
  /** Objeto con una propiedad por ítem de una lista (Definir campos). */
  z.strictObject({
    kind: z.literal('fromParameter'),
    parameter: z.string().min(1),
    nameField: z.string().min(1),
  }),
]);
export type OutputShape = z.infer<typeof outputShapeSchema>;

export const credentialRequirementSchema = z.strictObject({
  name: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
  type: z.string().min(1).max(64),
  required: z.boolean(),
});
export type CredentialRequirement = z.infer<typeof credentialRequirementSchema>;

export const nodeDisplaySchema = z.strictObject({
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(240),
  icon: z.string().min(1).max(40),
  keywords: z.array(z.string().min(1).max(40)).min(1).max(40),
  /** Plantilla del lenguaje de expresiones; solo puede usar la raíz `parameters`. */
  businessSummary: z.string().min(1).max(240),
});
export type NodeDisplay = z.infer<typeof nodeDisplaySchema>;

export const catalogNodeTypeSchema = z.strictObject({
  type: z.string().regex(NODE_TYPE_PATTERN),
  version: z.int().min(1),
  category: z.enum(NODE_CATEGORIES),
  display: nodeDisplaySchema,
  credentials: z.array(credentialRequirementSchema).max(10),
  parameters: objectParameterSchemaSchema,
  inputs: portsDescriptorSchema,
  outputs: portsDescriptorSchema,
  output: outputShapeSchema.optional(),
  sideEffects: z.enum(SIDE_EFFECTS),
  defaultPolicy: nodePolicySchema.optional(),
  /** Nodo contenedor ("Para cada"). Ninguno lo es en esta iteración. */
  container: z.boolean(),
  /** Si con onError 'continue' agrega la salida "error". False en los disparadores. */
  supportsErrorPort: z.boolean(),
});
export type CatalogNodeType = z.infer<typeof catalogNodeTypeSchema>;

export const nodeCatalogSchema = z.strictObject({
  formatVersion: z.literal(NODE_CATALOG_FORMAT_VERSION),
  /** Hash estable del contenido: clave de caché (doc 06). */
  hash: z.string().min(1).max(128),
  nodeTypes: z.array(catalogNodeTypeSchema).max(2000),
});
export type NodeCatalog = z.infer<typeof nodeCatalogSchema>;
