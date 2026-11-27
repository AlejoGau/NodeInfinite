import { describe, expect, it } from 'vitest';

import type { JsonValue } from '@nodeinfinite/contracts';
import { createTestContext, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import { switchNode } from './switch';

async function run(parameters: { [key: string]: JsonValue }) {
  const ctx = createTestContext({ parameters: switchNode.parameters.parse(parameters) });
  const result = await switchNode.execute(ctx);
  expect(undeclaredPorts(switchNode, parameters, result)).toEqual([]);
  return result;
}

const cases = [
  { id: 'c1', label: 'Consulta', equals: 'consulta' },
  { id: 'c2', label: '', equals: { tipo: 'control' } },
];

describe('core.switch', () => {
  it('sigue por el caso que coincide', async () => {
    expect(await run({ value: 'consulta', cases })).toEqual({
      kind: 'success',
      output: { value: 'consulta', matchedCase: 'c1' },
      ports: ['case:c1'],
    });
    expect(await run({ value: { tipo: 'control' }, cases })).toMatchObject({ ports: ['case:c2'] });
  });

  it('si ninguno coincide, sigue por fallback con matchedCase null', async () => {
    expect(await run({ value: 'otra cosa', cases })).toEqual({
      kind: 'success',
      output: { value: 'otra cosa', matchedCase: null },
      ports: ['fallback'],
    });
  });

  it('gana el primer caso que coincide', async () => {
    const repeated = [...cases, { id: 'c3', equals: 'consulta' }];
    expect(await run({ value: 'consulta', cases: repeated })).toMatchObject({ ports: ['case:c1'] });
  });
});
