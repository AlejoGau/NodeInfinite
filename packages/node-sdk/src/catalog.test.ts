import { describe, expect, it } from 'vitest';

import { nodeCatalogSchema } from '@nodeinfinite/contracts';

import { buildCatalog, normalizeToDialect, stableHash, toCatalogNodeType } from './catalog';
import { defineNode, defineTrigger, type NodeDefinition } from './define-node';
import { expr, field, z } from './parameters';

const display = {
  name: 'Prueba',
  description: 'Un nodo de prueba.',
  icon: 'braces',
  keywords: ['uno', 'dos', 'tres'],
  businessSummary: 'Prueba',
};

function testNode(overrides: Partial<Omit<NodeDefinition, 'kind'>> = {}): NodeDefinition {
  return defineNode({
    type: 'test.node',
    version: 1,
    category: 'logic',
    display,
    parameters: z.object({ name: field(expr(z.string()), { title: 'Nombre' }) }),
    inputs: [{ name: 'main', label: 'Entrada' }],
    outputs: [{ name: 'main' }],
    sideEffects: 'none',
    async execute(ctx) {
      return ctx.success(null);
    },
    ...overrides,
  });
}

const trigger = defineTrigger({
  type: 'test.trigger',
  version: 1,
  display,
  parameters: z.object({}),
  outputs: [{ name: 'main' }],
  sideEffects: 'none',
  async receive(ctx) {
    return ctx.success(null);
  },
});

describe('toCatalogNodeType', () => {
  it('proyecta el nodo con parámetros en el dialecto, puertos y banderas', () => {
    const result = toCatalogNodeType(testNode({ defaultPolicy: { onError: 'continue' } }));
    expect(result).toEqual({
      ok: true,
      value: {
        type: 'test.node',
        version: 1,
        category: 'logic',
        display,
        credentials: [],
        parameters: {
          type: 'object',
          properties: { name: { title: 'Nombre', 'x-expression': true, type: 'string' } },
          required: ['name'],
        },
        inputs: { kind: 'static', ports: [{ name: 'main', label: 'Entrada' }] },
        outputs: { kind: 'static', ports: [{ name: 'main' }] },
        sideEffects: 'none',
        defaultPolicy: { onError: 'continue' },
        container: false,
        supportsErrorPort: true,
      },
    });
  });

  it('un disparador no tiene entradas ni puerto de error', () => {
    const result = toCatalogNodeType(trigger);
    expect(result.ok && result.value).toMatchObject({
      category: 'trigger',
      inputs: { kind: 'static', ports: [] },
      supportsErrorPort: false,
      container: false,
    });
  });

  it('convierte los puertos dinámicos con sus valores por defecto', () => {
    const node = testNode({
      parameters: z.object({
        cases: field(
          z.array(
            z.object({
              id: field(z.string(), { title: 'Id', autoId: true }),
              label: field(z.string(), { title: 'Nombre' }),
            }),
          ),
          { title: 'Casos' },
        ),
      }),
      outputs: {
        fromParameter: 'cases',
        nameField: 'id',
        labelField: 'label',
        fallbackLabel: 'Caso {n}',
        prefix: 'case:',
      },
    });
    const result = toCatalogNodeType(node);
    expect(result.ok && result.value.outputs).toEqual({
      kind: 'fromParameter',
      parameter: 'cases',
      nameField: 'id',
      labelField: 'label',
      fallbackLabel: 'Caso {n}',
      prefix: 'case:',
      before: [],
      after: [],
      maxPorts: 20,
    });
  });

  it('z.record y .nullable() entran en el dialecto', () => {
    const node = testNode({
      output: z.object({
        headers: field(z.record(z.string(), z.string()), { title: 'Encabezados' }),
        branches: z.record(z.string(), z.unknown()),
        matchedCase: field(z.string().nullable(), { title: 'Caso', description: 'O nada.' }),
        limited: field(z.string().min(2), { title: 'Corto' }).nullable(),
      }),
    });
    const result = toCatalogNodeType(node);
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    expect(result.value.output).toEqual({
      kind: 'static',
      schema: {
        type: 'object',
        properties: {
          headers: {
            title: 'Encabezados',
            type: 'object',
            properties: {},
            propertyNames: { type: 'string' },
            additionalProperties: { type: 'string' },
          },
          branches: {
            type: 'object',
            properties: {},
            propertyNames: { type: 'string' },
            additionalProperties: {},
          },
          matchedCase: { title: 'Caso', description: 'O nada.' },
          limited: { title: 'Corto' },
        },
        required: ['headers', 'branches', 'matchedCase', 'limited'],
        additionalProperties: false,
      },
    });
  });

  it('normalizeToDialect no toca default ni x-ui', () => {
    const schema = {
      type: 'object',
      default: { type: 'object' },
      'x-ui': { advanced: true },
      properties: {},
    };
    expect(normalizeToDialect(schema)).toEqual(schema);
  });

  it('informa lo que Zod no puede representar y lo que queda fuera del dialecto', () => {
    const notRepresentable = toCatalogNodeType(testNode({ parameters: z.object({ when: z.date() }) }));
    expect(notRepresentable.ok ? [] : notRepresentable.error).toEqual([
      expect.objectContaining({ code: 'PARAMETERS_NOT_REPRESENTABLE', type: 'test.node' }),
    ]);

    const outside = toCatalogNodeType(
      testNode({ parameters: z.object({ pick: z.union([z.literal('a'), z.literal('b')]) }) }),
    );
    expect(outside.ok ? [] : outside.error).toEqual([
      { code: 'PARAMETERS_OUTSIDE_DIALECT', type: 'test.node', paths: ['#/properties/pick'] },
    ]);

    const json = toCatalogNodeType(testNode({ output: z.object({ data: z.json() }) }));
    expect(json.ok ? [] : json.error).toEqual([
      { code: 'OUTPUT_OUTSIDE_DIALECT', type: 'test.node', paths: ['#'] },
    ]);
  });

  it('rechaza un puerto "error" declarado, un tipo mal escrito y puertos dinámicos sin lista', () => {
    const result = toCatalogNodeType(
      testNode({
        type: 'Mal.tipo',
        outputs: {
          fromParameter: 'name',
          nameField: 'id',
          labelField: 'label',
          fallbackLabel: 'x',
          prefix: 'case:',
          after: [{ name: 'error' }],
        },
      }),
    );
    expect(result.ok ? [] : result.error).toEqual([
      { code: 'INVALID_TYPE_NAME', type: 'Mal.tipo' },
      { code: 'RESERVED_ERROR_PORT', type: 'Mal.tipo' },
      { code: 'DYNAMIC_PORTS_PARAMETER_INVALID', type: 'Mal.tipo', parameter: 'name' },
    ]);
  });
});

