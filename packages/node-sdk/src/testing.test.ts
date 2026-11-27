import { describe, expect, it } from 'vitest';

import { defineNode, defineTrigger } from './define-node';
import { field, z } from './parameters';
import {
  TEST_NOW,
  createTestContext,
  createTestTriggerContext,
  fakeEmailSender,
  fakeHttpClient,
  fakeTaskService,
  undeclaredPorts,
} from './testing';

const display = {
  name: 'Prueba',
  description: 'Prueba.',
  icon: 'braces',
  keywords: ['a', 'b', 'c'],
  businessSummary: 'x',
};

describe('createTestContext', () => {
  it('arma el contexto con reloj fijo, entradas y registro de logs', () => {
    const ctx = createTestContext({
      parameters: { a: 1 },
      inputs: [{ fromNodeKey: 'previo', port: 'main', output: { x: 1 } }],
    });
    expect(ctx.parameters).toEqual({ a: 1 });
    expect(ctx.input).toEqual({ x: 1 });
    expect(ctx.clock.now()).toEqual(TEST_NOW);
    expect(ctx.execution).toEqual({ id: 'test-execution', test: true, timezone: 'UTC' });
    ctx.logger.warn('cuidado');
    expect(ctx.logs).toEqual([{ level: 'warn', message: 'cuidado' }]);
  });

  it('input explícito gana, aun si es null', () => {
    const ctx = createTestContext({
      parameters: {},
      input: null,
      inputs: [{ fromNodeKey: 'previo', port: 'main', output: 1 }],
    });
    expect(ctx.input).toBeNull();
  });

  it('arma los resultados', () => {
    const ctx = createTestContext({ parameters: {} });
    expect(ctx.success(1)).toEqual({ kind: 'success', output: 1 });
    expect(ctx.success(1, { ports: ['true'] })).toEqual({ kind: 'success', output: 1, ports: ['true'] });
    expect(ctx.wait({ until: '2026-01-01T00:00:00.000Z' })).toEqual({
      kind: 'wait',
      condition: { until: '2026-01-01T00:00:00.000Z' },
    });
    const failure = { code: 'X', message: 'x', retryable: false };
    expect(ctx.fail(failure)).toEqual({ kind: 'failure', failure });
  });

  it('devuelve las credenciales configuradas y falla con las que no', async () => {
    const smtp = { type: 'smtp', data: { host: 'smtp.test' } };
    const ctx = createTestContext({ parameters: {}, credentials: { smtp } });
    expect(await ctx.credentials.get('smtp')).toEqual({ ok: true, value: smtp });
    expect(await ctx.credentials.get('otra')).toMatchObject({
      ok: false,
      error: { code: 'CREDENTIAL_MISSING' },
    });
  });

  it('un servicio que el test no configuró lanza un error claro', async () => {
    const ctx = createTestContext({ parameters: {} });
    const signal = new AbortController().signal;
    await expect(
      ctx.services.email.send(
        { type: 'smtp', data: {} },
        { to: 'a@b.com', subject: 's', body: 'b' },
        { idempotencyKey: 'k', signal },
      ),
    ).rejects.toThrow('El test no configuró services.email');
    await expect(
      ctx.services.http.request({ method: 'GET', url: 'https://x.test', headers: {} }, signal),
    ).rejects.toThrow('El test no configuró services.http');
    await expect(
      ctx.services.tasks.create({ kind: 'task', title: 't', assignTo: 'a' }, { idempotencyKey: 'k' }),
    ).rejects.toThrow('El test no configuró services.tasks');
  });
});

describe('createTestTriggerContext', () => {
  it('registra las altas y bajas de webhooks y horarios', async () => {
    const ctx = createTestTriggerContext({ parameters: {}, timezone: 'America/Argentina/Buenos_Aires' });
    const endpoint = await ctx.webhooks.allocate({ method: 'POST' });
    await ctx.webhooks.release(endpoint.endpointId);
    const { scheduleId } = await ctx.schedules.register({
      cron: '0 9 * * *',
      timezone: ctx.process.timezone,
    });
    await ctx.schedules.unregister(scheduleId);
    expect(endpoint.url).toContain(endpoint.endpointId);
    expect(ctx.calls).toEqual([
      { kind: 'allocate', method: 'POST' },
      { kind: 'release', endpointId: endpoint.endpointId },
      { kind: 'register', cron: '0 9 * * *', timezone: 'America/Argentina/Buenos_Aires' },
      { kind: 'unregister', scheduleId },
    ]);
    expect(ctx.success(1)).toEqual({ kind: 'success', output: 1 });
  });
});

