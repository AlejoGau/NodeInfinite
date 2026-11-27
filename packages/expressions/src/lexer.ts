import { createIssue, type ExpressionIssue, type SyntaxReason } from './issues';
import { spanOf, type Span } from './span';

export type Punctuator =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | '?'
  | '??'
  | ':'
  | '('
  | ')'
  | '['
  | ']'
  | ','
  | '.';

/** `name` incluye las palabras reservadas: el parser decide según el lugar (después de `.` vale cualquiera). */
export type Token =
  | { readonly kind: 'number'; readonly value: number; readonly span: Span }
  | { readonly kind: 'string'; readonly value: string; readonly span: Span }
  | { readonly kind: 'name'; readonly value: string; readonly span: Span }
  | { readonly kind: 'punctuator'; readonly value: Punctuator; readonly span: Span }
  | { readonly kind: 'end'; readonly span: Span };

export type LexError = { readonly reason: SyntaxReason; readonly span: Span };

export type LexResult = {
  /** Termina siempre con un token `end`, ubicado justo después del último token leído. */
  readonly tokens: readonly Token[];
  /** Operadores de otros lenguajes: se avisan y se leen como su sugerencia. */
  readonly issues: readonly ExpressionIssue[];
  /** El primer error léxico; los tokens llegan hasta ahí. */
  readonly error: LexError | null;
};

export const RESERVED_WORDS: ReadonlySet<string> = new Set(['and', 'or', 'not', 'true', 'false', 'null']);

type OperatorRule = {
  readonly text: string;
  readonly token:
    | { readonly kind: 'punctuator'; readonly value: Punctuator }
    | { readonly kind: 'name'; readonly value: string };
  /** Operador de otro lenguaje: se reconoce para sugerir el nuestro. */
  readonly unsupported?: true;
};

const punctuator = (value: Punctuator) => ({ kind: 'punctuator', value }) as const;
const keyword = (value: string) => ({ kind: 'name', value }) as const;

/** Del más largo al más corto, para que `===` no se lea como `==` seguido de `=`. */
const OPERATOR_RULES: readonly OperatorRule[] = [
  { text: '===', token: punctuator('=='), unsupported: true },
  { text: '!==', token: punctuator('!='), unsupported: true },
  { text: '==', token: punctuator('==') },
  { text: '!=', token: punctuator('!=') },
  { text: '<=', token: punctuator('<=') },
  { text: '>=', token: punctuator('>=') },
  { text: '??', token: punctuator('??') },
  { text: '?.', token: punctuator('.'), unsupported: true },
  { text: '&&', token: keyword('and'), unsupported: true },
  { text: '||', token: keyword('or'), unsupported: true },
  { text: '!', token: keyword('not'), unsupported: true },
  { text: '=', token: punctuator('=='), unsupported: true },
  ...(['+', '-', '*', '/', '%', '<', '>', '?', ':', '(', ')', '[', ']', ',', '.'] as const).map((value) => ({
    text: value,
    token: punctuator(value),
  })),
];

const STRING_ESCAPES: ReadonlyMap<string, string> = new Map([
  ['\\', '\\'],
  ["'", "'"],
  ['"', '"'],
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
]);

const WHITESPACE = /\s/;

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= '0' && char <= '9';
}

