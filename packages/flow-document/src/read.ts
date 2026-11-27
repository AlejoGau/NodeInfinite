import {
  FLOW_SCHEMA_VERSION,
  bindingSchema,
  flowEdgeSchema,
  flowMetaSchema,
  flowNodeSchema,
  flowSettingsSchema,
  type Binding,
  type FlowDefinition,
  type FlowEdge,
  type FlowMeta,
  type FlowNode,
  type FlowSettings,
  type JsonValue,
} from '@nodeinfinite/contracts';
import * as Y from 'yjs';

import { NODE_FIELDS, NODE_PARAMETERS_FIELD, getFlowRoots } from './layout';

/**
 * Lectura del documento del flujo. Nunca lanza y nunca escribe: lo que no cumple la forma se descarta y se cuenta,
 * así todos los clientes normalizan igual sin tocar el documento.
 */

/** `instanceof` sobre una clase genérica acota a `Y.Map<any>`; esto lo deja en `unknown`. */
export function isYMap(value: unknown): value is Y.Map<unknown> {
  return value instanceof Y.Map;
}

export function readMeta(meta: Y.Map<unknown>): FlowMeta | null {
  const result = flowMetaSchema.safeParse({
    schemaVersion: meta.get('schemaVersion'),
    processId: meta.get('processId'),
  });
  return result.success ? result.data : null;
}

/** Los parámetros se validan aparte, uno por uno: uno dañado no tira abajo el nodo entero. */
const nodeFieldsSchema = flowNodeSchema.omit({ parameters: true });
const parametersSchema = flowNodeSchema.shape.parameters;

/**
 * `value` tiene que ser un Y.Map con id === key. Un parámetro que no es JSON (o anida más de MAX_JSON_DEPTH niveles) se
 * descarta solo y se cuenta. Si algo inesperado lanza al leerlo, el nodo entero cuenta como inválido.
 */
export function readNode(
  key: string,
  value: unknown,
): { readonly node: FlowNode; readonly ignoredParameters: number } | null {
  try {
    return readNodeUnsafe(key, value);
  } catch {
    return null;
  }
}

function readNodeUnsafe(
  key: string,
  value: unknown,
): { readonly node: FlowNode; readonly ignoredParameters: number } | null {
  if (!isYMap(value)) return null;
  const parametersMap = value.get(NODE_PARAMETERS_FIELD);
  if (!isYMap(parametersMap)) return null;

  const fields = nodeFieldsSchema.safeParse(readPlainFields(value));
  if (!fields.success || fields.data.id !== key) return null;

  const { parameters, ignored } = readParameters(parametersMap);
  return { node: { ...fields.data, parameters }, ignoredParameters: ignored };
}

function readPlainFields(nodeMap: Y.Map<unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const field of NODE_FIELDS) {
    const value = nodeMap.get(field);
    if (value !== undefined) fields[field] = value;
  }
  return fields;
}

function readParameters(parametersMap: Y.Map<unknown>): {
  readonly parameters: Record<string, JsonValue>;
  readonly ignored: number;
} {
  const accepted: [string, JsonValue][] = [];
  let ignored = 0;
  parametersMap.forEach((raw, name) => {
    const value = readParameterValue(name, raw);
    if (value === undefined) ignored += 1;
    else accepted.push([name, value]);
  });
  // fromEntries crea propiedades propias: un parámetro llamado "__proto__" no cambia el prototipo.
  return { parameters: Object.fromEntries(accepted), ignored };
}

function readParameterValue(name: string, raw: unknown): JsonValue | undefined {
  try {
    if (!parametersSchema.keyType.safeParse(name).success) return undefined;
    const value = parametersSchema.valueType.safeParse(raw);
    return value.success ? value.data : undefined;
  } catch {
    return undefined;
  }
}

export function readEdge(key: string, value: unknown): FlowEdge | null {
  const result = flowEdgeSchema.safeParse(value);
  return result.success && result.data.id === key ? result.data : null;
}

export function readBinding(key: string, value: unknown): Binding | null {
  const result = bindingSchema.safeParse(value);
  return result.success && result.data.elementId === key ? result.data : null;
}

