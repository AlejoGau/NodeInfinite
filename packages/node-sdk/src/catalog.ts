import { z } from 'zod';

import {
  ERROR_PORT,
  NODE_CATALOG_FORMAT_VERSION,
  NODE_CATEGORIES,
  NODE_TYPE_PATTERN,
  err,
  objectParameterSchemaSchema,
  ok,
  parameterSchemaSchema,
  type CatalogNodeType,
  type CatalogPort,
  type JsonValue,
  type NodeCatalog,
  type ObjectParameterSchema,
  type OutputShape,
  type ParameterSchema,
  type PortsDescriptor,
  type Result,
} from '@nodeinfinite/contracts';

import {
  DEFAULT_MAX_DYNAMIC_PORTS,
  isDynamicPorts,
  type AnyNodeType,
  type DynamicOutputDefinition,
  type PortDefinition,
  type PortsDefinition,
} from './define-node';
import { parameterMetadata } from './parameters';

export type CatalogBuildIssue =
  | { code: 'DUPLICATE_TYPE_VERSION'; type: string; version: number }
  | { code: 'INVALID_TYPE_NAME'; type: string }
  /** toJSONSchema lanzó. */
  | { code: 'PARAMETERS_NOT_REPRESENTABLE'; type: string; detail: string }
  /** No parsea con objectParameterSchemaSchema. */
  | { code: 'PARAMETERS_OUTSIDE_DIALECT'; type: string; paths: string[] }
  | { code: 'OUTPUT_OUTSIDE_DIALECT'; type: string; paths: string[] }
  | { code: 'RESERVED_ERROR_PORT'; type: string }
  | { code: 'DYNAMIC_PORTS_PARAMETER_INVALID'; type: string; parameter: string };

// ---------------------------------------------------------------------------------------------------------------
// Zod → dialecto
// ---------------------------------------------------------------------------------------------------------------

type JsonSchemaRecord = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is JsonSchemaRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Las palabras clave que conserva un valor que puede ser null: queda como "cualquier valor" con sus textos. */
const ANY_VALUE_KEYS = ['title', 'description', 'x-expression', 'x-ui', 'default'] as const;

function pickAnyValueKeys(source: JsonSchemaRecord): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const key of ANY_VALUE_KEYS) if (source[key] !== undefined) picked[key] = source[key];
  return picked;
}

function isNullSchema(value: unknown): boolean {
  return isRecord(value) && value['type'] === 'null' && Object.keys(value).length === 1;
}

/**
 * Adapta dos formas que Zod 4 emite y el dialecto no admite (el dialecto no cambia, ADR-0016):
 * - z.record: un objeto sin `properties`. Se agrega `properties: {}` y se conservan additionalProperties y propertyNames.
 * - .nullable(): `type: [..., 'null']` o `anyOf: [..., { type: 'null' }]`. Se representa como un schema sin `type`
 *   (cualquier valor), con su title, description y metadatos.
 */
export function normalizeToDialect(schema: unknown): unknown {
  if (!isRecord(schema)) return schema;

  const type = schema['type'];
  if (Array.isArray(type) && type.includes('null')) return pickAnyValueKeys(schema);

  const anyOf = schema['anyOf'];
  if (Array.isArray(anyOf) && anyOf.some(isNullSchema)) {
    const members = anyOf.filter((member) => !isNullSchema(member));
    const inner = members.length === 1 && isRecord(members[0]) ? pickAnyValueKeys(members[0]) : {};
    const { anyOf: _anyOf, ...outer } = schema;
    return { ...inner, ...pickAnyValueKeys(outer) };
  }

  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'properties' && isRecord(value)) {
      normalized[key] = Object.fromEntries(
        Object.entries(value).map(([name, property]) => [name, normalizeToDialect(property)]),
      );
    } else if ((key === 'items' || key === 'additionalProperties') && isRecord(value)) {
      normalized[key] = normalizeToDialect(value);
    } else {
      normalized[key] = value;
    }
  }
  if (type === 'object' && normalized['properties'] === undefined) normalized['properties'] = {};
  return normalized;
}

type ConvertFailure =
  { kind: 'notRepresentable'; detail: string } | { kind: 'outsideDialect'; paths: string[] };

function issuePath(path: readonly PropertyKey[]): string {
  return ['#', ...path.map(String)].join('/');
}

