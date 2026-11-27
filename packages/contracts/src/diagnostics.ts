import { z } from 'zod';

import { edgeIdSchema, nodeIdSchema } from './flow';

export const DIAGNOSTIC_SEVERITIES = ['error', 'warning'] as const;
export type DiagnosticSeverity = (typeof DIAGNOSTIC_SEVERITIES)[number];

/** Severidad, objetivo, parámetros y mensaje de cada código: tabla del §6.9 de docs/12-vista-tecnica.md. */
export const FLOW_DIAGNOSTIC_CODES = [
  // flujo
  'FLOW_NO_TRIGGER',
  'FLOW_TOO_MANY_NODES',
  'FLOW_TOO_MANY_EDGES',
  'FLOW_DOCUMENT_ENTRIES_IGNORED',
  // nodo
  'FLOW_NODE_KEY_INVALID',
  'FLOW_NODE_KEY_DUPLICATE',
  'FLOW_NODE_LABEL_EMPTY',
  'FLOW_NODE_TYPE_UNKNOWN',
  'FLOW_NODE_TYPE_VERSION_UNKNOWN',
  'FLOW_NODE_TYPE_OUTDATED',
  'FLOW_NODE_PARENT_INVALID',
  'FLOW_NODE_UNREACHABLE',
  'FLOW_NODE_PARAMETERS_TOO_LARGE',
  // conexión
  'FLOW_EDGE_UNKNOWN_NODE',
  'FLOW_EDGE_UNKNOWN_PORT',
  'FLOW_EDGE_SELF_LOOP',
  'FLOW_EDGE_INTO_TRIGGER',
  'FLOW_EDGE_DUPLICATE',
  'FLOW_CYCLE',
  // parámetros
  'FLOW_PARAMETER_REQUIRED',
  'FLOW_PARAMETER_TYPE',
  'FLOW_PARAMETER_ENUM',
  'FLOW_PARAMETER_TOO_SHORT',
  'FLOW_PARAMETER_TOO_LONG',
  'FLOW_PARAMETER_TOO_SMALL',
  'FLOW_PARAMETER_TOO_LARGE',
  'FLOW_PARAMETER_NOT_INTEGER',
  'FLOW_PARAMETER_FORMAT',
  'FLOW_PARAMETER_PATTERN',
  'FLOW_PARAMETER_TOO_FEW_ITEMS',
  'FLOW_PARAMETER_TOO_MANY_ITEMS',
  'FLOW_PARAMETER_ITEM_ID',
  'FLOW_PARAMETER_DUPLICATE_ITEM',
  'FLOW_PARAMETER_UNKNOWN',
  'FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED',
  'FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION',
  'FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT',
  // credenciales
  'FLOW_CREDENTIAL_PENDING',
  'FLOW_CREDENTIAL_MISSING',
  // expresiones
  'FLOW_EXPRESSION_SYNTAX',
  'FLOW_EXPRESSION_LIMIT',
  'FLOW_EXPRESSION_UNSUPPORTED_OPERATOR',
  'FLOW_EXPRESSION_UNKNOWN_FUNCTION',
  'FLOW_EXPRESSION_ARGUMENT_COUNT',
  'FLOW_EXPRESSION_ARGUMENT_TYPE',
  'FLOW_EXPRESSION_INVALID_TIMEZONE',
  'FLOW_EXPRESSION_UNKNOWN_ROOT',
  'FLOW_EXPRESSION_ROOT_NOT_AVAILABLE',
  'FLOW_EXPRESSION_UNKNOWN_CONTEXT_MEMBER',
  'FLOW_EXPRESSION_DYNAMIC_REFERENCE',
  'FLOW_EXPRESSION_NODE_MEMBER_UNKNOWN',
  'FLOW_EXPRESSION_UNKNOWN_NODE',
  'FLOW_EXPRESSION_AMBIGUOUS_NODE',
  'FLOW_EXPRESSION_SELF_REFERENCE',
  'FLOW_EXPRESSION_NOT_ANCESTOR',
  'FLOW_EXPRESSION_MAYBE_MISSING',
  'FLOW_EXPRESSION_REFERENCES_DISABLED',
  'FLOW_EXPRESSION_UNKNOWN_FIELD',
  'FLOW_EXPRESSION_UNKNOWN_VARIABLE',
  // vínculos
  'FLOW_BINDING_ELEMENT_DUPLICATE',
  'FLOW_BINDING_NODE_DUPLICATE',
  'FLOW_BINDING_NODES_MISSING',
  'FLOW_BINDING_ELEMENT_MISSING',
  'FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS',
  'FLOW_BINDING_ELEMENT_IS_FRAME',
] as const;
export type FlowDiagnosticCode = (typeof FLOW_DIAGNOSTIC_CODES)[number];

