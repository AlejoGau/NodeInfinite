import type { BinaryOperator, ExprNode } from './ast';
import { createIssue, syntaxIssue, type ExpressionIssue } from './issues';
import { RESERVED_WORDS, tokenize, type Punctuator, type Token } from './lexer';
import { spanFrom, type Span } from './span';

export type ExpressionParseResult = {
  readonly expression: ExprNode | null;
  readonly issues: readonly ExpressionIssue[];
};

/**
 * Lo que devuelve cada regla: el nodo, su profundidad y su tramo. El tramo incluye los paréntesis que lo
 * rodean (el del nodo no), así `(a + b) * c` empieza en `(`.
 */
type Built = { readonly node: ExprNode; readonly depth: number; readonly span: Span };

/** Corta el parseo de una interpolación; parseExpression la atrapa y la convierte en issue. */
class ParseFailure extends Error {
  constructor(readonly issue: ExpressionIssue) {
    super(issue.code);
  }
}

const LITERAL_WORDS: ReadonlyMap<string, boolean | null> = new Map([
  ['true', true],
  ['false', false],
  ['null', null],
]);

type OperatorMatcher = (token: Token) => BinaryOperator | null;

const punctuatorOperator =
  (...operators: readonly (Punctuator & BinaryOperator)[]): OperatorMatcher =>
  (token) =>
    token.kind === 'punctuator' && (operators as readonly Punctuator[]).includes(token.value)
      ? (token.value as BinaryOperator)
      : null;

const keywordOperator =
  (word: 'and' | 'or'): OperatorMatcher =>
  (token) =>
    token.kind === 'name' && token.value === word ? word : null;

const NULLISH = punctuatorOperator('??');
const OR = keywordOperator('or');
const AND = keywordOperator('and');
const EQUALITY = punctuatorOperator('==', '!=');
const COMPARISON = punctuatorOperator('<', '<=', '>', '>=');
const ADDITIVE = punctuatorOperator('+', '-');
const MULTIPLICATIVE = punctuatorOperator('*', '/', '%');

function isPunctuator(token: Token, value: Punctuator): boolean {
  return token.kind === 'punctuator' && token.value === value;
}

/**
 * Descenso recursivo de la gramática de docs/13. La profundidad se controla dos veces: al entrar en cada
 * subexpresión anidada (para que la recursión no agote la pila) y al construir cada nodo (para las cadenas
 * largas de operadores, que se arman en un bucle).
 */
class Parser {
  private index = 0;
  private nesting = 0;

  constructor(
    private readonly tokens: readonly Token[],
    private readonly endToken: Token,
    private readonly maxDepth: number,
  ) {}

  parseRoot(): ExprNode {
    const { node } = this.parseConditional();
    const next = this.peek();
    if (next.kind !== 'end') this.fail(this.unexpected(next));
    return node;
  }

  private parseConditional(): Built {
    const test = this.parseLeftAssociative(() => this.parseOr(), NULLISH);
    if (!isPunctuator(this.peek(), '?')) return test;
    this.advance();
    const consequent = this.nested(() => this.parseConditional());
    this.expect(':');
    const alternate = this.nested(() => this.parseConditional());
    return this.build(
      {
        kind: 'conditional',
        test: test.node,
        consequent: consequent.node,
        alternate: alternate.node,
        span: spanFrom(test.span, alternate.span),
      },
      1 + Math.max(test.depth, consequent.depth, alternate.depth),
    );
  }

  private parseOr(): Built {
    return this.parseLeftAssociative(() => this.parseAnd(), OR);
  }

  private parseAnd(): Built {
    return this.parseLeftAssociative(() => this.parseEquality(), AND);
  }

  private parseEquality(): Built {
    return this.parseNonAssociative(() => this.parseComparison(), EQUALITY);
  }

  private parseComparison(): Built {
    return this.parseNonAssociative(() => this.parseAdditive(), COMPARISON);
  }

