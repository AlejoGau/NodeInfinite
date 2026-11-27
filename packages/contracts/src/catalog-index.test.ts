import { describe, expect, it } from 'vitest';

import { createCatalogIndex } from './catalog-index';
import { NODE_CATEGORIES, type CatalogNodeType, type NodeCatalog, type NodeCategory } from './node-catalog';

function nodeType(type: string, version: number, category: NodeCategory): CatalogNodeType {
  return {
    type,
    version,
    category,
    display: {
      name: `${type} v${version}`,
      description: 'Tipo de prueba.',
      icon: 'hand',
      keywords: ['prueba'],
      businessSummary: 'Hace algo',
    },
    credentials: [],
    parameters: { type: 'object', properties: {} },
    inputs: { kind: 'static', ports: [] },
    outputs: { kind: 'static', ports: [{ name: 'main' }] },
    sideEffects: 'none',
    container: false,
    supportsErrorPort: category !== 'trigger',
  };
}

const manualTrigger = nodeType('core.manualTrigger', 1, 'trigger');
const conditionV1 = nodeType('core.condition', 1, 'logic');
const conditionV2 = nodeType('core.condition', 2, 'logic');
const sendEmail = nodeType('core.sendEmail', 1, 'action');
const wait = nodeType('core.wait', 1, 'logic');

const catalog: NodeCatalog = {
  formatVersion: 1,
  hash: 'abc123',
  // Desordenado a propósito: el índice no depende de que venga ordenado por versión.
  nodeTypes: [manualTrigger, conditionV2, sendEmail, conditionV1, wait],
};

describe('createCatalogIndex', () => {
  const index = createCatalogIndex(catalog);

  it('expone el hash del catálogo', () => {
    expect(index.hash).toBe('abc123');
  });

  it('busca un tipo por type y version', () => {
    expect(index.getNodeType('core.condition', 1)).toBe(conditionV1);
    expect(index.getNodeType('core.condition', 2)).toBe(conditionV2);
    expect(index.getNodeType('core.condition', 3)).toBeUndefined();
    expect(index.getNodeType('core.unknown', 1)).toBeUndefined();
  });

  it('latest da la versión más alta', () => {
    expect(index.latest('core.condition')).toBe(conditionV2);
    expect(index.latest('core.sendEmail')).toBe(sendEmail);
    expect(index.latest('core.unknown')).toBeUndefined();
  });

  it('listLatest da una versión por tipo, en el orden del catálogo', () => {
    expect(index.listLatest()).toEqual([manualTrigger, conditionV2, sendEmail, wait]);
  });

  it('byCategory agrupa en el orden de NODE_CATEGORIES e incluye las categorías vacías', () => {
    const groups = index.byCategory();
    expect([...groups.keys()]).toEqual([...NODE_CATEGORIES]);
    expect(groups.get('trigger')).toEqual([manualTrigger]);
    expect(groups.get('action')).toEqual([sendEmail]);
    expect(groups.get('logic')).toEqual([conditionV2, wait]);
    expect(groups.get('human')).toEqual([]);
    expect(groups.get('data')).toEqual([]);
    expect(groups.get('subprocess')).toEqual([]);
  });

  it('calcula los índices una sola vez: devuelve siempre los mismos objetos', () => {
    expect(index.listLatest()).toBe(index.listLatest());
    expect(index.byCategory()).toBe(index.byCategory());
  });

  it('con un type + version repetido gana el primero', () => {
    const duplicate = { ...conditionV1, display: { ...conditionV1.display, name: 'Otra' } };
    const withDuplicate = createCatalogIndex({ ...catalog, nodeTypes: [conditionV1, duplicate] });
    expect(withDuplicate.getNodeType('core.condition', 1)).toBe(conditionV1);
    expect(withDuplicate.listLatest()).toEqual([conditionV1]);
  });

  it('un catálogo vacío da listas vacías y todas las categorías', () => {
    const empty = createCatalogIndex({ formatVersion: 1, hash: '0', nodeTypes: [] });
    expect(empty.listLatest()).toEqual([]);
    expect([...empty.byCategory().values()].every((group) => group.length === 0)).toBe(true);
    expect(empty.byCategory().size).toBe(NODE_CATEGORIES.length);
  });
});
