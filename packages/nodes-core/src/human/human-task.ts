import {
  defineNode,
  expr,
  field,
  z,
  type NodeExecutionContext,
  type NodeResult,
} from '@nodeinfinite/node-sdk';

const HOUR_MS = 3_600_000;

/** Campos que comparten Tarea humana y Aprobación. Cada llamada crea schemas nuevos (los metadatos van por instancia). */
export function humanTaskFields(assignee: { readonly title: string }) {
  return {
    title: field(expr(z.string().min(1).max(200)), { title: 'Qué hay que hacer' }),
    description: field(expr(z.string().max(2000)), { title: 'Descripción', widget: 'textarea' }).optional(),
    assignee: field(expr(z.string().min(1).max(120)), {
      title: assignee.title,
      description: 'Una persona o un rol del equipo',
    }),
    dueInHours: field(z.int().min(1).max(720), { title: 'Vence en (horas)' }).optional(),
  };
}

/** Crea la tarea en la bandeja y deja la ejecución esperando que alguien la resuelva. */
export async function requestHumanTask(
  ctx: Pick<NodeExecutionContext<unknown>, 'clock' | 'services' | 'idempotencyKey' | 'wait' | 'fail'>,
  task: {
    readonly kind: 'task' | 'approval';
    readonly title: string;
    readonly description: string | undefined;
    readonly assignTo: string;
    readonly dueInHours: number | undefined;
  },
): Promise<NodeResult> {
  const dueAt =
    task.dueInHours === undefined
      ? undefined
      : new Date(ctx.clock.now().getTime() + task.dueInHours * HOUR_MS).toISOString();
  const created = await ctx.services.tasks.create(
    {
      kind: task.kind,
      title: task.title,
      assignTo: task.assignTo,
      ...(task.description !== undefined && task.description !== '' ? { description: task.description } : {}),
      ...(dueAt !== undefined ? { dueAt } : {}),
    },
    { idempotencyKey: ctx.idempotencyKey },
  );
  if (!created.ok) return ctx.fail(created.error);
  return ctx.wait({ task: { taskId: created.value.taskId, ...(dueAt !== undefined ? { dueAt } : {}) } });
}

export function unexpectedResolution(
  ctx: Pick<NodeExecutionContext<unknown>, 'fail'>,
  kind: string,
): NodeResult {
  return ctx.fail({
    code: 'HUMAN_TASK_UNEXPECTED_RESOLUTION',
    message: `Una tarea no se resuelve con "${kind}".`,
    retryable: false,
  });
}

const { assignee, ...shared } = humanTaskFields({ title: 'Quién lo hace' });

export const humanTask = defineNode({
  type: 'core.humanTask',
  version: 1,
  category: 'human',
  display: {
    name: 'Tarea humana',
    description: 'Le pide a una persona del equipo que haga algo, y espera a que lo complete.',
    icon: 'user-check',
    keywords: [
      'tarea',
      'persona',
      'alguien',
      'hacer',
      'completar',
      'encargado',
      'empleado',
      'reviso',
      'preparo',
      'armo',
      'llamo',
    ],
    businessSummary: 'Le pide a {{ parameters.assignTo }}: {{ parameters.title }}',
  },
  parameters: z.object({
    title: shared.title,
    description: shared.description,
    assignTo: assignee,
    dueInHours: shared.dueInHours,
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [
    { name: 'completed', label: 'Completada' },
    { name: 'expired', label: 'Vencida' },
  ],
  output: z.object({
    result: field(z.unknown(), { title: 'Resultado' }),
    completedBy: field(z.string(), { title: 'Quién la completó' }),
  }),
  sideEffects: 'non-idempotent',
  async execute(ctx) {
    const { title, description, assignTo, dueInHours } = ctx.parameters;
    return requestHumanTask(ctx, { kind: 'task', title, description, assignTo, dueInHours });
  },
  async resume(ctx, resolution) {
    switch (resolution.kind) {
      case 'taskCompleted':
        return ctx.success(
          { result: resolution.result, completedBy: resolution.completedBy },
          { ports: ['completed'] },
        );
      case 'taskExpired':
        return ctx.success({ result: null, completedBy: '' }, { ports: ['expired'] });
      default:
        return unexpectedResolution(ctx, resolution.kind);
    }
  },
});