  private parseAdditive(): Built {
    return this.parseLeftAssociative(() => this.parseMultiplicative(), ADDITIVE);
  }

  private parseMultiplicative(): Built {
    return this.parseLeftAssociative(() => this.parseUnary(), MULTIPLICATIVE);
  }

  private parseLeftAssociative(parseOperand: () => Built, operatorOf: OperatorMatcher): Built {
    let left = parseOperand();
    for (let operator = operatorOf(this.peek()); operator !== null; operator = operatorOf(this.peek())) {
      this.advance();
      left = this.binary(operator, left, parseOperand());
    }
    return left;
  }

  /** `a == b == c` y `a < b < c` no se encadenan: son chainedComparison. */
  private parseNonAssociative(parseOperand: () => Built, operatorOf: OperatorMatcher): Built {
    const left = parseOperand();
    const operator = operatorOf(this.peek());
    if (operator === null) return left;
    this.advance();
    const result = this.binary(operator, left, parseOperand());
    const next = this.peek();
    if (operatorOf(next) !== null) this.fail(syntaxIssue('chainedComparison', next.span));
    return result;
  }

  private parseUnary(): Built {
    const token = this.peek();
    const operator =
      token.kind === 'name' && token.value === 'not' ? 'not' : isPunctuator(token, '-') ? '-' : null;
    if (operator === null) return this.parsePostfix();
    this.advance();
    const operand = this.nested(() => this.parseUnary());
    return this.build(
      { kind: 'unary', operator, operand: operand.node, span: spanFrom(token.span, operand.span) },
      1 + operand.depth,
    );
  }

  private parsePostfix(): Built {
    let current = this.parsePrimary();
    for (;;) {
      const token = this.peek();
      if (isPunctuator(token, '.')) {
        this.advance();
        const name = this.peek();
        if (name.kind !== 'name') this.fail(this.unexpected(name));
        this.advance();
        current = this.build(
          {
            kind: 'member',
            object: current.node,
            property: name.value,
            propertySpan: name.span,
            span: spanFrom(current.span, name.span),
          },
          1 + current.depth,
        );
      } else if (isPunctuator(token, '[')) {
        this.advance();
        const index = this.nested(() => this.parseConditional());
        const close = this.expect(']');
        current = this.build(
          {
            kind: 'index',
            object: current.node,
            index: index.node,
            span: spanFrom(current.span, close.span),
          },
          1 + Math.max(current.depth, index.depth),
        );
      } else if (isPunctuator(token, '(')) {
        // Solo se llaman nombres sueltos de la lista: nada de a.b(), f()() ni (f)().
        this.fail(syntaxIssue('callNotAllowed', spanFrom(current.span, token.span)));
      } else {
        return current;
      }
    }
  }

  private parsePrimary(): Built {
    const token = this.peek();
    if (token.kind === 'number' || token.kind === 'string') {
      this.advance();
      return this.build({ kind: 'literal', value: token.value, span: token.span }, 1);
    }
    if (token.kind === 'name') return this.parseName(token);
    if (isPunctuator(token, '(')) return this.parseGroup();
    if (isPunctuator(token, '[')) return this.parseList();
    return this.fail(this.unexpected(token));
  }

  private parseName(token: Extract<Token, { kind: 'name' }>): Built {
    const literal = LITERAL_WORDS.get(token.value);
    if (literal !== undefined) {
      this.advance();
      return this.build({ kind: 'literal', value: literal, span: token.span }, 1);
    }
    if (RESERVED_WORDS.has(token.value)) this.fail(this.unexpected(token));
    this.advance();
    if (!isPunctuator(this.peek(), '('))
      return this.build({ kind: 'identifier', name: token.value, span: token.span }, 1);
    this.advance();
    const { items, close } = this.parseSequence(')');
    return this.build(
      {
        kind: 'call',
        callee: token.value,
        calleeSpan: token.span,
        args: items.map((item) => item.node),
        span: spanFrom(token.span, close.span),
      },
      1 + maxDepthOf(items),
    );
  }

