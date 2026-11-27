import { describe, expect, it } from 'vitest';

import { assertNever, type ExprNode, type ParsedTemplate } from './ast';
import * as api from './index';
import { SYNTAX_REASONS } from './issues';
import { DEFAULT_EXPRESSION_LIMITS } from './limits';
import { parseTemplate } from './template';

/** Forma impresa: cada operación entre paréntesis, así se ven precedencia y asociatividad. */
function print(node: ExprNode): string {
  switch (node.kind) {
    case 'literal':
      return typeof node.value === 'string' ? JSON.stringify(node.value) : String(node.value);
    case 'list':
      return `[${node.items.map(print).join(', ')}]`;
    case 'identifier':
      return node.name;
    case 'member':
      return `${print(node.object)}.${node.property}`;
    case 'index':
      return `${print(node.object)}[${print(node.index)}]`;
    case 'call':
      return `${node.callee}(${node.args.map(print).join(', ')})`;
    case 'unary':
      return `(${node.operator === 'not' ? 'not ' : '-'}${print(node.operand)})`;
    case 'binary':
      return `(${print(node.left)} ${node.operator} ${print(node.right)})`;
    case 'conditional':
      return `(${print(node.test)} ? ${print(node.consequent)} : ${print(node.alternate)})`;
    default:
      return assertNever(node);
  }
}

/** Texto tal cual; cada interpolación como ⟪expresión⟫, o ⟪✗⟫ si no parsea. */
function printTemplate(parsed: ParsedTemplate): string {
  return parsed.parts
    .map((part) => {
      if (part.kind === 'text') return part.value;
      return part.expression === null ? '⟪✗⟫' : `⟪${print(part.expression)}⟫`;
    })
    .join('');
}

function issueNames(parsed: ParsedTemplate): string[] {
  return parsed.issues.map((issue) =>
    issue.code === 'EXPR_SYNTAX' ? `syntax:${String(issue.params.reason)}` : issue.code,
  );
}

function expressionOf(source: string): ExprNode {
  const part = parseTemplate(source).parts.find((candidate) => candidate.kind === 'interpolation');
  if (part?.kind !== 'interpolation' || part.expression === null) throw new Error(`No parsea: ${source}`);
  return part.expression;
}

const UNSUPPORTED = 'EXPR_UNSUPPORTED_OPERATOR';

