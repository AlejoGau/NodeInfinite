import type { PortRef } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { checkConnection } from './connection';
import {
  condition,
  fixtureCatalogIndex,
  makeEdge,
  makeFlow,
  makeNode,
  manualTrigger,
  nodeId,
  sendEmail,
} from './test-fixtures';

const port = (node: string, name = 'main'): PortRef => ({ nodeId: nodeId(node), port: name });

describe('checkConnection', () => {
  const definition = makeFlow({
    nodes: [
      makeNode('t', manualTrigger),
      makeNode('c', condition),
      makeNode('m', sendEmail),
      makeNode('x', { ...sendEmail, type: 'core.missing' }),
    ],
    edges: [makeEdge('e1', 't', 'c'), makeEdge('e2', 'c', 'm', 'true')],
  });
  const check = (source: PortRef, target: PortRef) =>
    checkConnection(definition, fixtureCatalogIndex, source, target);

  it('acepta una conexión válida', () => {
    expect(check(port('c', 'false'), port('m'))).toEqual({ ok: true, value: undefined });
  });

  it.each([
    ['SAME_NODE', port('c', 'true'), port('c')],
    ['NODE_NOT_FOUND', port('nada'), port('m')],
    ['TARGET_IS_TRIGGER', port('m'), port('t')],
    ['UNKNOWN_SOURCE_PORT', port('c', 'main'), port('m')],
    ['UNKNOWN_SOURCE_PORT', port('x'), port('m')],
    ['UNKNOWN_TARGET_PORT', port('t'), port('m', 'otra')],
    ['DUPLICATE', port('c', 'true'), port('m')],
    ['WOULD_CREATE_CYCLE', port('m'), port('c')],
  ])('%s', (rejection, source, target) => {
    expect(check(source, target)).toEqual({ ok: false, error: rejection });
  });

  it('la salida error existe solo con onError continue', () => {
    expect(check(port('m', 'error'), port('c')).ok).toBe(false);
    const continuing = makeFlow({
      nodes: [makeNode('m', sendEmail, { policy: { onError: 'continue' } }), makeNode('c', condition)],
    });
    expect(checkConnection(continuing, fixtureCatalogIndex, port('m', 'error'), port('c')).ok).toBe(true);
  });
});
