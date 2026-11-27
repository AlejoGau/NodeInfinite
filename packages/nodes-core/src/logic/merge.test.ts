import { describe, expect, it } from 'vitest';

import { createTestContext, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import { merge } from './merge';

describe('core.merge', () => {
  it('junta la salida de cada rama por la clave del nodo de origen', async () => {
    const ctx = createTestContext({
      parameters: merge.parameters.parse({}),
      inputs: [
        { fromNodeKey: 'avisar_cliente', port: 'main', output: { messageId: 'm1' } },
        { fromNodeKey: 'registrar_turno', port: 'main', output: { status: 200 } },
      ],
    });
    const result = await merge.execute(ctx);
    expect(result).toEqual({
      kind: 'success',
      output: { branches: { avisar_cliente: { messageId: 'm1' }, registrar_turno: { status: 200 } } },
    });
    expect(undeclaredPorts(merge, {}, result)).toEqual([]);
  });

  it('una clave "__proto__" queda como dato, sin tocar el prototipo', async () => {
    const ctx = createTestContext({
      parameters: merge.parameters.parse({}),
      inputs: [{ fromNodeKey: '__proto__', port: 'main', output: { polluted: true } }],
    });
    const result = await merge.execute(ctx);
    if (result.kind !== 'success') throw new Error('esperaba success');
    expect(Object.keys(result.output ?? {})).toEqual(['branches']);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('readiness según el modo', () => {
    expect(merge.readiness?.(merge.parameters.parse({}))).toBe('allSettled');
    expect(merge.readiness?.(merge.parameters.parse({ mode: 'first' }))).toBe('firstDelivered');
  });
});
