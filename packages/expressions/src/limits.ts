export type ExpressionLimits = {
  /** Caracteres de la plantilla completa (EXPR_TOO_LONG, al analizar). */
  maxTemplateLength: number;
  /** Niveles de anidamiento de una expresión (EXPR_TOO_DEEP, al analizar). */
  maxDepth: number;
  /** Interpolaciones `{{ }}` por plantilla (EXPR_TOO_MANY_INTERPOLATIONS, al analizar). */
  maxInterpolations: number;
  /** Nodos del AST evaluados en toda la plantilla (EXPR_STEP_LIMIT). */
  maxSteps: number;
  /** Caracteres de cada texto intermedio (EXPR_STRING_TOO_LONG). */
  maxStringLength: number;
  /** Elementos de cada lista intermedia (EXPR_RESULT_TOO_LARGE). */
  maxListLength: number;
  /** Caracteres del resultado serializado (EXPR_RESULT_TOO_LARGE). */
  maxResultLength: number;
};

export const DEFAULT_EXPRESSION_LIMITS: Readonly<ExpressionLimits> = Object.freeze({
  maxTemplateLength: 10_000,
  maxDepth: 32,
  maxInterpolations: 100,
  maxSteps: 10_000,
  maxStringLength: 100_000,
  maxListLength: 10_000,
  maxResultLength: 1_000_000,
});

/**
 * Tope de maxDepth aunque se pida más: el parser y los recorridos del AST son recursivos, y una profundidad sin
 * tope permitiría agotar la pila con una plantilla hostil.
 */
export const MAX_SUPPORTED_DEPTH = 256;

/** Completa los límites pedidos con los de fábrica. Un valor que no es un número ≥ 0 se ignora. */
export function resolveLimits(overrides?: Partial<ExpressionLimits>): Readonly<ExpressionLimits> {
  if (overrides === undefined) return DEFAULT_EXPRESSION_LIMITS;
  const pick = (key: keyof ExpressionLimits): number => {
    const value: unknown = overrides[key];
    return typeof value === 'number' && value >= 0 ? value : DEFAULT_EXPRESSION_LIMITS[key];
  };
  return Object.freeze({
    maxTemplateLength: pick('maxTemplateLength'),
    maxDepth: Math.min(pick('maxDepth'), MAX_SUPPORTED_DEPTH),
    maxInterpolations: pick('maxInterpolations'),
    maxSteps: pick('maxSteps'),
    maxStringLength: pick('maxStringLength'),
    maxListLength: pick('maxListLength'),
    maxResultLength: pick('maxResultLength'),
  });
}
