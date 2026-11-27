import { getCompletions } from '@nodeinfinite/expressions';
import { describe, expect, it } from 'vitest';

import { buildFlowGraph, computeAncestry } from './graph';
import { buildExpressionScope, completionProviderFor, shapeFields } from './scope';
import {
  appointmentFlow,
  fixtureCatalogIndex,
  httpRequest,
  makeEdge,
  makeFlow,
  makeNode,
  manualTrigger,
  nodeId,
  sendEmail,
} from './test-fixtures';

function scopeOf(definition: ReturnType<typeof appointmentFlow>, of: string) {
  const ancestry = computeAncestry(definition, buildFlowGraph(definition), [nodeId('recibir_turno')]);
  return buildExpressionScope(definition, nodeId(of), fixtureCatalogIndex, ancestry);
}

describe('buildExpressionScope', () => {
  it('lista los ancestros del más cercano al más lejano, con su forma y si corren siempre', () => {
    const scope = scopeOf(appointmentFlow(), 'confirmar_turno');
    expect(scope.map((node) => [node.key, node.distance, node.alwaysRuns, node.category])).toEqual([
      ['hay_lugar', 1, true, 'logic'],
      ['preparar_datos', 2, true, 'data'],
      ['recibir_turno', 3, true, 'trigger'],
    ]);
    expect(scope[1]?.outputShape).toEqual({ type: 'object', properties: { cliente: {}, email: {} } });
  });

  it('marca los que pueden no haber corrido', () => {
    const definition = makeFlow({
      nodes: [
        makeNode('recibir_turno', manualTrigger),
        makeNode('a', sendEmail),
        makeNode('b', sendEmail),
        makeNode('r', sendEmail),
      ],
      edges: [
        makeEdge('e1', 'recibir_turno', 'a'),
        makeEdge('e2', 'recibir_turno', 'b'),
        makeEdge('e3', 'a', 'r'),
        makeEdge('e4', 'b', 'r'),
      ],
    });
    const scope = scopeOf(definition, 'r');
    expect(scope.map((node) => [node.key, node.alwaysRuns])).toEqual([
      ['a', false],
      ['b', false],
      ['recibir_turno', true],
    ]);
  });
});

describe('shapeFields', () => {
  const shape = httpRequest.output?.kind === 'static' ? httpRequest.output.schema : undefined;

  it('da los campos con su clase', () => {
    expect(shapeFields(shape, [])).toEqual([
      { name: 'status', label: 'status', kind: 'number' },
      { name: 'body', label: 'body', kind: 'any' },
      { name: 'headers', label: 'headers', kind: 'object' },
      { name: 'items', label: 'items', kind: 'list' },
    ]);
  });

  it('baja por listas y no pasa de 4 niveles', () => {
    expect(shapeFields(shape, ['items', 0])).toEqual([{ name: 'id', label: 'id', kind: 'text' }]);
    expect(shapeFields(shape, ['headers'])).toEqual([]);
    expect(shapeFields(shape, ['nada'])).toEqual([]);
    expect(shapeFields(shape, ['a', 'b', 'c', 'd'])).toEqual([]);
    expect(shapeFields(undefined, [])).toEqual([]);
  });
});

describe('completionProviderFor', () => {
  it('ofrece los ancestros y sus campos; sin loop fuera de un contenedor', () => {
    const provider = completionProviderFor(scopeOf(appointmentFlow(), 'confirmar_turno'), {
      inContainer: false,
    });
    expect(provider.roots).not.toContain('loop');
    expect(completionProviderFor([], { inContainer: true }).roots).toContain('loop');
    expect(provider.nodeKeys().map((node) => node.key)).toEqual([
      'hay_lugar',
      'preparar_datos',
      'recibir_turno',
    ]);
    expect(provider.fields('preparar_datos', []).map((field) => field.name)).toEqual(['cliente', 'email']);
    const completions = getCompletions('{{ nodes.preparar_datos.output. }}', 31, provider);
    expect(completions?.items.map((item) => item.insertText)).toEqual(['cliente', 'email']);
  });
});
