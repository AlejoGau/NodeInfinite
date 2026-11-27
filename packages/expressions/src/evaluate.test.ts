import { describe, expect, it } from 'vitest';

import { evaluateTemplate, type EvaluationContext, type EvaluationOptions } from './evaluate';
import type { ExpressionLimits } from './limits';
import type { Span } from './span';
import { parseTemplate } from './template';
import type { ReadonlyJson } from './values';

const roots = {
  nodes: {
    recibir_turno: {
      status: 'succeeded',
      output: {
        nombre: 'Ana',
        edad: 30,
        cero: 0,
        nada: null,
        tags: ['vip', 'nuevo'],
        items: [{ precio: 10 }, { precio: 5 }],
        cliente: { email: 'ana@example.com' },
      },
    },
  },
  vars: {
    iva: 0.21,
    nombre: 'Ana',
    texto: '',
    verdadero: true,
    lista: [1, 2, 3],
    objeto: { a: 1, b: [1, 2] },
    mismoObjeto: { b: [1, 2], a: 1 },
    objetoVacio: {},
    enorme: 1e308,
  },
  execution: { id: 'exe_1', startedAt: '2026-11-26T12:00:00.000Z', test: false },
  process: { id: 'proc_1', name: 'Turnos' },
} satisfies Record<string, ReadonlyJson>;

const context: EvaluationContext = {
  roots,
  now: '2026-11-26T12:00:00.000Z',
  timezone: 'America/Argentina/Buenos_Aires',
  locale: 'es-AR',
};

function evaluate(source: string, options?: EvaluationOptions) {
  return evaluateTemplate(parseTemplate(source), context, options);
}

