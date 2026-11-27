import { describe, expect, it } from 'vitest';

import { suggestEdgesFromConnectors } from './edge-suggestions';
import {
  condition,
  fixtureCatalogIndex,
  makeBinding,
  makeEdge,
  makeFlow,
  makeNode,
  manualTrigger,
  sendEmail,
  wait,
} from './test-fixtures';

describe('suggestEdgesFromConnectors', () => {
  // Tablero: recibir → revisar → avisar. "revisar" se convierte en dos nodos (esperar → condición).
  const definition = makeFlow({
    nodes: [
      makeNode('t', manualTrigger),
      makeNode('espera', wait),
      makeNode('decide', condition),
      makeNode('mail', sendEmail),
    ],
    edges: [makeEdge('e1', 'espera', 'decide')],
    bindings: [
      makeBinding('recibir', ['t']),
      makeBinding('revisar', ['decide', 'espera']),
      makeBinding('avisar', ['mail']),
    ],
  });
  const connectors = [
    { from: 'recibir', to: 'revisar' },
    { from: 'revisar', to: 'avisar' },
    { from: 'revisar', to: 'sin_vinculo' },
    { from: 'otro', to: 'avisar' },
  ];

  it('une el último nodo del origen con el primero del destino, por orden topológico', () => {
    expect(
      suggestEdgesFromConnectors({
        elementId: 'revisar',
        connectors,
        definition,
        catalog: fixtureCatalogIndex,
      }),
    ).toEqual([
      {
        source: { nodeId: 't', port: 'main' },
        target: { nodeId: 'espera', port: 'main' },
        fromElementId: 'recibir',
        toElementId: 'revisar',
      },
      {
        source: { nodeId: 'decide', port: 'true' },
        target: { nodeId: 'mail', port: 'main' },
        fromElementId: 'revisar',
        toElementId: 'avisar',
      },
    ]);
  });

  it('no sugiere las que ya existen, las que forman un ciclo ni las de un elemento sin vínculo', () => {
    const connected = { ...definition, edges: [...definition.edges, makeEdge('e2', 't', 'espera')] };
    const suggestions = suggestEdgesFromConnectors({
      elementId: 'revisar',
      connectors,
      definition: connected,
      catalog: fixtureCatalogIndex,
    });
    expect(suggestions.map((edge) => edge.toElementId)).toEqual(['avisar']);

    const cyclic = { ...definition, edges: [...definition.edges, makeEdge('e3', 'mail', 'espera')] };
    expect(
      suggestEdgesFromConnectors({
        elementId: 'avisar',
        connectors,
        definition: cyclic,
        catalog: fixtureCatalogIndex,
      }),
    ).toEqual([]);
    expect(
      suggestEdgesFromConnectors({
        elementId: 'sin_vinculo',
        connectors,
        definition,
        catalog: fixtureCatalogIndex,
      }),
    ).toEqual([]);
  });

  it('no sugiere hacia un disparador', () => {
    const backwards = [{ from: 'avisar', to: 'recibir' }];
    expect(
      suggestEdgesFromConnectors({
        elementId: 'avisar',
        connectors: backwards,
        definition,
        catalog: fixtureCatalogIndex,
      }),
    ).toEqual([]);
  });
});
