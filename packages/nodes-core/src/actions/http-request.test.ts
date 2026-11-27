import { describe, expect, it } from 'vitest';

import type { JsonValue } from '@nodeinfinite/contracts';
import {
  createTestContext,
  fakeHttpClient,
  undeclaredPorts,
  type HttpFakeResponse,
} from '@nodeinfinite/node-sdk/testing';

import { httpRequest } from './http-request';

async function run(parameters: { [key: string]: JsonValue }, responses: readonly HttpFakeResponse[]) {
  const http = fakeHttpClient(responses);
  const ctx = createTestContext({ parameters: httpRequest.parameters.parse(parameters), services: { http } });
  const result = await httpRequest.execute(ctx);
  expect(undeclaredPorts(httpRequest, parameters, result)).toEqual([]);
  return { result, requests: http.requests };
}

describe('core.httpRequest', () => {
  it('manda el pedido con encabezados y parámetros, y lee la respuesta JSON', async () => {
    const { result, requests } = await run(
      {
        method: 'POST',
        url: 'https://api.test/turnos?origen=web',
        headers: [{ name: 'X-Clave', value: 'abc' }],
        query: [{ name: 'fecha', value: '2026-03-10' }],
        body: '{"paciente":"Ana"}',
      },
      [{ status: 201, headers: { 'content-type': 'application/json' }, bodyText: '{"id":7}' }],
    );
    expect(requests).toEqual([
      {
        method: 'POST',
        url: 'https://api.test/turnos?origen=web&fecha=2026-03-10',
        headers: { 'X-Clave': 'abc' },
        body: '{"paciente":"Ana"}',
      },
    ]);
    expect(result).toEqual({
      kind: 'success',
      output: { status: 201, headers: { 'content-type': 'application/json' }, body: { id: 7 } },
    });
  });

  it('GET no manda cuerpo y el formato text devuelve el texto', async () => {
    const { result, requests } = await run(
      { url: 'https://api.test/estado', body: 'ignorado', responseFormat: 'text' },
      [{ status: 200, bodyText: 'ok' }],
    );
    expect(requests[0]).not.toHaveProperty('body');
    expect(result).toMatchObject({ kind: 'success', output: { body: 'ok' } });
  });

  it('503 da una falla reintentable con mensaje para el negocio', async () => {
    const { result } = await run({ url: 'https://api.test' }, [{ status: 503 }]);
    expect(result).toEqual({
      kind: 'failure',
      failure: {
        code: 'HTTP_ERROR_STATUS',
        message: 'El otro sistema respondió 503.',
        businessMessage: 'El otro sistema respondió con un error (503).',
        retryable: true,
      },
    });
  });

  it('429 es reintentable y 404 no', async () => {
    expect((await run({ url: 'https://api.test' }, [{ status: 429 }])).result).toMatchObject({
      failure: { retryable: true },
    });
    expect((await run({ url: 'https://api.test' }, [{ status: 404 }])).result).toMatchObject({
      kind: 'failure',
      failure: { code: 'HTTP_ERROR_STATUS', retryable: false },
    });
  });

  it('la red caída da HTTP_NETWORK reintentable', async () => {
    const { result } = await run({ url: 'https://api.test' }, [
      { failure: 'network', detail: 'ECONNREFUSED' },
    ]);
    expect(result).toMatchObject({ kind: 'failure', failure: { code: 'HTTP_NETWORK', retryable: true } });
    const timeout = await run({ url: 'https://api.test' }, [{ failure: 'timeout' }]);
    expect(timeout.result).toMatchObject({ failure: { code: 'HTTP_NETWORK', retryable: true } });
  });

  it('una dirección bloqueada no se reintenta', async () => {
    const { result } = await run({ url: 'https://10.0.0.1' }, [{ failure: 'blocked', detail: 'privada' }]);
    expect(result).toMatchObject({ kind: 'failure', failure: { code: 'HTTP_BLOCKED', retryable: false } });
  });

  it('una respuesta que no es JSON falla sin reintentar; vacía es null', async () => {
    expect(
      (await run({ url: 'https://api.test' }, [{ status: 200, bodyText: '<html>' }])).result,
    ).toMatchObject({
      failure: { code: 'HTTP_RESPONSE_NOT_JSON', retryable: false },
    });
    expect((await run({ url: 'https://api.test' }, [{ status: 204 }])).result).toMatchObject({
      kind: 'success',
      output: { body: null },
    });
  });

  it('declara la política por defecto de §8.1', () => {
    expect(httpRequest.defaultPolicy).toEqual({
      retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 },
      timeoutMs: 30000,
      onError: 'fail',
    });
  });
});
