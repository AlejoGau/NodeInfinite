import {
  assertNever,
  type BinaryOperator,
  type ExprNode,
  type ExprNodeOf,
  type ParsedTemplate,
  type TemplatePart,
} from './ast';
import { dateFunctions } from './functions/date';
import {
  acceptsValueKind,
  argumentKindAt,
  FUNCTION_SIGNATURES,
  FunctionCall,
  FunctionFailure,
  isExpressionFunctionName,
  type ExpressionFunctionName,
  type FunctionEnvironment,
  type FunctionImplementation,
} from './functions/index';
import { listFunctions } from './functions/list';
import { numberFunctions } from './functions/number';
import { textFunctions } from './functions/text';
import type { IssueParams } from './issues';
import { resolveLimits, type ExpressionLimits } from './limits';
import type { Span } from './span';
import {
  isForbiddenProperty,
  isJsonList,
  isTruthy,
  jsonEquals,
  kindOf,
  readIndexed,
  readProperty,
  serializeJson,
  toBoundedTemplateText,
  toJsonValue,
  withoutNegativeZero,
  type ReadonlyJson,
} from './values';

export type EvaluationContext = {
  /** Valores JSON sin ciclos. Se leen solo sus propiedades propias: un getter no se ejecuta. */
  readonly roots: Readonly<Record<string, ReadonlyJson>>;
  /** ISO. Lo devuelve now(). */
  readonly now: string;
  /** IANA. Zona de formatDate y addDays cuando no se indica otra. */
  readonly timezone: string;
  /** 'es-AR'. Idioma de los nombres de mes y de día. */
  readonly locale: string;
};

export const EVALUATION_ERROR_CODES = [
  'EXPR_HAS_ISSUES',
  'EXPR_UNKNOWN_ROOT',
  'EXPR_UNKNOWN_FUNCTION',
  'EXPR_TYPE_MISMATCH',
  'EXPR_DIVISION_BY_ZERO',
  'EXPR_NOT_FINITE',
  'EXPR_FUNCTION_ERROR',
  'EXPR_INVALID_DATE',
  'EXPR_STEP_LIMIT',
  'EXPR_STRING_TOO_LONG',
  'EXPR_RESULT_TOO_LARGE',
] as const;
export type EvaluationErrorCode = (typeof EVALUATION_ERROR_CODES)[number];

export type EvaluationError = {
  readonly code: EvaluationErrorCode;
  readonly span: Span;
  readonly params: IssueParams;
};

export type EvaluationOptions = {
  readonly as?: 'value' | 'text';
  readonly limits?: Partial<ExpressionLimits>;
};

export type EvaluationResult =
  | { readonly ok: true; readonly value: ReadonlyJson }
  | { readonly ok: false; readonly error: EvaluationError };

const FUNCTION_IMPLEMENTATIONS: Readonly<Record<ExpressionFunctionName, FunctionImplementation>> = {
  ...textFunctions,
  ...numberFunctions,
  ...listFunctions,
  ...dateFunctions,
};

function isInterpolation(part: TemplatePart): part is Extract<TemplatePart, { kind: 'interpolation' }> {
  return part.kind === 'interpolation';
}

/** Corta la evaluación; evaluateTemplate la atrapa. Nunca sale del módulo. */
class EvaluationFailure extends Error {
  constructor(readonly error: EvaluationError) {
    super(error.code);
  }
}

function fail(code: EvaluationErrorCode, span: Span, params: IssueParams = {}): never {
  throw new EvaluationFailure({ code, span, params });
}

type ArithmeticOperator = Extract<BinaryOperator, '-' | '*' | '/' | '%'>;

const ARITHMETIC: Readonly<Record<ArithmeticOperator, (left: number, right: number) => number>> = {
  '-': (left, right) => left - right,
  '*': (left, right) => left * right,
  '/': (left, right) => left / right,
  '%': (left, right) => left % right,
};

type ComparisonOperator = Extract<BinaryOperator, '<' | '<=' | '>' | '>='>;

function compareValues(operator: ComparisonOperator, left: number | string, right: number | string): boolean {
  switch (operator) {
    case '<':
      return left < right;
    case '<=':
      return left <= right;
    case '>':
      return left > right;
    case '>=':
      return left >= right;
  }
}

/**
 * Evalúa un AST que ya pasó por el parser, así que su profundidad está acotada por maxDepth y la recursión no
 * puede agotar la pila. Siempre termina: no hay bucles ni recursión del usuario, y los pasos tienen tope.
 */
class Evaluator {
  private steps = 0;
  private readonly environment: FunctionEnvironment;

  constructor(
    private readonly context: EvaluationContext,
    private readonly limits: Readonly<ExpressionLimits>,
  ) {
    this.environment = { now: context.now, timezone: context.timezone, locale: context.locale, limits };
  }