/** Igual a SYNTAX_REASONS de @nodeinfinite/expressions (test de consistencia en flow-rules). */
export const EXPRESSION_SYNTAX_REASONS = [
  'invalidCharacter',
  'unterminatedString',
  'invalidEscape',
  'invalidNumber',
  'unexpectedToken',
  'unexpectedEnd',
  'unclosedInterpolation',
  'emptyInterpolation',
  'chainedComparison',
  'callNotAllowed',
  'trailingComma',
] as const;
export type ExpressionSyntaxReason = (typeof EXPRESSION_SYNTAX_REASONS)[number];

export const parameterPathSchema = z.array(z.union([z.string().max(128), z.int().min(0)])).max(32);
export type ParameterPath = z.infer<typeof parameterPathSchema>;
export const textSpanSchema = z.object({ start: z.int().min(0), end: z.int().min(0) });
export type TextSpan = z.infer<typeof textSpanSchema>;

const elementIdSchema = z.string().min(1).max(64);

export const diagnosticTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('flow') }),
  z.object({
    kind: z.literal('node'),
    nodeId: nodeIdSchema,
    parameterPath: parameterPathSchema.optional(),
    /** Tramo dentro de la plantilla, si el problema es de una expresión. */
    span: textSpanSchema.optional(),
  }),
  z.object({ kind: z.literal('edge'), edgeId: edgeIdSchema }),
  z.object({ kind: z.literal('binding'), elementId: elementIdSchema }),
]);
export type DiagnosticTarget = z.infer<typeof diagnosticTargetSchema>;

/** Arreglo de un clic. Serializable: el 422 de publicar puede traerlo. */
export const diagnosticFixSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('removeEdge'), edgeId: edgeIdSchema }),
  z.object({
    kind: z.literal('replaceReference'),
    nodeId: nodeIdSchema,
    parameterPath: parameterPathSchema,
    fromKey: z.string(),
    toKey: z.string(),
  }),
  z.object({
    kind: z.literal('convertToExpression'),
    nodeId: nodeIdSchema,
    parameterPath: parameterPathSchema,
  }),
  z.object({ kind: z.literal('unbindElement'), elementId: elementIdSchema }),
  z.object({ kind: z.literal('pruneBinding'), elementId: elementIdSchema }),
  z.object({ kind: z.literal('editKey'), nodeId: nodeIdSchema }),
  z.object({ kind: z.literal('addTrigger') }),
]);
export type DiagnosticFix = z.infer<typeof diagnosticFixSchema>;

/** DTO compartido: lo produce validateFlow (front) y, más adelante, el 422 de publicar (back). */
export const flowDiagnosticSchema = z.object({
  /** Estable entre validaciones: sirve de key en React. */
  id: z.string(),
  code: z.enum(FLOW_DIAGNOSTIC_CODES),
  severity: z.enum(DIAGNOSTIC_SEVERITIES),
  target: diagnosticTargetSchema,
  /** Valores para el mensaje traducido ({ key: 'recibir_turno', min: 3 }). Nunca texto para el usuario. */
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  fix: diagnosticFixSchema.optional(),
});
export type FlowDiagnostic = z.infer<typeof flowDiagnosticSchema>;
