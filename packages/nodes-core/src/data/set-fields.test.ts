import { describe, expect, it } from 'vitest';

import type { JsonValue } from '@nodeinfinite/contracts';
import { createTestContext, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import { setFields } from './set-fields';

async function run(parameters: { [key: string]: JsonValue }, input?: JsonValue) {
  const ctx = createTestContext({
    parameters: setFields.parameters.parse(parameters),
    ...(input !== undefined ? { input } : {}),
  });
  const result = await setFields.execute(ctx);
  expect(undeclaredPorts(setFields, parameters, result)).toEqual([]);
  return result;
}

describe('core.setFields', () => {
  it('arma un objeto con un campo por ítem', async () => {
    const result = await run({
      fields: [
        { name: 'paciente', value: 'Ana' },
        { name: 'edad', value: 34 },
        { name: 'datos', value: { obraSocial: 'X' } },
      ],
    });
    expect(result).toEqual({
      kind: 'success',
      output: { paciente: 'Ana', edad: 34, datos: { obraSocial: 'X' } },
    });
  });

  it('con includeInput suma los datos que llegan, y los campos ganan', async () => {
    const result = await run(
      { fields: [{ name: 'estado', value: 'confirmado' }], includeInput: true },
      { estado: 'pendiente', id: 9 },
    );
    expect(result).toEqual({ kind: 'success', output: { estado: 'confirmado', id: 9 } });
  });

  it('sin includeInput ignora la entrada', async () => {
    expect(await run({ fields: [{ name: 'a', value: 1 }] }, { b: 2 })).toEqual({
      kind: 'success',
      output: { a: 1 },
    });
  });

  it('un campo "__proto__" queda como dato', async () => {
    const result = await run({ fields: [{ name: '__proto__', value: { polluted: true } }] });
    if (result.kind !== 'success') throw new Error('esperaba success');
    expect(Object.hasOwn(result.output as object, '__proto__')).toBe(true);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('valida el nombre de los campos', () => {
    expect(setFields.parameters.safeParse({ fields: [{ name: '1malo', value: 1 }] }).success).toBe(false);
  });
});
