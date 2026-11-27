import { err, ok } from '@nodeinfinite/contracts';
import { defineTrigger, field, z } from '@nodeinfinite/node-sdk';

export const SCHEDULE_FREQUENCIES = ['daily', 'weekdays', 'weekly', 'monthly'] as const;
/** En el orden de cron: domingo es 0. */
export const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

type ScheduleParameters = {
  readonly frequency: (typeof SCHEDULE_FREQUENCIES)[number];
  readonly time: string;
  readonly weekday?: (typeof WEEKDAYS)[number] | undefined;
  readonly dayOfMonth?: number | undefined;
};

/** Expresión cron de cinco campos (minuto hora día mes día-de-semana); null si falta el dato de la frecuencia. */
export function scheduleCron(parameters: ScheduleParameters): string | null {
  const [hours = '0', minutes = '0'] = parameters.time.split(':');
  const at = `${Number(minutes)} ${Number(hours)}`;
  switch (parameters.frequency) {
    case 'daily':
      return `${at} * * *`;
    case 'weekdays':
      return `${at} * * 1-5`;
    case 'weekly':
      return parameters.weekday === undefined ? null : `${at} * * ${WEEKDAYS.indexOf(parameters.weekday)}`;
    case 'monthly':
      return parameters.dayOfMonth === undefined ? null : `${at} ${parameters.dayOfMonth} * *`;
  }
}

const scheduleRegistrationSchema = z.object({ scheduleId: z.string().min(1), cron: z.string() });

export const schedule = defineTrigger({
  type: 'core.schedule',
  version: 1,
  display: {
    name: 'Horario',
    description:
      'Empieza el proceso solo: todos los días, de lunes a viernes, una vez por semana o una vez por mes.',
    icon: 'calendar-clock',
    keywords: ['horario', 'todos los días', 'cada', 'semana', 'mes', 'hora', 'programar', 'diario', 'mañana'],
    businessSummary: 'Empieza solo, a las {{ parameters.time }}',
  },
  parameters: z.object({
    frequency: field(z.enum(SCHEDULE_FREQUENCIES), {
      title: 'Frecuencia',
      enumLabels: {
        daily: 'Todos los días',
        weekdays: 'De lunes a viernes',
        weekly: 'Una vez por semana',
        monthly: 'Una vez por mes',
      },
    }).default('daily'),
    time: field(z.string().regex(TIME_PATTERN), { title: 'Hora', placeholder: '09:00' }).default('09:00'),
    weekday: field(z.enum(WEEKDAYS), {
      title: 'Día de la semana',
      enumLabels: {
        sunday: 'Domingo',
        monday: 'Lunes',
        tuesday: 'Martes',
        wednesday: 'Miércoles',
        thursday: 'Jueves',
        friday: 'Viernes',
        saturday: 'Sábado',
      },
      showWhen: { field: 'frequency', in: ['weekly'] },
      requiredWhenShown: true,
    }).optional(),
    dayOfMonth: field(z.int().min(1).max(28), {
      title: 'Día del mes',
      description: 'Del 1 al 28, para que exista en todos los meses.',
      showWhen: { field: 'frequency', in: ['monthly'] },
      requiredWhenShown: true,
    }).optional(),
  }),
  outputs: [{ name: 'main' }],
  output: z.object({ scheduledAt: field(z.iso.datetime(), { title: 'Fecha programada' }) }),
  sideEffects: 'none',
  async activate(ctx) {
    const cron = scheduleCron(ctx.parameters);
    if (cron === null) {
      return err({
        code: 'SCHEDULE_INCOMPLETE',
        message: `Falta el día para la frecuencia "${ctx.parameters.frequency}".`,
        businessMessage: 'Falta elegir el día en que se repite.',
        retryable: false,
      });
    }
    const { scheduleId } = await ctx.schedules.register({ cron, timezone: ctx.process.timezone });
    return ok({ kind: 'schedule', data: { scheduleId, cron } });
  },
  async deactivate(ctx, registration) {
    const data = scheduleRegistrationSchema.safeParse(registration.data);
    if (!data.success) {
      ctx.logger.warn(
        'La activación del horario no tiene un scheduleId válido; no hay nada que dar de baja.',
      );
      return;
    }
    await ctx.schedules.unregister(data.data.scheduleId);
  },
  async receive(ctx, event) {
    if (event.kind !== 'schedule') {
      return ctx.fail({
        code: 'TRIGGER_EVENT_UNSUPPORTED',
        message: `El horario no recibe eventos "${event.kind}".`,
        retryable: false,
      });
    }
    return ctx.success({ scheduledAt: event.scheduledAt });
  },
});
