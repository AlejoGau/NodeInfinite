import { describe, expect, it } from 'vitest';

import {
  MAX_EXPRESSION_TEMPLATE_LENGTH,
  MAX_JSON_DEPTH,
  expressionValueSchema,
  getJsonAtPath,
  isExpressionValue,
  isWithinJsonDepth,
  jsonValueSchema,
  setJsonAtPath,
  type JsonValue,
} from './json';

describe('isExpressionValue', () => {
  it.each([
    ['un objeto con solo $expr', { $expr: 'Hola {{ nodes.a.output }}' }, true],
    ['$expr vacío', { $expr: '' }, true],
    ['$expr con otra clave', { $expr: 'x', x: 1 }, false],
    ['$expr que no es texto', { $expr: 1 }, false],
    ['un texto', '{{ nodes.a.output }}', false],
    ['una lista', [{ $expr: 'x' }], false],
    ['null', null, false],
    ['un objeto vacío', {}, false],
  ])('%s → %s', (_label, value, expected) => {
    expect(isExpressionValue(value)).toBe(expected);
  });
});

describe('jsonValueSchema', () => {
  it('acepta valores JSON anidados', () => {
    const value = { a: [1, 'dos', true, null, { b: [] }] };
    expect(jsonValueSchema.parse(value)).toEqual(value);
  });

  it.each([
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['undefined', undefined],
    ['una fecha', new Date(0)],
    ['un valor no JSON dentro de una lista', [1, undefined]],
  ])('rechaza %s', (_label, value) => {
    expect(jsonValueSchema.safeParse(value).success).toBe(false);
  });
});

/** `depth` listas una dentro de otra, con un número en el fondo. */
function nestedLists(depth: number): JsonValue {
  let value: JsonValue = 1;
  for (let level = 0; level < depth; level += 1) value = [value];
  return value;
}

describe('profundidad de un valor JSON', () => {
  it('mide listas y objetos; un primitivo no cuenta', () => {
    expect(isWithinJsonDepth('texto', 0)).toBe(true);
    expect(isWithinJsonDepth([], 0)).toBe(false);
    expect(isWithinJsonDepth({ a: [{ b: 1 }] }, 3)).toBe(true);
    expect(isWithinJsonDepth({ a: [{ b: 1 }] }, 2)).toBe(false);
  });

  it(`acepta hasta ${MAX_JSON_DEPTH} niveles y rechaza uno más`, () => {
    expect(jsonValueSchema.safeParse(nestedLists(MAX_JSON_DEPTH)).success).toBe(true);
    expect(jsonValueSchema.safeParse(nestedLists(MAX_JSON_DEPTH + 1)).success).toBe(false);
  });

  it('un valor de miles de niveles falla sin lanzar', () => {
    const deep = nestedLists(10_000);
    expect(isWithinJsonDepth(deep)).toBe(false);
    expect(jsonValueSchema.safeParse(deep).success).toBe(false);
  });
});

describe('expressionValueSchema', () => {
  it('limita el largo de la plantilla', () => {
    const atLimit = { $expr: 'a'.repeat(MAX_EXPRESSION_TEMPLATE_LENGTH) };
    const overLimit = { $expr: 'a'.repeat(MAX_EXPRESSION_TEMPLATE_LENGTH + 1) };
    expect(expressionValueSchema.safeParse(atLimit).success).toBe(true);
    expect(expressionValueSchema.safeParse(overLimit).success).toBe(false);
  });

  it('rechaza claves extra', () => {
    expect(expressionValueSchema.safeParse({ $expr: 'x', other: 1 }).success).toBe(false);
  });
});

describe('getJsonAtPath', () => {
  const value: JsonValue = {
    cases: [
      { id: 'a', equals: 1 },
      { id: 'b', equals: { $expr: 'x' } },
    ],
    empty: null,
  };

  it('lee caminos con claves e índices', () => {
    expect(getJsonAtPath(value, ['cases', 1, 'equals'])).toEqual({ $expr: 'x' });
    expect(getJsonAtPath(value, ['cases', 0, 'id'])).toBe('a');
    expect(getJsonAtPath(value, ['empty'])).toBeNull();
  });

  it('con el camino vacío devuelve el valor', () => {
    expect(getJsonAtPath(value, [])).toBe(value);
  });

  it.each([
    ['una clave que falta', ['missing']],
    ['un índice fuera de rango', ['cases', 2]],
    ['un índice negativo', ['cases', -1]],
    ['un índice con decimales', ['cases', 0.5]],
    ['un texto sobre una lista', ['cases', '0']],
    ['un número sobre un objeto', [0]],
    ['un camino que sigue después de un primitivo', ['cases', 0, 'id', 'length']],
    ['una propiedad heredada', ['toString']],
    ['constructor', ['constructor']],
    ['__proto__', ['__proto__']],
  ])('devuelve undefined con %s', (_label, path) => {
    expect(getJsonAtPath(value, path)).toBeUndefined();
  });
});

