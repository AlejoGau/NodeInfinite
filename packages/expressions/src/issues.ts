import { compareSpans, type Span } from './span';

/** Mismos valores y mismo orden que EXPRESSION_SYNTAX_REASONS de contracts (test de consistencia en flow-rules). */
export const SYNTAX_REASONS = [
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
] as const;
export type SyntaxReason = (typeof SYNTAX_REASONS)[number];

export const EXPRESSION_ISSUE_CODES = [
  'EXPR_SYNTAX',
  'EXPR_TOO_LONG',
  'EXPR_TOO_DEEP',
  'EXPR_TOO_MANY_INTERPOLATIONS',
  'EXPR_UNSUPPORTED_OPERATOR',
  'EXPR_UNKNOWN_FUNCTION',
  'EXPR_ARGUMENT_COUNT',
  'EXPR_ARGUMENT_TYPE',
  'EXPR_INVALID_TIMEZONE',
  'EXPR_UNKNOWN_ROOT',
  'EXPR_ROOT_NOT_AVAILABLE',
  'EXPR_UNKNOWN_CONTEXT_MEMBER',
  'EXPR_DYNAMIC_NODE_REFERENCE',
  'EXPR_NODE_MEMBER_UNKNOWN',
] as const;
export type ExpressionIssueCode = (typeof EXPRESSION_ISSUE_CODES)[number];

export type IssueParams = Readonly<Record<string, string | number>>;

/** EXPR_SYNTAX lleva params.reason (SyntaxReason). Solo EXPR_INVALID_TIMEZONE es advertencia. */
export type ExpressionIssue = {
  readonly code: ExpressionIssueCode;
  readonly severity: 'error' | 'warning';
  readonly span: Span;
  readonly params: IssueParams;
};

const WARNING_CODES: ReadonlySet<ExpressionIssueCode> = new Set(['EXPR_INVALID_TIMEZONE']);

export function createIssue(
  code: ExpressionIssueCode,
  span: Span,
  params: IssueParams = {},
): ExpressionIssue {
  return { code, severity: WARNING_CODES.has(code) ? 'warning' : 'error', span, params };
}

export function syntaxIssue(reason: SyntaxReason, span: Span): ExpressionIssue {
  return createIssue('EXPR_SYNTAX', span, { reason });
}

/** Orden por posición en la plantilla; estable para los que empiezan en el mismo lugar. */
export function sortIssues(issues: readonly ExpressionIssue[]): ExpressionIssue[] {
  return [...issues].sort((a, b) => compareSpans(a.span, b.span));
}
