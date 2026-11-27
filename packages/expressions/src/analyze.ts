import {
  staticSegmentKey,
  walkExpression,
  type AccessSegment,
  type CallNode,
  type ExprNode,
  type ParsedTemplate,
  type RootedChain,
} from './ast';
import { compileDatePattern, isValidTimeZone, parseDate } from './functions/date';
import {
  acceptsValueKind,
  argumentKindAt,
  FUNCTION_SIGNATURES,
  isExpressionFunctionName,
  type ArgumentKind,
} from './functions/index';
import { createIssue, sortIssues, type ExpressionIssue } from './issues';
import type { ExpressionLimits } from './limits';
import { collectNodeReferences, NODES_ROOT, type NodeReference } from './references';
import type { Span } from './span';
import { parseTemplate } from './template';
import type { ValueKind } from './values';

export const EXPRESSION_ROOTS = ['nodes', 'vars', 'loop', 'execution', 'process'] as const;

/** Miembros fijos de las raíces de contexto. `vars.<nombre>` es libre y `nodes` tiene sus propias reglas. */
export const CONTEXT_MEMBERS = {
  execution: ['id', 'startedAt', 'test'],
  process: ['id', 'name'],
  loop: ['item', 'index'],
} as const;

export type ContextRoot = keyof typeof CONTEXT_MEMBERS;

const NODE_PROPERTIES: ReadonlySet<string> = new Set(['output', 'status']);

export type AnalysisOptions = {
  /** Raíces de este tipo de plantilla: EXPRESSION_ROOTS en un flujo, ['parameters'] en un resumen. */
  readonly knownRoots: readonly string[];
  /** Raíces disponibles en este lugar ('loop' solo dentro de un contenedor). */
  readonly allowedRoots: readonly string[];
  readonly limits?: Partial<ExpressionLimits>;
};

export type TemplateAnalysis = {
  readonly parsed: ParsedTemplate;
  /** parsed.issues + funciones, aridad, tipos de literales, zonas literales, raíces y referencias. */
  readonly issues: readonly ExpressionIssue[];
  readonly nodeReferences: readonly NodeReference[];
};

export function isContextRoot(name: string): name is ContextRoot {
  return Object.hasOwn(CONTEXT_MEMBERS, name);
}

/** Tipo de un argumento literal (también `-3` y `[…]`); null si depende de los datos. */
function literalKindOf(node: ExprNode): ValueKind | null {
  if (node.kind === 'list') return 'list';
  if (
    node.kind === 'unary' &&
    node.operator === '-' &&
    node.operand.kind === 'literal' &&
    typeof node.operand.value === 'number'
  ) {
    return 'number';
  }
  if (node.kind !== 'literal') return null;
  const { value } = node;
  if (value === null) return 'null';
  if (typeof value === 'string') return 'text';
  return typeof value === 'number' ? 'number' : 'boolean';
}

/** Además del tipo, un literal de texto tiene que ser una fecha, una zona o un patrón válidos donde corresponde. */
function literalTextProblem(kind: ArgumentKind, text: string): 'invalidValue' | 'invalidTimezone' | null {
  if (kind === 'date') return parseDate(text) === null ? 'invalidValue' : null;
  if (kind === 'datePattern') return compileDatePattern(text) === null ? 'invalidValue' : null;
  if (kind === 'timezone') return isValidTimeZone(text) ? null : 'invalidTimezone';
  return null;
}

class TemplateAnalyzer {
  readonly issues: ExpressionIssue[] = [];
  private readonly knownRoots: ReadonlySet<string>;
  private readonly allowedRoots: ReadonlySet<string>;

  constructor(options: AnalysisOptions) {
    this.knownRoots = new Set(options.knownRoots);
    this.allowedRoots = new Set(options.allowedRoots);
  }

  analyze(expression: ExprNode): void {
    walkExpression(expression, {
      chain: (chain) => this.checkChain(chain),
      call: (node) => this.checkCall(node),
    });
  }

