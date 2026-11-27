// API pública del lenguaje de expresiones: exactamente la de docs/12 §5.5. La norma para usuarios y para el
// backend está en docs/13-lenguaje-de-expresiones.md.

export type { Span } from './span';
export type { ReadonlyJson } from './values';
export { SYNTAX_REASONS, EXPRESSION_ISSUE_CODES } from './issues';
export type { SyntaxReason, ExpressionIssueCode, ExpressionIssue } from './issues';
export { DEFAULT_EXPRESSION_LIMITS } from './limits';
export type { ExpressionLimits } from './limits';
export { EXPRESSION_ROOTS, CONTEXT_MEMBERS, analyzeTemplate } from './analyze';
export type { AnalysisOptions, TemplateAnalysis } from './analyze';

export type { BinaryOperator, ExprNode, TemplatePart, ParsedTemplate } from './ast';
export { parseTemplate, hasInterpolation } from './template';

export { collectNodeReferences, formatNodeReference, wrapInterpolation } from './references';
export type { PathSegment, NodeReference } from './references';

export { EVALUATION_ERROR_CODES, evaluateTemplate } from './evaluate';
export type { EvaluationContext, EvaluationError } from './evaluate';
export { toTemplateText } from './values';

export { renameNodeKey } from './rename';
export { describeTemplate } from './describe';
export type { DescribedPart } from './describe';
export { getCompletions } from './completions';
export type { CompletionProvider, CompletionItem } from './completions';

export {
  EXPRESSION_LIBRARY_VERSION,
  EXPRESSION_FUNCTION_NAMES,
  FUNCTION_SIGNATURES,
} from './functions/index';
export type { ExpressionFunctionName, ArgumentKind, FunctionSignature } from './functions/index';
