import { describe, expect, it } from 'vitest';

import { collectNodeReferences, formatNodeReference, wrapInterpolation } from './references';
import { parseTemplate } from './template';

const referencesOf = (template: string) => collectNodeReferences(parseTemplate(template));

describe('collectNodeReferences', () => {
  it('con punto: clave, propiedad, camino y tramos', () => {
    expect(referencesOf('Hola {{ nodes.recibir_turno.output.cliente.email }}')).toEqual([
      {
        key: 'recibir_turno',
        keySpan: { start: 14, end: 27 },
        keyNotation: 'dot',
        property: 'output',
        path: [
          { kind: 'field', name: 'cliente' },
          { kind: 'field', name: 'email' },
        ],
        span: { start: 8, end: 48 },
      },
    ]);
  });

  it('con corchetes y las dos comillas: el tramo de la clave es lo que va entre comillas', () => {
    const [double, single] = referencesOf('{{ nodes["a b"].status }} {{ nodes[\'c\'].output }}');
    expect(double).toMatchObject({
      key: 'a b',
      keySpan: { start: 10, end: 13 },
      keyNotation: 'bracket',
      property: 'status',
      path: [],
    });
    expect(single).toMatchObject({
      key: 'c',
      keySpan: { start: 36, end: 37 },
      keyNotation: 'bracket',
      property: 'output',
    });
  });

  it('el camino distingue campos, índices y accesos dinámicos', () => {
    const [reference] = referencesOf('{{ nodes.a.output.items[0]["nombre"][vars.i][-1] }}');
    expect(reference?.path).toEqual([
      { kind: 'field', name: 'items' },
      { kind: 'index', index: 0 },
      { kind: 'field', name: 'nombre' },
      { kind: 'dynamic' },
      { kind: 'dynamic' },
    ]);
  });

  it('sin .output ni .status la propiedad es null', () => {
    expect(referencesOf('{{ nodes.a }} {{ nodes.b.otra.cosa }}')).toMatchObject([
      { key: 'a', property: null, path: [] },
      { key: 'b', property: null, path: [] },
    ]);
  });

  it('encuentra las referencias dentro de llamadas, índices, operadores y listas', () => {
    const template =
      '{{ upper(nodes.a.output.x) + vars.y[nodes.b.output.i] }} {{ [nodes.c.status] }} {{ x ? nodes.d.output : nodes.e.output }}';
    expect(referencesOf(template).map((reference) => reference.key)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('una cadena que pasa por una llamada no es una referencia a nodo', () => {
    expect(referencesOf('{{ first(nodes.a.output.items).nombre }}')).toMatchObject([
      { key: 'a', path: [{ kind: 'field', name: 'items' }], span: { start: 9, end: 29 } },
    ]);
  });

  it('ignora nodes solo, las claves dinámicas, los textos entre comillas y las interpolaciones rotas', () => {
    expect(
      referencesOf(
        "{{ nodes }} {{ nodes[x].output }} {{ 'nodes.a.output' }} {{ nodes.b.output + }} nodes.c.output",
      ),
    ).toEqual([]);
  });

  it('en varias interpolaciones, en orden', () => {
    expect(
      referencesOf('{{ nodes.a.output }} y {{ nodes.a.status }}').map((reference) => reference.property),
    ).toEqual(['output', 'status']);
  });
});

describe('formatNodeReference', () => {
  it.each([
    [['recibir_turno', 'output', ['cliente', 'email']], 'nodes.recibir_turno.output.cliente.email'],
    [['a', 'status', []], 'nodes.a.status'],
    [['a', 'output', ['items', 0, 'precio']], 'nodes.a.output.items[0].precio'],
    [
      ['a', 'output', ['con espacio', 'con-guion', 'null']],
      'nodes.a.output["con espacio"]["con-guion"].null',
    ],
    [['otra-clave', 'output', ['di "hola"']], 'nodes["otra-clave"].output["di \\"hola\\""]'],
  ] as const)('%j → %s', ([key, property, path], expected) => {
    expect(formatNodeReference(key, property, path)).toBe(expected);
  });

  it('lo que arma vuelve a leerse como la misma referencia', () => {
    const formatted = formatNodeReference('a', 'output', ['x y', 2, 'z']);
    expect(referencesOf(wrapInterpolation(formatted))).toMatchObject([
      {
        key: 'a',
        property: 'output',
        path: [
          { kind: 'field', name: 'x y' },
          { kind: 'index', index: 2 },
          { kind: 'field', name: 'z' },
        ],
      },
    ]);
  });
});

describe('wrapInterpolation', () => {
  it('rodea con llaves y un espacio', () => {
    expect(wrapInterpolation('nodes.a.output')).toBe('{{ nodes.a.output }}');
  });
});
