import { describe, expect, it } from 'vitest';

import type { JsonValue } from '@nodeinfinite/contracts';
import { createTestContext, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import { wait } from './wait';

const now = new Date('2026-03-10T12:00:00.000Z');

async function run(parameters: { [key: string]: JsonValue }) {
  const ctx = createTestContext({ parameters: wait.parameters.parse(parameters), now });
  const result = await wait.execute(ctx);
  expect(undeclaredPorts(wait, parameters, result)).toEqual([]);
  return result;
}

describe('core.wait', () => {
  it('espera la duración calculada con el reloj del contexto', async () => {
    expect(await run({})).toEqual({ kind: 'wait', condition: { until: '2026-03-10T13:00:00.000Z' } });
    expect(await run({ amount: 30, unit: 'minutes' })).toEqual({
      kind: 'wait',
      condition: { until: '2026-03-10T12:30:00.000Z' },
    });
    expect(await run({ amount: 2, unit: 'days' })).toEqual({
      kind: 'wait',
      condition: { until: '2026-03-12T12:00:00.000Z' },
    });
  });

  it('espera hasta una fecha futura', async () => {
    expect(await run({ mode: 'until', until: '2026-04-01T09:00:00Z' })).toEqual({
      kind: 'wait',
      condition: { until: '2026-04-01T09:00:00.000Z' },
    });
  });

  it('acepta una fecha con zona horaria y la pasa a UTC', async () => {
    expect(await run({ mode: 'until', until: '2026-04-01T09:00:00-03:00' })).toEqual({
      kind: 'wait',
      condition: { until: '2026-04-01T12:00:00.000Z' },
    });
  });

  it('si la fecha ya pasó, sigue enseguida', async () => {
    expect(await run({ mode: 'until', until: '2026-01-01T00:00:00Z' })).toEqual({
      kind: 'success',
      output: { resumedAt: now.toISOString() },
    });
  });

  it('la fecha es obligatoria con mode until', () => {
    expect(wait.parameters.safeParse({ mode: 'until' }).success).toBe(false);
  });

  it('resume sigue por main con la hora en que se cumplió', async () => {
    const ctx = createTestContext({ parameters: wait.parameters.parse({}), now });
    const result = await wait.resume?.(ctx, { kind: 'timeReached', at: '2026-03-10T13:00:00.000Z' });
    expect(result).toEqual({ kind: 'success', output: { resumedAt: '2026-03-10T13:00:00.000Z' } });
    expect(result && undeclaredPorts(wait, {}, result)).toEqual([]);
  });
});
