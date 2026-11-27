import {
  staticSegmentKey,
  walkExpression,
  type AccessSegment,
  type ExprNode,
  type ParsedTemplate,
  type RootedChain,
} from './ast';
import { isIdentifierName, quoteStringLiteral } from './lexer';
import { spanOf, type Span } from './span';

export const NODES_ROOT = 'nodes';

export type PathSegment =
  | { readonly kind: 'field'; readonly name: string }
  | { readonly kind: 'index'; readonly index: number }
  | { readonly kind: 'dynamic' };

/** Referencia estática a un nodo: nodes.<key>, nodes["<key>"] o nodes['<key>']. */
export type NodeReference = {
  readonly key: string;
  /** El nombre después del punto, o el contenido entre las comillas. */
  readonly keySpan: Span;
  readonly keyNotation: 'dot' | 'bracket';
  readonly property: 'output' | 'status' | null;
  /** Lo que sigue a .output. */
  readonly path: readonly PathSegment[];
  /** Desde `nodes` hasta el último acceso de la cadena. */
  readonly span: Span;
};

function keySpanOf(segment: AccessSegment): Span {
  if (segment.kind === 'field') return segment.nameSpan;
  // Literal entre corchetes: sin las comillas.
  return spanOf(segment.index.span.start + 1, segment.index.span.end - 1);
}

function pathSegmentOf(segment: AccessSegment): PathSegment {
  const key = staticSegmentKey(segment);
  if (typeof key === 'string') return { kind: 'field', name: key };
  if (typeof key === 'number' && Number.isInteger(key) && key >= 0) return { kind: 'index', index: key };
  return { kind: 'dynamic' };
}

/** La referencia que forma una cadena `nodes.<clave>…`, o null si no empieza así o la clave no es fija. */
export function referenceFromChain(chain: RootedChain): NodeReference | null {
  if (chain.root.name !== NODES_ROOT) return null;
  const [keySegment, propertySegment, ...rest] = chain.segments;
  if (keySegment === undefined) return null;
  const key = staticSegmentKey(keySegment);
  if (typeof key !== 'string') return null;
  const propertyName = propertySegment === undefined ? null : staticSegmentKey(propertySegment);
  const property = propertyName === 'output' || propertyName === 'status' ? propertyName : null;
  return {
    key,
    keySpan: keySpanOf(keySegment),
    keyNotation: keySegment.kind === 'field' ? 'dot' : 'bracket',
    property,
    path: property === 'output' ? rest.map(pathSegmentOf) : [],
    span: spanOf(chain.root.span.start, chain.node.span.end),
  };
}

export function collectExpressionReferences(expression: ExprNode): NodeReference[] {
  const references: NodeReference[] = [];
  walkExpression(expression, {
    chain: (chain) => {
      const reference = referenceFromChain(chain);
      if (reference !== null) references.push(reference);
    },
  });
  return references;
}

export function collectNodeReferences(parsed: ParsedTemplate): readonly NodeReference[] {
  return parsed.parts.flatMap((part) =>
    part.kind === 'interpolation' && part.expression !== null
      ? collectExpressionReferences(part.expression)
      : [],
  );
}

function accessText(segment: string | number): string {
  if (typeof segment === 'number') return `[${segment}]`;
  return isIdentifierName(segment) ? `.${segment}` : `[${quoteStringLiteral(segment)}]`;
}

/** "nodes.recibir_turno.output.cliente.email"; usa ["…"] si un segmento no es un identificador. */
export function formatNodeReference(
  key: string,
  property: 'output' | 'status',
  path: readonly (string | number)[],
): string {
  return [NODES_ROOT, accessText(key), `.${property}`, ...path.map(accessText)].join('');
}

/** "{{ expr }}" */
export function wrapInterpolation(expression: string): string {
  return `{{ ${expression} }}`;
}
