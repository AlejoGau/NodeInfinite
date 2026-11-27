import type { ExprNode, ParsedTemplate, TemplatePart } from './ast';
import { collectExpressionReferences, type NodeReference } from './references';
import type { Span } from './span';

/** Para los chips. Una interpolación que es exactamente una referencia completa → reference; otra válida → expression; rota → invalid. */
export type DescribedPart =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'reference';
      readonly reference: NodeReference;
      readonly source: string;
      readonly span: Span;
    }
  | {
      readonly kind: 'expression';
      readonly source: string;
      readonly references: readonly NodeReference[];
      readonly span: Span;
    }
  | { readonly kind: 'invalid'; readonly source: string; readonly span: Span };

/** Completa: dice qué dato (`.output` o `.status`) y su camino no depende de otros datos. */
function isCompleteReference(reference: NodeReference): boolean {
  return reference.property !== null && reference.path.every((segment) => segment.kind !== 'dynamic');
}

function coversExpression(reference: NodeReference, expression: ExprNode): boolean {
  return reference.span.start === expression.span.start && reference.span.end === expression.span.end;
}

function describePart(source: string, part: TemplatePart): DescribedPart {
  if (part.kind === 'text') return { kind: 'text', text: part.value };
  // `span` es la interpolación con sus llaves; `source`, la expresión sin espacios alrededor.
  const expressionSource = source.slice(part.innerSpan.start, part.innerSpan.end).trim();
  if (part.expression === null) return { kind: 'invalid', source: expressionSource, span: part.span };
  const references = collectExpressionReferences(part.expression);
  const [only] = references;
  if (
    references.length === 1 &&
    only !== undefined &&
    isCompleteReference(only) &&
    coversExpression(only, part.expression)
  ) {
    return { kind: 'reference', reference: only, source: expressionSource, span: part.span };
  }
  return { kind: 'expression', source: expressionSource, references, span: part.span };
}

export function describeTemplate(parsed: ParsedTemplate): readonly DescribedPart[] {
  return parsed.parts.map((part) => describePart(parsed.source, part));
}
