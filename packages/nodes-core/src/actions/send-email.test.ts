import { describe, expect, it } from 'vitest';

import type { JsonValue } from '@nodeinfinite/contracts';
import { createTestContext, fakeEmailSender, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import { sendEmail } from './send-email';

const parameters: { [key: string]: JsonValue } = {
  to: 'ana@clinica.test',
  subject: 'Tu turno',
  body: 'Te esperamos el martes.',
};
const smtp = { type: 'smtp', data: { host: 'smtp.test', password: 'secreto' } };

function context(email: ReturnType<typeof fakeEmailSender>, withCredential = true) {
  return createTestContext({
    parameters: sendEmail.parameters.parse(parameters),
    services: { email },
    ...(withCredential ? { credentials: { smtp } } : {}),
  });
}

describe('core.sendEmail', () => {
  it('envía con la credencial smtp y la clave de idempotencia', async () => {
    const email = fakeEmailSender();
    const result = await sendEmail.execute(context(email));
    expect(result).toEqual({ kind: 'success', output: { messageId: 'message-1' } });
    expect(email.sent).toEqual([
      {
        credentialType: 'smtp',
        message: { to: 'ana@clinica.test', subject: 'Tu turno', body: 'Te esperamos el martes.' },
        idempotencyKey: 'test-idempotency-key',
      },
    ]);
    expect(undeclaredPorts(sendEmail, parameters, result)).toEqual([]);
  });

  it('un rechazo da EMAIL_REJECTED con businessMessage y retryable según temporary', async () => {
    const temporary = await sendEmail.execute(context(fakeEmailSender({ fail: { temporary: true } })));
    expect(temporary).toMatchObject({
      kind: 'failure',
      failure: {
        code: 'EMAIL_REJECTED',
        businessMessage: 'No se pudo enviar el email a ana@clinica.test.',
        retryable: true,
      },
    });
    const permanent = await sendEmail.execute(context(fakeEmailSender({ fail: { temporary: false } })));
    expect(permanent).toMatchObject({
      kind: 'failure',
      failure: { code: 'EMAIL_REJECTED', retryable: false },
    });
    expect(JSON.stringify(permanent)).not.toContain('secreto');
  });

  it('sin credencial falla sin intentar el envío', async () => {
    const email = fakeEmailSender();
    expect(await sendEmail.execute(context(email, false))).toMatchObject({
      kind: 'failure',
      failure: { code: 'CREDENTIAL_MISSING' },
    });
    expect(email.sent).toEqual([]);
  });

  it('declara la credencial y la política por defecto', () => {
    expect(sendEmail.credentials).toEqual([{ name: 'smtp', type: 'smtp', required: true }]);
    expect(sendEmail.defaultPolicy).toEqual({
      retry: { maxAttempts: 3, backoff: 'exponential', initialDelayMs: 2000 },
      timeoutMs: 30000,
      onError: 'fail',
    });
  });
});