// [plantilla, valor esperado]
const VALUES: readonly (readonly [string, ReadonlyJson])[] = [
  // una sola expresión conserva el tipo
  ['{{ 1 }}', 1],
  ["{{ 'a' }}", 'a'],
  ['{{ true }}', true],
  ['{{ null }}', null],
  ["{{ [1, 'a'] }}", [1, 'a']],
  ['  {{ 42 }}  ', 42],
  ['\n{{ false }}\t', false],
  ['{{ vars.objeto }}', { a: 1, b: [1, 2] }],
  ['{{ vars.lista }}', [1, 2, 3]],
  ['{{ nodes.recibir_turno.output.edad }}', 30],
  // con texto alrededor, el resultado es texto (toTemplateText)
  ['n: {{ 1 }}', 'n: 1'],
  ['{{ 1 }}{{ 2 }}', '12'],
  ['x{{ null }}y', 'xy'],
  ['{{ true }}!', 'true!'],
  ["l={{ [1, 'a'] }}", 'l=[1,"a"]'],
  ['o={{ vars.objeto }}', 'o={"a":1,"b":[1,2]}'],
  ['= {{ 0.1 + 0.2 }}', '= 0.30000000000000004'],
  ['Hola {{ nodes.recibir_turno.output.nombre }}', 'Hola Ana'],
  ['', ''],
  ['solo texto', 'solo texto'],
  ['\\{{ a }}', '{{ a }}'],
  // lo que falta es null
  ['{{ vars.noExiste }}', null],
  ['{{ vars.noExiste.mas.profundo }}', null],
  ['{{ nodes.recibir_turno.output.nada }}', null],
  ['{{ nodes.otro_nodo.output }}', null],
  ['{{ vars.nombre.length }}', null],
  ['{{ vars.lista.length }}', null],
  ['{{ null.x }}', null],
  ['{{ (1).x }}', null],
  // índices
  ['{{ vars.lista[0] }}', 1],
  ['{{ vars.lista[2] }}', 3],
  ['{{ vars.lista[3] }}', null],
  ['{{ vars.lista[-1] }}', null],
  ['{{ vars.lista[1.5] }}', null],
  ["{{ vars.lista['0'] }}", null],
  ["{{ vars.objeto['a'] }}", 1],
  ["{{ vars['iva'] }}", 0.21],
  ['{{ vars.nombre[0] }}', null],
  ['{{ vars.objeto[0] }}', null],
  ['{{ nodes["recibir_turno"].output.edad }}', 30],
  ['{{ nodes.recibir_turno.output.items[1].precio }}', 5],
  ['{{ nodes.recibir_turno.output.tags[vars.lista[0]] }}', 'nuevo'],
  // igualdad JSON en profundidad
  ['{{ 1 == 1 }}', true],
  ["{{ 1 == '1' }}", false],
  ['{{ null == null }}', true],
  ['{{ [1, [2]] == [1, [2]] }}', true],
  ['{{ [1, 2] == [2, 1] }}', false],
  ['{{ vars.objeto == vars.mismoObjeto }}', true],
  ['{{ vars.objeto != vars.mismoObjeto }}', false],
  ['{{ vars.objeto == vars.lista }}', false],
  ['{{ 0 == false }}', false],
  ["{{ '' == null }}", false],
  ['{{ vars.noExiste == null }}', true],
  // comparaciones
  ['{{ 2 < 3 }}', true],
  ['{{ 3 <= 3 }}', true],
  ['{{ 10 >= 9 }}', true],
  ["{{ 'b' > 'a' }}", true],
  ["{{ 'B' < 'a' }}", true],
  ["{{ '2026-01-02' > '2026-01-01' }}", true],
  // aritmética
  ['{{ 1 + 2 * 3 }}', 7],
  ['{{ (1 + 2) * 3 }}', 9],
  ['{{ 10 / 4 }}', 2.5],
  ['{{ 7 % 3 }}', 1],
  ['{{ -7 % 3 }}', -1],
  ['{{ -(2) }}', -2],
  ['{{ 100 * vars.iva }}', 21],
  // concatenación
  ["{{ 'a' + 'b' }}", 'ab'],
  ["{{ 'n' + 1 }}", 'n1'],
  ["{{ 1 + 'n' }}", '1n'],
  ["{{ 'x' + null }}", 'x'],
  ["{{ 'l' + [1, 2] }}", 'l[1,2]'],
  ["{{ 'b' + true }}", 'btrue'],
  ["{{ 'o' + vars.objeto }}", 'o{"a":1,"b":[1,2]}'],
  // verdad, and, or, not
  ['{{ not 0 }}', true],
  ["{{ not '' }}", true],
  ['{{ not [] }}', true],
  ['{{ not null }}', true],
  ['{{ not vars.objetoVacio }}', false],
  ['{{ not [0] }}', false],
  ["{{ 'a' and 1 }}", true],
  ["{{ 0 or '' }}", false],
  ["{{ 0 or 'x' }}", true],
  // cortocircuito
  ['{{ false and 1 / 0 }}', false],
  ['{{ true or 1 / 0 }}', true],
  ["{{ vars.verdadero ? 'sí' : 1 / 0 }}", 'sí'],
  // ??
  ["{{ vars.noExiste ?? 'def' }}", 'def'],
  ["{{ vars.texto ?? 'def' }}", ''],
  ['{{ nodes.recibir_turno.output.cero ?? 5 }}', 0],
  ['{{ null ?? null ?? 3 }}', 3],
  ['{{ 1 ?? 1 / 0 }}', 1],
  // ternario
  ["{{ [] ? 'v' : 'f' }}", 'f'],
  ["{{ vars.objetoVacio ? 'v' : 'f' }}", 'v'],
  ['{{ 0 ? 1 : 2 ? 3 : 4 }}', 3],
  ["{{ nodes.recibir_turno.status == 'succeeded' ? 'ok' : 'no' }}", 'ok'],
  // contexto y funciones
  ['{{ execution.id }}', 'exe_1'],
  ['{{ process.name }}', 'Turnos'],
  ['{{ upper(vars.nombre) }}', 'ANA'],
  ['{{ length(nodes.recibir_turno.output.tags) }}', 2],
];

