import { createCatalogIndex, type CatalogNodeType } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalog, fixtureCatalogIndex } from '../../test/fixtures/catalog';
import {
  normalizeSearchText,
  searchCatalog,
  sharesStem,
  suggestNodeTypes,
  type CatalogMatch,
} from './catalog-search';

const names = (matches: readonly CatalogMatch[]) => matches.map((match) => match.nodeType.display.name);
const typeNames = (nodeTypes: readonly CatalogNodeType[]) =>
  nodeTypes.map((nodeType) => nodeType.display.name);

describe('normalizeSearchText', () => {
  it('quita tildes, signos y palabras vacías', () => {
    expect(normalizeSearchText('¿Le MANDO el recordatorio a la clienta?')).toEqual([
      'mando',
      'recordatorio',
      'clienta',
    ]);
    expect(normalizeSearchText('Condición: "sí" (o no)!')).toEqual(['condicion', 'si', 'no']);
    expect(normalizeSearchText('   ')).toEqual([]);
  });
});

describe('sharesStem', () => {
  it.each([
    ['reviso', 'revisar', true],
    ['mando', 'mandar', true],
    ['casa', 'caso', false],
    ['si', 'sigue', false],
    ['email', 'email', true],
  ])('%s ~ %s → %s', (a, b, expected) => {
    expect(sharesStem(a, b)).toBe(expected);
  });
});

describe('searchCatalog', () => {
  it('con la consulta vacía da todo, en orden de catálogo y con puntaje 0', () => {
    const all = searchCatalog(fixtureCatalogIndex, '  ');
    expect(names(all)).toEqual(typeNames(fixtureCatalogIndex.listLatest()));
    expect(all.every((match) => match.score === 0)).toBe(true);
  });

  it('puntúa keyword exacta, por raíz, nombre y descripción, y descarta lo que suma 0', () => {
    const [first] = searchCatalog(fixtureCatalogIndex, 'mandar email');
    expect(first?.nodeType.type).toBe('core.sendEmail');
    // mandar +3, email +3, "email" del nombre +2, "email" de la descripción +1.
    expect(first?.score).toBe(9);
    expect(first?.matchedKeywords).toEqual(['email', 'mandar']);

    const [byStem] = searchCatalog(fixtureCatalogIndex, 'reviso');
    expect(byStem?.nodeType.type).toBe('core.condition');
    expect(byStem?.score).toBe(2);
    expect(searchCatalog(fixtureCatalogIndex, 'zzzz')).toEqual([]);
  });

  it('una keyword de varias palabras suma por frase', () => {
    const [first] = searchCatalog(fixtureCatalogIndex, 'lo hago al otro día');
    expect(first?.nodeType.type).toBe('core.wait');
    expect(first?.matchedKeywords).toContain('al otro día');
  });

  it('a igual puntaje, ordena por nombre', () => {
    const catalog = createCatalogIndex({
      ...fixtureCatalog,
      nodeTypes: fixtureCatalog.nodeTypes.map((nodeType) => ({
        ...nodeType,
        display: { ...nodeType.display, keywords: ['comun'], description: 'Hace algo.' },
      })),
    });
    const matches = searchCatalog(catalog, 'comun');
    expect(matches).toHaveLength(catalog.listLatest().length);
    expect(names(matches)).toEqual([...names(matches)].sort((a, b) => a.localeCompare(b, 'es')));
  });

  it('filtra por categorías', () => {
    const logic = searchCatalog(fixtureCatalogIndex, '', { includeCategories: ['logic'] });
    expect(logic.length).toBeGreaterThan(0);
    expect(logic.every((match) => match.nodeType.category === 'logic')).toBe(true);
    const noTriggers = searchCatalog(fixtureCatalogIndex, 'manual probar', {
      excludeCategories: ['trigger'],
    });
    expect(noTriggers.some((match) => match.nodeType.category === 'trigger')).toBe(false);
  });
});

describe('suggestNodeTypes', () => {
  it('«mandar recordatorio» sugiere Enviar email primero', () => {
    const suggestions = suggestNodeTypes(fixtureCatalogIndex, { text: 'Le mando el recordatorio' });
    expect(suggestions[0]?.nodeType.type).toBe('core.sendEmail');
    expect(suggestions[0]?.matchedKeywords).toEqual(['mandar', 'recordatorio']);
  });

  it('las categorías preferidas suman aunque no haya otra coincidencia; hasta 3 por defecto', () => {
    const suggestions = suggestNodeTypes(fixtureCatalogIndex, {
      text: '¿Hay lugar?',
      preferCategories: ['logic'],
    });
    expect(suggestions[0]?.nodeType.type).toBe('core.condition');
    expect(suggestions).toHaveLength(3);
    expect(suggestions.every((match) => match.nodeType.category === 'logic')).toBe(true);
    expect(suggestNodeTypes(fixtureCatalogIndex, { text: 'nada que ver', limit: 1 })).toEqual([]);
  });
});
