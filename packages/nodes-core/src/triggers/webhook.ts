import { ok } from '@nodeinfinite/contracts';
import { defineTrigger, field, z } from '@nodeinfinite/node-sdk';

export const WEBHOOK_METHODS = ['POST', 'GET', 'PUT'] as const;

/** Lo que guarda la activación: se vuelve a leer al desactivar, así que se valida. */
const webhookRegistrationSchema = z.object({ endpointId: z.string().min(1), url: z.string() });

export const webhook = defineTrigger({
  type: 'core.webhook',
  version: 1,
  display: {
    name: 'Webhook',
    description: 'Empieza el proceso cuando otro sistema avisa algo a una dirección propia del proceso.',
    icon: 'webhook',
    keywords: [
      'webhook',
      'recibir',
      'llega',
      'entra',
      'evento',
      'sistema',
      'api',
      'notificación',
      'aviso',
      'pedido',
    ],
    businessSummary: 'Empieza cuando otro sistema avisa algo',
  },
  parameters: z.object({
    method: field(z.enum(WEBHOOK_METHODS), { title: 'Método' }).default('POST'),
  }),
  outputs: [{ name: 'main' }],
  output: z.object({
    body: field(z.unknown(), { title: 'Cuerpo' }),
    query: field(z.record(z.string(), z.string()), { title: 'Parámetros de la dirección' }),
    headers: field(z.record(z.string(), z.string()), { title: 'Encabezados' }),
  }),
  sideEffects: 'none',
  async activate(ctx) {
    const endpoint = await ctx.webhooks.allocate({ method: ctx.parameters.method });
    return ok({ kind: 'webhook', data: { endpointId: endpoint.endpointId, url: endpoint.url } });
  },
  async deactivate(ctx, registration) {
    const data = webhookRegistrationSchema.safeParse(registration.data);
    if (!data.success) {
      ctx.logger.warn('La activación del webhook no tiene un endpointId válido; no hay nada que liberar.');
      return;
    }
    await ctx.webhooks.release(data.data.endpointId);
  },
  async receive(ctx, event) {
    if (event.kind !== 'webhook') {
      return ctx.fail({
        code: 'TRIGGER_EVENT_UNSUPPORTED',
        message: `El webhook no recibe eventos "${event.kind}".`,
        retryable: false,
      });
    }
    return ctx.success({ body: event.body, query: { ...event.query }, headers: { ...event.safeHeaders } });
  },
});
