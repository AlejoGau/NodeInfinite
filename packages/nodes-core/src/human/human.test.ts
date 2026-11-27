import { describe, expect, it } from 'vitest';

import type { JsonValue } from '@nodeinfinite/contracts';
import { createTestContext, fakeTaskService, undeclaredPorts } from '@nodeinfinite/node-sdk/testing';

import { approval } from './approval';
import { humanTask } from './human-task';

const now = new Date('2026-03-10T12:00:00.000Z');

describe('core.humanTask', () => {
  const parameters: { [key: string]: JsonValue } = {
    title: 'Llamar al paciente',
    description: 'Confirmar el turno',
    assignTo: 'Recepción',
    dueInHours: 24,
  };
  const context = (tasks = fakeTaskService()) =>
    createTestContext({ parameters: humanTask.parameters.parse(parameters), services: { tasks }, now });

  it('crea la tarea y espera', async () => {
    const tasks = fakeTaskService();
    const result = await humanTask.execute(context(tasks));
    expect(result).toEqual({
      kind: 'wait',
      condition: { task: { taskId: 'task-1', dueAt: '2026-03-11T12:00:00.000Z' } },
    });
    expect(tasks.created).toEqual([
      {
        kind: 'task',
        title: 'Llamar al paciente',
        description: 'Confirmar el turno',
        assignTo: 'Recepción',
        dueAt: '2026-03-11T12:00:00.000Z',
        idempotencyKey: 'test-idempotency-key',
      },
    ]);
    expect(undeclaredPorts(humanTask, parameters, result)).toEqual([]);
  });

  it('sin vencimiento no manda dueAt', async () => {
    const tasks = fakeTaskService();
    const ctx = createTestContext({
      parameters: humanTask.parameters.parse({ title: 'Armar pedido', assignTo: 'Depósito' }),
      services: { tasks },
    });
    expect(await humanTask.execute(ctx)).toEqual({ kind: 'wait', condition: { task: { taskId: 'task-1' } } });
    expect(tasks.created[0]).not.toHaveProperty('dueAt');
  });

  it('con resume sigue por completed o expired', async () => {
    const completed = await humanTask.resume?.(context(), {
      kind: 'taskCompleted',
      result: { nota: 'listo' },
      completedBy: 'ana',
    });
    expect(completed).toEqual({
      kind: 'success',
      output: { result: { nota: 'listo' }, completedBy: 'ana' },
      ports: ['completed'],
    });
    const expired = await humanTask.resume?.(context(), { kind: 'taskExpired' });
    expect(expired).toMatchObject({ kind: 'success', ports: ['expired'] });
    for (const result of [completed, expired]) {
      expect(result && undeclaredPorts(humanTask, parameters, result)).toEqual([]);
    }
  });

  it('una resolución que no es de tarea falla', async () => {
    expect(await humanTask.resume?.(context(), { kind: 'timeReached', at: 'x' })).toMatchObject({
      kind: 'failure',
      failure: { code: 'HUMAN_TASK_UNEXPECTED_RESOLUTION' },
    });
  });
});

describe('core.approval', () => {
  const parameters: { [key: string]: JsonValue } = { title: 'Aprobar el presupuesto', approver: 'Gerencia' };
  const context = (tasks = fakeTaskService()) =>
    createTestContext({ parameters: approval.parameters.parse(parameters), services: { tasks }, now });

  it('crea una tarea de aprobación y espera', async () => {
    const tasks = fakeTaskService();
    const result = await approval.execute(context(tasks));
    expect(result).toEqual({ kind: 'wait', condition: { task: { taskId: 'task-1' } } });
    expect(tasks.created).toEqual([
      {
        kind: 'approval',
        title: 'Aprobar el presupuesto',
        assignTo: 'Gerencia',
        idempotencyKey: 'test-idempotency-key',
      },
    ]);
    expect(undeclaredPorts(approval, parameters, result)).toEqual([]);
  });

  it('con resume sigue por approved, rejected o expired', async () => {
    const approved = await approval.resume?.(context(), {
      kind: 'taskCompleted',
      result: { approved: true, comment: 'Dale' },
      completedBy: 'jefa',
    });
    expect(approved).toEqual({
      kind: 'success',
      output: { approved: true, comment: 'Dale', decidedBy: 'jefa' },
      ports: ['approved'],
    });
    const rejected = await approval.resume?.(context(), {
      kind: 'taskCompleted',
      result: { approved: false },
      completedBy: 'jefa',
    });
    expect(rejected).toEqual({
      kind: 'success',
      output: { approved: false, comment: '', decidedBy: 'jefa' },
      ports: ['rejected'],
    });
    const expired = await approval.resume?.(context(), { kind: 'taskExpired' });
    expect(expired).toMatchObject({ kind: 'success', ports: ['expired'] });
    for (const result of [approved, rejected, expired]) {
      expect(result && undeclaredPorts(approval, parameters, result)).toEqual([]);
    }
  });

  it('un resultado sin approved falla', async () => {
    const result = await approval.resume?.(context(), {
      kind: 'taskCompleted',
      result: 'sí',
      completedBy: 'jefa',
    });
    expect(result).toMatchObject({
      kind: 'failure',
      failure: { code: 'APPROVAL_INVALID_RESULT', retryable: false },
    });
  });
});