  /** Una sola interpolación: conserva el tipo. Devuelve una copia limpia, sin nada de las raíces adentro. */
  value(parsed: ParsedTemplate): ReadonlyJson {
    const part = parsed.parts.find(isInterpolation);
    if (part === undefined) return '';
    const value = this.evaluate(this.expressionOf(part.expression, part.span));
    const serialized = serializeJson(value, this.limits.maxResultLength);
    if (serialized === null) this.tooLarge(part.span, 'resultLength');
    return typeof value === 'object' && value !== null ? (JSON.parse(serialized) as ReadonlyJson) : value;
  }

  /** Texto e interpolaciones juntos: el resultado es texto. */
  text(parsed: ParsedTemplate): string {
    const max = this.limits.maxResultLength;
    let output = '';
    for (const part of parsed.parts) {
      const piece =
        part.kind === 'text'
          ? part.value
          : toBoundedTemplateText(
              this.evaluate(this.expressionOf(part.expression, part.span)),
              max - output.length,
            );
      if (piece === null || output.length + piece.length > max) this.tooLarge(part.span, 'resultLength');
      output += piece;
    }
    return output;
  }

  private expressionOf(expression: ExprNode | null, span: Span): ExprNode {
    return expression ?? fail('EXPR_HAS_ISSUES', span, { count: 1 });
  }

  private evaluate(node: ExprNode): ReadonlyJson {
    this.steps += 1;
    if (this.steps > this.limits.maxSteps) fail('EXPR_STEP_LIMIT', node.span, { max: this.limits.maxSteps });
    switch (node.kind) {
      case 'literal':
        return node.value;
      case 'list':
        return this.checkList(
          node.items.map((item) => this.evaluate(item)),
          node.span,
        );
      case 'identifier':
        return this.root(node);
      case 'member':
        return readProperty(this.evaluate(node.object), node.property);
      case 'index':
        return readIndexed(this.evaluate(node.object), this.evaluate(node.index));
      case 'call':
        return this.call(node);
      case 'unary':
        return this.unary(node);
      case 'binary':
        return this.binary(node);
      case 'conditional':
        return isTruthy(this.evaluate(node.test))
          ? this.evaluate(node.consequent)
          : this.evaluate(node.alternate);
      default:
        return assertNever(node);
    }
  }

  private root(node: ExprNodeOf<'identifier'>): ReadonlyJson {
    const descriptor = isForbiddenProperty(node.name)
      ? undefined
      : Object.getOwnPropertyDescriptor(this.context.roots, node.name);
    if (descriptor === undefined) return fail('EXPR_UNKNOWN_ROOT', node.span, { name: node.name });
    // Un getter tiene descriptor sin `value`: da null sin ejecutarse.
    return toJsonValue(descriptor.value);
  }

  private call(node: ExprNodeOf<'call'>): ReadonlyJson {
    const name = node.callee;
    if (!isExpressionFunctionName(name)) return fail('EXPR_UNKNOWN_FUNCTION', node.calleeSpan, { name });
    const signature = FUNCTION_SIGNATURES[name];
    const got = node.args.length;
    if (got < signature.minArgs || got > signature.maxArgs) {
      fail('EXPR_FUNCTION_ERROR', node.span, {
        name,
        reason: 'argumentCount',
        min: signature.minArgs,
        max: signature.maxArgs,
        got,
      });
    }
    const values = node.args.map((arg, index) => {
      const value = this.evaluate(arg);
      const expected = argumentKindAt(signature, index);
      if (!acceptsValueKind(expected, kindOf(value))) {
        fail('EXPR_TYPE_MISMATCH', arg.span, { name, index: index + 1, expected, actual: kindOf(value) });
      }
      return value;
    });
    return this.checkResult(name, this.run(name, values, node), node.span);
  }

  private run(
    name: ExpressionFunctionName,
    values: readonly ReadonlyJson[],
    node: ExprNodeOf<'call'>,
  ): ReadonlyJson {
    try {
      return FUNCTION_IMPLEMENTATIONS[name](new FunctionCall(name, values, this.environment));
    } catch (error) {
      if (!(error instanceof FunctionFailure)) throw error;
      const span =
        error.argumentIndex === null ? node.span : (node.args[error.argumentIndex]?.span ?? node.span);
      return fail(error.code, span, error.params);
    }
  }

  /** Los límites valen para lo que devuelve cualquier función, no solo para las que los controlan antes. */
  private checkResult(name: string, value: ReadonlyJson, span: Span): ReadonlyJson {
    if (typeof value === 'number' && !Number.isFinite(value)) fail('EXPR_NOT_FINITE', span, { name });
    if (typeof value === 'string' && value.length > this.limits.maxStringLength) {
      fail('EXPR_STRING_TOO_LONG', span, { max: this.limits.maxStringLength });
    }
    return isJsonList(value) ? this.checkList(value, span) : value;
  }

