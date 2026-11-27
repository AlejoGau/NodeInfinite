import { jsonValueSchema, type JsonValue, type NodePolicy } from '@nodeinfinite/contracts';
import { defineNode, expr, field, z, type HttpMethod } from '@nodeinfinite/node-sdk';

export const HTTP_METHODS = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
] as const satisfies readonly HttpMethod[];
export const HTTP_RESPONSE_FORMATS = ['json', 'text'] as const;
const METHODS_WITH_BODY: readonly HttpMethod[] = ['POST', 'PUT', 'PATCH'];

export const HTTP_DEFAULT_POLICY: NodePolicy = {
  retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 },
  timeoutMs: 30000,
  onError: 'fail',
};

/** Encabezados y parámetros de la dirección: la misma lista de nombre y valor. */
function nameValueList(meta: {
  readonly title: string;
  readonly itemTitle: string;
  readonly addLabel: string;
}) {
  const item = z.object({
    name: field(z.string().min(1).max(100), { title: 'Nombre' }),
    value: field(expr(z.string().max(4000)), { title: 'Valor' }),
  });
  return field(z.array(item).max(30), { ...meta, advanced: true }).default([]);
}

/** 429 y 5xx pueden andar si se reintenta; el resto de los errores no. */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

type ParsedBody = { readonly ok: true; readonly body: JsonValue } | { readonly ok: false };

function parseBody(bodyText: string, format: (typeof HTTP_RESPONSE_FORMATS)[number]): ParsedBody {
  if (format === 'text') return { ok: true, body: bodyText };
  if (bodyText.trim() === '') return { ok: true, body: null };
  try {
    const parsed = jsonValueSchema.safeParse(JSON.parse(bodyText) as unknown);
    return parsed.success ? { ok: true, body: parsed.data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export const httpRequest = defineNode({
  type: 'core.httpRequest',
  version: 1,
  category: 'action',
  display: {
    name: 'Pedido HTTP',
    description: 'Consulta o envía datos a otro sistema por su dirección web (API).',
    icon: 'globe',
    keywords: [
      'http',
      'api',
      'sistema',
      'consultar',
      'llamar',
      'integrar',
      'servicio',
      'web',
      'registrar',
      'planilla',
    ],
    businessSummary: 'Se comunica con otro sistema',
  },
  parameters: z.object({
    method: field(z.enum(HTTP_METHODS), { title: 'Método' }).default('GET'),
    url: field(expr(z.url()), { title: 'Dirección (URL)', placeholder: 'https://' }),
    headers: nameValueList({ title: 'Encabezados', itemTitle: 'Encabezado', addLabel: 'Agregar encabezado' }),
    query: nameValueList({
      title: 'Parámetros de la dirección',
      itemTitle: 'Parámetro',
      addLabel: 'Agregar parámetro',
    }),
    body: field(expr(z.string().max(50_000)), {
      title: 'Cuerpo',
      widget: 'code',
      showWhen: { field: 'method', in: [...METHODS_WITH_BODY] },
    }).optional(),
    responseFormat: field(z.enum(HTTP_RESPONSE_FORMATS), {
      title: 'Formato de la respuesta',
      enumLabels: { json: 'JSON', text: 'Texto' },
      advanced: true,
    }).default('json'),
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [{ name: 'main' }],
  output: z.object({
    status: field(z.int(), { title: 'Estado' }),
    headers: field(z.record(z.string(), z.string()), { title: 'Encabezados' }),
    body: field(z.unknown(), { title: 'Cuerpo' }),
  }),
  sideEffects: 'non-idempotent',
  defaultPolicy: HTTP_DEFAULT_POLICY,
  async execute(ctx) {
    const { method, headers, query, body, responseFormat } = ctx.parameters;

    let url: URL;
    try {
      url = new URL(ctx.parameters.url);
    } catch {
      return ctx.fail({
        code: 'HTTP_INVALID_URL',
        message: 'La dirección no es una URL válida.',
        businessMessage: 'La dirección del otro sistema no es válida.',
        retryable: false,
      });
    }
    for (const parameter of query) url.searchParams.append(parameter.name, parameter.value);

    const requestHeaders = new Map<string, string>();
    for (const header of headers) {
      const previous = requestHeaders.get(header.name);
      requestHeaders.set(header.name, previous === undefined ? header.value : `${previous}, ${header.value}`);
    }
    const sendsBody = METHODS_WITH_BODY.includes(method) && body !== undefined;

    const response = await ctx.services.http.request(
      {
        method,
        url: url.toString(),
        headers: Object.fromEntries(requestHeaders),
        ...(sendsBody ? { body } : {}),
      },
      ctx.signal,
    );

    if (!response.ok) {
      if (response.error.kind === 'blocked') {
        return ctx.fail({
          code: 'HTTP_BLOCKED',
          message: `La dirección está bloqueada: ${response.error.detail}`,
          businessMessage: 'No se permite comunicarse con esa dirección.',
          retryable: false,
        });
      }
      return ctx.fail({
        code: 'HTTP_NETWORK',
        message: `No se pudo conectar (${response.error.kind}): ${response.error.detail}`,
        businessMessage: 'No se pudo comunicar con el otro sistema.',
        retryable: true,
      });
    }

    const { status } = response.value;
    if (status >= 400) {
      return ctx.fail({
        code: 'HTTP_ERROR_STATUS',
        message: `El otro sistema respondió ${status}.`,
        businessMessage: `El otro sistema respondió con un error (${status}).`,
        retryable: isRetryableStatus(status),
      });
    }

    const parsed = parseBody(response.value.bodyText, responseFormat);
    if (!parsed.ok) {
      return ctx.fail({
        code: 'HTTP_RESPONSE_NOT_JSON',
        message: 'La respuesta no es JSON válido.',
        businessMessage: 'El otro sistema respondió algo que no se pudo leer.',
        retryable: false,
      });
    }
    return ctx.success({ status, headers: { ...response.value.headers }, body: parsed.body });
  },
});
