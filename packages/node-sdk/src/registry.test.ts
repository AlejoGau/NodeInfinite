import { describe, expect, it } from 'vitest';

import { defineNode, type NodeDefinition } from './define-node';
import { field, z } from './parameters';
import { NodeRegistry } from './registry';

function testNode(type: `${string}.${string}`, version: number): NodeDefinition {
  return defineNode({
    type,
    version,
    category: 'data',
    display: {
      name: 'Prueba',
      description: 'Prueba.',
      icon: 'braces',
      keywords: ['a', 'b', 'c'],
      businessSummary: 'x',
    },
    parameters: z.object({ name: field(z.string(), { title: 'Nombre' }) }),
    inputs: [{ name: 'main' }],
    outputs: [{ name: 'main' }],
    sideEffects: 'none',
    async execute(ctx) {
      return ctx.success(null);
    },
  });
}

describe('NodeRegistry', () => {
  const v1 = testNode('test.node', 1);
  const v2 = testNode('test.node', 2);
  const other = testNode('test.other', 1);

  it('busca por versión, por la última y lista', () => {
    const created = NodeRegistry.create([v2, other, v1]);
    if (!created.ok) throw new Error(JSON.stringify(created.error));
    const registry = created.value;

    expect(registry.get('test.node', 1)).toBe(v1);
    expect(registry.get('test.node', 3)).toBeUndefined();
    expect(registry.latest('test.node')).toBe(v2);
    expect(registry.latest('test.missing')).toBeUndefined();
    expect(registry.list()).toEqual([v2, other, v1]);
  });

  it('calcula el catálogo una vez', () => {
    const created = NodeRegistry.create([v1, v2]);
    if (!created.ok) throw new Error('no se creó');
    expect(created.value.catalog()).toBe(created.value.catalog());
    expect(created.value.catalog().nodeTypes.map((type) => type.version)).toEqual([1, 2]);
  });

  it('falla con los problemas del catálogo', () => {
    const created = NodeRegistry.create([v1, v1]);
    expect(created.ok ? [] : created.error).toEqual([
      { code: 'DUPLICATE_TYPE_VERSION', type: 'test.node', version: 1 },
    ]);
  });
});
