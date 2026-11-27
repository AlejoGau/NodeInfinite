import { describe, expect, it } from 'vitest';

import { evaluateTemplate, type EvaluationContext } from './evaluate';
import {
  EXPRESSION_FUNCTION_NAMES,
  FUNCTION_SIGNATURES,
  type ExpressionFunctionName,
} from './functions/index';
import { parseTemplate } from './template';
import type { ReadonlyJson } from './values';

const context: EvaluationContext = {
  roots: {
    vars: {
      nombre: 'ana maría',
      lista: [3, 1, 2],
      vacia: [],
      objeto: { a: 1 },
      objetoVacio: {},
      mezcla: [1, 'a'],
    },
  },
  now: '2026-11-26T12:00:00.000Z',
  timezone: 'America/Argentina/Buenos_Aires',
  locale: 'es-AR',
};

function run(expression: string, overrides: Partial<EvaluationContext> = {}) {
  return evaluateTemplate(parseTemplate(`{{ ${expression} }}`), { ...context, ...overrides });
}

type Case = readonly [string, ReadonlyJson];

/** Ejemplos que devuelven un valor, agrupados por función. */
const EXAMPLES: Readonly<Record<ExpressionFunctionName, readonly Case[]>> = {
  upper: [
    ["upper('hola')", 'HOLA'],
    ["upper('ñandú')", 'ÑANDÚ'],
  ],
  lower: [["lower('HoLa')", 'hola']],
  trim: [
    ["trim('  a b  ')", 'a b'],
    ["trim('\\n\\t x \\n')", 'x'],
  ],
  capitalize: [
    ['capitalize(vars.nombre)', 'Ana maría'],
    ["capitalize('ÉMILE')", 'Émile'],
    ["capitalize('')", ''],
  ],
  replace: [
    ["replace('a-b-c', '-', '+')", 'a+b+c'],
    ["replace('1.5.0', '.', ',')", '1,5,0'],
    ["replace('(a)', '(a)', '[$&]')", '[$&]'],
    ["replace('abc', '', 'x')", 'abc'],
  ],
  split: [
    ["split('a,b,,c', ',')", ['a', 'b', '', 'c']],
    ["split('sin', ',')", ['sin']],
    ["split('a😀b', '')", ['a', '😀', 'b']],
  ],
  contains: [
    ["contains('turno confirmado', 'firma')", true],
    ["contains('turno', 'Turno')", false],
    ['contains(vars.lista, 2)', true],
    ["contains(vars.lista, '2')", false],
    ['contains([[1], [2]], [2])', true],
  ],
  startsWith: [
    ["startsWith('turno-12', 'turno')", true],
    ["startsWith('turno-12', '12')", false],
  ],
  endsWith: [
    ["endsWith('foto.png', '.png')", true],
    ["endsWith('foto.png', '.jpg')", false],
  ],
  text: [
    ['text(12.5)', '12.5'],
    ['text(null)', ''],
    ['text(true)', 'true'],
    ['text(vars.objeto)', '{"a":1}'],
  ],
  number: [
    ["number('12.5')", 12.5],
    ["number(' -3 ')", -3],
    ["number('.5')", 0.5],
    ['number(7)', 7],
  ],
  round: [
    ['round(2.5)', 3],
    ['round(-2.5)', -3],
    ['round(1.005, 2)', 1.01],
    ['round(1234.5678, 1)', 1234.6],
    ['round(-0.4)', 0],
  ],
  floor: [
    ['floor(2.7)', 2],
    ['floor(-2.1)', -3],
  ],
  ceil: [
    ['ceil(2.1)', 3],
    ['ceil(-0.5)', 0],
  ],
  abs: [
    ['abs(-4)', 4],
    ['abs(4)', 4],
  ],
  min: [
    ['min(3, 1, 2)', 1],
    ['min(vars.lista)', 1],
    ['min(vars.vacia)', null],
  ],
  max: [
    ['max(3, 1, 2)', 3],
    ['max(vars.lista)', 3],
    ['max(-1, -5)', -1],
  ],
  length: [
    ["length('hola')", 4],
    ['length(vars.lista)', 3],
    ["length('😀')", 2],
  ],
  first: [
    ['first(vars.lista)', 3],
    ['first(vars.vacia)', null],
  ],
  last: [
    ['last(vars.lista)', 2],
    ['last(vars.vacia)', null],
  ],
  join: [
    ['join(vars.lista)', '3, 1, 2'],
    ["join(['a', null, true], '/')", 'a//true'],
    ['join(vars.vacia)', ''],
  ],
  isEmpty: [
    ['isEmpty(null)', true],
    ["isEmpty('')", true],
    ['isEmpty(vars.vacia)', true],
    ['isEmpty(vars.objetoVacio)', true],
    ['isEmpty(0)', false],
    ["isEmpty(' ')", false],
    ['isEmpty(vars.objeto)', false],
  ],
  now: [['now()', '2026-11-26T12:00:00.000Z']],
  formatDate: [
    [
      'formatDate("2026-11-26T12:00:00Z", "EEEE d \'de\' MMMM, HH:mm", "America/Argentina/Buenos_Aires")',
      'jueves 26 de noviembre, 09:00',
    ],
    ["formatDate('2026-11-26T12:00:00Z', 'dd/MM/yyyy')", '26/11/2026'],
    ["formatDate('2026-03-05T07:08:09Z', 'd/M/yy H:mm:ss', 'UTC')", '5/3/26 7:08:09'],
    ["formatDate('2026-11-26T12:00:00Z', 'HH:mm', 'Asia/Kolkata')", '17:30'],
    [`formatDate('2026-11-26T12:00:00Z', "HH 'hs'", 'UTC')`, '12 hs'],
    [`formatDate('2026-11-26T12:00:00Z', "HH 'o''clock'", 'UTC')`, "12 o'clock"],
    [`formatDate('2026-11-26T12:00:00Z', "''HH''", 'UTC')`, "'12'"],
    ["formatDate('2026-11-26', 'EEEE dd', 'Europe/Madrid')", 'jueves 26'],
    ["formatDate('2026-11-26T12:00:00-03:00', 'HH:mm', 'UTC')", '15:00'],
    ["formatDate('2026-11-26T12:00:00+0530', 'HH:mm', 'UTC')", '06:30'],
  ],
  addDays: [
    ['addDays("2026-03-28T10:00:00Z", 1, "Europe/Madrid")', '2026-03-29T09:00:00.000Z'],
    ["addDays('2026-10-24T10:00:00Z', 1, 'Europe/Madrid')", '2026-10-25T11:00:00.000Z'],
    ["addDays('2026-11-26T12:00:00Z', -30)", '2026-10-27T12:00:00.000Z'],
    ["addDays('2026-11-26', 1)", '2026-11-27T03:00:00.000Z'],
    ["addDays('2026-03-28T01:30:00Z', 1, 'Europe/Madrid')", '2026-03-29T01:30:00.000Z'],
  ],
  addHours: [
    ['addHours("2026-03-28T10:00:00Z", 24)', '2026-03-29T10:00:00.000Z'],
    ["addHours('2026-11-26T12:00:00Z', 1.5)", '2026-11-26T13:30:00.000Z'],
    ["addHours('2026-11-26', 2)", '2026-11-26T05:00:00.000Z'],
  ],
  addMinutes: [
    ["addMinutes('2026-11-26T12:00:00Z', 90)", '2026-11-26T13:30:00.000Z'],
    ["addMinutes('2026-11-26T12:00:00.250Z', -1)", '2026-11-26T11:59:00.250Z'],
  ],
};

