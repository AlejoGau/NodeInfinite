import { describe, expect, it } from 'vitest';

import { CONTRACT_ISSUE_CODES, checkNodeContract, type ContractIssueCode } from './contract';
import { defineNode, type NodeDefinition } from './define-node';
import { expr, field, z } from './parameters';

const display = {
  name: 'Prueba',
  description: 'Un nodo de prueba.',
  icon: 'braces',
  keywords: ['uno', 'dos', 'tres'],
  businessSummary: 'Prueba {{ parameters.name }}',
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
    output: z.object({ ok: field(z.boolean(), { title: 'Bien' }) }),
    sideEffects: 'none',
    async execute(ctx) {
      return ctx.success(null);
    },
    ...overrides,
  });
}

function casesParameters(id: z.ZodType) {
  return z.object({
    cases: field(z.array(z.object({ id, label: field(z.string(), { title: 'Nombre' }) })), {
      title: 'Casos',
    }),
  });
}

const dynamicOutputs = {
  fromParameter: 'cases',
  nameField: 'id',
  labelField: 'label',
  fallbackLabel: 'Caso {n}',
  prefix: 'case:',
} as const;

const codes = (definition: NodeDefinition) => checkNodeContract(definition).map((issue) => issue.code);

describe('checkNodeContract', () => {
  it('un nodo correcto no tiene problemas, con puertos dinámicos incluidos', () => {
    expect(checkNodeContract(testNode())).toEqual([]);
    const dynamic = testNode({
      parameters: casesParameters(field(z.string(), { title: 'Id', autoId: true })),
      outputs: { ...dynamicOutputs, after: [{ name: 'fallback' }] },
    });
    expect(checkNodeContract(dynamic)).toEqual([]);
  });

  const broken: readonly [ContractIssueCode, NodeDefinition][] = [
    ['CONTRACT_TYPE_NAME', testNode({ type: 'sinpunto.Mal' })],
    ['CONTRACT_VERSION', testNode({ version: 0 })],
    ['CONTRACT_DISPLAY', testNode({ display: { ...display, name: '' } })],
    ['CONTRACT_KEYWORDS_TOO_FEW', testNode({ display: { ...display, keywords: ['uno', 'dos'] } })],
    [
      'CONTRACT_KEYWORD_NOT_LOWERCASE',
      testNode({ display: { ...display, keywords: ['uno', 'Dos', 'tres'] } }),
    ],
    ['CONTRACT_KEYWORD_DUPLICATE', testNode({ display: { ...display, keywords: ['uno', 'dos', 'uno'] } })],
    ['CONTRACT_PORT_NAME', testNode({ outputs: [{ name: 'Main' }] })],
    ['CONTRACT_PORT_DUPLICATE', testNode({ outputs: [{ name: 'main' }, { name: 'main' }] })],
    ['CONTRACT_PORT_RESERVED', testNode({ outputs: [{ name: 'main' }, { name: 'error' }] })],
    [
      'CONTRACT_DYNAMIC_PORTS',
      testNode({ parameters: casesParameters(field(z.string(), { title: 'Id' })), outputs: dynamicOutputs }),
    ],
    ['CONTRACT_FIELD_TITLE', testNode({ parameters: z.object({ name: z.string() }) })],
    [
      'CONTRACT_SHOW_WHEN_FIELD',
      testNode({
        parameters: z.object({
          name: field(z.string(), { title: 'Nombre', showWhen: { field: 'mod', in: ['a'] } }),
        }),
      }),
    ],
    [
      'CONTRACT_RESERVED_NAME',
      testNode({ credentials: [{ name: 'constructor', type: 'smtp', required: true }] }),
    ],
    [
      'CONTRACT_PARAMETERS_DIALECT',
      testNode({ parameters: z.object({ when: field(z.date(), { title: 'Cuándo' }) }) }),
    ],
    [
      'CONTRACT_OUTPUT_DIALECT',
      testNode({ output: z.object({ pick: z.union([z.literal(1), z.literal(2)]) }) }),
    ],
  ];

  it('hay un nodo roto por cada regla', () => {
    expect(broken.map(([code]) => code).sort()).toEqual([...CONTRACT_ISSUE_CODES].sort());
  });

  it.each(broken)('%s', (code, definition) => {
    expect(codes(definition)).toContain(code);
  });

  it('un parámetro con nombre reservado', () => {
    const node = testNode({ parameters: z.object({ constructor: field(z.string(), { title: 'Mal' }) }) });
    expect(codes(node)).toContain('CONTRACT_RESERVED_NAME');
  });

  it('la salida dinámica tiene que apuntar a una lista de objetos con nameField', () => {
    const node = testNode({ output: { fromParameter: 'name', nameField: 'name' } });
    expect(codes(node)).toContain('CONTRACT_OUTPUT_DIALECT');
  });

  it('los campos sin título dentro de las listas también cuentan', () => {
    const node = testNode({
      parameters: z.object({ items: field(z.array(z.object({ value: z.string() })), { title: 'Ítems' }) }),
    });
    expect(checkNodeContract(node)).toEqual([
      { type: 'test.node', code: 'CONTRACT_FIELD_TITLE', detail: 'items[].value' },
    ]);
  });
});
