import { nodeIdSchema, processIdSchema } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { formatRoute, parseRoute, type Route } from './navigation';

const processId = processIdSchema.parse('0190f1c2-aaaa');
const nodeId = nodeIdSchema.parse('n_1');

function at(url: string): Route {
  const parsed = new URL(url, 'http://localhost');
  return parseRoute({ pathname: parsed.pathname, search: parsed.search });
}

describe('parseRoute', () => {
  it.each<[string, Route]>([
    ['/', { view: 'board', processId: null, elementId: null }],
    ['/flow', { view: 'flow', processId: null, nodeId: null }],
    ['/p/0190f1c2-aaaa/board', { view: 'board', processId, elementId: null }],
    ['/p/0190f1c2-aaaa/board?element=el_9', { view: 'board', processId, elementId: 'el_9' }],
    ['/p/0190f1c2-aaaa/flow', { view: 'flow', processId, nodeId: null }],
    ['/p/0190f1c2-aaaa/flow?node=n_1', { view: 'flow', processId, nodeId }],
    ['/p/0190f1c2-aaaa/flow/?node=n_1', { view: 'flow', processId, nodeId }],
    // Ids inválidos dan null.
    ['/p/con%20espacio/flow?node=n_1', { view: 'flow', processId: null, nodeId: null }],
    ['/p/0190f1c2-aaaa/flow?node=a.b', { view: 'flow', processId, nodeId: null }],
    ['/p/0190f1c2-aaaa/board?element=<script>', { view: 'board', processId, elementId: null }],
    [`/p/${'x'.repeat(65)}/board`, { view: 'board', processId: null, elementId: null }],
    ['/p/%E0%A4%A/board', { view: 'board', processId: null, elementId: null }],
    // Otra ruta: el tablero.
    ['/p/0190f1c2-aaaa/otra', { view: 'board', processId: null, elementId: null }],
    ['/cualquier/cosa', { view: 'board', processId: null, elementId: null }],
  ])('%s', (url, expected) => {
    expect(at(url)).toEqual(expected);
  });
});

describe('formatRoute', () => {
  it.each<[Route, string]>([
    [{ view: 'board', processId: null, elementId: null }, '/'],
    [{ view: 'flow', processId: null, nodeId: null }, '/flow'],
    [{ view: 'board', processId, elementId: null }, '/p/0190f1c2-aaaa/board'],
    [{ view: 'board', processId, elementId: 'el_9' }, '/p/0190f1c2-aaaa/board?element=el_9'],
    [{ view: 'flow', processId, nodeId }, '/p/0190f1c2-aaaa/flow?node=n_1'],
  ])('%j → %s', (route, expected) => {
    expect(formatRoute(route)).toBe(expected);
    expect(at(expected)).toEqual(route);
  });
});
