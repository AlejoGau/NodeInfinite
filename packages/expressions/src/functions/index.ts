import type { IssueParams } from '../issues';
import type { ExpressionLimits } from '../limits';
import { isJsonList, kindOf, listItems, type ReadonlyJson, type ValueKind } from '../values';

/** Sube cada vez que cambia el comportamiento de una función o se agrega una (docs/13). */
export const EXPRESSION_LIBRARY_VERSION = 1;

export const EXPRESSION_FUNCTION_NAMES = [
  'upper',
  'lower',
  'trim',
  'capitalize',
  'replace',
  'split',
  'contains',
  'startsWith',
  'endsWith',
  'text',
  'number',
  'round',
  'floor',
  'ceil',
  'abs',
  'min',
  'max',
  'length',
  'first',
  'last',
  'join',
  'isEmpty',
  'now',
  'formatDate',
  'addDays',
  'addHours',
  'addMinutes',
] as const;
export type ExpressionFunctionName = (typeof EXPRESSION_FUNCTION_NAMES)[number];

export type ArgumentKind =
  'any' | 'text' | 'number' | 'list' | 'textOrList' | 'date' | 'timezone' | 'datePattern';

export type FunctionSignature = {
  readonly minArgs: number;
  readonly maxArgs: number;
  /** Tipo de cada argumento; el último se repite si la función es variádica. */
  readonly params: readonly ArgumentKind[];
  readonly returns: 'any' | 'text' | 'number' | 'boolean' | 'list' | 'date';
};

const signature = (
  minArgs: number,
  maxArgs: number,
  params: readonly ArgumentKind[],
  returns: FunctionSignature['returns'],
): FunctionSignature => Object.freeze({ minArgs, maxArgs, params: Object.freeze([...params]), returns });

export const FUNCTION_SIGNATURES: Readonly<Record<ExpressionFunctionName, FunctionSignature>> = Object.freeze(
  {
    upper: signature(1, 1, ['text'], 'text'),
    lower: signature(1, 1, ['text'], 'text'),
    trim: signature(1, 1, ['text'], 'text'),
    capitalize: signature(1, 1, ['text'], 'text'),
    replace: signature(3, 3, ['text', 'text', 'text'], 'text'),
    split: signature(2, 2, ['text', 'text'], 'list'),
    contains: signature(2, 2, ['textOrList', 'any'], 'boolean'),
    startsWith: signature(2, 2, ['text', 'text'], 'boolean'),
    endsWith: signature(2, 2, ['text', 'text'], 'boolean'),
    text: signature(1, 1, ['any'], 'text'),
    number: signature(1, 1, ['any'], 'number'),
    round: signature(1, 2, ['number', 'number'], 'number'),
    floor: signature(1, 1, ['number'], 'number'),
    ceil: signature(1, 1, ['number'], 'number'),
    abs: signature(1, 1, ['number'], 'number'),
    // Con un argumento, una lista de números; con 2 a 20, números sueltos. Lo resuelve la función.
    min: signature(1, 20, ['any'], 'number'),
    max: signature(1, 20, ['any'], 'number'),
    length: signature(1, 1, ['textOrList'], 'number'),
    first: signature(1, 1, ['list'], 'any'),
    last: signature(1, 1, ['list'], 'any'),
    join: signature(1, 2, ['list', 'text'], 'text'),
    isEmpty: signature(1, 1, ['any'], 'boolean'),
    now: signature(0, 0, [], 'date'),
    formatDate: signature(2, 3, ['date', 'datePattern', 'timezone'], 'text'),
    addDays: signature(2, 3, ['date', 'number', 'timezone'], 'date'),
    addHours: signature(2, 2, ['date', 'number'], 'date'),
    addMinutes: signature(2, 2, ['date', 'number'], 'date'),
  },
);

const FUNCTION_NAME_SET: ReadonlySet<string> = new Set(EXPRESSION_FUNCTION_NAMES);

export function isExpressionFunctionName(name: string): name is ExpressionFunctionName {
  return FUNCTION_NAME_SET.has(name);
}

