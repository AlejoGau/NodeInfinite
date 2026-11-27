import { describe, expect, it } from 'vitest';

import {
  KNOWN_NODE_ICONS,
  NODE_CATALOG_FORMAT_VERSION,
  catalogNodeTypeSchema,
  nodeCatalogSchema,
  portsDescriptorSchema,
} from './node-catalog';

const conditionType = {
  type: 'core.condition',
  version: 1,
  category: 'logic',
  display: {
    name: 'Condición',
    description: 'Sigue por «Sí» o por «No» según una regla.',
    icon: 'git-branch',
    keywords: ['si', 'condición', 'decidir'],
    businessSummary: 'Decide si se cumple la condición',
  },
  credentials: [],
  parameters: {
    type: 'object',
    properties: { left: { title: 'Valor', 'x-expression': true } },
    required: ['left'],
  },
  inputs: { kind: 'static', ports: [{ name: 'main', label: 'Entrada' }] },
  outputs: {
    kind: 'static',
    ports: [
      { name: 'true', label: 'Sí' },
      { name: 'false', label: 'No' },
    ],
  },
  output: { kind: 'static', schema: { type: 'object', properties: { result: { type: 'boolean' } } } },
  sideEffects: 'none',
  container: false,
  supportsErrorPort: true,
};

const switchOutputs = {
  kind: 'fromParameter',
  parameter: 'cases',
  nameField: 'id',
  labelField: 'label',
  fallbackLabel: 'Caso {n}',
  prefix: 'case:',
  before: [],
  after: [{ name: 'fallback', label: 'Ninguno coincide' }],
  maxPorts: 20,
};

describe('catalogNodeTypeSchema', () => {
  it('acepta un tipo con puertos estáticos', () => {
    expect(catalogNodeTypeSchema.parse(conditionType)).toEqual(conditionType);
  });

  it('acepta un tipo con salidas desde un parámetro y salida desde un parámetro', () => {
    const switchType = {
      ...conditionType,
      type: 'core.switch',
      outputs: switchOutputs,
      output: { kind: 'fromParameter', parameter: 'fields', nameField: 'name' },
      defaultPolicy: { onError: 'fail' },
    };
    expect(catalogNodeTypeSchema.safeParse(switchType).success).toBe(true);
  });

  it.each([
    ['un tipo sin namespace', { type: 'condition' }],
    ['una categoría desconocida', { category: 'ai' }],
    ['una clave extra', { color: 'blue' }],
    ['sin keywords', { display: { ...conditionType.display, keywords: [] } }],
    ['una credencial con nombre inválido', { credentials: [{ name: 'SMTP', type: 'smtp', required: true }] }],
    ['parámetros que no son un objeto', { parameters: { type: 'string' } }],
    ['efectos desconocidos', { sideEffects: 'maybe' }],
  ])('rechaza %s', (_label, patch) => {
    expect(catalogNodeTypeSchema.safeParse({ ...conditionType, ...patch }).success).toBe(false);
  });
});

describe('portsDescriptorSchema', () => {
  it.each([
    ['un puerto con mayúscula inicial', { kind: 'static', ports: [{ name: 'Main' }] }],
    ['un label vacío', { kind: 'static', ports: [{ name: 'main', label: '' }] }],
    ['un prefijo sin dos puntos', { ...switchOutputs, prefix: 'case' }],
    ['demasiados puertos dinámicos', { ...switchOutputs, maxPorts: 51 }],
    ['un tipo desconocido', { kind: 'dynamic', ports: [] }],
  ])('rechaza %s', (_label, descriptor) => {
    expect(portsDescriptorSchema.safeParse(descriptor).success).toBe(false);
  });
});

describe('nodeCatalogSchema', () => {
  it('acepta el marcador vacío que deja el orquestador', () => {
    const marker = { formatVersion: NODE_CATALOG_FORMAT_VERSION, hash: '0000000000000000', nodeTypes: [] };
    expect(nodeCatalogSchema.safeParse(marker).success).toBe(true);
  });

  it('rechaza otra versión del formato', () => {
    expect(nodeCatalogSchema.safeParse({ formatVersion: 2, hash: 'x', nodeTypes: [] }).success).toBe(false);
  });

  it('rechaza un hash vacío', () => {
    expect(
      nodeCatalogSchema.safeParse({ formatVersion: 1, hash: '', nodeTypes: [conditionType] }).success,
    ).toBe(false);
  });
});

describe('KNOWN_NODE_ICONS', () => {
  it('no tiene repetidos', () => {
    expect(new Set(KNOWN_NODE_ICONS).size).toBe(KNOWN_NODE_ICONS.length);
  });
});