  private parseGroup(): Built {
    const open = this.advance();
    const inner = this.nested(() => this.parseConditional());
    const close = this.expect(')');
    return this.measure(inner.node, 1 + inner.depth, spanFrom(open.span, close.span));
  }

  private parseList(): Built {
    const open = this.advance();
    const { items, close } = this.parseSequence(']');
    return this.build(
      { kind: 'list', items: items.map((item) => item.node), span: spanFrom(open.span, close.span) },
      1 + maxDepthOf(items),
    );
  }

  /** Elementos separados por comas hasta `closer`, que ya se consumió al volver. */
  private parseSequence(closer: ')' | ']'): { readonly items: readonly Built[]; readonly close: Token } {
    const items: Built[] = [];
    if (isPunctuator(this.peek(), closer)) return { items, close: this.advance() };
    for (;;) {
      items.push(this.nested(() => this.parseConditional()));
      const token = this.peek();
      if (isPunctuator(token, closer)) return { items, close: this.advance() };
      if (!isPunctuator(token, ',')) this.fail(this.unexpected(token));
      this.advance();
      if (isPunctuator(this.peek(), closer)) this.fail(syntaxIssue('trailingComma', token.span));
    }
  }

  private binary(operator: BinaryOperator, left: Built, right: Built): Built {
    return this.build(
      { kind: 'binary', operator, left: left.node, right: right.node, span: spanFrom(left.span, right.span) },
      1 + Math.max(left.depth, right.depth),
    );
  }

  private build(node: ExprNode, depth: number): Built {
    return this.measure(node, depth, node.span);
  }

  private measure(node: ExprNode, depth: number, span: Span): Built {
    if (depth > this.maxDepth) this.fail(createIssue('EXPR_TOO_DEEP', span, { max: this.maxDepth }));
    return { node, depth, span };
  }

  private nested(parse: () => Built): Built {
    this.nesting += 1;
    if (this.nesting > this.maxDepth)
      this.fail(createIssue('EXPR_TOO_DEEP', this.peek().span, { max: this.maxDepth }));
    const built = parse();
    this.nesting -= 1;
    return built;
  }

  private peek(): Token {
    return this.tokens[this.index] ?? this.endToken;
  }

  private advance(): Token {
    const token = this.peek();
    if (this.index < this.tokens.length) this.index += 1;
    return token;
  }

  private expect(value: Punctuator): Token {
    const token = this.peek();
    if (!isPunctuator(token, value)) this.fail(this.unexpected(token));
    return this.advance();
  }

  private unexpected(token: Token): ExpressionIssue {
    return syntaxIssue(token.kind === 'end' ? 'unexpectedEnd' : 'unexpectedToken', token.span);
  }

  private fail(issue: ExpressionIssue): never {
    throw new ParseFailure(issue);
  }
}

function maxDepthOf(items: readonly Built[]): number {
  return items.reduce((deepest, item) => Math.max(deepest, item.depth), 0);
}

/**
 * Parsea la expresión de una interpolación (entre `innerSpan.start` y `innerSpan.end` de la plantilla). Nunca
 * lanza: un error de sintaxis o de profundidad vuelve como issue, con `expression: null`.
 */
export function parseExpression(source: string, innerSpan: Span, maxDepth: number): ExpressionParseResult {
  const lexed = tokenize(source, innerSpan.start, innerSpan.end);
  if (lexed.error !== null) {
    return { expression: null, issues: [...lexed.issues, syntaxIssue(lexed.error.reason, lexed.error.span)] };
  }
  const endToken = lexed.tokens.at(-1) ?? { kind: 'end', span: { start: innerSpan.end, end: innerSpan.end } };
  const parser = new Parser(lexed.tokens.slice(0, -1), endToken, maxDepth);
  try {
    return { expression: parser.parseRoot(), issues: lexed.issues };
  } catch (error) {
    if (error instanceof ParseFailure) return { expression: null, issues: [...lexed.issues, error.issue] };
    throw error;
  }
}
