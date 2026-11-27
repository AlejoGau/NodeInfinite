import { defineNode, field, z } from '@nodeinfinite/node-sdk';

import { humanTaskFields, requestHumanTask, unexpectedResolution } from './human-task';

/** Lo que devuelve la bandeja al resolver una aprobación: viene de afuera, así que se valida. */
const approvalResultSchema = z.object({ approved: z.boolean(), comment: z.string().optional() });

const { assignee, ...shared } = humanTaskFields({ title: 'Quién aprueba' });

export const approval = defineNode({
  type: 'core.approval',
  version: 1,
  category: 'human',
  display: {
    name: 'Aprobación',
    description: 'Pide que alguien apruebe o rechace algo, y sigue según lo que decida.',
    icon: 'badge-check',
    keywords: ['aprobar', 'aprobación', 'autorizar', 'visto bueno', 'firma', 'jefe'],
    businessSummary: 'Pide la aprobación de {{ parameters.approver }}',
  },
  parameters: z.object({
    title: shared.title,
    description: shared.description,
    approver: assignee,
    dueInHours: shared.dueInHours,
  }),
  inputs: [{ name: 'main', label: 'Entrada' }],
  outputs: [
    { name: 'approved', label: 'Aprobada' },
    { name: 'rejected', label: 'Rechazada' },
    { name: 'expired', label: 'Vencida' },
  ],
  output: z.object({
    approved: field(z.boolean(), { title: 'Aprobada' }),
    comment: field(z.string(), { title: 'Comentario' }),
    decidedBy: field(z.string(), { title: 'Quién decidió' }),
  }),
  sideEffects: 'non-idempotent',
  async execute(ctx) {
    const { title, description, approver, dueInHours } = ctx.parameters;
    return requestHumanTask(ctx, { kind: 'approval', title, description, assignTo: approver, dueInHours });
  },
  async resume(ctx, resolution) {
    switch (resolution.kind) {
      case 'taskCompleted': {
        const decision = approvalResultSchema.safeParse(resolution.result);
        if (!decision.success) {
          return ctx.fail({
            code: 'APPROVAL_INVALID_RESULT',
            message: 'La aprobación se resolvió sin un "approved" de tipo boolean.',
            retryable: false,
          });
        }
        const { approved, comment = '' } = decision.data;
        return ctx.success(
          { approved, comment, decidedBy: resolution.completedBy },
          { ports: [approved ? 'approved' : 'rejected'] },
        );
      }
      case 'taskExpired':
        return ctx.success({ approved: false, comment: '', decidedBy: '' }, { ports: ['expired'] });
      default:
        return unexpectedResolution(ctx, resolution.kind);
    }
  },
});