  private checkCall(node: CallNode): void {
    const name = node.callee;
    if (!isExpressionFunctionName(name)) {
      this.issues.push(createIssue('EXPR_UNKNOWN_FUNCTION', node.calleeSpan, { name }));
      return;
    }
    const signature = FUNCTION_SIGNATURES[name];
    const got = node.args.length;
    if (got < signature.minArgs || got > signature.maxArgs) {
      this.issues.push(
        createIssue('EXPR_ARGUMENT_COUNT', node.span, {
          name,
          min: signature.minArgs,
          max: signature.maxArgs,
          got,
        }),
      );
      return;
    }
    node.args.forEach((arg, index) =>
      this.checkLiteralArgument(name, index, argumentKindAt(signature, index), arg),
    );
  }

  private checkLiteralArgument(name: string, index: number, expected: ArgumentKind, arg: ExprNode): void {
    const kind = literalKindOf(arg);
    if (kind === null) return;
    const typeIssue = createIssue('EXPR_ARGUMENT_TYPE', arg.span, { name, index: index + 1, expected });
    if (!acceptsValueKind(expected, kind)) {
      this.issues.push(typeIssue);
      return;
    }
    if (arg.kind !== 'literal' || typeof arg.value !== 'string') return;
    const problem = literalTextProblem(expected, arg.value);
    if (problem === 'invalidValue') this.issues.push(typeIssue);
    if (problem === 'invalidTimezone')
      this.issues.push(createIssue('EXPR_INVALID_TIMEZONE', arg.span, { timezone: arg.value }));
  }

  private checkChain(chain: RootedChain): void {
    const { name, span } = chain.root;
    if (!this.knownRoots.has(name)) {
      this.issues.push(createIssue('EXPR_UNKNOWN_ROOT', span, { name }));
    } else if (!this.allowedRoots.has(name)) {
      this.issues.push(createIssue('EXPR_ROOT_NOT_AVAILABLE', span, { name }));
    } else if (name === NODES_ROOT) {
      this.checkNodeChain(chain);
    } else if (isContextRoot(name)) {
      this.checkContextMember(name, chain.segments[0]);
    }
  }

  /** `nodes.<clave>` (o `nodes["<clave>"]`) seguido de `.output` o `.status`. */
  private checkNodeChain(chain: RootedChain): void {
    const [keySegment, propertySegment] = chain.segments;
    if (keySegment === undefined || typeof staticSegmentKey(keySegment) !== 'string') {
      this.issues.push(createIssue('EXPR_DYNAMIC_NODE_REFERENCE', (keySegment?.node ?? chain.root).span));
      return;
    }
    if (propertySegment === undefined) {
      this.issues.push(createIssue('EXPR_NODE_MEMBER_UNKNOWN', keySegment.node.span, { member: '' }));
      return;
    }
    const property = staticSegmentKey(propertySegment);
    if (typeof property === 'string' && NODE_PROPERTIES.has(property)) return;
    this.issues.push(
      createIssue('EXPR_NODE_MEMBER_UNKNOWN', segmentSpan(propertySegment), {
        member: property === null ? '' : String(property),
      }),
    );
  }

  private checkContextMember(root: ContextRoot, segment: AccessSegment | undefined): void {
    if (segment === undefined) return;
    const member = staticSegmentKey(segment);
    if (typeof member !== 'string') return;
    const members: readonly string[] = CONTEXT_MEMBERS[root];
    if (!members.includes(member))
      this.issues.push(createIssue('EXPR_UNKNOWN_CONTEXT_MEMBER', segmentSpan(segment), { root, member }));
  }
}

/** El nombre después del punto, o el acceso entre corchetes completo. */
function segmentSpan(segment: AccessSegment): Span {
  return segment.kind === 'field' ? segment.nameSpan : segment.node.span;
}

/** Análisis estático: no conoce el grafo (eso lo resuelve flow-rules con nodeReferences). Nunca lanza. */
export function analyzeTemplate(
  template: string | ParsedTemplate,
  options: AnalysisOptions,
): TemplateAnalysis {
  const parsed = typeof template === 'string' ? parseTemplate(template, options.limits) : template;
  const analyzer = new TemplateAnalyzer(options);
  for (const part of parsed.parts) {
    if (part.kind === 'interpolation' && part.expression !== null) analyzer.analyze(part.expression);
  }
  return {
    parsed,
    issues: sortIssues([...parsed.issues, ...analyzer.issues]),
    nodeReferences: collectNodeReferences(parsed),
  };
}
