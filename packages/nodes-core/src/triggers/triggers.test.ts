import { describe, expect, it } from 'vitest';

import { createTestTriggerContext, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import { manualTrigger } from './manual-trigger';
import { schedule, scheduleCron } from './schedule';
import { webhook } from './webhook';

describe('core.manualTrigger', () => {
  it('receive devuelve lo que se mandó al iniciarlo', async () => {
    const ctx = createTestTriggerContext({ parameters: manualTrigger.parameters.parse({}) });
    const result = await manualTrigger.receive(ctx, { kind: 'manual', payload: { paciente: 'Ana' } });
    expect(result).toEqual({ kind: 'success', output: { paciente: 'Ana' } });
    expect(undeclaredPorts(manualTrigger, {}, result)).toEqual([]);
  });

  it('rechaza otros eventos', async () => {
    const ctx = createTestTriggerContext({ parameters: manualTrigger.parameters.parse({}) });
    expect(await manualTrigger.receive(ctx, { kind: 'schedule', scheduledAt: 'x' })).toMatchObject({
      kind: 'failure',
      failure: { code: 'TRIGGER_EVENT_UNSUPPORTED' },
    });
  });
});

describe('core.webhook', () => {
  it('activate pide una dirección con el método y deactivate la libera', async () => {
    const ctx = createTestTriggerContext({ parameters: webhook.parameters.parse({}) });
    const registration = await webhook.activate?.(ctx);
    expect(registration).toEqual({
      ok: true,
      value: { kind: 'webhook', data: { endpointId: 'endpoint-1', url: 'https://hooks.test/endpoint-1' } },
    });
    if (!registration?.ok) throw new Error('esperaba una activación');
    await webhook.deactivate?.(ctx, registration.value);
    expect(ctx.calls).toEqual([
      { kind: 'allocate', method: 'POST' },
      { kind: 'release', endpointId: 'endpoint-1' },
    ]);
  });

  it('deactivate con datos inválidos no libera nada y lo avisa', async () => {
    const ctx = createTestTriggerContext({ parameters: webhook.parameters.parse({ method: 'PUT' }) });
    await webhook.deactivate?.(ctx, { kind: 'webhook', data: null });
    expect(ctx.calls).toEqual([]);
    expect(ctx.logs).toHaveLength(1);
  });

  it('receive arma body, query y headers', async () => {
    const ctx = createTestTriggerContext({ parameters: webhook.parameters.parse({}) });
    const result = await webhook.receive(ctx, {
      kind: 'webhook',
      method: 'POST',
      body: { turno: 3 },
      query: { origen: 'web' },
      safeHeaders: { 'content-type': 'application/json' },
    });
    expect(result).toEqual({
      kind: 'success',
      output: {
        body: { turno: 3 },
        query: { origen: 'web' },
        headers: { 'content-type': 'application/json' },
      },
    });
    expect(undeclaredPorts(webhook, {}, result)).toEqual([]);
  });
});

describe('core.schedule', () => {
  it('activate registra el cron en la zona horaria del proceso', async () => {
    const ctx = createTestTriggerContext({
      parameters: schedule.parameters.parse({ frequency: 'weekly', weekday: 'monday', time: '08:30' }),
      timezone: 'America/Argentina/Buenos_Aires',
    });
    const registration = await schedule.activate?.(ctx);
    expect(registration).toEqual({
      ok: true,
      value: { kind: 'schedule', data: { scheduleId: 'schedule-1', cron: '30 8 * * 1' } },
    });
    if (!registration?.ok) throw new Error('esperaba una activación');
    await schedule.deactivate?.(ctx, registration.value);
    expect(ctx.calls).toEqual([
      { kind: 'register', cron: '30 8 * * 1', timezone: 'America/Argentina/Buenos_Aires' },
      { kind: 'unregister', scheduleId: 'schedule-1' },
    ]);
  });

  it('arma el cron de cada frecuencia', () => {
    expect(scheduleCron({ frequency: 'daily', time: '09:00' })).toBe('0 9 * * *');
    expect(scheduleCron({ frequency: 'weekdays', time: '18:05' })).toBe('5 18 * * 1-5');
    expect(scheduleCron({ frequency: 'weekly', time: '09:00', weekday: 'sunday' })).toBe('0 9 * * 0');
    expect(scheduleCron({ frequency: 'monthly', time: '00:00', dayOfMonth: 28 })).toBe('0 0 28 * *');
    expect(scheduleCron({ frequency: 'monthly', time: '00:00' })).toBeNull();
  });

  it('el día es obligatorio cuando la frecuencia lo pide', () => {
    expect(schedule.parameters.safeParse({ frequency: 'weekly' }).success).toBe(false);
    expect(schedule.parameters.safeParse({ frequency: 'monthly', dayOfMonth: 5 }).success).toBe(true);
    expect(schedule.parameters.safeParse({ time: '25:00' }).success).toBe(false);
  });

  it('activate sin el día falla sin registrar nada', async () => {
    const ctx = createTestTriggerContext({ parameters: { frequency: 'monthly' as const, time: '09:00' } });
    expect(await schedule.activate?.(ctx)).toMatchObject({
      ok: false,
      error: { code: 'SCHEDULE_INCOMPLETE' },
    });
    expect(ctx.calls).toEqual([]);
  });

  it('receive devuelve la fecha programada', async () => {
    const ctx = createTestTriggerContext({ parameters: schedule.parameters.parse({}) });
    const result = await schedule.receive(ctx, { kind: 'schedule', scheduledAt: '2026-03-10T12:00:00.000Z' });
    expect(result).toEqual({ kind: 'success', output: { scheduledAt: '2026-03-10T12:00:00.000Z' } });
    expect(undeclaredPorts(schedule, {}, result)).toEqual([]);
  });
});
