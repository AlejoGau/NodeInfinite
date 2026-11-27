import {
  FLOW_SCHEMA_VERSION,
  edgeIdSchema,
  nodeIdSchema,
  type FlowDefinition,
  type FlowNode,
} from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { neighborInDirection, type Direction } from './keyboard-navigation';

const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, x: number, y: number): FlowNode {
  return {
    id: n(id),
    key: id,
    type: 'core.wait',
    typeVersion: 1,
    label: id,
    parameters: {},
    position: { x, y },
  };
}

/*
 *   a(0,0) ──► b(400,0)
 *      └─────► c(400,200)
 *   d(0,300)          e(700,100)
 *   f(100,600)
 */
const definition: FlowDefinition = {
  schemaVersion: FLOW_SCHEMA_VERSION,
  nodes: [
    node('a', 0, 0),
    node('b', 400, 0),
    node('c', 400, 200),
    node('d', 0, 300),
    node('e', 700, 100),
    node('f', 100, 600),
  ],
  edges: [
    {
      id: edgeIdSchema.parse('e1'),
      source: { nodeId: n('a'), port: 'main' },
      target: { nodeId: n('c'), port: 'main' },
    },
    {
      id: edgeIdSchema.parse('e2'),
      source: { nodeId: n('a'), port: 'main' },
      target: { nodeId: n('b'), port: 'main' },
    },
    {
      id: edgeIdSchema.parse('e3'),
      source: { nodeId: n('a'), port: 'main' },
      target: { nodeId: n('ghost'), port: 'main' },
    },
  ],
  bindings: [],
  settings: {},
};

describe('neighborInDirection', () => {
  const cases: readonly { from: string; direction: Direction; expected: string | null; why: string }[] = [
    { from: 'a', direction: 'right', expected: 'b', why: 'el destino de menor y' },
    { from: 'b', direction: 'left', expected: 'a', why: 'su origen' },
    { from: 'b', direction: 'right', expected: null, why: 'sin salidas conectadas' },
    { from: 'd', direction: 'left', expected: null, why: 'sin orígenes' },
    { from: 'a', direction: 'down', expected: 'd', why: 'el más cercano en la misma columna' },
    { from: 'd', direction: 'down', expected: 'f', why: 'f está en la misma columna (|Δx| < 248)' },
    { from: 'd', direction: 'up', expected: 'a', why: 'el de arriba en la columna' },
    { from: 'b', direction: 'down', expected: 'c', why: 'misma columna' },
    {
      from: 'e',
      direction: 'up',
      expected: 'b',
      why: 'sin nadie en la columna: el más cercano del semiplano',
    },
    { from: 'f', direction: 'down', expected: null, why: 'nada abajo' },
    { from: 'missing', direction: 'up', expected: null, why: 'el nodo no existe' },
  ];

  it.each(cases)('$from → $direction = $expected ($why)', ({ from, direction, expected }) => {
    expect(neighborInDirection(definition, n(from), direction)).toBe(expected === null ? null : n(expected));
  });

  it('desempata por id', () => {
    const tie: FlowDefinition = {
      ...definition,
      nodes: [node('m', 0, 0), node('z', 0, 200), node('y', 0, 200)],
      edges: [],
    };
    expect(neighborInDirection(tie, n('m'), 'down')).toBe(n('y'));
  });
});