/** Lo inválido se omite campo por campo; las claves desconocidas se ignoran. */
export function readSettings(settings: Y.Map<unknown>): FlowSettings {
  return readSettingsCounting(settings).settings;
}

type SafeParser<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };

function readSettingsCounting(settings: Y.Map<unknown>): {
  readonly settings: FlowSettings;
  readonly ignored: number;
} {
  const shape = flowSettingsSchema.shape;
  const errorProcessId = readSetting(settings, 'errorProcessId', shape.errorProcessId);
  const maxConcurrentExecutions = readSetting(
    settings,
    'maxConcurrentExecutions',
    shape.maxConcurrentExecutions,
  );
  return {
    settings: {
      ...(errorProcessId.value !== undefined && { errorProcessId: errorProcessId.value }),
      ...(maxConcurrentExecutions.value !== undefined && {
        maxConcurrentExecutions: maxConcurrentExecutions.value,
      }),
    },
    ignored: errorProcessId.ignored + maxConcurrentExecutions.ignored,
  };
}

function readSetting<T>(
  settings: Y.Map<unknown>,
  name: string,
  schema: SafeParser<T>,
): { readonly value: T | undefined; readonly ignored: number } {
  const raw = settings.get(name);
  if (raw === undefined) return { value: undefined, ignored: 0 };
  const result = schema.safeParse(raw);
  return result.success ? { value: result.data, ignored: 0 } : { value: undefined, ignored: 1 };
}

export type FlowDocumentRead = {
  readonly meta: FlowMeta | null;
  /** Nodos y conexiones ordenados por id (UUIDv7 = orden de creación); vínculos ordenados por elementId. */
  readonly definition: FlowDefinition;
  /** Entradas y parámetros descartados por no cumplir la forma. */
  readonly ignoredEntries: number;
  /** meta.schemaVersion > FLOW_SCHEMA_VERSION: se abre en solo lectura. */
  readonly isNewerSchema: boolean;
};

/**
 * Las conexiones hacia nodos que no existen se conservan: validateFlow las informa para que se puedan quitar.
 * Los límites de cantidad tampoco se aplican acá: superarlos es un diagnóstico, no un motivo para perder datos.
 */
export function readFlowDocument(doc: Y.Doc): FlowDocumentRead {
  const roots = getFlowRoots(doc);
  const meta = readMeta(roots.meta);
  const nodes = readNodes(roots.nodes);
  const edges = readEntries(roots.edges, readEdge);
  const bindings = readEntries(roots.bindings, readBinding);
  const settings = readSettingsCounting(roots.settings);
  const ignoredMeta = meta === null && roots.meta.size > 0 ? 1 : 0;

  return {
    meta,
    definition: {
      schemaVersion: FLOW_SCHEMA_VERSION,
      nodes: nodes.items.sort((a, b) => compareText(a.id, b.id)),
      edges: edges.items.sort((a, b) => compareText(a.id, b.id)),
      bindings: bindings.items.sort((a, b) => compareText(a.elementId, b.elementId)),
      settings: settings.settings,
    },
    ignoredEntries: ignoredMeta + nodes.ignored + edges.ignored + bindings.ignored + settings.ignored,
    isNewerSchema: meta !== null && meta.schemaVersion > FLOW_SCHEMA_VERSION,
  };
}

type EntriesRead<T> = { readonly items: T[]; readonly ignored: number };

function readNodes(nodesMap: Y.Map<unknown>): EntriesRead<FlowNode> {
  const items: FlowNode[] = [];
  let ignored = 0;
  nodesMap.forEach((value, key) => {
    const read = readNode(key, value);
    if (read === null) {
      ignored += 1;
      return;
    }
    items.push(read.node);
    ignored += read.ignoredParameters;
  });
  return { items, ignored };
}

function readEntries<T>(
  map: Y.Map<unknown>,
  read: (key: string, value: unknown) => T | null,
): EntriesRead<T> {
  const items: T[] = [];
  let ignored = 0;
  map.forEach((value, key) => {
    const item = read(key, value);
    if (item === null) ignored += 1;
    else items.push(item);
  });
  return { items, ignored };
}

/** Por unidades UTF-16, no por idioma: el orden tiene que ser el mismo en todos los clientes. */
function compareText(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
