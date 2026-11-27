import { describe, expect, it } from 'vitest';

import { deriveStepStatus, stepCategory } from './steps';
import {
  fixtureCatalogIndex,
  makeBinding,
  makeNode,
  manualTrigger,
  nodeId,
  sendEmail,
} from './test-fixtures';

const binding = makeBinding('sticky', ['a', 'b']);
const request = { requestedAt: '2026-11-27T10:00:00.000Z' };
const active = new Set([nodeId('a'), nodeId('b')]);

describe('deriveStepStatus: los 6 estados', () => {
  it.each([
    ['documentation', { binding: undefined, automationRequest: undefined, activeNodeIds: null }],
    ['automationRequested', { binding: undefined, automationRequest: request, activeNodeIds: null }],
    ['inProgress', { binding, automationRequest: request, activeNodeIds: null }],
    ['inProgress', { binding, automationRequest: undefined, activeNodeIds: new Set([nodeId('a')]) }],
    ['automated', { binding, automationRequest: undefined, activeNodeIds: active }],
    [
      'automated',
      {
        binding,
        automationRequest: undefined,
        activeNodeIds: active,
        live: { openTasks: 0, recentFailures: 0 },
      },
    ],
    [
      'waitingForPerson',
      {
        binding,
        automationRequest: undefined,
        activeNodeIds: active,
        live: { openTasks: 2, recentFailures: 0 },
      },
    ],
    [
      'withProblems',
      {
        binding,
        automationRequest: undefined,
        activeNodeIds: active,
        live: { openTasks: 2, recentFailures: 1 },
      },
    ],
  ] as const)('%s', (expected, input) => {
    expect(deriveStepStatus(input)).toBe(expected);
  });
});

describe('stepCategory', () => {
  it('usa el primer nodo vinculado que existe', () => {
    const nodes = new Map([
      [nodeId('b'), makeNode('b', sendEmail)],
      [nodeId('t'), makeNode('t', manualTrigger)],
    ]);
    expect(stepCategory(makeBinding('s', ['nada', 'b', 't']), nodes, fixtureCatalogIndex)).toBe('action');
    expect(stepCategory(makeBinding('s', ['nada']), nodes, fixtureCatalogIndex)).toBeUndefined();
    const unknown = new Map([[nodeId('x'), makeNode('x', { ...sendEmail, type: 'core.nada' })]]);
    expect(stepCategory(makeBinding('s', ['x']), unknown, fixtureCatalogIndex)).toBeUndefined();
  });
});