describe('dobles de servicios', () => {
  const signal = new AbortController().signal;

  it('fakeHttpClient responde en orden, registra los pedidos y lanza sin más respuestas', async () => {
    const http = fakeHttpClient([
      { status: 200, bodyText: '{}' },
      { failure: 'network', detail: 'caído' },
    ]);
    const request = { method: 'GET' as const, url: 'https://x.test', headers: { a: '1' } };
    expect(await http.request(request, signal)).toEqual({
      ok: true,
      value: { status: 200, headers: {}, bodyText: '{}' },
    });
    expect(await http.request(request, signal)).toEqual({
      ok: false,
      error: { kind: 'network', detail: 'caído' },
    });
    await expect(http.request(request, signal)).rejects.toThrow('no tiene respuesta');
    expect(http.requests).toHaveLength(3);
  });

  it('fakeEmailSender registra los envíos sin los datos de la credencial y puede rechazar', async () => {
    const message = { to: 'a@b.com', subject: 'Hola', body: 'Texto' };
    const ok = fakeEmailSender();
    expect(
      await ok.send({ type: 'smtp', data: { password: 'secreto' } }, message, {
        idempotencyKey: 'k',
        signal,
      }),
    ).toEqual({
      ok: true,
      value: { messageId: 'message-1' },
    });
    expect(ok.sent).toEqual([{ credentialType: 'smtp', message, idempotencyKey: 'k' }]);
    expect(JSON.stringify(ok.sent)).not.toContain('secreto');

    const failing = fakeEmailSender({ fail: { temporary: true } });
    expect(
      await failing.send({ type: 'smtp', data: {} }, message, { idempotencyKey: 'k', signal }),
    ).toMatchObject({
      ok: false,
      error: { temporary: true },
    });
  });

  it('fakeTaskService crea tareas con ids correlativos', async () => {
    const tasks = fakeTaskService();
    expect(
      await tasks.create({ kind: 'task', title: 't', assignTo: 'Ana' }, { idempotencyKey: 'k' }),
    ).toEqual({
      ok: true,
      value: { taskId: 'task-1' },
    });
    expect(tasks.created).toEqual([{ kind: 'task', title: 't', assignTo: 'Ana', idempotencyKey: 'k' }]);
  });
});

describe('undeclaredPorts', () => {
  const node = defineNode({
    type: 'test.node',
    version: 1,
    category: 'logic',
    display,
    parameters: z.object({}),
    inputs: [{ name: 'main' }],
    outputs: [{ name: 'true' }, { name: 'false' }],
    sideEffects: 'none',
    async execute(ctx) {
      return ctx.success(null);
    },
  });
  const dynamic = defineNode({
    type: 'test.switch',
    version: 1,
    category: 'logic',
    display,
    parameters: z.object({
      cases: field(z.array(z.object({ id: field(z.string(), { title: 'Id', autoId: true }) })), {
        title: 'Casos',
      }),
    }),
    inputs: [{ name: 'main' }],
    outputs: {
      fromParameter: 'cases',
      nameField: 'id',
      labelField: 'id',
      fallbackLabel: 'Caso',
      prefix: 'case:',
      after: [{ name: 'fallback' }],
      maxPorts: 2,
    },
    sideEffects: 'none',
    async execute(ctx) {
      return ctx.success(null);
    },
  });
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

  it('devuelve los puertos activados que no están declarados', () => {
    expect(undeclaredPorts(node, {}, { kind: 'success', output: null, ports: ['true'] })).toEqual([]);
    expect(undeclaredPorts(node, {}, { kind: 'success', output: null, ports: ['maybe'] })).toEqual(['maybe']);
  });

  it('sin puertos, el resultado sigue por main', () => {
    expect(undeclaredPorts(trigger, {}, { kind: 'success', output: null })).toEqual([]);
    expect(undeclaredPorts(node, {}, { kind: 'success', output: null })).toEqual(['main']);
  });

  it('resuelve los puertos dinámicos con los parámetros, con su tope', () => {
    const parameters = { cases: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
    const result = {
      kind: 'success',
      output: null,
      ports: ['case:a', 'case:b', 'case:c', 'fallback'],
    } as const;
    expect(undeclaredPorts(dynamic, parameters, result)).toEqual(['case:c']);
  });

  it('las esperas y las fallas no activan puertos', () => {
    expect(undeclaredPorts(node, {}, { kind: 'wait', condition: { until: 'x' } })).toEqual([]);
  });
});
