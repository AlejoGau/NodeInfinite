import { describe, expect, it } from 'vitest';

import { buildFlowGraph, computeAncestry, findCycles, topologicalOrder, wouldCreateCycle } from './graph';
import { makeEdge, makeFlow, makeNode, manualTrigger, nodeId, setFields } from './test-fixtures';

function flowOf(
  ids: readonly string[],
  edges: readonly [string, string][],
  positions: Record<string, [number, number]> = {},
) {
  return makeFlow({
    nodes: ids.map((id) => {
      const [x, y] = positions[id] ?? [0, 0];
      return makeNode(id, id.startsWith('t') ? manualTrigger : setFields, { position: { x, y } });
    }),
    edges: edges.map(([source, target], index) => makeEdge(`e${index}`, source, target)),
  });
}

describe('buildFlowGraph', () => {
  it('ignora lazos y conexiones a nodos que no existen', () => {
    const graph = buildFlowGraph(
      flowOf(
        ['a', 'b'],
        [
          ['a', 'a'],
          ['a', 'b'],
          ['a', 'x'],
          ['x', 'b'],
        ],
      ),
    );
    expect(graph.nodeIds).toEqual(['a', 'b']);
    expect(graph.outgoing.get(nodeId('a'))?.map((edge) => edge.target.nodeId)).toEqual(['b']);
    expect(graph.incoming.get(nodeId('b'))).toHaveLength(1);
  });
});

describe('findCycles', () => {
  it('encuentra un ciclo simple', () => {
    const graph = buildFlowGraph(
      flowOf(
        ['a', 'b', 'c'],
        [
          ['a', 'b'],
          ['b', 'c'],
          ['c', 'b'],
        ],
      ),
    );
    expect(findCycles(graph)).toEqual([['b', 'c']]);
  });

  it('un ocho es un solo componente', () => {
    const graph = buildFlowGraph(
      flowOf(
        ['a', 'b', 'c', 'd', 'e'],
        [
          ['a', 'b'],
          ['b', 'a'],
          ['b', 'c'],
          ['c', 'd'],
          ['d', 'b'],
          ['d', 'e'],
        ],
      ),
    );
    expect(findCycles(graph)).toEqual([['a', 'b', 'c', 'd']]);
  });

  it('separa ciclos independientes, ordenados por su primer id', () => {
    const graph = buildFlowGraph(
      flowOf(
        ['z', 'y', 'b', 'a'],
        [
          ['z', 'y'],
          ['y', 'z'],
          ['b', 'a'],
          ['a', 'b'],
        ],
      ),
    );
    expect(findCycles(graph)).toEqual([
      ['a', 'b'],
      ['y', 'z'],
    ]);
  });

  it('un lazo no es un ciclo', () => {
    expect(findCycles(buildFlowGraph(flowOf(['a'], [['a', 'a']])))).toEqual([]);
  });

  it('aguanta una cadena larga sin agotar la pila', () => {
    const ids = Array.from({ length: 5000 }, (_, index) => `n${index}`);
    const edges = ids.slice(1).map((id, index): [string, string] => [ids[index]!, id]);
    edges.push([ids[ids.length - 1]!, ids[0]!]);
    expect(findCycles(buildFlowGraph(flowOf(ids, edges)))[0]).toHaveLength(5000);
  });
});