describe('buildCatalog', () => {
  it('ordena por categoría, type y version, y parsea con nodeCatalogSchema', () => {
    const catalog = buildCatalog([
      testNode({ type: 'test.zeta', category: 'data' }),
      testNode({ type: 'test.beta', version: 2 }),
      testNode({ type: 'test.beta', version: 1 }),
      trigger,
      testNode({ type: 'test.alpha', category: 'action' }),
    ]);
    if (!catalog.ok) throw new Error(JSON.stringify(catalog.error));
    expect(catalog.value.nodeTypes.map((type) => `${type.type}@${type.version}`)).toEqual([
      'test.trigger@1',
      'test.alpha@1',
      'test.beta@1',
      'test.beta@2',
      'test.zeta@1',
    ]);
    expect(catalog.value.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(nodeCatalogSchema.safeParse(catalog.value).success).toBe(true);
  });

  it('detecta un type + version repetido', () => {
    const catalog = buildCatalog([testNode(), testNode()]);
    expect(catalog.ok ? [] : catalog.error).toEqual([
      { code: 'DUPLICATE_TYPE_VERSION', type: 'test.node', version: 1 },
    ]);
  });

  it('detecta un puerto "error" declarado', () => {
    const catalog = buildCatalog([testNode({ outputs: [{ name: 'main' }, { name: 'error' }] })]);
    expect(catalog.ok ? [] : catalog.error).toEqual([{ code: 'RESERVED_ERROR_PORT', type: 'test.node' }]);
  });

  it('el hash cambia si cambia el contenido', () => {
    const one = buildCatalog([testNode()]);
    const two = buildCatalog([testNode({ display: { ...display, name: 'Otro' } })]);
    expect(one.ok && two.ok && one.value.hash !== two.value.hash).toBe(true);
  });
});

describe('stableHash', () => {
  it('no cambia con el orden de las claves', () => {
    expect(stableHash({ a: 1, b: { c: [1, 2], d: 'x' } })).toBe(
      stableHash({ b: { d: 'x', c: [1, 2] }, a: 1 }),
    );
  });

  it('tiene 16 caracteres hexadecimales y distingue el orden de las listas', () => {
    expect(stableHash([1, 2])).toMatch(/^[0-9a-f]{16}$/);
    expect(stableHash([1, 2])).not.toBe(stableHash([2, 1]));
    expect(stableHash('ñandú')).not.toBe(stableHash('nandu'));
  });

  it('es estable entre corridas', () => {
    expect(stableHash({})).toBe(stableHash({}));
    expect(stableHash(null)).toMatch(/^[0-9a-f]{16}$/);
  });
});
