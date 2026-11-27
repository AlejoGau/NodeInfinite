import { describe, expect, it } from 'vitest';

import { hasInterpolation, parseTemplate, scanTemplate } from './template';

describe('scanTemplate', () => {
  it('corta texto e interpolaciones con sus tramos', () => {
    expect(scanTemplate('Hola {{ nombre }}, ¿cómo va?')).toEqual([
      { kind: 'text', value: 'Hola ', span: { start: 0, end: 5 } },
      { kind: 'interpolation', span: { start: 5, end: 17 }, innerSpan: { start: 7, end: 15 }, closed: true },
      { kind: 'text', value: ', ¿cómo va?', span: { start: 17, end: 28 } },
    ]);
  });

  it('\\{{ es una llave literal y no abre interpolación', () => {
    expect(scanTemplate('\\{{ a }}')).toEqual([
      { kind: 'text', value: '{{ a }}', span: { start: 0, end: 8 } },
    ]);
  });

  it('una barra que no va antes de {{ queda como texto', () => {
    expect(scanTemplate('c:\\temp \\{ {{ a }}')[0]).toEqual({
      kind: 'text',
      value: 'c:\\temp \\{ ',
      span: { start: 0, end: 11 },
    });
  });

  it('\\{{{ es el escape seguido de una llave suelta', () => {
    expect(scanTemplate('\\{{{ a }}')).toEqual([
      { kind: 'text', value: '{{{ a }}', span: { start: 0, end: 9 } },
    ]);
  });

  it('un }} dentro de un texto entre comillas no cierra la interpolación', () => {
    const [segment] = scanTemplate('{{ \'a }} b\' + "}}" }}');
    expect(segment).toMatchObject({ kind: 'interpolation', closed: true, innerSpan: { start: 2, end: 19 } });
  });

  it('una comilla que nunca cierra no se come el resto: cierra el primer }}', () => {
    expect(scanTemplate("{{ 'a }} b")).toEqual([
      { kind: 'interpolation', span: { start: 0, end: 8 }, innerSpan: { start: 2, end: 6 }, closed: true },
      { kind: 'text', value: ' b', span: { start: 8, end: 10 } },
    ]);
  });

  it('una interpolación sin }} llega hasta el final', () => {
    expect(scanTemplate('a {{ b')).toEqual([
      { kind: 'text', value: 'a ', span: { start: 0, end: 2 } },
      { kind: 'interpolation', span: { start: 2, end: 6 }, innerSpan: { start: 4, end: 6 }, closed: false },
    ]);
  });

  it('}}} cierra con las dos primeras llaves', () => {
    expect(scanTemplate('{{ a }}}').map((segment) => segment.kind)).toEqual(['interpolation', 'text']);
  });

  it('vacío no tiene partes', () => {
    expect(scanTemplate('')).toEqual([]);
  });
});

describe('hasInterpolation', () => {
  it.each([
    ['{{ a }}', true],
    ['texto {{', true],
    ['{{{ a }}', true],
    ['\\{{ a }} {{ b }}', true],
    ['\\{{{{ a }}', true],
    ['sin llaves', false],
    ['{ a }', false],
    ['\\{{ a }}', false],
    ['\\{{{ a }}', false],
    ['\\\\{{ a }}', false],
    ['', false],
  ])('%j → %s', (source, expected) => {
    expect(hasInterpolation(source)).toBe(expected);
  });

  it('coincide con el escáner', () => {
    const samples = ['a\\{{b{{c}}', '\\{{\\{{', '{\\{{{', 'x{{{{y}}', '\\{{{{{', '}}{{'];
    for (const source of samples) {
      expect(hasInterpolation(source)).toBe(
        scanTemplate(source).some((segment) => segment.kind === 'interpolation'),
      );
    }
  });
});

describe('parseTemplate', () => {
  it('cada interpolación se parsea por separado: una rota no impide las demás', () => {
    const parsed = parseTemplate('{{ a + }} y {{ b }} y {{ c ) }}');
    const expressions = parsed.parts.flatMap((part) =>
      part.kind === 'interpolation' ? [part.expression?.kind ?? null] : [],
    );
    expect(expressions).toEqual([null, 'identifier', null]);
    expect(parsed.issues.map((issue) => issue.params.reason)).toEqual(['unexpectedEnd', 'unexpectedToken']);
  });

  it('conserva la fuente', () => {
    expect(parseTemplate('x {{ y }}').source).toBe('x {{ y }}');
  });
});
