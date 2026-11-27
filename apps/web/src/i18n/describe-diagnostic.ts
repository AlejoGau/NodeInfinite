import type { FlowDiagnostic, FlowDiagnosticCode } from '@nodeinfinite/contracts';

import {
  argumentKindLabels,
  diagnosticHints,
  diagnosticMessages,
  expressionLimitLabels,
  expressionSyntaxReasonLabels,
  fieldFallbackLabel,
  parameterFormatMessages,
  parameterTypeLabels,
} from './es';
import { interpolate, type MessageParams } from './t';

/** Lo que sabe quien muestra el diagnóstico y el diagnóstico no trae: el título del campo y el nombre del nodo. */
export type DiagnosticContext = { readonly field?: string; readonly node?: string };

/**
 * Texto de un diagnóstico. params ganan sobre context. Resuelve: FLOW_PARAMETER_FORMAT por format, FLOW_PARAMETER_TYPE
 * y _ALWAYS_TEXT con parameterTypeLabels, FLOW_EXPRESSION_ARGUMENT_TYPE con argumentKindLabels, FLOW_EXPRESSION_SYNTAX
 * con expressionSyntaxReasonLabels, FLOW_EXPRESSION_LIMIT con expressionLimitLabels, y suma didYouMean si hay
 * params.suggestion. Sin field en context, usa fieldFallbackLabel.
 *
 * Un valor que no está en su Record (un código de una versión más nueva) se muestra tal cual, en vez de dejar el
 * marcador vacío.
 */
export function describeDiagnostic(diagnostic: FlowDiagnostic, context?: DiagnosticContext): string {
  const values = translateParams(diagnostic.code, {
    field: fieldFallbackLabel,
    ...definedContext(context),
    ...diagnostic.params,
  });
  const template = messageTemplate(diagnostic);
  const text = interpolate(template, values);
  return needsSuggestionHint(template, values)
    ? `${text} ${interpolate(diagnosticHints.didYouMean, values)}`
    : text;
}

function definedContext(context: DiagnosticContext | undefined): MessageParams {
  if (!context) return {};
  return {
    ...(context.field !== undefined && { field: context.field }),
    ...(context.node !== undefined && { node: context.node }),
  };
}

function messageTemplate({ code, params }: FlowDiagnostic): string {
  const format = params.format === undefined ? undefined : String(params.format);
  if (code === 'FLOW_PARAMETER_FORMAT' && format !== undefined && hasLabel(parameterFormatMessages, format)) {
    return parameterFormatMessages[format];
  }
  return diagnosticMessages[code];
}

/** Cambia los valores que son códigos (`reason`, `expected`, `limit`) por su texto. */
function translateParams(code: FlowDiagnosticCode, values: MessageParams): MessageParams {
  const { reason, expected, limit } = values;
  return {
    ...values,
    ...(reason !== undefined && { reason: labelOf(expressionSyntaxReasonLabels, reason) }),
    ...(expected !== undefined && { expected: labelOf(expectedLabels(code), expected) }),
    ...(limit !== undefined && { limit: interpolate(labelOf(expressionLimitLabels, limit), values) }),
  };
}

/** Una función de las expresiones espera un tipo de argumento; un campo, un tipo de parámetro. */
function expectedLabels(code: FlowDiagnosticCode): Readonly<Record<string, string>> {
  return code === 'FLOW_EXPRESSION_ARGUMENT_TYPE' ? argumentKindLabels : parameterTypeLabels;
}

/** La sugerencia se agrega solo si el mensaje no la nombra ya (FLOW_EXPRESSION_UNSUPPORTED_OPERATOR sí la nombra). */
function needsSuggestionHint(template: string, values: MessageParams): boolean {
  const suggestion = values.suggestion;
  return suggestion !== undefined && String(suggestion) !== '' && !template.includes('{suggestion}');
}

function hasLabel<K extends string>(labels: Readonly<Record<K, string>>, key: string): key is K {
  return Object.hasOwn(labels, key);
}

function labelOf<K extends string>(labels: Readonly<Record<K, string>>, value: string | number): string {
  const key = String(value);
  return hasLabel(labels, key) ? labels[key] : key;
}