type ErrorRow = readonly [string, string, Span, Partial<ExpressionLimits>?];

// [plantilla, código, tramo, límites]
const ERRORS: readonly ErrorRow[] = [
  ['{{ 1 + true }}', 'EXPR_TYPE_MISMATCH', { start: 3, end: 11 }],
  ["{{ 1 < 'a' }}", 'EXPR_TYPE_MISMATCH', { start: 3, end: 10 }],
  ['{{ null < 1 }}', 'EXPR_TYPE_MISMATCH', { start: 3, end: 11 }],
  ['{{ [1] + [2] }}', 'EXPR_TYPE_MISMATCH', { start: 3, end: 12 }],
  ["{{ -'a' }}", 'EXPR_TYPE_MISMATCH', { start: 3, end: 7 }],
  ["{{ 'a' * 2 }}", 'EXPR_TYPE_MISMATCH', { start: 3, end: 10 }],
  ['x {{ vars.nombre - 1 }}', 'EXPR_TYPE_MISMATCH', { start: 5, end: 20 }],
  ['{{ 1 / 0 }}', 'EXPR_DIVISION_BY_ZERO', { start: 3, end: 8 }],
  ['{{ 1 % 0 }}', 'EXPR_DIVISION_BY_ZERO', { start: 3, end: 8 }],
  ['{{ vars.enorme * 10 }}', 'EXPR_NOT_FINITE', { start: 3, end: 19 }],
  ['{{ vars.enorme + vars.enorme }}', 'EXPR_NOT_FINITE', { start: 3, end: 28 }],
  ['{{ desconocido }}', 'EXPR_UNKNOWN_ROOT', { start: 3, end: 14 }],
  ['{{ inventada(1) }}', 'EXPR_UNKNOWN_FUNCTION', { start: 3, end: 12 }],
  ['{{ upper(1) }}', 'EXPR_TYPE_MISMATCH', { start: 9, end: 10 }],
  ['{{ upper() }}', 'EXPR_FUNCTION_ERROR', { start: 3, end: 10 }],
  ["{{ number('abc') }}", 'EXPR_FUNCTION_ERROR', { start: 10, end: 15 }],
  ["{{ addDays('ayer', 1) }}", 'EXPR_INVALID_DATE', { start: 11, end: 17 }],
  ['{{ a && b }}', 'EXPR_HAS_ISSUES', { start: 5, end: 7 }],
  ['{{ ( }}', 'EXPR_HAS_ISSUES', { start: 4, end: 4 }],
  ['{{ 1 + 2 + 3 }}', 'EXPR_STEP_LIMIT', { start: 11, end: 12 }, { maxSteps: 4 }],
  ['{{ 1 }} {{ 2 }}', 'EXPR_STEP_LIMIT', { start: 11, end: 12 }, { maxSteps: 1 }],
  ["{{ 'abc' + 'def' }}", 'EXPR_STRING_TOO_LONG', { start: 3, end: 16 }, { maxStringLength: 5 }],
  ['{{ [1, 2, 3] }}', 'EXPR_RESULT_TOO_LARGE', { start: 3, end: 12 }, { maxListLength: 2 }],
  ["{{ 'abcdef' }}", 'EXPR_RESULT_TOO_LARGE', { start: 0, end: 14 }, { maxResultLength: 5 }],
  ["ab{{ 'cdef' }}", 'EXPR_RESULT_TOO_LARGE', { start: 2, end: 14 }, { maxResultLength: 5 }],
];