function convert<T>(
  schema: z.core.$ZodType,
  io: 'input' | 'output',
  dialect: z.ZodType<T>,
): Result<T, ConvertFailure> {
  let jsonSchema: unknown;
  try {
    jsonSchema = z.toJSONSchema(schema, {
      metadata: parameterMetadata,
      io,
      unrepresentable: 'throw',
      reused: 'inline',
      cycles: 'throw',
      target: 'draft-2020-12',
    });
  } catch (error) {
    return err({ kind: 'notRepresentable', detail: error instanceof Error ? error.message : String(error) });
  }
  const normalized = normalizeToDialect(jsonSchema);
  const withoutMeta = isRecord(normalized) ? withoutKey(normalized, '$schema') : normalized;
  const parsed = dialect.safeParse(withoutMeta);
  if (!parsed.success) {
    const paths = [...new Set(parsed.error.issues.map((issue) => issuePath(issue.path)))];
    return err({ kind: 'outsideDialect', paths });
  }
  return ok(parsed.data);
}

function withoutKey(record: JsonSchemaRecord, key: string): Record<string, unknown> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

/** El JSON Schema (dialecto) de los parámetros de un tipo de nodo. */
export function parametersToDialect(
  definition: AnyNodeType,
): Result<ObjectParameterSchema, CatalogBuildIssue> {
  const converted = convert(definition.parameters, 'input', objectParameterSchemaSchema);
  if (converted.ok) return converted;
  return err(
    converted.error.kind === 'notRepresentable'
      ? { code: 'PARAMETERS_NOT_REPRESENTABLE', type: definition.type, detail: converted.error.detail }
      : { code: 'PARAMETERS_OUTSIDE_DIALECT', type: definition.type, paths: converted.error.paths },
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Puertos y salida
// ---------------------------------------------------------------------------------------------------------------

function toCatalogPort(port: PortDefinition): CatalogPort {
  return port.label === undefined ? { name: port.name } : { name: port.name, label: port.label };
}

export function toPortsDescriptor(ports: PortsDefinition): PortsDescriptor {
  if (!isDynamicPorts(ports)) return { kind: 'static', ports: ports.map(toCatalogPort) };
  return {
    kind: 'fromParameter',
    parameter: ports.fromParameter,
    nameField: ports.nameField,
    labelField: ports.labelField,
    fallbackLabel: ports.fallbackLabel,
    prefix: ports.prefix,
    before: (ports.before ?? []).map(toCatalogPort),
    after: (ports.after ?? []).map(toCatalogPort),
    maxPorts: ports.maxPorts ?? DEFAULT_MAX_DYNAMIC_PORTS,
  };
}

/** Los nombres fijos de unos puertos: todos los estáticos, o before y after de los dinámicos. */
export function staticPortNames(ports: PortsDefinition): string[] {
  const fixed = isDynamicPorts(ports) ? [...(ports.before ?? []), ...(ports.after ?? [])] : ports;
  return fixed.map((port) => port.name);
}

export function isDynamicOutput(
  output: z.ZodType | DynamicOutputDefinition,
): output is DynamicOutputDefinition {
  return !(output instanceof z.ZodType);
}

/** Una lista de objetos cuyos ítems tienen todos esos campos. */
function isListOfObjectsWith(
  parameters: ObjectParameterSchema,
  name: string,
  fields: readonly string[],
): boolean {
  const list: ParameterSchema | undefined = Object.hasOwn(parameters.properties, name)
    ? parameters.properties[name]
    : undefined;
  if (list?.type !== 'array' || list.items.type !== 'object') return false;
  const itemProperties = list.items.properties;
  return fields.every((field) => Object.hasOwn(itemProperties, field));
}

// ---------------------------------------------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------------------------------------------

/**
 * z.toJSONSchema(parameters, { metadata: parameterMetadata, io: 'input', unrepresentable: 'throw',
 *   reused: 'inline', cycles: 'throw', target: 'draft-2020-12' }); se quita `$schema` y se parsea con contracts.
 * El output se convierte igual con io: 'output'. container = def.container ?? false; supportsErrorPort = def.kind === 'node'.
 */
export function toCatalogNodeType(definition: AnyNodeType): Result<CatalogNodeType, CatalogBuildIssue[]> {
  const { type } = definition;
  const issues: CatalogBuildIssue[] = [];

  if (!NODE_TYPE_PATTERN.test(type)) issues.push({ code: 'INVALID_TYPE_NAME', type });
  if (staticPortNames(definition.outputs).includes(ERROR_PORT))
    issues.push({ code: 'RESERVED_ERROR_PORT', type });

  const parameters = parametersToDialect(definition);
  if (!parameters.ok) issues.push(parameters.error);

  let output: OutputShape | undefined;
  if (definition.output !== undefined && isDynamicOutput(definition.output)) {
    output = {
      kind: 'fromParameter',
      parameter: definition.output.fromParameter,
      nameField: definition.output.nameField,
    };
  } else if (definition.output !== undefined) {
    const converted = convert(definition.output, 'output', parameterSchemaSchema);
    if (converted.ok) output = { kind: 'static', schema: converted.value };
    else {
      const paths = converted.error.kind === 'outsideDialect' ? converted.error.paths : ['#'];
      issues.push({ code: 'OUTPUT_OUTSIDE_DIALECT', type, paths });
    }
  }

  if (parameters.ok) {
    const { outputs } = definition;
    if (
      isDynamicPorts(outputs) &&
      !isListOfObjectsWith(parameters.value, outputs.fromParameter, [outputs.nameField, outputs.labelField])
    ) {
      issues.push({ code: 'DYNAMIC_PORTS_PARAMETER_INVALID', type, parameter: outputs.fromParameter });
    }
    if (
      output?.kind === 'fromParameter' &&
      !isListOfObjectsWith(parameters.value, output.parameter, [output.nameField])
    ) {
      issues.push({ code: 'DYNAMIC_PORTS_PARAMETER_INVALID', type, parameter: output.parameter });
    }
  }

  if (issues.length > 0 || !parameters.ok) return err(issues);

  const nodeType: CatalogNodeType = {
    type,
    version: definition.version,
    category: definition.category,
    display: { ...definition.display, keywords: [...definition.display.keywords] },
    credentials: (definition.credentials ?? []).map((credential) => ({ ...credential })),
    parameters: parameters.value,
    inputs: definition.kind === 'node' ? toPortsDescriptor(definition.inputs) : { kind: 'static', ports: [] },
    outputs: toPortsDescriptor(definition.outputs),
    ...(output !== undefined ? { output } : {}),
    sideEffects: definition.sideEffects,
    ...(definition.defaultPolicy !== undefined ? { defaultPolicy: definition.defaultPolicy } : {}),
    container: definition.kind === 'node' ? (definition.container ?? false) : false,
    supportsErrorPort: definition.kind === 'node',
  };
  return ok(nodeType);
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareNodeTypes(a: CatalogNodeType, b: CatalogNodeType): number {
  return (
    NODE_CATEGORIES.indexOf(a.category) - NODE_CATEGORIES.indexOf(b.category) ||
    compareText(a.type, b.type) ||
    a.version - b.version
  );
}

/** Orden: categoría (orden de NODE_CATEGORIES), type y version. hash = stableHash(nodeTypes). */
export function buildCatalog(definitions: readonly AnyNodeType[]): Result<NodeCatalog, CatalogBuildIssue[]> {
  const issues: CatalogBuildIssue[] = [];
  const nodeTypes: CatalogNodeType[] = [];
  const seen = new Set<string>();

  for (const definition of definitions) {
    const key = `${definition.type}@${definition.version}`;
    if (seen.has(key)) {
      issues.push({ code: 'DUPLICATE_TYPE_VERSION', type: definition.type, version: definition.version });
      continue;
    }
    seen.add(key);
    const converted = toCatalogNodeType(definition);
    if (converted.ok) nodeTypes.push(converted.value);
    else issues.push(...converted.error);
  }

  if (issues.length > 0) return err(issues);
  nodeTypes.sort(compareNodeTypes);
  return ok({ formatVersion: NODE_CATALOG_FORMAT_VERSION, hash: hashOf(nodeTypes), nodeTypes });
}

// ---------------------------------------------------------------------------------------------------------------
// Hash estable
// ---------------------------------------------------------------------------------------------------------------

/** JSON con las claves ordenadas. Como JSON.stringify, omite las propiedades `undefined`. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item: unknown) => canonicalJson(item ?? null)).join(',')}]`;
  if (isRecord(value)) {
    const entries = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort(compareText)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const FNV_PRIME = 0x01000193;
/** El offset estándar de FNV-1a y uno alternativo para la segunda pasada. */
const FNV_OFFSETS = [0x811c9dc5, 0x050c5d1f] as const;

function fnv1a(bytes: Uint8Array, offset: number): number {
  let hash = offset;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

function hashOf(value: unknown): string {
  const bytes = new TextEncoder().encode(canonicalJson(value));
  return FNV_OFFSETS.map((offset) => fnv1a(bytes, offset).toString(16).padStart(8, '0')).join('');
}

/** JSON con claves ordenadas y dos FNV-1a de 32 bits concatenados (16 caracteres hexadecimales). */
export function stableHash(value: JsonValue): string {
  return hashOf(value);
}
