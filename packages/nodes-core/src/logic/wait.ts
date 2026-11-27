import { defineNode, expr, field, z } from '@nodeinfinite/node-sdk';

export const WAIT_MODES = ['duration', 'until'] as const;
export const WAIT_UNITS = ['minutes', 'hours', 'days'] as const;

const UNIT_MS: Readonly<Record<(typeof WAIT_UNITS)[number], number>> = {
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
};

export const wait = defineNode({
  type: 'core.wait',
  version: 1,
  category: 'logic',
  display: {
    name: 'Esperar',
    description: 'Hace una pausa: un tiempo, o hasta una fecha, y después sigue.',
    icon: 'hourglass',
    keywords: [
      'esperar',
      'espera',
      'después',
      'más tarde',
      'al otro día',
      'antes',
      'pausa',
      'demora',
      'día anterior',
    ],
    businessSummary: 'Espera antes de seguir',
  },
  parameters: z.object({
    mode: field(z.enum(WAIT_MODES), {
      title: 'Cuánto espera',
      enumLabels: { duration: 'Un tiempo', until: 'Hasta una fecha' },
    }).default('duration'),
    amount: field(expr(z.int().min(1)), {
      title: 'Cantidad',
      showWhen: { field: 'mode', in: ['duration'] },
      requiredWhenShown: true,
    }).default(1),
    unit: field(z.enum(WAIT_UNITS), {
      title: 'Unidad',
      enumLabels: { minutes: 'Minutos', hours: 'Horas', days: 'Días' },
      showWhen: { field: 'mode', in: ['duration'] },
    }).default('hours'),
    // Acepta fechas con zona horaria (-03:00): es lo natural para la hora local de un negocio.
    until: field(expr(z.iso.datetime({ offset: true })), {
      title: 'Hasta',
      description: 'Fecha y hora en formato ISO, en UTC o con zona horaria (por ejemplo -03:00).',
      showWhen: { field: 'mode', in: ['until'] },
      requiredWhenShown: true,
    }).optional(),
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [{ name: 'main' }],
  output: z.object({ resumedAt: field(z.iso.datetime(), { title: 'Siguió el' }) }),
  sideEffects: 'none',
  async execute(ctx) {
    const now = ctx.clock.now();
    const { mode, amount, unit, until } = ctx.parameters;
    const target =
      mode === 'duration' ? new Date(now.getTime() + amount * UNIT_MS[unit]) : new Date(until ?? '');
    if (Number.isNaN(target.getTime())) {
      return ctx.fail({
        code: 'WAIT_UNTIL_INVALID',
        message: 'Falta la fecha hasta la que esperar, o no es válida.',
        businessMessage: 'Falta la fecha hasta la que hay que esperar.',
        retryable: false,
      });
    }
    if (target.getTime() <= now.getTime()) return ctx.success({ resumedAt: now.toISOString() });
    return ctx.wait({ until: target.toISOString() });
  },
  async resume(ctx, resolution) {
    const resumedAt = resolution.kind === 'timeReached' ? resolution.at : ctx.clock.now().toISOString();
    return ctx.success({ resumedAt });
  },
});
