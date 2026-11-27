import type { NodePolicy } from '@nodeinfinite/contracts';
import { defineNode, expr, field, z } from '@nodeinfinite/node-sdk';

export const SMTP_CREDENTIAL = 'smtp';

export const EMAIL_DEFAULT_POLICY: NodePolicy = {
  retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 },
  timeoutMs: 30000,
  onError: 'fail',
};

export const sendEmail = defineNode({
  type: 'core.sendEmail',
  version: 1,
  category: 'action',
  display: {
    name: 'Enviar email',
    description: 'Manda un email: un aviso, una confirmación o un recordatorio.',
    icon: 'mail',
    keywords: [
      'email',
      'mail',
      'correo',
      'mandar',
      'enviar',
      'avisar',
      'notificar',
      'mensaje',
      'confirmar',
      'recordatorio',
    ],
    businessSummary: 'Envía un email a {{ parameters.to }}',
  },
  credentials: [{ name: SMTP_CREDENTIAL, type: 'smtp', required: true }],
  parameters: z.object({
    to: field(expr(z.email()), { title: 'Para', placeholder: 'nombre@empresa.com' }),
    subject: field(expr(z.string().min(1).max(300)), { title: 'Asunto' }),
    body: field(expr(z.string().min(1).max(50_000)), { title: 'Mensaje', widget: 'textarea' }),
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [{ name: 'main' }],
  output: z.object({ messageId: field(z.string(), { title: 'Identificador del mensaje' }) }),
  sideEffects: 'non-idempotent',
  defaultPolicy: EMAIL_DEFAULT_POLICY,
  async execute(ctx) {
    const credential = await ctx.credentials.get(SMTP_CREDENTIAL);
    if (!credential.ok) return ctx.fail(credential.error);

    const { to, subject, body } = ctx.parameters;
    const sent = await ctx.services.email.send(
      credential.value,
      { to, subject, body },
      { idempotencyKey: ctx.idempotencyKey, signal: ctx.signal },
    );
    if (!sent.ok) {
      return ctx.fail({
        code: 'EMAIL_REJECTED',
        message: `El servidor de email rechazó el envío: ${sent.error.detail}`,
        businessMessage: `No se pudo enviar el email a ${to}.`,
        retryable: sent.error.temporary,
      });
    }
    return ctx.success({ messageId: sent.value.messageId });
  },
});
