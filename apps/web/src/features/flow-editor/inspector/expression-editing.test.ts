import { nodeIdSchema, type JsonValue, type ParameterSchema } from '@nodeinfinite/contracts';
import type { ScopeNode } from '@nodeinfinite/flow-rules';
import { collectNodeReferences, parseTemplate } from '@nodeinfinite/expressions';
import { describe, expect, it } from 'vitest';

import {
  describeReference,
  inferComparisonKind,
  insertAtCursor,
  insertReference,
  modeOf,
  referencedFieldKind,
  shouldOpenCompletions,
  toExpression,
  toFixed,
} from './expression-editing';

const scope: readonly ScopeNode[] = [
  {
    nodeId: nodeIdSchema.parse('n1'),
    key: 'recibir_turno',
    label: 'Recibir turno',
    category: 'trigger',
    distance: 1,
    alwaysRuns: true,
    outputShape: {
      type: 'object',
      properties: {
        email: { type: 'string' },
        cantidad: { type: 'integer' },
        confirmado: { type: 'boolean' },
        cliente: { type: 'object', properties: { nombre: { type: 'string' } } },
      },
    },
  },
];

describe('Fijo → Expresión', () => {
  const cases: readonly [string, JsonValue | undefined, string][] = [
    ['un texto queda igual', 'Hola {{ x }}', 'Hola {{ x }}'],
    ['vacío', '', ''],
    ['sin valor', undefined, ''],
    ['un número va como literal', 5, '{{ 5 }}'],
    ['un sí/no va como literal', true, '{{ true }}'],
    ['un texto con comillas no se toca', 'dijo "hola"', 'dijo "hola"'],
  ];
  it.each(cases)('%s', (_name, value, expected) => {
    expect(toExpression(value)).toEqual({ $expr: expected });
  });

  it('una expresión queda como está', () => {
    expect(toExpression({ $expr: '{{ a }}' })).toEqual({ $expr: '{{ a }}' });
  });
});

describe('Expresión → Fijo', () => {
  const text: ParameterSchema = { type: 'string', default: 'por defecto' };
  const number: ParameterSchema = { type: 'integer', default: 1 };
  const any: ParameterSchema = {};
  const cases: readonly [string, string, ParameterSchema, JsonValue | undefined, boolean][] = [
    ['sin interpolaciones vuelve a ser texto', 'Hola', text, 'Hola', false],
    ['vacía vuelve al default', '', text, 'por defecto', false],
    ['un literal de texto', '{{ "hola" }}', text, 'hola', false],
    ['un literal numérico en un número', '{{ 5 }}', number, 5, false],
    ['un literal que no es del tipo pierde la expresión', '{{ "hola" }}', number, 1, true],
    ['una referencia pierde la expresión', '{{ nodes.a.output.x }}', text, 'por defecto', true],
    ['texto con interpolación pierde la expresión', 'Hola {{ nodes.a.output.x }}', text, 'por defecto', true],
    ['un texto numérico en un número', '7', number, 7, false],
    ['cualquier valor: un literal sí/no', '{{ false }}', any, false, false],
  ];
  it.each(cases)('%s', (_name, source, schema, value, lost) => {
    expect(toFixed({ $expr: source }, schema)).toEqual({ value, lost });
  });

  it('en un campo de cualquier valor comparado con un número, "5" vuelve como 5', () => {
    expect(toFixed({ $expr: '5' }, {}, 'number')).toEqual({ value: 5, lost: false });
    expect(toFixed({ $expr: '5' }, {}, 'text')).toEqual({ value: '5', lost: false });
    expect(toFixed({ $expr: 'true' }, {}, 'boolean')).toEqual({ value: true, lost: false });
  });

  it('modeOf', () => {
    expect(modeOf({ $expr: '' })).toBe('expression');
    expect(modeOf('x')).toBe('fixed');
    expect(modeOf(undefined)).toBeUndefined();
  });
});

describe('inserción en el cursor', () => {
  it('reemplaza la selección y deja el cursor al final de lo insertado', () => {
    expect(insertAtCursor('Hola  !', { start: 5, end: 5 }, '{{ x }}')).toEqual({ text: 'Hola {{ x }} !', cursor: 12 });
    expect(insertAtCursor('abcdef', { start: 1, end: 4 }, 'X')).toEqual({ text: 'aXef', cursor: 2 });
    expect(insertAtCursor('ab', { start: 10, end: 20 }, 'X')).toEqual({ text: 'abX', cursor: 3 });
  });

  it('insertReference: en Expresión, en el cursor; en Fijo, un texto se conserva', () => {
    const reference = '{{ nodes.a.output.x }}';
    expect(insertReference({ $expr: 'Hola !' }, { start: 5, end: 5 }, reference).text).toBe(
      'Hola {{ nodes.a.output.x }}!',
    );
    expect(insertReference('Hola', null, reference).text).toBe('Hola {{ nodes.a.output.x }}');
    expect(insertReference(5, null, reference).text).toBe(reference);
    expect(insertReference(undefined, null, reference).text).toBe(reference);
  });

  it('shouldOpenCompletions al escribir {{ o un punto', () => {
    expect(shouldOpenCompletions('Hola {{', 7)).toBe(true);
    expect(shouldOpenCompletions('{{ ', 3)).toBe(true);
    expect(shouldOpenCompletions('{{ nodes.', 9)).toBe(true);
    expect(shouldOpenCompletions('Hola', 4)).toBe(false);
  });
});

describe('referencias legibles', () => {
  const reference = (source: string) => {
    const [first] = collectNodeReferences(parseTemplate(source));
    if (first === undefined) throw new Error('sin referencia');
    return first;
  };

  it('describeReference humaniza el último campo', () => {
    expect(describeReference(reference('{{ nodes.a.output.fecha_turno }}'))).toEqual({
      kind: 'field',
      field: 'Fecha turno',
    });
    expect(describeReference(reference('{{ nodes.a.output.items[0].precio }}'))).toEqual({
      kind: 'field',
      field: 'Precio',
    });
    expect(describeReference(reference('{{ nodes.a.output }}'))).toEqual({ kind: 'output' });
    expect(describeReference(reference('{{ nodes.a.status }}'))).toEqual({ kind: 'status' });
  });

  it('referencedFieldKind lee el tipo de la forma de la salida', () => {
    expect(referencedFieldKind('{{ nodes.recibir_turno.output.cantidad }}', scope)).toBe('number');
    expect(referencedFieldKind('{{ nodes.recibir_turno.output.cliente.nombre }}', scope)).toBe('text');
    expect(referencedFieldKind('{{ nodes.otro.output.x }}', scope)).toBeUndefined();
    expect(referencedFieldKind('Hola {{ nodes.recibir_turno.output.email }}', scope)).toBeUndefined();
  });

  it('inferComparisonKind: del valor fijo o del campo al que apunta la expresión', () => {
    expect(inferComparisonKind({ $expr: '{{ nodes.recibir_turno.output.cantidad }}' }, scope)).toBe('number');
    expect(inferComparisonKind({ $expr: '{{ nodes.recibir_turno.output.confirmado }}' }, scope)).toBe('boolean');
    expect(inferComparisonKind({ $expr: '{{ nodes.recibir_turno.output.cliente }}' }, scope)).toBeUndefined();
    expect(inferComparisonKind(3, scope)).toBe('number');
    expect(inferComparisonKind(undefined, scope)).toBeUndefined();
  });
});
