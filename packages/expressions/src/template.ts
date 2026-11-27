import type { ParsedTemplate, TemplatePart } from './ast';
import { createIssue, sortIssues, syntaxIssue, type ExpressionIssue } from './issues';
import { resolveLimits, type ExpressionLimits } from './limits';
import { parseExpression } from './parser';
import { spanOf, type Span } from './span';

const OPEN = '{{';
const CLOSE = '}}';
/** Única secuencia de escape del texto: escribe `{{` literal. */
const ESCAPED_OPEN = '\\{{';

/** La plantilla cortada en texto e interpolaciones, antes de parsear las expresiones. */
export type TemplateSegment =
  | { readonly kind: 'text'; readonly value: string; readonly span: Span }
  | {
      readonly kind: 'interpolation';
      readonly span: Span;
      readonly innerSpan: Span;
      /** false si falta el `}}`: la interpolación llega hasta el final de la plantilla. */
      readonly closed: boolean;
    };

/**
 * Posición del `}}` que cierra la interpolación abierta en `from`, o -1. Un `}}` dentro de un texto entre comillas
 * no cierra. Si una comilla nunca se cierra, gana el primer `}}`: así el error es «falta cerrar un texto» y no
 * «falta cerrar con }}», que confunde más.
 */
function findClose(source: string, from: number): number {
  let quote: string | null = null;
  for (let index = from; index < source.length; index++) {
    const char = source[index];
    if (quote !== null) {
      if (char === '\\') index++;
      else if (char === quote) quote = null;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (source.startsWith(CLOSE, index)) {
      return index;
    }
  }
  return quote === null ? -1 : source.indexOf(CLOSE, from);
}

export function scanTemplate(source: string): readonly TemplateSegment[] {
  const segments: TemplateSegment[] = [];
  let text = '';
  let textStart = 0;
  let chunkStart = 0;
  let index = 0;

  const flushText = (end: number): void => {
    text += source.slice(chunkStart, end);
    if (end > textStart) segments.push({ kind: 'text', value: text, span: spanOf(textStart, end) });
    text = '';
  };

  while (index < source.length) {
    if (source.startsWith(ESCAPED_OPEN, index)) {
      text += source.slice(chunkStart, index) + OPEN;
      index += ESCAPED_OPEN.length;
      chunkStart = index;
    } else if (source.startsWith(OPEN, index)) {
      flushText(index);
      const close = findClose(source, index + OPEN.length);
      const closed = close >= 0;
      const end = closed ? close + CLOSE.length : source.length;
      segments.push({
        kind: 'interpolation',
        span: spanOf(index, end),
        innerSpan: spanOf(index + OPEN.length, closed ? close : source.length),
        closed,
      });
      index = end;
      textStart = end;
      chunkStart = end;
    } else {
      index++;
    }
  }
  flushText(source.length);
  return segments;
}

/** Igual que scanTemplate, pero sin recorrer más allá de la primera interpolación. */
export function hasInterpolation(source: string): boolean {
  let from = 0;
  for (let open = source.indexOf(OPEN); open >= 0; open = source.indexOf(OPEN, from)) {
    // `\{{` es un escape solo si esa barra no quedó consumida por un escape anterior (`\{{{`).
    const isEscaped = open - 1 >= from && source[open - 1] === '\\';
    if (!isEscaped) return true;
    from = open + OPEN.length;
  }
  return false;
}

function parseInterpolation(
  source: string,
  segment: Extract<TemplateSegment, { kind: 'interpolation' }>,
  maxDepth: number,
  issues: ExpressionIssue[],
): TemplatePart {
  const broken = (issue: ExpressionIssue): TemplatePart => {
    issues.push(issue);
    return { kind: 'interpolation', expression: null, span: segment.span, innerSpan: segment.innerSpan };
  };
  if (!segment.closed) return broken(syntaxIssue('unclosedInterpolation', segment.span));
  if (source.slice(segment.innerSpan.start, segment.innerSpan.end).trim() === '') {
    return broken(syntaxIssue('emptyInterpolation', segment.span));
  }
  const parsed = parseExpression(source, segment.innerSpan, maxDepth);
  issues.push(...parsed.issues);
  return {
    kind: 'interpolation',
    expression: parsed.expression,
    span: segment.span,
    innerSpan: segment.innerSpan,
  };
}

/** Una sola interpolación, rodeada a lo sumo de espacios: conserva el tipo de su resultado. */
function isSingleExpression(parts: readonly TemplatePart[]): boolean {
  let interpolations = 0;
  for (const part of parts) {
    if (part.kind === 'interpolation') interpolations++;
    else if (part.value.trim() !== '') return false;
  }
  return interpolations === 1;
}

/** Nunca lanza. */
export function parseTemplate(source: string, limits?: Partial<ExpressionLimits>): ParsedTemplate {
  const resolved = resolveLimits(limits);
  if (source.length > resolved.maxTemplateLength) {
    // No se recorre: el límite existe justamente para no trabajar sobre textos enormes.
    const issue = createIssue('EXPR_TOO_LONG', spanOf(0, source.length), {
      max: resolved.maxTemplateLength,
      length: source.length,
    });
    return { source, parts: [], isSingleExpression: false, issues: [issue] };
  }

  const issues: ExpressionIssue[] = [];
  const parts: TemplatePart[] = [];
  let interpolations = 0;
  let firstOverLimit: Span | null = null;
  for (const segment of scanTemplate(source)) {
    if (segment.kind === 'text') {
      parts.push(segment);
      continue;
    }
    interpolations++;
    if (interpolations === resolved.maxInterpolations + 1) firstOverLimit = segment.span;
    parts.push(parseInterpolation(source, segment, resolved.maxDepth, issues));
  }
  if (firstOverLimit !== null) {
    issues.push(
      createIssue('EXPR_TOO_MANY_INTERPOLATIONS', firstOverLimit, {
        max: resolved.maxInterpolations,
        count: interpolations,
      }),
    );
  }
  return { source, parts, isSingleExpression: isSingleExpression(parts), issues: sortIssues(issues) };
}