// [fuente, forma impresa, issues]
const TABLE: readonly (readonly [string, string, readonly string[]])[] = [
  // literales y accesos
  ['{{ 1 }}', '⟪1⟫', []],
  ['{{ 1.5 }}', '⟪1.5⟫', []],
  ['{{ 007 }}', '⟪7⟫', []],
  ["{{ 'a' }}", '⟪"a"⟫', []],
  ['{{ "a\\"b" }}', '⟪"a\\"b"⟫', []],
  ['{{ true }}', '⟪true⟫', []],
  ['{{ false }}', '⟪false⟫', []],
  ['{{ null }}', '⟪null⟫', []],
  ['{{ [] }}', '⟪[]⟫', []],
  ['{{ [1, "x", [2]] }}', '⟪[1, "x", [2]]⟫', []],
  ['{{ a }}', '⟪a⟫', []],
  ['{{ a.b.c }}', '⟪a.b.c⟫', []],
  ['{{ a[0] }}', '⟪a[0]⟫', []],
  ['{{ a["x"] }}', '⟪a["x"]⟫', []],
  ['{{ output.null }}', '⟪output.null⟫', []],
  ['{{ a.and.or.not.true }}', '⟪a.and.or.not.true⟫', []],
  ['{{ a[b[0]] }}', '⟪a[b[0]]⟫', []],
  ['{{ [1, [2, 3]][1][0] }}', '⟪[1, [2, 3]][1][0]⟫', []],
  ['{{ f() }}', '⟪f()⟫', []],
  ['{{ f(1, a + 1, [b]) }}', '⟪f(1, (a + 1), [b])⟫', []],
  ['{{ nodes.recibir_turno.output.email }}', '⟪nodes.recibir_turno.output.email⟫', []],
  ["{{ nodes['recibir_turno'].output }}", '⟪nodes["recibir_turno"].output⟫', []],
  // precedencia y asociatividad
  ['{{ 1 + 2 * 3 }}', '⟪(1 + (2 * 3))⟫', []],
  ['{{ (1 + 2) * 3 }}', '⟪((1 + 2) * 3)⟫', []],
  ['{{ 1 - 2 - 3 }}', '⟪((1 - 2) - 3)⟫', []],
  ['{{ 8 / 4 / 2 }}', '⟪((8 / 4) / 2)⟫', []],
  ['{{ 7 % 3 * 2 }}', '⟪((7 % 3) * 2)⟫', []],
  ['{{ -a }}', '⟪(-a)⟫', []],
  ['{{ - - a }}', '⟪(-(-a))⟫', []],
  ['{{ -a.b }}', '⟪(-a.b)⟫', []],
  ['{{ -2 * 3 }}', '⟪((-2) * 3)⟫', []],
  ['{{ not a }}', '⟪(not a)⟫', []],
  ['{{ not not a }}', '⟪(not (not a))⟫', []],
  ['{{ not a == b }}', '⟪((not a) == b)⟫', []],
  ['{{ a < b }}', '⟪(a < b)⟫', []],
  ['{{ a <= b }}', '⟪(a <= b)⟫', []],
  ['{{ a > b }}', '⟪(a > b)⟫', []],
  ['{{ a >= b }}', '⟪(a >= b)⟫', []],
  ['{{ a == b }}', '⟪(a == b)⟫', []],
  ['{{ a != b }}', '⟪(a != b)⟫', []],
  ['{{ a < b == c }}', '⟪((a < b) == c)⟫', []],
  ['{{ a + 1 < b * 2 }}', '⟪((a + 1) < (b * 2))⟫', []],
  ['{{ a and b or c }}', '⟪((a and b) or c)⟫', []],
  ['{{ a or b and c }}', '⟪(a or (b and c))⟫', []],
  ['{{ a and b and c }}', '⟪((a and b) and c)⟫', []],
  ['{{ a == 1 and b != 2 }}', '⟪((a == 1) and (b != 2))⟫', []],
  ['{{ a ?? b ?? c }}', '⟪((a ?? b) ?? c)⟫', []],
  ['{{ a or b ?? c }}', '⟪((a or b) ?? c)⟫', []],
  ['{{ a ? b : c }}', '⟪(a ? b : c)⟫', []],
  ['{{ a ? b : c ? d : e }}', '⟪(a ? b : (c ? d : e))⟫', []],
  ['{{ a ? b ? c : d : e }}', '⟪(a ? (b ? c : d) : e)⟫', []],
  ['{{ a ?? b ? c : d }}', '⟪((a ?? b) ? c : d)⟫', []],
  // plantillas
  ['Hola {{ a }}!', 'Hola ⟪a⟫!', []],
  ['{{ a }}{{ b }}', '⟪a⟫⟪b⟫', []],
  ['\\{{ a }}', '{{ a }}', []],
  ['x \\{{ y {{ a }}', 'x {{ y ⟪a⟫', []],
  ["{{ '}}' }}", '⟪"}}"⟫', []],
  ['{{ "a }} b" }} c', '⟪"a }} b"⟫ c', []],
  ['}} sola', '}} sola', []],
  ['{ a }', '{ a }', []],
  ['{{ a }} y {{ b + }}', '⟪a⟫ y ⟪✗⟫', ['syntax:unexpectedEnd']],
  // operadores de otros lenguajes: issue y se sigue como la sugerencia
  ['{{ a && b }}', '⟪(a and b)⟫', [UNSUPPORTED]],
  ['{{ a || b }}', '⟪(a or b)⟫', [UNSUPPORTED]],
  ['{{ !a }}', '⟪(not a)⟫', [UNSUPPORTED]],
  ['{{ a === b }}', '⟪(a == b)⟫', [UNSUPPORTED]],
  ['{{ a !== b }}', '⟪(a != b)⟫', [UNSUPPORTED]],
  ['{{ a = b }}', '⟪(a == b)⟫', [UNSUPPORTED]],
  ['{{ a?.b }}', '⟪a.b⟫', [UNSUPPORTED]],
  ['{{ !a && b }}', '⟪((not a) and b)⟫', [UNSUPPORTED, UNSUPPORTED]],
  // errores de sintaxis
  ['{{ a == b == c }}', '⟪✗⟫', ['syntax:chainedComparison']],
  ['{{ a < b < c }}', '⟪✗⟫', ['syntax:chainedComparison']],
  ['{{ a != b == c }}', '⟪✗⟫', ['syntax:chainedComparison']],
  ['{{ a.b() }}', '⟪✗⟫', ['syntax:callNotAllowed']],
  ['{{ f()() }}', '⟪✗⟫', ['syntax:callNotAllowed']],
  ['{{ (f)(1) }}', '⟪✗⟫', ['syntax:callNotAllowed']],
  ['{{ [1,] }}', '⟪✗⟫', ['syntax:trailingComma']],
  ['{{ f(1,) }}', '⟪✗⟫', ['syntax:trailingComma']],
  ['{{ ( }}', '⟪✗⟫', ['syntax:unexpectedEnd']],
  ['{{ (a }}', '⟪✗⟫', ['syntax:unexpectedEnd']],
  ['{{ a + }}', '⟪✗⟫', ['syntax:unexpectedEnd']],
  ['{{ a. }}', '⟪✗⟫', ['syntax:unexpectedEnd']],
  ['{{ a ? b }}', '⟪✗⟫', ['syntax:unexpectedEnd']],
  ['{{ [1, 2 }}', '⟪✗⟫', ['syntax:unexpectedEnd']],
  ['{{ a b }}', '⟪✗⟫', ['syntax:unexpectedToken']],
  ['{{ a) }}', '⟪✗⟫', ['syntax:unexpectedToken']],
  ['{{ and }}', '⟪✗⟫', ['syntax:unexpectedToken']],
  ['{{ a.1 }}', '⟪✗⟫', ['syntax:unexpectedToken']],
  ['{{ 1.2.3 }}', '⟪✗⟫', ['syntax:unexpectedToken']],
  ['{{ [,1] }}', '⟪✗⟫', ['syntax:unexpectedToken']],
  ["{{ 'abc }}", '⟪✗⟫', ['syntax:unterminatedString']],
  ["{{ 'a\\q' }}", '⟪✗⟫', ['syntax:invalidEscape']],
  ['{{ 1abc }}', '⟪✗⟫', ['syntax:invalidNumber']],
  ['{{ a # b }}', '⟪✗⟫', ['syntax:invalidCharacter']],
  ['{{ ñandú }}', '⟪✗⟫', ['syntax:invalidCharacter']],
  ['{{ a', '⟪✗⟫', ['syntax:unclosedInterpolation']],
  ['{{ }}', '⟪✗⟫', ['syntax:emptyInterpolation']],
  ['{{}}', '⟪✗⟫', ['syntax:emptyInterpolation']],
];