/** Tipo que espera el argumento `index` (desde 0). */
export function argumentKindAt(signature: FunctionSignature, index: number): ArgumentKind {
  return signature.params[Math.min(index, signature.params.length - 1)] ?? 'any';
}

const KINDS_ACCEPTED: Readonly<Record<ArgumentKind, readonly ValueKind[] | 'all'>> = {
  any: 'all',
  text: ['text'],
  number: ['number'],
  list: ['list'],
  textOrList: ['text', 'list'],
  date: ['text'],
  timezone: ['text'],
  datePattern: ['text'],
};

/** Si un valor de ese tipo puede ir en ese argumento. Las fechas, zonas y patrones son textos. */
export function acceptsValueKind(argument: ArgumentKind, kind: ValueKind): boolean {
  const accepted = KINDS_ACCEPTED[argument];
  return accepted === 'all' || accepted.includes(kind);
}

export type FunctionFailureCode =
  'EXPR_FUNCTION_ERROR' | 'EXPR_INVALID_DATE' | 'EXPR_TYPE_MISMATCH' | 'EXPR_STRING_TOO_LONG';

/** Lo lanza una función; el evaluador lo atrapa en la llamada y lo convierte en un error con su tramo. */
export class FunctionFailure extends Error {
  constructor(
    readonly code: FunctionFailureCode,
    readonly params: IssueParams,
    /** Argumento (desde 0) al que apunta el error; null: la llamada entera. */
    readonly argumentIndex: number | null,
  ) {
    super(code);
  }
}

export type FunctionEnvironment = {
  readonly now: string;
  readonly timezone: string;
  readonly locale: string;
  readonly limits: Readonly<ExpressionLimits>;
};

/**
 * Los argumentos ya evaluados de una llamada. El evaluador valida antes los tipos contra FUNCTION_SIGNATURES;
 * los accesos de acá solo los acotan para TypeScript (y fallan igual si alguna vez no coinciden).
 */
export class FunctionCall {
  constructor(
    readonly name: ExpressionFunctionName,
    private readonly values: readonly ReadonlyJson[],
    readonly environment: FunctionEnvironment,
  ) {}

  get argumentCount(): number {
    return this.values.length;
  }

  get limits(): Readonly<ExpressionLimits> {
    return this.environment.limits;
  }

  has(index: number): boolean {
    return index < this.values.length;
  }

  value(index: number): ReadonlyJson {
    return this.values[index] ?? null;
  }

  text(index: number): string {
    const value = this.value(index);
    return typeof value === 'string' ? value : this.mismatch(index, 'text', value);
  }

  number(index: number): number {
    const value = this.value(index);
    return typeof value === 'number' ? value : this.mismatch(index, 'number', value);
  }

  /** Copia segura de los elementos. */
  list(index: number): ReadonlyJson[] {
    const value = this.value(index);
    return isJsonList(value) ? listItems(value) : this.mismatch(index, 'list', value);
  }

  optionalText(index: number, fallback: string): string {
    return this.has(index) ? this.text(index) : fallback;
  }

  optionalNumber(index: number, fallback: number): number {
    return this.has(index) ? this.number(index) : fallback;
  }

  /** EXPR_FUNCTION_ERROR con `reason`. */
  fail(reason: string, argumentIndex: number | null = null, params: IssueParams = {}): never {
    throw new FunctionFailure('EXPR_FUNCTION_ERROR', { name: this.name, reason, ...params }, argumentIndex);
  }

  failWith(code: FunctionFailureCode, argumentIndex: number | null, params: IssueParams = {}): never {
    throw new FunctionFailure(code, { name: this.name, ...params }, argumentIndex);
  }

  mismatch(index: number, expected: ArgumentKind, value: ReadonlyJson): never {
    return this.failWith('EXPR_TYPE_MISMATCH', index, { index: index + 1, expected, actual: kindOf(value) });
  }
}

export type FunctionImplementation = (call: FunctionCall) => ReadonlyJson;
export type FunctionImplementations = Partial<Record<ExpressionFunctionName, FunctionImplementation>>;
