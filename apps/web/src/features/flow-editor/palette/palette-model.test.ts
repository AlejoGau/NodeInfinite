import { nodeIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import {
  buildNodeTypeGroups,
  buildPaletteGroups,
  entryResult,
  paletteTitle,
  type PaletteRequest,
} from './palette-model';

const nodes: readonly FlowNode[] = [
  {
    id: nodeIdSchema.parse('n1'),
    key: 'recibir_turno',
    type: 'core.manualTrigger',
    typeVersion: 1,
    label: 'Recibir turno',
    parameters: {},
    position: { x: 0, y: 0 },
  },
];

const add: PaletteRequest = { kind: 'add' };
const after: PaletteRequest = {
  kind: 'after',
  source: { nodeId: nodeIdSchema.parse('n1'), port: 'main' },
  sourceLabel: '¿Hay lugar?',
  portLabel: 'Sí',
};

function groups(request: PaletteRequest, query: string, hasTrigger = true) {
  return buildPaletteGroups({ request, catalog: fixtureCatalogIndex, query, nodes, hasTrigger });
}

describe('palette-model', () => {
  it('sin texto: todo por categoría y las acciones, sin «Sugeridos» ni «Ir a un nodo»', () => {
    const result = groups(add, '');
    const ids = result.map((group) => group.id);
    expect(ids).not.toContain('suggested');
    expect(ids).not.toContain('goToNode');
    expect(ids.at(-1)).toBe('actions');
    expect(result.at(-1)?.items.map((item) => (item.kind === 'action' ? item.action : null))).toEqual([
      'fitView',
      'showProblems',
      'goToBoard',
    ]);
  });

  it('si el flujo no tiene disparador, los disparadores van primero; si tiene, al final de las categorías', () => {
    expect(groups(add, '', false)[0]?.id).toBe('trigger');
    const withTrigger = groups(add, '', true).map((group) => group.id);
    expect(withTrigger.indexOf('trigger')).toBe(withTrigger.indexOf('actions') - 1);
  });

  it('con texto: «Sugeridos» arriba, las categorías que coinciden e «Ir a un nodo» por label y clave', () => {
    const result = groups(add, 'email');
    expect(result[0]?.id).toBe('suggested');
    expect(result[0]?.items[0]).toMatchObject({ kind: 'nodeType', nodeType: { type: 'core.sendEmail' } });
    expect(result.some((group) => group.id === 'action')).toBe(true);

    const byKey = groups(add, 'turno');
    expect(byKey.find((group) => group.id === 'goToNode')?.items[0]).toMatchObject({ kind: 'goToNode' });
  });

  it('modo «después de»: sin disparadores ni «Ir a un nodo», con «Conectar con un nodo que ya existe…»', () => {
    const result = groups(after, '');
    const ids = result.map((group) => group.id);
    expect(ids).not.toContain('trigger');
    expect(ids).not.toContain('goToNode');
    const actions = result.find((group) => group.id === 'actions')?.items ?? [];
    expect(actions.map((item) => entryResult(item))).toEqual([{ kind: 'action', action: 'connectExisting' }]);
    expect(paletteTitle(after)).toBe('Después de «¿Hay lugar?» · Sí');
  });

  it('modo disparador: solo disparadores', () => {
    const result = groups({ kind: 'addTrigger' }, '');
    expect(result.map((group) => group.id)).toEqual(['trigger']);
    expect(paletteTitle({ kind: 'addTrigger' })).toBe('Agregar un disparador');
  });

  it('buildNodeTypeGroups respeta excludeCategories y pone las sugerencias con su título', () => {
    const [suggestion] = groups(add, 'esperar')[0]?.items ?? [];
    const suggestions =
      suggestion?.kind === 'nodeType'
        ? [{ nodeType: suggestion.nodeType, score: 1, matchedKeywords: suggestion.matchedKeywords }]
        : [];
    const result = buildNodeTypeGroups({
      catalog: fixtureCatalogIndex,
      query: '',
      suggestions,
      suggestionsLabel: 'Para este paso',
      excludeCategories: ['trigger'],
    });
    expect(result[0]).toMatchObject({ id: 'suggested', label: 'Para este paso' });
    expect(result.map((group) => group.id)).not.toContain('trigger');
  });
});
