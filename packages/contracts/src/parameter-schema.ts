import { z } from 'zod';

import { jsonPrimitiveSchema, jsonValueSchema, type JsonPrimitive, type JsonValue } from './json';

/**
 * El dialecto de parámetros (ADR-0016): el subconjunto cerrado de JSON Schema 2020-12 que entienden el formulario
 * y el validador. Es lo que emite z.toJSONSchema (Zod 4.6, io: 'input') para los tipos que usan los nodos.
 *
 * Los tipos de este archivo están escritos a mano porque el schema es recursivo. Con exactOptionalPropertyTypes,
 * cada propiedad opcional se declara `?: T | undefined`, que es como la infiere Zod: sin eso la anotación
 * `z.ZodType<T>` no compila.
 */

export const PARAMETER_WIDGETS = ['text', 'textarea', 'code', 'hidden', 'checkboxes', 'radio'] as const;
export type ParameterWidget = (typeof PARAMETER_WIDGETS)[number];
export const STRING_FORMATS = ['email', 'uri', 'date-time', 'date', 'time'] as const;
export type StringFormat = (typeof STRING_FORMATS)[number];

export type ShowWhen = { field: string; in: JsonPrimitive[] } | { field: string; notIn: JsonPrimitive[] };

/** Pistas para el formulario. Los textos son datos del catálogo, no de la UI. */
export type ParameterUi = {
  widget?: ParameterWidget | undefined;
  placeholder?: string | undefined;
  /** Texto visible de cada valor de un enum. */
  enumLabels?: Record<string, string> | undefined;
  /** El campo se muestra (y se valida) solo si un hermano tiene uno de esos valores. */
  showWhen?: ShowWhen | undefined;
  /** Si se muestra, es obligatorio. El campo se declara opcional en Zod. */
  requiredWhenShown?: boolean | undefined;
  /** El formulario genera el valor al agregar un ítem (ids de los casos del Switch). */
  autoId?: boolean | undefined;
  /** En listas de objetos: el campo del ítem que no se puede repetir. */
  uniqueBy?: string | undefined;
  /** En listas de objetos: "Caso" se muestra como "Caso 1", "Caso 2"… */
  itemTitle?: string | undefined;
  /** En listas: texto del botón para agregar ("Agregar caso"). */
  addLabel?: string | undefined;
  /** Dentro de "Opciones avanzadas", plegado. */
  advanced?: boolean | undefined;
};

type ParameterSchemaBase = {
  title?: string | undefined;
  description?: string | undefined;
  'x-expression'?: boolean | undefined;
  'x-ui'?: ParameterUi | undefined;
};
export type StringParameterSchema = ParameterSchemaBase & {
  type: 'string';
  default?: string | undefined;
  enum?: string[] | undefined;
  minLength?: number | undefined;
  maxLength?: number | undefined;
  pattern?: string | undefined;
  format?: StringFormat | undefined;
};
export type NumberParameterSchema = ParameterSchemaBase & {
  type: 'number' | 'integer';
  default?: number | undefined;
  minimum?: number | undefined;
  maximum?: number | undefined;
  exclusiveMinimum?: number | undefined;
  exclusiveMaximum?: number | undefined;
};
export type BooleanParameterSchema = ParameterSchemaBase & { type: 'boolean'; default?: boolean | undefined };
export type ArrayParameterSchema = ParameterSchemaBase & {
  type: 'array';
  items: ParameterSchema;
  minItems?: number | undefined;
  maxItems?: number | undefined;
  default?: JsonValue[] | undefined;
};
export type ObjectParameterSchema = ParameterSchemaBase & {
  type: 'object';
  properties: Record<string, ParameterSchema>;
  required?: string[] | undefined;
  additionalProperties?: boolean | ParameterSchema | undefined;
  propertyNames?: { type: 'string' } | undefined;
  default?: Record<string, JsonValue> | undefined;
};
/** Cualquier valor JSON (z.unknown()). */
export type AnyParameterSchema = ParameterSchemaBase & { type?: undefined; default?: JsonValue | undefined };
export type ParameterSchema =
  | StringParameterSchema
  | NumberParameterSchema
  | BooleanParameterSchema
  | ArrayParameterSchema
  | ObjectParameterSchema
  | AnyParameterSchema;

const showWhenSchema = z.union([
  z.strictObject({ field: z.string().min(1), in: z.array(jsonPrimitiveSchema).min(1) }),
  z.strictObject({ field: z.string().min(1), notIn: z.array(jsonPrimitiveSchema).min(1) }),
]);
export const parameterUiSchema = z.strictObject({
  widget: z.enum(PARAMETER_WIDGETS).optional(),
  placeholder: z.string().max(120).optional(),
  enumLabels: z.record(z.string(), z.string().max(80)).optional(),
  showWhen: showWhenSchema.optional(),
  requiredWhenShown: z.boolean().optional(),
  autoId: z.boolean().optional(),
  uniqueBy: z.string().min(1).optional(),
  itemTitle: z.string().max(40).optional(),
  addLabel: z.string().max(40).optional(),
  advanced: z.boolean().optional(),
});

const base = {
  title: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  'x-expression': z.boolean().optional(),
  'x-ui': parameterUiSchema.optional(),
};
const count = z.int().min(0).max(100_000).optional();

export const objectParameterSchemaSchema: z.ZodType<ObjectParameterSchema> = z.lazy(() =>
  z.strictObject({
    ...base,
    type: z.literal('object'),
    properties: z.record(z.string(), parameterSchemaSchema),
    required: z.array(z.string()).optional(),
    additionalProperties: z.union([z.boolean(), parameterSchemaSchema]).optional(),
    propertyNames: z.strictObject({ type: z.literal('string') }).optional(),
    default: z.record(z.string(), jsonValueSchema).optional(),
  }),
);

/** Estricto a propósito: anyOf, oneOf, $ref, const y cualquier palabra clave fuera del subconjunto no parsean. */
export const parameterSchemaSchema: z.ZodType<ParameterSchema> = z.lazy(() =>
  z.union([
    z.strictObject({
      ...base,
      type: z.literal('string'),
      default: z.string().optional(),
      enum: z.array(z.string()).min(1).max(100).optional(),
      minLength: count,
      maxLength: count,
      pattern: z.string().max(2000).optional(),
      format: z.enum(STRING_FORMATS).optional(),
    }),
    z.strictObject({
      ...base,
      type: z.enum(['number', 'integer']),
      default: z.number().optional(),
      minimum: z.number().optional(),
      maximum: z.number().optional(),
      exclusiveMinimum: z.number().optional(),
      exclusiveMaximum: z.number().optional(),
    }),
    z.strictObject({ ...base, type: z.literal('boolean'), default: z.boolean().optional() }),
    z.strictObject({
      ...base,
      type: z.literal('array'),
      items: parameterSchemaSchema,
      minItems: count,
      maxItems: count,
      default: z.array(jsonValueSchema).optional(),
    }),
    objectParameterSchemaSchema,
    z.strictObject({ ...base, default: jsonValueSchema.optional() }),
  ]),
);