describe('setJsonAtPath', () => {
  it('no modifica el original y comparte lo que no cambia', () => {
    const original = { a: { b: 1 }, c: { d: 2 } };
    const frozen = structuredClone(original);

    const updated = setJsonAtPath(original, ['a', 'b'], 3);

    expect(updated).toEqual({ a: { b: 3 }, c: { d: 2 } });
    expect(original).toEqual(frozen);
    expect((updated as typeof original).c).toBe(original.c);
  });

  it('reemplaza un ítem de una lista', () => {
    const original = { cases: [{ id: 'a' }, { id: 'b' }] };
    expect(setJsonAtPath(original, ['cases', 1, 'id'], 'z')).toEqual({ cases: [{ id: 'a' }, { id: 'z' }] });
    expect(original.cases[1]?.id).toBe('b');
  });

  it('con undefined borra una clave', () => {
    expect(setJsonAtPath({ a: 1, b: 2 }, ['a'], undefined)).toEqual({ b: 2 });
  });

  it('con undefined quita un ítem y corre los siguientes', () => {
    expect(setJsonAtPath({ list: ['a', 'b', 'c'] }, ['list', 1], undefined)).toEqual({ list: ['a', 'c'] });
  });

  it('borrar algo que no existe devuelve el mismo valor', () => {
    const original = { a: { b: 1 }, list: [1] };
    expect(setJsonAtPath(original, ['missing', 'deep'], undefined)).toBe(original);
    expect(setJsonAtPath(original, ['list', 5], undefined)).toBe(original);
    expect(setJsonAtPath(original, ['a', 'b', 'c'], undefined)).toBe(original);
  });

  it('escribir el mismo primitivo devuelve el mismo valor', () => {
    const original = { a: { b: 1 } };
    expect(setJsonAtPath(original, ['a', 'b'], 1)).toBe(original);
  });

  it('crea objetos intermedios si faltan', () => {
    expect(setJsonAtPath({}, ['a', 'b', 'c'], true)).toEqual({ a: { b: { c: true } } });
  });

  it('crea una lista si el segmento es un índice', () => {
    expect(setJsonAtPath({}, ['rules', 0, 'left'], 'x')).toEqual({ rules: [{ left: 'x' }] });
  });

  it('agrega al final de una lista con el índice igual al largo', () => {
    expect(setJsonAtPath({ list: [1] }, ['list', 1], 2)).toEqual({ list: [1, 2] });
  });

  it('no deja huecos: un índice más allá del final no se escribe', () => {
    const original = { list: [1] };
    expect(setJsonAtPath(original, ['list', 3], 2)).toBe(original);
    expect(setJsonAtPath(original, ['other', 2, 'x'], 2)).toBe(original);
  });

  it('reemplaza un valor de otro tipo que está en el camino', () => {
    expect(setJsonAtPath({ a: 'texto' }, ['a', 'b'], 1)).toEqual({ a: { b: 1 } });
    expect(setJsonAtPath({ a: { x: 1 } }, ['a', 0], 1)).toEqual({ a: [1] });
  });

  it('con el camino vacío devuelve el valor nuevo, y no borra la raíz', () => {
    const original = { a: 1 };
    expect(setJsonAtPath(original, [], [1, 2])).toEqual([1, 2]);
    expect(setJsonAtPath(original, [], undefined)).toBe(original);
  });

  it('trata __proto__ como una clave más, sin tocar el prototipo', () => {
    const updated = setJsonAtPath({}, ['__proto__', 'polluted'], true);
    expect(Object.hasOwn(updated as object, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(updated)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(getJsonAtPath(updated, ['__proto__', 'polluted'])).toBe(true);
  });
});