describe('parseTemplate: de fuente a forma impresa', () => {
  it('la tabla tiene al menos 60 filas', () => {
    expect(TABLE.length).toBeGreaterThanOrEqual(60);
  });

  it.each(TABLE)('%s', (source, printed, issues) => {
    const parsed = parseTemplate(source);
    expect(printTemplate(parsed)).toBe(printed);
    expect(issueNames(parsed)).toEqual(issues);
  });
});

describe('parseTemplate: tramos', () => {
  it('cada nodo tiene su tramo en la plantilla completa', () => {
    const node = expressionOf('Hola {{ a + b.c }}');
    expect(node).toMatchObject({
      kind: 'binary',
      span: { start: 8, end: 15 },
      left: { kind: 'identifier', span: { start: 8, end: 9 } },
      right: { kind: 'member', span: { start: 12, end: 15 }, propertySpan: { start: 14, end: 15 } },
    });
  });

  it('el tramo de una operación incluye los paréntesis de su operando, no los del nodo', () => {
    const node = expressionOf('{{ (a + b) * c }}');
    expect(node).toMatchObject({ kind: 'binary', operator: '*', span: { start: 3, end: 14 } });
    if (node.kind !== 'binary') throw new Error('esperaba binary');
    expect(node.left.span).toEqual({ start: 4, end: 9 });
  });

  it('llamadas, listas, índices y ternarios', () => {
    expect(expressionOf('{{ f(x, 1) }}')).toMatchObject({
      span: { start: 3, end: 10 },
      calleeSpan: { start: 3, end: 4 },
    });
    expect(expressionOf('{{ [1, 2] }}')).toMatchObject({ kind: 'list', span: { start: 3, end: 9 } });
    expect(expressionOf('{{ a[0] }}')).toMatchObject({ kind: 'index', span: { start: 3, end: 7 } });
    expect(expressionOf('{{ a ? b : c }}')).toMatchObject({
      kind: 'conditional',
      span: { start: 3, end: 12 },
    });
    expect(expressionOf('{{ not a }}')).toMatchObject({ kind: 'unary', span: { start: 3, end: 8 } });
  });

  it('las partes tienen tramo e innerSpan', () => {
    const parsed = parseTemplate('ab {{ x }} cd');
    expect(parsed.parts).toMatchObject([
      { kind: 'text', value: 'ab ', span: { start: 0, end: 3 } },
      { kind: 'interpolation', span: { start: 3, end: 10 }, innerSpan: { start: 5, end: 8 } },
      { kind: 'text', value: ' cd', span: { start: 10, end: 13 } },
    ]);
  });

  it('el escape cuenta en el tramo del texto, no en su valor', () => {
    expect(parseTemplate('a\\{{b').parts).toEqual([
      { kind: 'text', value: 'a{{b', span: { start: 0, end: 5 } },
    ]);
  });

  it.each([
    ['{{ a == b == c }}', 'chainedComparison', { start: 10, end: 12 }],
    ['{{ a.b() }}', 'callNotAllowed', { start: 3, end: 7 }],
    ['{{ [1,] }}', 'trailingComma', { start: 5, end: 6 }],
    ['{{ ( }}', 'unexpectedEnd', { start: 4, end: 4 }],
    ['{{ a b }}', 'unexpectedToken', { start: 5, end: 6 }],
    ["{{ 'abc }}", 'unterminatedString', { start: 3, end: 8 }],
    ["{{ 'a\\q' }}", 'invalidEscape', { start: 5, end: 7 }],
    ['{{ 1abc }}', 'invalidNumber', { start: 3, end: 7 }],
    ['{{ a # b }}', 'invalidCharacter', { start: 5, end: 6 }],
    ['x {{ a', 'unclosedInterpolation', { start: 2, end: 6 }],
    ['x {{  }} y', 'emptyInterpolation', { start: 2, end: 8 }],
  ])('%s: %s en %o', (source, reason, span) => {
    expect(parseTemplate(source).issues).toEqual([
      { code: 'EXPR_SYNTAX', severity: 'error', span, params: { reason } },
    ]);
  });

  it('un operador de otro lenguaje lleva operator, suggestion y su tramo', () => {
    expect(parseTemplate('{{ a && b }}').issues).toEqual([
      {
        code: 'EXPR_UNSUPPORTED_OPERATOR',
        severity: 'error',
        span: { start: 5, end: 7 },
        params: { operator: '&&', suggestion: 'and' },
      },
    ]);
  });

  it('los issues quedan en orden de posición', () => {
    const parsed = parseTemplate('{{ a b }} {{ c && d }} {{ ( }}');
    const starts = parsed.issues.map((issue) => issue.span.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
});

describe('parseTemplate: límites', () => {
  const nested = (levels: number): string => `{{ ${'('.repeat(levels - 1)}1${')'.repeat(levels - 1)} }}`;

  it('profundidad 32 parsea y 33 da EXPR_TOO_DEEP', () => {
    expect(parseTemplate(nested(32)).issues).toEqual([]);
    const tooDeep = parseTemplate(nested(33));
    expect(tooDeep.issues).toEqual([
      { code: 'EXPR_TOO_DEEP', severity: 'error', span: { start: 3, end: 68 }, params: { max: 32 } },
    ]);
    expect(printTemplate(tooDeep)).toBe('⟪✗⟫');
  });

  it('una cadena larga de operadores también cuenta como profundidad', () => {
    const chain = (terms: number) => `{{ ${Array.from({ length: terms }, () => '1').join(' + ')} }}`;
    expect(parseTemplate(chain(32)).issues).toEqual([]);
    expect(parseTemplate(chain(33)).issues.map((issue) => issue.code)).toEqual(['EXPR_TOO_DEEP']);
  });

  it('miles de paréntesis abiertos no agotan la pila', () => {
    const source = `{{ ${'('.repeat(4_900)}1 }}`;
    expect(parseTemplate(source).issues.map((issue) => issue.code)).toEqual(['EXPR_TOO_DEEP']);
  });

  it('maxDepth se puede bajar', () => {
    expect(parseTemplate('{{ -(-1) }}', { maxDepth: 2 }).issues.map((issue) => issue.code)).toEqual([
      'EXPR_TOO_DEEP',
    ]);
    expect(parseTemplate('{{ -1 }}', { maxDepth: 2 }).issues).toEqual([]);
  });

  it('101 interpolaciones dan EXPR_TOO_MANY_INTERPOLATIONS en la que sobra', () => {
    const template = (count: number) =>
      Array.from({ length: count }, (_, index) => `{{ a${index} }}`).join('');
    expect(parseTemplate(template(100)).issues).toEqual([]);
    const parsed = parseTemplate(template(101));
    const lastStart = template(100).length;
    expect(parsed.issues).toEqual([
      {
        code: 'EXPR_TOO_MANY_INTERPOLATIONS',
        severity: 'error',
        span: { start: lastStart, end: lastStart + '{{ a100 }}'.length },
        params: { max: 100, count: 101 },
      },
    ]);
    expect(parsed.parts.filter((part) => part.kind === 'interpolation')).toHaveLength(101);
  });

  it('más de 10 000 caracteres da EXPR_TOO_LONG sin recorrer la plantilla', () => {
    expect(parseTemplate('a'.repeat(10_000)).issues).toEqual([]);
    const parsed = parseTemplate(`{{ x }}${'a'.repeat(9_994)}`);
    expect(parsed.issues).toEqual([
      {
        code: 'EXPR_TOO_LONG',
        severity: 'error',
        span: { start: 0, end: 10_001 },
        params: { max: 10_000, length: 10_001 },
      },
    ]);
    expect(parsed.parts).toEqual([]);
  });

  it('un límite que no es un número ≥ 0 se ignora', () => {
    const limits = { maxDepth: -1, maxInterpolations: Number.NaN };
    expect(parseTemplate(nested(32), limits).issues).toEqual([]);
  });
});

describe('isSingleExpression', () => {
  it.each([
    ['{{ a }}', true],
    ['  {{ a }}  ', true],
    ['\n{{ a }}\t', true],
    ['{{ a +', true],
    ['x{{ a }}', false],
    ['{{ a }}{{ b }}', false],
    ['', false],
    ['texto', false],
    ['\\{{ a }}', false],
    ['{{ a }} \\{{', false],
  ])('%j → %s', (source, expected) => {
    expect(parseTemplate(source).isSingleExpression).toBe(expected);
  });
});

describe('contrato del paquete', () => {
  it('SYNTAX_REASONS tiene los valores y el orden de EXPRESSION_SYNTAX_REASONS (docs/12 §3.4)', () => {
    expect(SYNTAX_REASONS).toEqual([
      'invalidCharacter',
      'unterminatedString',
      'invalidEscape',
      'invalidNumber',
      'unexpectedToken',
      'unexpectedEnd',
      'unclosedInterpolation',
      'emptyInterpolation',
      'chainedComparison',
      'callNotAllowed',
      'trailingComma',
    ]);
  });

  it('DEFAULT_EXPRESSION_LIMITS tiene los valores de docs/12 §5.4 y no se puede modificar', () => {
    expect(DEFAULT_EXPRESSION_LIMITS).toEqual({
      maxTemplateLength: 10_000,
      maxDepth: 32,
      maxInterpolations: 100,
      maxSteps: 10_000,
      maxStringLength: 100_000,
      maxListLength: 10_000,
      maxResultLength: 1_000_000,
    });
    expect(Object.isFrozen(DEFAULT_EXPRESSION_LIMITS)).toBe(true);
  });

  it('index.ts expone exactamente los valores de docs/12 §5.5', () => {
    expect(Object.keys(api).sort()).toEqual(
      [
        'SYNTAX_REASONS',
        'EXPRESSION_ISSUE_CODES',
        'DEFAULT_EXPRESSION_LIMITS',
        'EXPRESSION_ROOTS',
        'CONTEXT_MEMBERS',
        'parseTemplate',
        'hasInterpolation',
        'collectNodeReferences',
        'analyzeTemplate',
        'EVALUATION_ERROR_CODES',
        'evaluateTemplate',
        'toTemplateText',
        'renameNodeKey',
        'describeTemplate',
        'formatNodeReference',
        'wrapInterpolation',
        'getCompletions',
        'EXPRESSION_LIBRARY_VERSION',
        'EXPRESSION_FUNCTION_NAMES',
        'FUNCTION_SIGNATURES',
      ].sort(),
    );
    expect(api.EXPRESSION_LIBRARY_VERSION).toBe(1);
    expect(api.EXPRESSION_ROOTS).toEqual(['nodes', 'vars', 'loop', 'execution', 'process']);
    expect(api.CONTEXT_MEMBERS).toEqual({
      execution: ['id', 'startedAt', 'test'],
      process: ['id', 'name'],
      loop: ['item', 'index'],
    });
  });
});
