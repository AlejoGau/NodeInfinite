import type { ExpressionIssue } from './issues';
import type { Span } from './span';

export type BinaryOperator =
  '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or' | '??';

export type ExprNode =
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null; readonly span: Span }
  | { readonly kind: 'list'; readonly items: readonly ExprNode[]; readonly span: Span }
  | { readonly kind: 'identifier'; readonly name: string; readonly span: Span }
  | {
      readonly kind: 'member';
      readonly object: ExprNode;
      readonly property: string;
      readonly propertySpan: Span;
      readonly span: Span;
    }
  | { readonly kind: 'index'; readonly object: ExprNode; readonly index: ExprNode; readonly span: Span }
  | {
      readonly kind: 'call';
      readonly callee: string;
      readonly calleeSpan: Span;
      readonly args: readonly ExprNode[];
      readonly span: Span;
    }
  | {
      readonly kind: 'unary';
      readonly operator: 'not' | '-';
      readonly operand: ExprNode;
      readonly span: Span;
    }
  | {
      readonly kind: 'binary';
      readonly operator: BinaryOperator;
      readonly left: ExprNode;
      readonly right: ExprNode;
      readonly span: Span;
    }
  | {
      readonly kind: 'conditional';
      readonly test: ExprNode;
      readonly consequent: ExprNode;
      readonly alternate: ExprNode;
      readonly span: Span;
    };

export type ExprNodeOf<K extends ExprNode['kind']> = Extract<ExprNode, { readonly kind: K }>;
export type IdentifierNode = ExprNodeOf<'identifier'>;
export type CallNode = ExprNodeOf<'call'>;

export type TemplatePart =
  | { readonly kind: 'text'; readonly value: string; readonly span: Span }
  /** expression es null si esa interpolación no parsea: una rota no impide analizar las demás. */
  | {
      readonly kind: 'interpolation';
      readonly expression: ExprNode | null;
      readonly span: Span;
      readonly innerSpan: Span;
    };

export type ParsedTemplate = {
  readonly source: string;
  readonly parts: readonly TemplatePart[];
  readonly isSingleExpression: boolean;
  /** Sintaxis, límites y operadores no soportados. */
  readonly issues: readonly ExpressionIssue[];
};

/** Un paso de una cadena de accesos: `.nombre` o `[expresión]`. */
export type AccessSegment =
  | {
      readonly kind: 'field';
      readonly name: string;
      readonly nameSpan: Span;
      readonly node: ExprNodeOf<'member'>;
    }
  | { readonly kind: 'index'; readonly index: ExprNode; readonly node: ExprNodeOf<'index'> };

/** `raiz.a[0].b`: un identificador suelto seguido de cero o más accesos. `node` es el acceso más externo. */
export type RootedChain = {
  readonly root: IdentifierNode;
  readonly segments: readonly AccessSegment[];
  readonly node: ExprNode;
};

/** Descompone `x.a[i].b` en la base `x` y sus accesos, de adentro hacia afuera. */
export function accessChainOf(node: ExprNode): {
  readonly base: ExprNode;
  readonly segments: readonly AccessSegment[];
} {
  const segments: AccessSegment[] = [];
  let current = node;
  for (;;) {
    if (current.kind === 'member') {
      segments.push({ kind: 'field', name: current.property, nameSpan: current.propertySpan, node: current });
      current = current.object;
    } else if (current.kind === 'index') {
      segments.push({ kind: 'index', index: current.index, node: current });
      current = current.object;
    } else {
      return { base: current, segments: segments.reverse() };
    }
  }
}

/** Clave fija de un acceso: el nombre después de `.`, o un literal entre corchetes. */
export function staticSegmentKey(segment: AccessSegment): string | number | null {
  if (segment.kind === 'field') return segment.name;
  const { index } = segment;
  if (index.kind !== 'literal') return null;
  return typeof index.value === 'string' || typeof index.value === 'number' ? index.value : null;
}

export type ExpressionVisitor = {
  /** Cada cadena que empieza en un identificador suelto, una sola vez y entera (también `x` sin accesos). */
  readonly chain?: (chain: RootedChain) => void;
  readonly call?: (node: CallNode) => void;
};

/**
 * Recorre la expresión. La recursión está acotada por maxDepth, que el parser hace cumplir al construir el AST.
 */
export function walkExpression(node: ExprNode, visitor: ExpressionVisitor): void {
  switch (node.kind) {
    case 'literal':
      return;
    case 'identifier':
      visitor.chain?.({ root: node, segments: [], node });
      return;
    case 'member':
    case 'index': {
      const { base, segments } = accessChainOf(node);
      if (base.kind === 'identifier') visitor.chain?.({ root: base, segments, node });
      else walkExpression(base, visitor);
      for (const segment of segments) if (segment.kind === 'index') walkExpression(segment.index, visitor);
      return;
    }
    case 'list':
      for (const item of node.items) walkExpression(item, visitor);
      return;
    case 'call':
      visitor.call?.(node);
      for (const arg of node.args) walkExpression(arg, visitor);
      return;
    case 'unary':
      walkExpression(node.operand, visitor);
      return;
    case 'binary':
      walkExpression(node.left, visitor);
      walkExpression(node.right, visitor);
      return;
    case 'conditional':
      walkExpression(node.test, visitor);
      walkExpression(node.consequent, visitor);
      walkExpression(node.alternate, visitor);
      return;
    default:
      return assertNever(node);
  }
}

export function assertNever(value: never): never {
  throw new Error(`Caso no contemplado: ${JSON.stringify(value)}`);
}