function isIdentifierStart(char: string | undefined): boolean {
  return char !== undefined && ((char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || char === '_');
}

export function isIdentifierPart(char: string | undefined): boolean {
  return isIdentifierStart(char) || isDigit(char);
}

/** Nombre que se puede escribir después de `.` (las palabras reservadas también valen ahí). */
export function isIdentifierName(text: string): boolean {
  if (!isIdentifierStart(text[0])) return false;
  for (const char of text) if (!isIdentifierPart(char)) return false;
  return true;
}

/** Literal de texto que el lexer vuelve a leer igual: solo usa los escapes del lenguaje. */
export function quoteStringLiteral(value: string, quote: '"' | "'" = '"'): string {
  let body = '';
  for (const char of value) {
    if (char === '\\' || char === quote) body += `\\${char}`;
    else if (char === '\n') body += '\\n';
    else if (char === '\r') body += '\\r';
    else if (char === '\t') body += '\\t';
    else body += char;
  }
  return `${quote}${body}${quote}`;
}

class Lexer {
  private position: number;
  private readonly tokens: Token[] = [];
  private readonly issues: ExpressionIssue[] = [];

  constructor(
    private readonly source: string,
    start: number,
    private readonly end: number,
  ) {
    this.position = start;
  }

  run(): LexResult {
    let lastEnd = this.position;
    while (this.skipWhitespace()) {
      const outcome = this.readToken();
      if ('reason' in outcome) return this.finish(lastEnd, outcome);
      this.tokens.push(outcome);
      lastEnd = outcome.span.end;
    }
    return this.finish(lastEnd, null);
  }

  private finish(lastEnd: number, error: LexError | null): LexResult {
    this.tokens.push({ kind: 'end', span: spanOf(lastEnd, lastEnd) });
    return { tokens: this.tokens, issues: this.issues, error };
  }

  /** Avanza sobre los espacios; false si se terminó el texto. */
  private skipWhitespace(): boolean {
    while (this.position < this.end && WHITESPACE.test(this.char(this.position))) this.position++;
    return this.position < this.end;
  }

  private char(at: number): string {
    return at < this.end ? (this.source[at] ?? '') : '';
  }

  private readToken(): Token | LexError {
    const char = this.char(this.position);
    if (isDigit(char)) return this.readNumber();
    if (isIdentifierStart(char)) return this.readName();
    if (char === "'" || char === '"') return this.readString(char);
    return this.readOperator();
  }

  private readNumber(): Token | LexError {
    const start = this.position;
    let cursor = start;
    while (isDigit(this.char(cursor))) cursor++;
    if (this.char(cursor) === '.' && isDigit(this.char(cursor + 1))) {
      cursor++;
      while (isDigit(this.char(cursor))) cursor++;
    }
    if (isIdentifierPart(this.char(cursor))) {
      let wordEnd = cursor;
      while (isIdentifierPart(this.char(wordEnd))) wordEnd++;
      return { reason: 'invalidNumber', span: spanOf(start, wordEnd) };
    }
    const value = Number(this.source.slice(start, cursor));
    if (!Number.isFinite(value)) return { reason: 'invalidNumber', span: spanOf(start, cursor) };
    this.position = cursor;
    return { kind: 'number', value, span: spanOf(start, cursor) };
  }

  private readName(): Token {
    const start = this.position;
    while (isIdentifierPart(this.char(this.position))) this.position++;
    return {
      kind: 'name',
      value: this.source.slice(start, this.position),
      span: spanOf(start, this.position),
    };
  }

  private readString(quote: string): Token | LexError {
    const start = this.position;
    let cursor = start + 1;
    let value = '';
    while (cursor < this.end) {
      const char = this.char(cursor);
      if (char === quote) {
        this.position = cursor + 1;
        return { kind: 'string', value, span: spanOf(start, this.position) };
      }
      if (char === '\\') {
        if (cursor + 1 >= this.end) break;
        const escaped = STRING_ESCAPES.get(this.char(cursor + 1));
        if (escaped === undefined) return { reason: 'invalidEscape', span: spanOf(cursor, cursor + 2) };
        value += escaped;
        cursor += 2;
        continue;
      }
      value += char;
      cursor++;
    }
    return { reason: 'unterminatedString', span: spanOf(start, this.end) };
  }

  private readOperator(): Token | LexError {
    const start = this.position;
    const rule = OPERATOR_RULES.find(
      (candidate) =>
        start + candidate.text.length <= this.end && this.source.startsWith(candidate.text, start),
    );
    if (rule === undefined) {
      const codePoint = this.source.codePointAt(start) ?? 0;
      return { reason: 'invalidCharacter', span: spanOf(start, start + (codePoint > 0xffff ? 2 : 1)) };
    }
    const span = spanOf(start, start + rule.text.length);
    this.position = span.end;
    if (rule.unsupported) {
      this.issues.push(
        createIssue('EXPR_UNSUPPORTED_OPERATOR', span, { operator: rule.text, suggestion: rule.token.value }),
      );
    }
    return rule.token.kind === 'name'
      ? { kind: 'name', value: rule.token.value, span }
      : { kind: 'punctuator', value: rule.token.value, span };
  }
}

/** Tokens de `source` entre `start` y `end` (offsets de la plantilla completa). */
export function tokenize(source: string, start: number, end: number): LexResult {
  return new Lexer(source, start, end).run();
}