  private checkList(list: readonly ReadonlyJson[], span: Span): readonly ReadonlyJson[] {
    if (list.length > this.limits.maxListLength) this.tooLarge(span, 'listLength', this.limits.maxListLength);
    return list;
  }

  private tooLarge(
    span: Span,
    limit: 'listLength' | 'resultLength',
    max = this.limits.maxResultLength,
  ): never {
    return fail('EXPR_RESULT_TOO_LARGE', span, { limit, max });
  }

  private unary(node: ExprNodeOf<'unary'>): ReadonlyJson {
    const operand = this.evaluate(node.operand);
    if (node.operator === 'not') return !isTruthy(operand);
    if (typeof operand !== 'number')
      return fail('EXPR_TYPE_MISMATCH', node.span, { operator: '-', operand: kindOf(operand) });
    return withoutNegativeZero(-operand);
  }

  private binary(node: ExprNodeOf<'binary'>): ReadonlyJson {
    const { operator } = node;
    switch (operator) {
      case 'and':
        return isTruthy(this.evaluate(node.left)) && isTruthy(this.evaluate(node.right));
      case 'or':
        return isTruthy(this.evaluate(node.left)) || isTruthy(this.evaluate(node.right));
      case '??': {
        const left = this.evaluate(node.left);
        return left !== null ? left : this.evaluate(node.right);
      }
      default:
        return this.strictBinary(node, operator, this.evaluate(node.left), this.evaluate(node.right));
    }
  }

  private strictBinary(
    node: ExprNodeOf<'binary'>,
    operator: Exclude<BinaryOperator, 'and' | 'or' | '??'>,
    left: ReadonlyJson,
    right: ReadonlyJson,
  ): ReadonlyJson {
    switch (operator) {
      case '==':
        return jsonEquals(left, right);
      case '!=':
        return !jsonEquals(left, right);
      case '+':
        return this.add(node, left, right);
      case '<':
      case '<=':
      case '>':
      case '>=':
        if (
          (typeof left === 'number' && typeof right === 'number') ||
          (typeof left === 'string' && typeof right === 'string')
        ) {
          return compareValues(operator, left, right);
        }
        return this.mismatch(node, left, right);
      case '-':
      case '*':
      case '/':
      case '%':
        return this.arithmetic(node, operator, left, right);
      default:
        return assertNever(operator);
    }
  }

  private add(node: ExprNodeOf<'binary'>, left: ReadonlyJson, right: ReadonlyJson): ReadonlyJson {
    if (typeof left === 'number' && typeof right === 'number') return this.finite(node, left + right);
    if (typeof left !== 'string' && typeof right !== 'string') return this.mismatch(node, left, right);
    const max = this.limits.maxStringLength;
    const leftText = toBoundedTemplateText(left, max);
    const rightText = leftText === null ? null : toBoundedTemplateText(right, max - leftText.length);
    if (leftText === null || rightText === null) return fail('EXPR_STRING_TOO_LONG', node.span, { max });
    return leftText + rightText;
  }

  private arithmetic(
    node: ExprNodeOf<'binary'>,
    operator: ArithmeticOperator,
    left: ReadonlyJson,
    right: ReadonlyJson,
  ): number {
    if (typeof left !== 'number' || typeof right !== 'number') return this.mismatch(node, left, right);
    if ((operator === '/' || operator === '%') && right === 0)
      return fail('EXPR_DIVISION_BY_ZERO', node.span, { operator });
    return this.finite(node, ARITHMETIC[operator](left, right));
  }

  private finite(node: ExprNodeOf<'binary'>, value: number): number {
    if (!Number.isFinite(value)) fail('EXPR_NOT_FINITE', node.span, { operator: node.operator });
    return withoutNegativeZero(value);
  }

  private mismatch(node: ExprNodeOf<'binary'>, left: ReadonlyJson, right: ReadonlyJson): never {
    return fail('EXPR_TYPE_MISMATCH', node.span, {
      operator: node.operator,
      left: kindOf(left),
      right: kindOf(right),
    });
  }
}

/** Una plantilla con errores de sintaxis da EXPR_HAS_ISSUES. Nunca lanza. */
export function evaluateTemplate(
  parsed: ParsedTemplate,
  context: EvaluationContext,
  options: EvaluationOptions = {},
): EvaluationResult {
  const errors = parsed.issues.filter((issue) => issue.severity === 'error');
  const [firstError] = errors;
  if (firstError !== undefined) {
    return {
      ok: false,
      error: {
        code: 'EXPR_HAS_ISSUES',
        span: firstError.span,
        params: { count: errors.length, issue: firstError.code },
      },
    };
  }
  const evaluator = new Evaluator(context, resolveLimits(options.limits));
  try {
    const value =
      parsed.isSingleExpression && options.as !== 'text' ? evaluator.value(parsed) : evaluator.text(parsed);
    return { ok: true, value };
  } catch (error) {
    if (error instanceof EvaluationFailure) return { ok: false, error: error.error };
    throw error;
  }
}
