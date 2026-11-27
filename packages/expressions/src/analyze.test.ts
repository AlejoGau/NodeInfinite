import { describe, expect, it } from 'vitest';

import { analyzeTemplate, EXPRESSION_ROOTS, type AnalysisOptions } from './analyze';
import { EXPRESSION_ISSUE_CODES, type ExpressionIssue, type ExpressionIssueCode } from './issues';
import { parseTemplate } from './template';

/** Como en un flujo sin contenedores: todas las raíces se conocen y `loop` no está disponible. */
const FLOW: AnalysisOptions = {
  knownRoots: EXPRESSION_ROOTS,
  allowedRoots: EXPRESSION_ROOTS.filter((root) => root !== 'loop'),
};

const issuesOf = (template: string, options: AnalysisOptions = FLOW): readonly ExpressionIssue[] =>
  analyzeTemplate(template, options).issues;

// Un caso por código: [código, plantilla, issue esperado]
const ONE_PER_CODE: Readonly<Record<ExpressionIssueCode, readonly [string, Partial<ExpressionIssue>]>> = {
  EXPR_SYNTAX: ['{{ a b }}', { span: { start: 5, end: 6 }, params: { reason: 'unexpectedToken' } }],
  EXPR_TOO_LONG: [
    `{{ x }}${' '.repeat(10_000)}`,
    { span: { start: 0, end: 10_007 }, params: { max: 10_000, length: 10_007 } },
  ],
  EXPR_TOO_DEEP: [`{{ ${'['.repeat(32)}1${']'.repeat(32)} }}`, { params: { max: 32 } }],
  EXPR_TOO_MANY_INTERPOLATIONS: ['{{ vars.a }}'.repeat(101), { params: { max: 100, count: 101 } }],
  EXPR_UNSUPPORTED_OPERATOR: [
    '{{ vars.a || vars.b }}',
    { span: { start: 10, end: 12 }, params: { operator: '||', suggestion: 'or' } },
  ],
  EXPR_UNKNOWN_FUNCTION: [
    '{{ mayusculas(vars.a) }}',
    { span: { start: 3, end: 13 }, params: { name: 'mayusculas' } },
  ],
  EXPR_ARGUMENT_COUNT: [
    "{{ upper('a', 'b') }}",
    { span: { start: 3, end: 18 }, params: { name: 'upper', min: 1, max: 1, got: 2 } },
  ],
  EXPR_ARGUMENT_TYPE: [
    '{{ upper(5) }}',
    { span: { start: 9, end: 10 }, params: { name: 'upper', index: 1, expected: 'text' } },
  ],
  EXPR_INVALID_TIMEZONE: [
    "{{ formatDate(execution.startedAt, 'HH:mm', 'Marte/Base') }}",
    { severity: 'warning', span: { start: 44, end: 56 }, params: { timezone: 'Marte/Base' } },
  ],
  EXPR_UNKNOWN_ROOT: ['{{ cliente.email }}', { span: { start: 3, end: 10 }, params: { name: 'cliente' } }],
  EXPR_ROOT_NOT_AVAILABLE: ['{{ loop.item }}', { span: { start: 3, end: 7 }, params: { name: 'loop' } }],
  EXPR_UNKNOWN_CONTEXT_MEMBER: [
    '{{ execution.fecha }}',
    { span: { start: 13, end: 18 }, params: { root: 'execution', member: 'fecha' } },
  ],
  EXPR_DYNAMIC_NODE_REFERENCE: [
    '{{ nodes[vars.clave].output }}',
    { span: { start: 3, end: 20 }, params: {} },
  ],
  EXPR_NODE_MEMBER_UNKNOWN: [
    '{{ nodes.recibir_turno.salida }}',
    { span: { start: 23, end: 29 }, params: { member: 'salida' } },
  ],
};

describe('analyzeTemplate: un caso por código', () => {
  it('cubre todos los EXPRESSION_ISSUE_CODES', () => {
    expect(Object.keys(ONE_PER_CODE).sort()).toEqual([...EXPRESSION_ISSUE_CODES].sort());
  });

  it.each(Object.entries(ONE_PER_CODE))('%s', (code, [template, expected]) => {
    const issues = issuesOf(template);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code, severity: 'error', ...expected });
  });
});

