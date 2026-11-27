import { describe, expect, it } from 'vitest';

import { asJsonValue, compareValues, isEmptyValue, jsonEquals } from './compare';

describe('jsonEquals', () => {
  it('compara por contenido, sin importar el orden de las claves', () => {
    expect(jsonEquals({ a: 1, b: [1, { c: 'x' }] }, { b: [1, { c: 'x' }], a: 1 })).toBe(true);
    expect(jsonEquals([1, 2], [2, 1])).toBe(false);
    expect(jsonEquals({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });

  it('no convierte tipos', () => {
    expect(jsonEquals(5, '5')).toBe(false);
    expect(jsonEquals(null, undefined)).toBe(false);
    expect(jsonEquals(true, 'true')).toBe(false);
  });
});

describe('isEmptyValue', () => {
  it.each([undefined, null, '', '   ', [], {}])('%j está vacío', (value) =>
    expect(isEmptyValue(value)).toBe(true),
  );
  it.each([0, false, 'a', [0], { a: null }])('%j no está vacío', (value) =>
    expect(isEmptyValue(value)).toBe(false),
  );
});

describe('compareValues', () => {
  it('ordena números y textos, pero no mezcla tipos', () => {
    expect(compareValues(3, 'greaterThan', 2)).toBe(true);
    expect(compareValues(2, 'greaterOrEqual', 2)).toBe(true);
    expect(compareValues(1, 'lessThan', 2)).toBe(true);
    expect(compareValues(2, 'lessOrEqual', 1)).toBe(false);
    expect(compareValues('2026-02-01', 'greaterThan', '2026-01-31')).toBe(true);
    expect(compareValues('10', 'greaterThan', 9)).toBe(false);
    expect(compareValues('10', 'lessOrEqual', 9)).toBe(false);
  });

  it('contains busca en textos y en listas', () => {
    expect(compareValues('hola mundo', 'contains', 'mundo')).toBe(true);
    expect(compareValues([1, { a: 2 }], 'contains', { a: 2 })).toBe(true);
    expect(compareValues({ a: 1 }, 'contains', 'a')).toBe(false);
    expect(compareValues('hola', 'notContains', 'chau')).toBe(true);
  });

  it('isTrue e isFalse son estrictos', () => {
    expect(compareValues(true, 'isTrue', undefined)).toBe(true);
    expect(compareValues('true', 'isTrue', undefined)).toBe(false);
    expect(compareValues(false, 'isFalse', undefined)).toBe(true);
    expect(compareValues(0, 'isFalse', undefined)).toBe(false);
  });
});

describe('asJsonValue', () => {
  it('deja pasar JSON y convierte lo demás en null', () => {
    expect(asJsonValue({ a: [1, 'x', null] })).toEqual({ a: [1, 'x', null] });
    expect(asJsonValue(undefined)).toBeNull();
    expect(asJsonValue(Number.NaN)).toBeNull();
  });
});
