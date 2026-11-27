import { describe, expect, it } from 'vitest';

import { REQUIRED_WHEN_SHOWN_ISSUE, isShown } from './conditional';
import { defineNode, defineTrigger } from './define-node';
import { expr, field, parameterMetadata, z } from './parameters';

const display = {
  name: 'Prueba',
  description: 'Un nodo de prueba.',
  icon: 'braces',
  keywords: ['uno', 'dos', 'tres'],
  businessSummary: 'Prueba',
};

function conditionalParameters() {
  return z.object({
    mode: field(z.enum(['duration', 'until']), { title: 'Modo' }).default('duration'),
    until: field(expr(z.string()), {
      title: 'Hasta',
      showWhen: { field: 'mode', in: ['until'] },
      requiredWhenShown: true,
    }).optional(),
    rules: field(
      z.array(
        z.object({
          operator: field(z.enum(['equals', 'isEmpty']), { title: 'Operador' }),
          right: field(z.unknown(), {
            title: 'Comparar con',
            showWhen: { field: 'operator', notIn: ['isEmpty'] },
            requiredWhenShown: true,
          }).optional(),
        }),
      ),
      { title: 'Reglas' },
    ).default([]),
  });
}

const toJson = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { metadata: parameterMetadata, io: 'input', target: 'draft-2020-12' });

describe('defineNode', () => {
  const node = defineNode({
    type: 'test.node',
    version: 1,
    category: 'logic',
    display,
    parameters: conditionalParameters(),
    inputs: [{ name: 'main' }],
    outputs: [{ name: 'main' }],
    sideEffects: 'none',
    async execute(ctx) {
      return ctx.success(null);
    },
  });

  it('agrega kind y congela el objeto', () => {
    expect(node.kind).toBe('node');
    expect(Object.isFrozen(node)).toBe(true);
  });

  it('requiredWhenShown se exige solo cuando el campo se muestra', () => {
    expect(node.parameters.safeParse({ mode: 'duration' }).success).toBe(true);
    expect(node.parameters.safeParse({ mode: 'until', until: '2026-01-01T00:00:00Z' }).success).toBe(true);

    const missing = node.parameters.safeParse({ mode: 'until' });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues).toEqual([
      expect.objectContaining({
        code: 'custom',
        path: ['until'],
        params: { code: REQUIRED_WHEN_SHOWN_ISSUE },
      }),
    ]);
    expect(node.parameters.safeParse({ mode: 'until', until: '' }).success).toBe(false);
  });

  it('también dentro de las listas de objetos', () => {
    const result = node.parameters.safeParse({
      rules: [{ operator: 'isEmpty' }, { operator: 'equals' }, { operator: 'equals', right: 3 }],
    });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['rules', 1, 'right']]);
  });

  it('no cambia el JSON Schema', () => {
    expect(toJson(node.parameters)).toEqual(toJson(conditionalParameters()));
  });

  it('sin campos condicionales deja el mismo schema', () => {
    const parameters = z.object({ name: field(z.string(), { title: 'Nombre' }) });
    const plain = defineNode({
      type: 'test.plain',
      version: 1,
      category: 'data',
      display,
      parameters,
      inputs: [{ name: 'main' }],
      outputs: [{ name: 'main' }],
      sideEffects: 'none',
      async execute(ctx) {
        return ctx.success(ctx.parameters.name);
      },
    });
    expect(plain.parameters).toBe(parameters);
  });
});

describe('defineTrigger', () => {
  it('agrega kind y category, y congela', () => {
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
    expect(trigger.kind).toBe('trigger');
    expect(trigger.category).toBe('trigger');
    expect(Object.isFrozen(trigger)).toBe(true);
  });
});

describe('isShown', () => {
  it('cuenta como visible si el hermano es una expresión', () => {
    expect(isShown({ field: 'mode', in: ['until'] }, { mode: { $expr: '{{ vars.mode }}' } })).toBe(true);
    expect(isShown({ field: 'mode', in: ['until'] }, { mode: 'duration' })).toBe(false);
    expect(isShown({ field: 'mode', notIn: ['until'] }, {})).toBe(true);
  });
});
