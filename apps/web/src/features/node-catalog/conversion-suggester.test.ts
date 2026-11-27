import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../test/fixtures/catalog';
import { keywordConversionSuggester, type ConversionSuggestionInput } from './conversion-suggester';

const WITH_INCOMING: ConversionSuggestionInput['neighbors'] = [{ text: 'Antes', direction: 'incoming' }];

function input(
  element: Partial<ConversionSuggestionInput['element']>,
  neighbors: ConversionSuggestionInput['neighbors'] = WITH_INCOMING,
): ConversionSuggestionInput {
  return {
    element: { text: '', kind: 'sticky', ...element },
    neighbors,
    frameName: 'Turnos',
    catalog: fixtureCatalogIndex,
  };
}

describe('keywordConversionSuggester', () => {
  it('un nodo por sugerencia, con el label de la primera línea y la razón en matchedKeywords', async () => {
    const suggestions = await keywordConversionSuggester.suggest(
      input({ text: 'Le mando el recordatorio\ncon el horario' }),
    );
    expect(suggestions[0]).toMatchObject({
      nodes: [{ type: 'core.sendEmail', typeVersion: 1, label: 'Le mando el recordatorio', parameters: {} }],
      edges: [],
      explanation: '',
      matchedKeywords: ['mandar', 'recordatorio'],
    });
    expect(suggestions.length).toBeLessThanOrEqual(3);
    for (const suggestion of suggestions) {
      expect(suggestion.nodes).toHaveLength(1);
      expect(suggestion.confidence).toBeGreaterThan(0);
      expect(suggestion.confidence).toBeLessThanOrEqual(1);
    }
  });

  it('un rombo «¿Hay lugar?» sugiere Condición primero', async () => {
    const [first] = await keywordConversionSuggester.suggest(input({ text: '¿Hay lugar?', kind: 'diamond' }));
    expect(first?.nodes[0]?.type).toBe('core.condition');
  });

  it('sin vecinos de entrada, prefiere los disparadores', async () => {
    const suggestions = await keywordConversionSuggester.suggest(input({ text: 'Empieza el día' }, []));
    expect(suggestions[0]?.nodes[0]?.type).toBe('core.manualTrigger');
  });

  it('sin texto usa el nombre del tipo; con la señal abortada no sugiere', async () => {
    const [first] = await keywordConversionSuggester.suggest(input({ text: '' }, []));
    expect(first?.nodes[0]?.label).toBe('Disparador manual');
    const controller = new AbortController();
    controller.abort();
    expect(await keywordConversionSuggester.suggest(input({ text: 'mandar' }), controller.signal)).toEqual(
      [],
    );
  });
});