describe('analyzeTemplate: reglas', () => {
  it('una plantilla válida no tiene issues', () => {
    const template =
      "Hola {{ upper(nodes.recibir_turno.output.nombre ?? 'cliente') }}, {{ formatDate(execution.startedAt, 'dd/MM', 'UTC') }} " +
      '{{ nodes["recibir_turno"].status }} {{ vars.cualquiera.cosa }} {{ process.name }} {{ round(-2.5) }}';
    expect(issuesOf(template)).toEqual([]);
  });

  it('nodes solo, o con un índice que no es texto literal, es una referencia dinámica', () => {
    expect(issuesOf('{{ nodes }}').map((issue) => issue.code)).toEqual(['EXPR_DYNAMIC_NODE_REFERENCE']);
    expect(issuesOf('{{ nodes[0].output }}').map((issue) => issue.code)).toEqual([
      'EXPR_DYNAMIC_NODE_REFERENCE',
    ]);
  });

  it("nodes.<clave> sin miembro da member ''", () => {
    expect(issuesOf('{{ nodes.recibir_turno }}')).toMatchObject([
      { code: 'EXPR_NODE_MEMBER_UNKNOWN', span: { start: 3, end: 22 }, params: { member: '' } },
    ]);
    expect(issuesOf('{{ nodes.a[vars.x] }}')).toMatchObject([
      { code: 'EXPR_NODE_MEMBER_UNKNOWN', params: { member: '' } },
    ]);
    expect(issuesOf("{{ nodes.a['output'] }}")).toEqual([]);
  });

  it('dentro de un contenedor, loop es válido y sus miembros se revisan', () => {
    const inContainer = { knownRoots: EXPRESSION_ROOTS, allowedRoots: EXPRESSION_ROOTS };
    expect(issuesOf('{{ loop.item.nombre }} {{ loop.index }}', inContainer)).toEqual([]);
    expect(issuesOf('{{ loop.posicion }}', inContainer)).toMatchObject([
      { code: 'EXPR_UNKNOWN_CONTEXT_MEMBER', params: { root: 'loop', member: 'posicion' } },
    ]);
  });

  it('en un resumen de negocio solo existe parameters', () => {
    const summary = { knownRoots: ['parameters'], allowedRoots: ['parameters'] };
    expect(issuesOf('Enviar a {{ parameters.to }}', summary)).toEqual([]);
    expect(issuesOf('{{ nodes.a.output }}', summary).map((issue) => issue.code)).toEqual([
      'EXPR_UNKNOWN_ROOT',
    ]);
  });

  it.each([
    ["{{ round('2') }}", 1, 'number'],
    ['{{ length(true) }}', 1, 'textOrList'],
    ['{{ join(vars.l, 3) }}', 2, 'text'],
    ['{{ first(null) }}', 1, 'list'],
    ["{{ formatDate('ayer', 'dd') }}", 1, 'date'],
    ["{{ formatDate(execution.startedAt, 'dd hh') }}", 2, 'datePattern'],
    ['{{ formatDate(execution.startedAt, 5) }}', 2, 'datePattern'],
    ["{{ addDays(execution.startedAt, 1, ['UTC']) }}", 3, 'timezone'],
    ["{{ upper('a' + 1) + upper([1]) }}", 1, 'text'],
  ])('%s: argumento %i de tipo %s', (template, index, expected) => {
    expect(issuesOf(template)).toMatchObject([{ code: 'EXPR_ARGUMENT_TYPE', params: { index, expected } }]);
  });

  it('solo revisa los literales: lo que depende de los datos queda para la evaluación', () => {
    expect(
      issuesOf('{{ upper(vars.n) }} {{ round(vars.x, vars.d) }} {{ formatDate(vars.f, vars.p, vars.z) }}'),
    ).toEqual([]);
  });

  it('una zona literal válida no avisa', () => {
    expect(issuesOf("{{ addDays(execution.startedAt, 1, 'Europe/Madrid') }}")).toEqual([]);
  });

  it('las aridades fuera de rango no siguen revisando tipos', () => {
    expect(issuesOf('{{ now(1) }}')).toMatchObject([
      { code: 'EXPR_ARGUMENT_COUNT', params: { min: 0, max: 0, got: 1 } },
    ]);
  });

  it('una función desconocida no revisa sus argumentos como función, pero sí sus raíces', () => {
    expect(issuesOf('{{ hacer(cliente) }}').map((issue) => issue.code)).toEqual([
      'EXPR_UNKNOWN_FUNCTION',
      'EXPR_UNKNOWN_ROOT',
    ]);
  });

  it('suma los issues de sintaxis y sigue con las interpolaciones que parsean', () => {
    expect(issuesOf('{{ a b }} {{ cliente }}').map((issue) => issue.code)).toEqual([
      'EXPR_SYNTAX',
      'EXPR_UNKNOWN_ROOT',
    ]);
  });

  it('acepta una plantilla ya parseada y devuelve las referencias', () => {
    const parsed = parseTemplate('{{ nodes.a.output.x }} {{ nodes.b.status }}');
    const analysis = analyzeTemplate(parsed, FLOW);
    expect(analysis.parsed).toBe(parsed);
    expect(analysis.nodeReferences.map((reference) => reference.key)).toEqual(['a', 'b']);
  });

  it('los límites se pueden pasar al analizar un texto', () => {
    const analysis = analyzeTemplate('{{ vars.a }}{{ vars.b }}', {
      ...FLOW,
      limits: { maxInterpolations: 1 },
    });
    expect(analysis.issues.map((issue) => issue.code)).toEqual(['EXPR_TOO_MANY_INTERPOLATIONS']);
  });
});
