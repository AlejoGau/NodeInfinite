import { defineTrigger, field, z } from '@nodeinfinite/node-sdk';

export const manualTrigger = defineTrigger({
  type: 'core.manualTrigger',
  version: 1,
  display: {
    name: 'Disparador manual',
    description: 'Empieza el proceso cuando alguien lo inicia a mano, por ejemplo para probarlo.',
    icon: 'hand',
    keywords: ['manual', 'a mano', 'botón', 'probar', 'iniciar', 'empezar', 'lanzar'],
    businessSummary: 'Empieza cuando alguien lo inicia a mano',
  },
  parameters: z.object({}),
  outputs: [{ name: 'main' }],
  output: field(z.unknown(), { title: 'Datos de inicio', description: 'Lo que se mandó al iniciarlo.' }),
  sideEffects: 'none',
  async receive(ctx, event) {
    if (event.kind !== 'manual') {
      return ctx.fail({
        code: 'TRIGGER_EVENT_UNSUPPORTED',
        message: `El disparador manual no recibe eventos "${event.kind}".`,
        retryable: false,
      });
    }
    return ctx.success(event.payload);
  },
});
