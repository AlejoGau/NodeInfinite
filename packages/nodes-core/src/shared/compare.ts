import { jsonValueSchema, type JsonValue } from '@nodeinfinite/contracts';

/** Operadores de Condición (y la igualdad del Switch). Estrictos: no convierten textos en números ni al revés. */

export const COMPARISON_OPERATORS = [
  'equals',
  'notEquals',
  'greaterThan',
  'greaterOrEqual',
  'lessThan',
  'lessOrEqual',
  'contains',
  'notContains',
  'isEmpty',
  'isNotEmpty',
  'isTrue',
  'isFalse',
] as const;
export type ComparisonOperator = (typeof COMPARISON_OPERATORS)[number];

/** Los que no usan el valor de la derecha. */
export const UNARY_OPERATORS = [
  'isEmpty',
  'isNotEmpty',
  'isTrue',
  'isFalse',
] as const satisfies readonly ComparisonOperator[];

function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Igualdad JSON: mismo tipo y mismo contenido; en los objetos no importa el orden de las claves. */
export function jsonEquals(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length && left.every((item: unknown, index) => jsonEquals(item, right[index]))
    );
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left).filter((key) => left[key] !== undefined);
    const rightKeys = Object.keys(right).filter((key) => right[key] !== undefined);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every((key) => Object.hasOwn(right, key) && jsonEquals(left[key], right[key]))
    );
  }
  return false;
}

/** Vacío: sin valor, null, texto en blanco, lista vacía u objeto sin claves. */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (isPlainObject(value)) return Object.keys(value).length === 0;
  return false;
}

/** -1, 0 o 1 si los dos son números o los dos son textos (las fechas ISO se ordenan como texto); null si no. */
function order(left: unknown, right: unknown): number | null {
  if (typeof left === 'number' && typeof right === 'number') return Math.sign(left - right);
  if (typeof left === 'string' && typeof right === 'string')
    return left === right ? 0 : left < right ? -1 : 1;
  return null;
}

/** Texto que contiene un texto, o lista que contiene un elemento (con igualdad JSON). */
function contains(container: unknown, value: unknown): boolean {
  if (typeof container === 'string') return typeof value === 'string' && container.includes(value);
  if (Array.isArray(container)) return container.some((item: unknown) => jsonEquals(item, value));
  return false;
}

export function compareValues(left: unknown, operator: ComparisonOperator, right: unknown): boolean {
  switch (operator) {
    case 'equals':
      return jsonEquals(left, right);
    case 'notEquals':
      return !jsonEquals(left, right);
    case 'greaterThan': {
      const result = order(left, right);
      return result !== null && result > 0;
    }
    case 'greaterOrEqual': {
      const result = order(left, right);
      return result !== null && result >= 0;
    }
    case 'lessThan': {
      const result = order(left, right);
      return result !== null && result < 0;
    }
    case 'lessOrEqual': {
      const result = order(left, right);
      return result !== null && result <= 0;
    }
    case 'contains':
      return contains(left, right);
    case 'notContains':
      return !contains(left, right);
    case 'isEmpty':
      return isEmptyValue(left);
    case 'isNotEmpty':
      return !isEmptyValue(left);
    case 'isTrue':
      return left === true;
    case 'isFalse':
      return left === false;
  }
}

/** Un parámetro "cualquier valor" como salida JSON. Lo que no es JSON (undefined, NaN) queda en null. */
export function asJsonValue(value: unknown): JsonValue {
  const parsed = jsonValueSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