describe('evaluateTemplate: semántica', () => {
  it('la tabla cubre al menos 80 filas', () => {
    expect(VALUES.length + ERRORS.length).toBeGreaterThanOrEqual(80);
  });

  it.each(VALUES)('%s', (source, expected) => {
    expect(evaluate(source)).toEqual({ ok: true, value: expected });
  });

  const errorRows = ERRORS.map(([source, code, span, limits = {}]) => [source, code, span, limits] as const);

  it.each(errorRows)('%s → %s', (source, code, span, limits) => {
    const result = evaluate(source, { limits });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe(code);
    expect(result.error.span).toEqual(span);
  });
});

describe('evaluateTemplate: detalles', () => {
  it('-0 no aparece en los resultados', () => {
    const result = evaluate('{{ 0 * -1 }}');
    expect(result.ok && Object.is(result.value, 0)).toBe(true);
  });

  it("options.as = 'text' fuerza texto también con una sola interpolación", () => {
    expect(evaluate('{{ 5 }}', { as: 'text' })).toEqual({ ok: true, value: '5' });
    expect(evaluate(' {{ [1] }} ', { as: 'text' })).toEqual({ ok: true, value: ' [1] ' });
    expect(evaluate('{{ null }}', { as: 'text' })).toEqual({ ok: true, value: '' });
  });

  it('devuelve una copia: el resultado no comparte objetos con las raíces', () => {
    const result = evaluate('{{ vars.objeto }}');
    expect(result.ok && result.value).not.toBe(roots.vars.objeto);
    expect(result).toEqual({ ok: true, value: roots.vars.objeto });
  });

  it('los parámetros de los errores dicen qué pasó', () => {
    expect(evaluate('{{ 1 + true }}')).toMatchObject({
      error: { params: { operator: '+', left: 'number', right: 'boolean' } },
    });
    expect(evaluate('{{ upper(1) }}')).toMatchObject({
      error: { params: { name: 'upper', index: 1, expected: 'text', actual: 'number' } },
    });
    expect(evaluate('{{ upper() }}')).toMatchObject({
      error: { params: { name: 'upper', reason: 'argumentCount', min: 1, max: 1, got: 0 } },
    });
    expect(evaluate('{{ a && b }}')).toMatchObject({
      error: { params: { count: 1, issue: 'EXPR_UNSUPPORTED_OPERATOR' } },
    });
    expect(evaluate('{{ [1, 2, 3] }}', { limits: { maxListLength: 2 } })).toMatchObject({
      error: { params: { limit: 'listLength', max: 2 } },
    });
  });

  it('los pasos se cuentan en toda la plantilla y el límite exacto alcanza', () => {
    expect(evaluate('{{ 1 + 2 + 3 }}', { limits: { maxSteps: 5 } }).ok).toBe(true);
    expect(evaluate('{{ 1 }} {{ 2 }}', { limits: { maxSteps: 2 } }).ok).toBe(true);
  });

  it('el cortocircuito no cuenta los pasos que no evalúa', () => {
    expect(evaluate('{{ false and (1 + 2 + 3 + 4) }}', { limits: { maxSteps: 3 } }).ok).toBe(true);
  });

  it('una plantilla sin issues pero con una interpolación rota (armada a mano) da EXPR_HAS_ISSUES', () => {
    const parsed = parseTemplate('{{ ( }}');
    const result = evaluateTemplate({ ...parsed, issues: [] }, context);
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'EXPR_HAS_ISSUES', span: { start: 0, end: 7 } },
    });
  });

  it('una plantilla demasiado larga no se evalúa', () => {
    expect(evaluate('a'.repeat(10_001))).toMatchObject({ ok: false, error: { code: 'EXPR_HAS_ISSUES' } });
  });

  it('una raíz que falta en el contexto da EXPR_UNKNOWN_ROOT, no un global', () => {
    const withoutProcess = { ...context, roots: { vars: {} } };
    expect(evaluateTemplate(parseTemplate('{{ process }}'), withoutProcess)).toMatchObject({
      ok: false,
      error: { code: 'EXPR_UNKNOWN_ROOT', params: { name: 'process' } },
    });
  });
});
