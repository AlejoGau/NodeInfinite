import { isJsonList, kindOf, withoutNegativeZero, type ReadonlyJson } from '../values';
import type { FunctionCall, FunctionImplementations } from './index';

/** Punto decimal, signo opcional y espacios en los bordes. Sin separador de miles ni exponente. */
const NUMBER_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const MAX_DECIMALS = 10;

function toNumber(call: FunctionCall): number {
  const value = call.value(0);
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const parsed = NUMBER_TEXT.test(trimmed) ? Number(trimmed) : Number.NaN;
    if (Number.isFinite(parsed)) return withoutNegativeZero(parsed);
  }
  return call.fail('notANumber', 0);
}

/** Al más cercano; los medios se alejan del cero (2.5 → 3, -2.5 → -3). */
function roundHalfAwayFromZero(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const scaled = Math.abs(value) * factor;
  if (!Number.isFinite(scaled)) return value;
  // El empujón relativo corrige el error binario: 1.005 * 100 da 100.49999999999999.
  const rounded = Math.round(scaled * (1 + Number.EPSILON)) / factor;
  return withoutNegativeZero(Math.sign(value) * rounded);
}

function round(call: FunctionCall): number {
  const value = call.number(0);
  const decimals = call.optionalNumber(1, 0);
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_DECIMALS) {
    call.fail('invalidDecimals', 1, { min: 0, max: MAX_DECIMALS });
  }
  return roundHalfAwayFromZero(value, decimals);
}

/** Con un argumento, una lista de números; con 2 a 20, números sueltos. */
function numbersOf(call: FunctionCall): readonly number[] {
  if (call.argumentCount > 1)
    return Array.from({ length: call.argumentCount }, (_, index) => call.number(index));
  const value = call.value(0);
  if (!isJsonList(value)) return call.mismatch(0, 'list', value);
  return call.list(0).map((item) => numberInList(call, item));
}

function numberInList(call: FunctionCall, item: ReadonlyJson): number {
  if (typeof item === 'number') return item;
  return call.failWith('EXPR_TYPE_MISMATCH', 0, { index: 1, expected: 'number', actual: kindOf(item) });
}

/** Una lista vacía da null. Con reduce y no con Math.min(...): una lista enorme no desborda los argumentos. */
function extreme(call: FunctionCall, pick: (a: number, b: number) => number): number | null {
  const [first, ...rest] = numbersOf(call);
  return first === undefined ? null : rest.reduce((best, value) => pick(best, value), first);
}

export const numberFunctions = {
  number: toNumber,
  round,
  floor: (call) => withoutNegativeZero(Math.floor(call.number(0))),
  ceil: (call) => withoutNegativeZero(Math.ceil(call.number(0))),
  abs: (call) => Math.abs(call.number(0)),
  min: (call) => extreme(call, Math.min),
  max: (call) => extreme(call, Math.max),
} satisfies FunctionImplementations;