describe('funciones', () => {
  it('cubren las 27 de EXPRESSION_FUNCTION_NAMES, todas con firma', () => {
    expect(EXPRESSION_FUNCTION_NAMES).toHaveLength(27);
    expect(Object.keys(EXAMPLES).sort()).toEqual([...EXPRESSION_FUNCTION_NAMES].sort());
    expect(Object.keys(FUNCTION_SIGNATURES).sort()).toEqual([...EXPRESSION_FUNCTION_NAMES].sort());
  });

  const cases = Object.entries(EXAMPLES).flatMap(([name, examples]) =>
    examples.map(([expression, expected]) => [name, expression, expected] as const),
  );

  it.each(cases)('%s: %s', (_name, expression, expected) => {
    expect(run(expression)).toEqual({ ok: true, value: expected });
  });
});

describe('errores de las funciones', () => {
  it.each([
    ["number('abc')", 'EXPR_FUNCTION_ERROR', 'notANumber'],
    ["number('1,5')", 'EXPR_FUNCTION_ERROR', 'notANumber'],
    ['number(true)', 'EXPR_FUNCTION_ERROR', 'notANumber'],
    ['round(1.5, 11)', 'EXPR_FUNCTION_ERROR', 'invalidDecimals'],
    ['round(1.5, 0.5)', 'EXPR_FUNCTION_ERROR', 'invalidDecimals'],
    ["formatDate('2026-11-26T12:00:00Z', 'dd/MM/yyyy hh')", 'EXPR_FUNCTION_ERROR', 'invalidPattern'],
    ["formatDate('2026-11-26T12:00:00Z', 'MMM')", 'EXPR_FUNCTION_ERROR', 'invalidPattern'],
    ["formatDate('2026-11-26T12:00:00Z', 'HH \\'sin cerrar')", 'EXPR_FUNCTION_ERROR', 'invalidPattern'],
    ["formatDate('2026-11-26T12:00:00Z', 'HH', 'Marte/Base')", 'EXPR_FUNCTION_ERROR', 'invalidTimezone'],
    ["addDays('2026-11-26T12:00:00Z', 1.5)", 'EXPR_FUNCTION_ERROR', 'notInteger'],
  ])('%s → %s (%s)', (expression, code, reason) => {
    expect(run(expression)).toMatchObject({ ok: false, error: { code, params: { reason } } });
  });

  it.each([
    "formatDate('26/11/2026', 'dd')",
    "formatDate('2026-11-26T12:00:00', 'dd')",
    "formatDate('2026-02-30', 'dd')",
    "formatDate('2026-13-01', 'dd')",
    "formatDate('2026-11-26T24:00:00Z', 'dd')",
    "formatDate('0000-01-01', 'dd')",
    "formatDate('2026-11-26T12:00:00+25:00', 'dd')",
    "addHours('2026-11-26T12:00:00Z', 100000000)",
    "addDays('2026-11-26T12:00:00Z', 1000000000000000)",
  ])('%s → EXPR_INVALID_DATE', (expression) => {
    expect(run(expression)).toMatchObject({ ok: false, error: { code: 'EXPR_INVALID_DATE' } });
  });

  it.each([
    ['upper(1)', { index: 1, expected: 'text', actual: 'number' }],
    ['upper(null)', { index: 1, expected: 'text', actual: 'null' }],
    ["join('a')", { index: 1, expected: 'list', actual: 'text' }],
    ['length(5)', { index: 1, expected: 'textOrList', actual: 'number' }],
    ["contains('abc', 1)", { index: 2, expected: 'text', actual: 'number' }],
    ['min(5)', { index: 1, expected: 'list', actual: 'number' }],
    ["min(1, 'a')", { index: 2, expected: 'number', actual: 'text' }],
    ['min(vars.mezcla)', { index: 1, expected: 'number', actual: 'text' }],
    ["addDays('2026-11-26', '1')", { index: 2, expected: 'number', actual: 'text' }],
  ])('%s → EXPR_TYPE_MISMATCH', (expression, params) => {
    expect(run(expression)).toMatchObject({ ok: false, error: { code: 'EXPR_TYPE_MISMATCH', params } });
  });

  it('una zona de contexto inválida falla en la llamada, no en un argumento', () => {
    expect(run("formatDate('2026-11-26T12:00:00Z', 'HH')", { timezone: 'Nada/Nada' })).toMatchObject({
      ok: false,
      error: {
        code: 'EXPR_FUNCTION_ERROR',
        params: { reason: 'invalidTimezone' },
        span: { start: 3, end: 43 },
      },
    });
  });

  it('addHours con un instante no necesita la zona del contexto', () => {
    expect(run("addHours('2026-11-26T12:00:00Z', 1)", { timezone: 'Nada/Nada' })).toEqual({
      ok: true,
      value: '2026-11-26T13:00:00.000Z',
    });
  });

  it('un locale mal formado solo falla si el patrón usa nombres', () => {
    expect(run("formatDate('2026-11-26T12:00:00Z', 'dd', 'UTC')", { locale: '!!' })).toEqual({
      ok: true,
      value: '26',
    });
    expect(run("formatDate('2026-11-26T12:00:00Z', 'MMMM', 'UTC')", { locale: '!!' })).toMatchObject({
      ok: false,
      error: { code: 'EXPR_FUNCTION_ERROR', params: { reason: 'invalidLocale' } },
    });
  });

  it('los nombres salen del locale del contexto', () => {
    expect(run("formatDate('2026-11-26T12:00:00Z', 'EEEE d MMMM', 'UTC')", { locale: 'en-US' })).toEqual({
      ok: true,
      value: 'Thursday 26 November',
    });
  });

  it('replace calcula el largo antes de armar el texto', () => {
    const result = evaluateTemplate(parseTemplate("{{ replace('aaaa', 'a', 'xxxxx') }}"), context, {
      limits: { maxStringLength: 10 },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'EXPR_STRING_TOO_LONG', params: { max: 10 } } });
  });

  it('join y text cortan apenas superan maxStringLength', () => {
    const limits = { maxStringLength: 4 };
    for (const expression of ["join(['ab', 'cd'])", 'text([1, 2, 3])']) {
      const result = evaluateTemplate(parseTemplate(`{{ ${expression} }}`), context, { limits });
      expect(result).toMatchObject({ ok: false, error: { code: 'EXPR_STRING_TOO_LONG' } });
    }
  });

  it('split respeta maxListLength', () => {
    const result = evaluateTemplate(parseTemplate("{{ split('a,b,c', ',') }}"), context, {
      limits: { maxListLength: 2 },
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'EXPR_RESULT_TOO_LARGE', params: { limit: 'listLength' } },
    });
  });

  it('min y max con 20 argumentos funcionan y con 21 no', () => {
    const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1).join(', ');
    expect(run(`max(${numbers(20)})`)).toEqual({ ok: true, value: 20 });
    expect(run(`max(${numbers(21)})`)).toMatchObject({
      ok: false,
      error: { params: { reason: 'argumentCount' } },
    });
  });

  it('min de una lista enorme no desborda los argumentos', () => {
    const huge = Array.from({ length: 200_000 }, (_, index) => index);
    const result = evaluateTemplate(parseTemplate('{{ min(vars.huge) }}'), {
      ...context,
      roots: { vars: { huge } },
    });
    expect(result).toEqual({ ok: true, value: 0 });
  });

  it('el error de un argumento apunta a ese argumento', () => {
    expect(run("formatDate('mal', 'dd')")).toMatchObject({ error: { span: { start: 14, end: 19 } } });
  });
});
