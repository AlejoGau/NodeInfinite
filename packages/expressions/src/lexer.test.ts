import { describe, expect, it } from 'vitest';

import { isIdentifierName, quoteStringLiteral, tokenize, type Token } from './lexer';

const lex = (source: string) => tokenize(source, 0, source.length);

function shapes(tokens: readonly Token[]): string[] {
  return tokens.map((token) => (token.kind === 'end' ? 'end' : `${token.kind}:${String(token.value)}`));
}

describe('tokenize', () => {
  it('reconoce números, textos, nombres y signos', () => {
    const { tokens, issues, error } = lex(`a.b[0] + 'x' >= 1.25 ?? c`);
    expect(error).toBeNull();
    expect(issues).toEqual([]);
    expect(shapes(tokens)).toEqual([
      'name:a',
      'punctuator:.',
      'name:b',
      'punctuator:[',
      'number:0',
      'punctuator:]',
      'punctuator:+',
      'string:x',
      'punctuator:>=',
      'number:1.25',
      'punctuator:??',
      'name:c',
      'end',
    ]);
  });

  it('las palabras reservadas llegan como nombres: el parser decide', () => {
    expect(shapes(lex('and or not true false null').tokens)).toEqual([
      'name:and',
      'name:or',
      'name:not',
      'name:true',
      'name:false',
      'name:null',
      'end',
    ]);
  });

  it('las posiciones son unidades UTF-16 de la plantilla completa', () => {
    const source = '{{ "😀" + a }}';
    const { tokens } = tokenize(source, 2, source.length - 2);
    expect(tokens.map((token) => token.span)).toEqual([
      { start: 3, end: 7 },
      { start: 8, end: 9 },
      { start: 10, end: 11 },
      { start: 11, end: 11 },
    ]);
  });

  it('el token end va justo después del último token, no después de los espacios', () => {
    expect(lex('a   ').tokens.at(-1)).toEqual({ kind: 'end', span: { start: 1, end: 1 } });
    expect(tokenize('   ', 0, 3).tokens).toEqual([{ kind: 'end', span: { start: 0, end: 0 } }]);
  });

  it('acepta espacios, tabulaciones y saltos de línea entre tokens', () => {
    expect(shapes(lex('a\n+\tb\r\n').tokens)).toEqual(['name:a', 'punctuator:+', 'name:b', 'end']);
  });

  it.each([
    ["'a\\\\b'", 'a\\b'],
    ["'it\\'s'", "it's"],
    ['"di \\"hola\\""', 'di "hola"'],
    ["'\\n\\r\\t'", '\n\r\t'],
    ['"una \'comilla\' simple"', "una 'comilla' simple"],
    ["'salto\nreal'", 'salto\nreal'],
  ])('escapes de texto: %s', (source, value) => {
    expect(lex(source).tokens[0]).toMatchObject({ kind: 'string', value });
  });

  it.each([
    ["'\\x'", { reason: 'invalidEscape', span: { start: 1, end: 3 } }],
    ["'sin cerrar", { reason: 'unterminatedString', span: { start: 0, end: 11 } }],
    ["'termina en barra\\", { reason: 'unterminatedString', span: { start: 0, end: 18 } }],
    ['12abc', { reason: 'invalidNumber', span: { start: 0, end: 5 } }],
    ['1.5_x', { reason: 'invalidNumber', span: { start: 0, end: 5 } }],
    ['9'.repeat(400), { reason: 'invalidNumber', span: { start: 0, end: 400 } }],
    ['a @ b', { reason: 'invalidCharacter', span: { start: 2, end: 3 } }],
    ['a & b', { reason: 'invalidCharacter', span: { start: 2, end: 3 } }],
    ['😀', { reason: 'invalidCharacter', span: { start: 0, end: 2 } }],
  ])('error léxico en %j', (source, error) => {
    expect(lex(source).error).toEqual(error);
  });

  it('un punto sin dígito después termina el número', () => {
    expect(shapes(lex('1.a').tokens)).toEqual(['number:1', 'punctuator:.', 'name:a', 'end']);
  });

  it.each([
    ['&&', 'and', 'name:and'],
    ['||', 'or', 'name:or'],
    ['!', 'not', 'name:not'],
    ['===', '==', 'punctuator:=='],
    ['!==', '!=', 'punctuator:!='],
    ['=', '==', 'punctuator:=='],
    ['?.', '.', 'punctuator:.'],
  ])('%s se avisa y se lee como %s', (operator, suggestion, token) => {
    const { tokens, issues } = lex(`a ${operator} b`);
    expect(shapes(tokens)[1]).toBe(token);
    expect(issues).toEqual([
      {
        code: 'EXPR_UNSUPPORTED_OPERATOR',
        severity: 'error',
        span: { start: 2, end: 2 + operator.length },
        params: { operator, suggestion },
      },
    ]);
  });

  it('los operadores propios no se avisan', () => {
    expect(lex('a == b != c <= d >= e ?? f ? g : h').issues).toEqual([]);
  });

  it('no lee un operador que cruza el final del rango', () => {
    const source = 'a ==';
    expect(shapes(tokenize(source, 0, 3).tokens)).toEqual(['name:a', 'punctuator:==', 'end']);
    expect(tokenize(source, 0, 3).issues.map((issue) => issue.params.operator)).toEqual(['=']);
  });
});

describe('quoteStringLiteral', () => {
  it.each(['simple', "it's", 'di "hola"', 'barra \\ final\\', 'líneas\n\r\t', '😀'])(
    '%j se vuelve a leer igual',
    (value) => {
      for (const quote of ['"', "'"] as const) {
        const literal = quoteStringLiteral(value, quote);
        expect(lex(literal).tokens[0]).toMatchObject({ kind: 'string', value });
      }
    },
  );
});

describe('isIdentifierName', () => {
  it.each([
    ['email', true],
    ['_x1', true],
    ['null', true],
    ['1a', false],
    ['con-guion', false],
    ['año', false],
    ['', false],
  ])('%j → %s', (text, expected) => {
    expect(isIdentifierName(text)).toBe(expected);
  });
});
