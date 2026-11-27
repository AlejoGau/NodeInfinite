import { describe, expect, it } from 'vitest';

import {
  FLOW_SCHEMA_VERSION,
  MAX_FLOW_NODES,
  MAX_NODE_KEY_LENGTH,
  MAX_NODE_LABEL_LENGTH,
  NODE_KEY_PATTERN,
  NODE_TYPE_PATTERN,
  PORT_NAME_PATTERN,
  STEP_STATUSES,
  bindingSchema,
  flowDefinitionSchema,
  flowEdgeSchema,
  flowNodeSchema,
  flowSettingsSchema,
  nodePolicySchema,
} from './flow';

const validNode = {
  id: '0190f1c2-0000-7000-8000-000000000001',
  key: 'recibir_turno',
  type: 'core.webhook',
  typeVersion: 1,
  label: 'Recibir turno',
  parameters: { method: 'POST', to: { $expr: '{{ nodes.a.output.email }}' } },
  position: { x: 120, y: -40 },
};

describe('flowNodeSchema', () => {
  it('acepta un nodo válido', () => {
    expect(flowNodeSchema.parse(validNode)).toEqual(validNode);
  });

  it('acepta los campos opcionales', () => {
    const node = {
      ...validNode,
      credentials: { smtp: 'cred-1' },
      policy: { onError: 'continue' },
      parentId: 'loop-1',
      disabled: true,
    };
    expect(flowNodeSchema.safeParse(node).success).toBe(true);
  });

  it.each([
    ['vacía', ''],
    ['mal formada', 'Recibir Turno'],
    ['con un guion', 'recibir-turno'],
  ])('acepta una clave %s: la informa validateFlow, no el schema', (_label, key) => {
    expect(flowNodeSchema.safeParse({ ...validNode, key }).success).toBe(true);
  });

  it('acepta un label vacío', () => {
    expect(flowNodeSchema.safeParse({ ...validNode, label: '' }).success).toBe(true);
  });

  it.each([
    ['una clave demasiado larga', { key: 'a'.repeat(MAX_NODE_KEY_LENGTH + 1) }],
    ['un label demasiado largo', { label: 'a'.repeat(MAX_NODE_LABEL_LENGTH + 1) }],
    ['un id vacío', { id: '' }],
    ['un tipo vacío', { type: '' }],
    ['una versión 0', { typeVersion: 0 }],
    ['una versión con decimales', { typeVersion: 1.5 }],
    ['un parámetro sin nombre', { parameters: { '': 1 } }],
    ['un parámetro que no es JSON', { parameters: { a: Number.NaN } }],
    ['una posición infinita', { position: { x: Number.POSITIVE_INFINITY, y: 0 } }],
    ['una política sin onError', { policy: {} }],
  ])('rechaza %s', (_label, patch) => {
    expect(flowNodeSchema.safeParse({ ...validNode, ...patch }).success).toBe(false);
  });
});

describe('nodePolicySchema', () => {
  it('acepta reintentos dentro de los límites', () => {
    const policy = {
      retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 },
      timeoutMs: 30_000,
      onError: 'fail',
    };
    expect(nodePolicySchema.safeParse(policy).success).toBe(true);
  });

  it.each([
    [
      'demasiados intentos',
      { retry: { maxAttempts: 11, backoff: 'fixed', initialDelayMs: 100 }, onError: 'fail' },
    ],
    ['un timeout menor a un segundo', { timeoutMs: 999, onError: 'fail' }],
    ['un onError desconocido', { onError: 'ignore' }],
  ])('rechaza %s', (_label, policy) => {
    expect(nodePolicySchema.safeParse(policy).success).toBe(false);
  });
});

describe('conexiones, vínculos y configuración', () => {
  it('acepta una conexión entre puertos', () => {
    const edge = { id: 'e1', source: { nodeId: 'a', port: 'true' }, target: { nodeId: 'b', port: 'main' } };
    expect(flowEdgeSchema.parse(edge)).toEqual(edge);
  });

  it('rechaza un vínculo sin nodos', () => {
    expect(bindingSchema.safeParse({ id: 'b1', elementId: 'el-1', nodeIds: [] }).success).toBe(false);
  });

  it('rechaza una concurrencia fuera de rango', () => {
    expect(flowSettingsSchema.safeParse({ maxConcurrentExecutions: 0 }).success).toBe(false);
    expect(flowSettingsSchema.safeParse({}).success).toBe(true);
  });
});

describe('flowDefinitionSchema', () => {
  const definition = {
    schemaVersion: FLOW_SCHEMA_VERSION,
    nodes: [validNode],
    edges: [],
    bindings: [],
    settings: {},
  };

  it('acepta una definición mínima', () => {
    expect(flowDefinitionSchema.safeParse(definition).success).toBe(true);
  });

  it('rechaza otra versión del esquema', () => {
    expect(flowDefinitionSchema.safeParse({ ...definition, schemaVersion: 2 }).success).toBe(false);
  });

  it('limita la cantidad de nodos', () => {
    const nodes = Array.from({ length: MAX_FLOW_NODES + 1 }, (_, index) => ({
      ...validNode,
      id: `n${index}`,
    }));
    expect(flowDefinitionSchema.safeParse({ ...definition, nodes }).success).toBe(false);
  });
});

describe('patrones', () => {
  it.each([
    ['recibir_turno', true],
    ['paso_1_aviso', true],
    ['a', true],
    ['', false],
    ['1_aviso', false],
    ['recibir__turno', false],
    ['recibir_', false],
    ['Recibir', false],
  ])('NODE_KEY_PATTERN %s → %s', (key, expected) => {
    expect(NODE_KEY_PATTERN.test(key)).toBe(expected);
  });

  it.each([
    ['core.sendEmail', true],
    ['acme.crm2', true],
    ['core', false],
    ['Core.sendEmail', false],
    ['core.send.email', false],
  ])('NODE_TYPE_PATTERN %s → %s', (type, expected) => {
    expect(NODE_TYPE_PATTERN.test(type)).toBe(expected);
  });

  it.each([
    ['main', true],
    ['case:0190f1c2-0000-7000', true],
    ['fallback', true],
    ['Main', false],
    ['', false],
    [`a${'b'.repeat(80)}`, false],
  ])('PORT_NAME_PATTERN %s → %s', (port, expected) => {
    expect(PORT_NAME_PATTERN.test(port)).toBe(expected);
  });
});

describe('STEP_STATUSES', () => {
  it('tiene los seis estados de doc 05, en orden', () => {
    expect(STEP_STATUSES).toEqual([
      'documentation',
      'automationRequested',
      'inProgress',
      'automated',
      'waitingForPerson',
      'withProblems',
    ]);
  });
});
