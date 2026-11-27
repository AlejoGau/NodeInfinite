import { describe, expect, it } from 'vitest';

import type { JsonValue } from '@nodeinfinite/contracts';
import { createTestContext, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import type { ComparisonOperator } from '../shared/compare';
import { condition } from './condition';

async function run(parameters: { [key: string]: JsonValue }) {
  const ctx = createTestContext({ parameters: condition.parameters.parse(parameters) });
  const result = await condition.execute(ctx);
  expect(undeclaredPorts(condition, parameters, result)).toEqual([]);
  return result;
}

function rule(
  left: JsonValue,
  operator: ComparisonOperator,
  right?: JsonValue,
): { [key: string]: JsonValue } {
  return right === undefined ? { left, operator } : { left, operator, right };
}

describe('core.condition', () => {
  const cases: readonly [ComparisonOperator, { [key: string]: JsonValue }, { [key: string]: JsonValue }][] = [
    ['equals', rule({ a: 1 }, 'equals', { a: 1 }), rule(1, 'equals', '1')],
    ['notEquals', rule('a', 'notEquals', 'b'), rule('a', 'notEquals', 'a')],
    ['greaterThan', rule(5, 'greaterThan', 3), rule(3, 'greaterThan', 3)],
    ['greaterOrEqual', rule(3, 'greaterOrEqual', 3), rule(2, 'greaterOrEqual', 3)],
    ['lessThan', rule(2, 'lessThan', 3), rule(3, 'lessThan', 3)],
    ['lessOrEqual', rule(3, 'lessOrEqual', 3), rule(4, 'lessOrEqual', 3)],
    ['contains', rule('turno confirmado', 'contains', 'confirmado'), rule(['a'], 'contains', 'b')],
    ['notContains', rule(['a'], 'notContains', 'b'), rule('abc', 'notContains', 'b')],
    ['isEmpty', rule('', 'isEmpty'), rule('algo', 'isEmpty')],
    ['isNotEmpty', rule([1], 'isNotEmpty'), rule(null, 'isNotEmpty')],
    ['isTrue', rule(true, 'isTrue'), rule('true', 'isTrue')],
    ['isFalse', rule(false, 'isFalse'), rule(true, 'isFalse')],
  ];

  it.each(cases)('%s elige true o false', async (_operator, passing, failing) => {
    expect(await run({ rules: [passing] })).toEqual({
      kind: 'success',
      output: { result: true },
      ports: ['true'],
    });
    expect(await run({ rules: [failing] })).toEqual({
      kind: 'success',
      output: { result: false },
      ports: ['false'],
    });
  });

  it('combina con all y any', async () => {
    const rules = [rule(1, 'equals', 1), rule(1, 'equals', 2)];
    expect(await run({ combine: 'all', rules })).toMatchObject({ ports: ['false'] });
    expect(await run({ combine: 'any', rules })).toMatchObject({ ports: ['true'] });
  });

  it('el operador por defecto es equals y "Comparar con" es obligatorio cuando se muestra', () => {
    expect(condition.parameters.safeParse({ rules: [{ left: 1 }] }).success).toBe(false);
    expect(condition.parameters.safeParse({ rules: [{ left: 1, operator: 'isEmpty' }] }).success).toBe(true);
    expect(condition.parameters.parse({ rules: [{ left: 1, right: 1 }] }).rules[0]?.operator).toBe('equals');
  });
});
