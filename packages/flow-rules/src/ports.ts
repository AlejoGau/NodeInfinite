import {
  ERROR_PORT,
  isExpressionValue,
  type CatalogNodeType,
  type FlowNode,
  type JsonValue,
  type NodePolicy,
  type ParameterSchema,
  type PortsDescriptor,
} from '@nodeinfinite/contracts';

export type ResolvedPort = {
  readonly name: string;
  readonly label?: string;
  readonly origin: 'static' | 'dynamic' | 'error';
};
export type ResolvedPorts = {
  readonly inputs: readonly ResolvedPort[];
  readonly outputs: readonly ResolvedPort[];
};

const DEFAULT_POLICY: NodePolicy = Object.freeze({ onError: 'fail' });

/** node.policy ?? nodeType.defaultPolicy ?? { onError: 'fail' }. */
export function effectivePolicy(nodeType: CatalogNodeType, node: Pick<FlowNode, 'policy'>): NodePolicy {
  return node.policy ?? nodeType.defaultPolicy ?? DEFAULT_POLICY;
}

type JsonRecord = { readonly [key: string]: JsonValue };

/** Objeto JSON que no es una expresión `{ $expr }`. */
export function isPlainRecord(value: JsonValue | undefined): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !isExpressionValue(value);
}

function ownValue(record: JsonRecord, key: string): JsonValue | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function listParameter(parameters: FlowNode['parameters'], name: string): readonly JsonValue[] | null {
  const value = ownValue(parameters, name);
  return Array.isArray(value) ? value : null;
}

function staticPort(port: { readonly name: string; readonly label?: string | undefined }): ResolvedPort {
  return port.label === undefined
    ? { name: port.name, origin: 'static' }
    : { name: port.name, label: port.label, origin: 'static' };
}

function dynamicPorts(
  descriptor: Extract<PortsDescriptor, { kind: 'fromParameter' }>,
  parameters: FlowNode['parameters'],
): ResolvedPort[] {
  const ports: ResolvedPort[] = [];
  const seen = new Set<string>();
  const items = listParameter(parameters, descriptor.parameter) ?? [];
  items.forEach((item, index) => {
    if (ports.length >= descriptor.maxPorts || !isPlainRecord(item)) return;
    const id = ownValue(item, descriptor.nameField);
    if (typeof id !== 'string' || id === '') return;
    const name = descriptor.prefix + id;
    if (seen.has(name)) return;
    seen.add(name);
    const label = ownValue(item, descriptor.labelField);
    // n es la posición del ítem en la lista: coincide con el título del ítem en el inspector ("Caso 2").
    const resolvedLabel =
      typeof label === 'string' && label.trim() !== ''
        ? label
        : descriptor.fallbackLabel.replaceAll('{n}', String(index + 1));
    ports.push({ name, label: resolvedLabel, origin: 'dynamic' });
  });
  return ports;
}

function resolveDescriptor(descriptor: PortsDescriptor, parameters: FlowNode['parameters']): ResolvedPort[] {
  if (descriptor.kind === 'static') return descriptor.ports.map(staticPort);
  return [
    ...descriptor.before.map(staticPort),
    ...dynamicPorts(descriptor, parameters),
    ...descriptor.after.map(staticPort),
  ];
}

/**
 * Dinámicos: prefix + item[nameField] por cada ítem objeto con nameField de texto no vacío; los repetidos se ignoran
 * (gana el primero); tope maxPorts. Label: item[labelField] si es texto fijo no vacío; si no, fallbackLabel con {n}.
 * Orden: before, ítems, after. "error" al final si supportsErrorPort y effectivePolicy(...).onError === 'continue'.
 */
export function resolvePorts(
  nodeType: CatalogNodeType,
  node: Pick<FlowNode, 'parameters' | 'policy'>,
): ResolvedPorts {
  const outputs = resolveDescriptor(nodeType.outputs, node.parameters);
  if (nodeType.supportsErrorPort && effectivePolicy(nodeType, node).onError === 'continue') {
    outputs.push({ name: ERROR_PORT, origin: 'error' });
  }
  return { inputs: resolveDescriptor(nodeType.inputs, node.parameters), outputs };
}

/**
 * Forma de la salida. fromParameter: objeto con una propiedad (AnyParameterSchema) por cada item[nameField] de texto.
 * Si la lista es una expresión o algún nombre lo es, la forma queda abierta: no se sabe qué campos va a tener.
 */
export function resolveOutputShape(
  nodeType: CatalogNodeType,
  node: Pick<FlowNode, 'parameters'>,
): ParameterSchema | undefined {
  const output = nodeType.output;
  if (output === undefined) return undefined;
  if (output.kind === 'static') return output.schema;

  const raw = ownValue(node.parameters, output.parameter);
  const items = Array.isArray(raw) ? raw : [];
  let isOpen = raw !== undefined && !Array.isArray(raw);
  const names = new Map<string, ParameterSchema>();
  for (const item of items) {
    const name = isPlainRecord(item) ? ownValue(item, output.nameField) : undefined;
    if (typeof name === 'string' && name !== '') {
      if (!names.has(name)) names.set(name, {});
    } else if (isExpressionValue(name)) {
      isOpen = true;
    }
  }
  // fromEntries crea propiedades propias aun para nombres como "__proto__".
  const properties: Record<string, ParameterSchema> = Object.fromEntries(names);
  return isOpen ? { type: 'object', properties, additionalProperties: true } : { type: 'object', properties };
}

/** Salidas que existían antes y ya no: lo que hay que podar al cambiar un parámetro o la política. */
export function removedOutputPorts(before: ResolvedPorts, after: ResolvedPorts): readonly string[] {
  const remaining = new Set(after.outputs.map((port) => port.name));
  return before.outputs.map((port) => port.name).filter((name) => !remaining.has(name));
}