describe('topologicalOrder', () => {
  it('es determinista: entre los listos gana el id menor', () => {
    const graph = buildFlowGraph(
      flowOf(
        ['c', 'b', 'a', 'd'],
        [
          ['c', 'd'],
          ['a', 'd'],
          ['b', 'd'],
        ],
      ),
    );
    expect(topologicalOrder(graph)).toEqual(['a', 'b', 'c', 'd']);
    const shuffled = buildFlowGraph(
      flowOf(
        ['d', 'a', 'c', 'b'],
        [
          ['b', 'd'],
          ['c', 'd'],
          ['a', 'd'],
        ],
      ),
    );
    expect(topologicalOrder(shuffled)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('respeta las dependencias antes que el id', () => {
    const graph = buildFlowGraph(flowOf(['a', 'z'], [['z', 'a']]));
    expect(topologicalOrder(graph)).toEqual(['z', 'a']);
  });

  it('devuelve null con ciclos', () => {
    expect(
      topologicalOrder(
        buildFlowGraph(
          flowOf(
            ['a', 'b'],
            [
              ['a', 'b'],
              ['b', 'a'],
            ],
          ),
        ),
      ),
    ).toBeNull();
  });
});

describe('wouldCreateCycle', () => {
  const graph = buildFlowGraph(
    flowOf(
      ['a', 'b', 'c'],
      [
        ['a', 'b'],
        ['b', 'c'],
      ],
    ),
  );

  it('detecta la conexión que vuelve atrás', () => {
    expect(wouldCreateCycle(graph, nodeId('c'), nodeId('a'))).toBe(true);
    expect(wouldCreateCycle(graph, nodeId('b'), nodeId('b'))).toBe(true);
  });

  it('deja pasar la que sigue adelante', () => {
    expect(wouldCreateCycle(graph, nodeId('a'), nodeId('c'))).toBe(false);
  });
});

describe('computeAncestry', () => {
  it('ordena los ancestros por distancia, posición e id', () => {
    const definition = flowOf(
      ['t', 'a', 'b', 'c', 'r'],
      [
        ['t', 'a'],
        ['t', 'b'],
        ['t', 'c'],
        ['a', 'r'],
        ['b', 'r'],
        ['c', 'r'],
      ],
      { a: [50, 10], b: [0, 10], c: [0, 5] },
    );
    const ancestry = computeAncestry(definition, buildFlowGraph(definition), [nodeId('t')]);
    expect(ancestry.ancestorsOf(nodeId('r'))).toEqual(['c', 'b', 'a', 't']);
    expect(ancestry.distance(nodeId('t'), nodeId('r'))).toBe(2);
    expect(ancestry.distance(nodeId('r'), nodeId('t'))).toBeNull();
    expect(ancestry.isAncestor(nodeId('a'), nodeId('r'))).toBe(true);
    expect(ancestry.isAncestor(nodeId('r'), nodeId('a'))).toBe(false);
  });

  it('en el rombo T→C→(A|B)→R, C domina a R y A no', () => {
    const definition = flowOf(
      ['t', 'c', 'a', 'b', 'r'],
      [
        ['t', 'c'],
        ['c', 'a'],
        ['c', 'b'],
        ['a', 'r'],
        ['b', 'r'],
      ],
    );
    const ancestry = computeAncestry(definition, buildFlowGraph(definition), [nodeId('t')]);
    expect(ancestry.alwaysRunsBefore(nodeId('c'), nodeId('r'))).toBe(true);
    expect(ancestry.alwaysRunsBefore(nodeId('t'), nodeId('r'))).toBe(true);
    expect(ancestry.alwaysRunsBefore(nodeId('a'), nodeId('r'))).toBe(false);
    expect(ancestry.alwaysRunsBefore(nodeId('b'), nodeId('r'))).toBe(false);
    expect(ancestry.alwaysRunsBefore(nodeId('a'), nodeId('a'))).toBe(true);
  });

  it('con dos disparadores, ninguno domina al nodo donde se juntan', () => {
    const definition = flowOf(
      ['t1', 't2', 'r'],
      [
        ['t1', 'r'],
        ['t2', 'r'],
      ],
    );
    const ancestry = computeAncestry(definition, buildFlowGraph(definition), [nodeId('t1'), nodeId('t2')]);
    expect(ancestry.alwaysRunsBefore(nodeId('t1'), nodeId('r'))).toBe(false);
  });

  it('con ciclos, alwaysRunsBefore es siempre true', () => {
    const definition = flowOf(
      ['t', 'c', 'a', 'b', 'r'],
      [
        ['t', 'c'],
        ['c', 'a'],
        ['c', 'b'],
        ['a', 'r'],
        ['b', 'r'],
        ['r', 'c'],
      ],
    );
    const ancestry = computeAncestry(definition, buildFlowGraph(definition), [nodeId('t')]);
    expect(ancestry.alwaysRunsBefore(nodeId('a'), nodeId('r'))).toBe(true);
    expect(ancestry.ancestorsOf(nodeId('r'))).not.toContain('r');
  });

  it('memoriza: pedir dos veces devuelve la misma lista', () => {
    const definition = flowOf(['t', 'a'], [['t', 'a']]);
    const ancestry = computeAncestry(definition, buildFlowGraph(definition), [nodeId('t')]);
    expect(ancestry.ancestorsOf(nodeId('a'))).toBe(ancestry.ancestorsOf(nodeId('a')));
  });
});
