import {
  isExpressionValue,
  type CatalogNodeType,
  type FlowNode,
  type JsonValue,
  type ParameterSchema,
} from '@nodeinfinite/contracts';
import {
  evaluateTemplate,
  parseTemplate,
  toTemplateText,
  type EvaluationContext,
  type ParsedTemplate,
  type ReadonlyJson,
} from '@nodeinfinite/expressions';

export const MAX_BUSINESS_SUMMARY_LENGTH = 240;
const MISSING = '…';
const SUMMARY_ROOTS = ['parameters'] as const;

/** El resumen no depende del momento ni del lugar: un contexto fijo lo hace determinista. */
const BASE_CONTEXT: Omit<EvaluationContext, 'roots'> = {
  now: '1970-01-01T00:00:00.000Z',
  timezone: 'UTC',
  locale: 'es-AR',
};

/** Lo que el resumen muestra de un parámetro: el texto del enum, la expresión descrita o "…". */
function summaryValue(
  schema: ParameterSchema,
  value: JsonValue | undefined,
  describe: (template: string) => string,
): ReadonlyJson {
  const effective = value ?? schema.default;
  if (effective === undefined || effective === null || effective === '') return MISSING;
  if (isExpressionValue(effective)) return describe(effective.$expr);
  if (typeof effective === 'object') return MISSING;
  if (schema.type === 'string' && typeof effective === 'string') {
    return schema['x-ui']?.enumLabels?.[effective] ?? effective;
  }
  return effective;
}

function interpolationText(parsed: ParsedTemplate, index: number, context: EvaluationContext): string {
  const part = parsed.parts[index];
  if (part === undefined || part.kind !== 'interpolation' || part.expression === null) return MISSING;
  // Cada interpolación se evalúa sola: una rota o que falla no tapa el resto del resumen.
  const single: ParsedTemplate = {
    source: parsed.source,
    parts: [part],
    isSingleExpression: false,
    issues: [],
  };
  const result = evaluateTemplate(single, context, { as: 'text' });
  if (!result.ok) return MISSING;
  const text = toTemplateText(result.value);
  return text === '' ? MISSING : text;
}

function truncate(text: string): string {
  if (text.length <= MAX_BUSINESS_SUMMARY_LENGTH) return text;
  return text.slice(0, MAX_BUSINESS_SUMMARY_LENGTH - MISSING.length).trimEnd() + MISSING;
}

/** Evalúa display.businessSummary con la raíz `parameters`: enums con su enumLabel, expresiones con describe(),
 *  listas y objetos y faltantes como "…". Máximo 240 caracteres. */
export function renderBusinessSummary(
  nodeType: CatalogNodeType,
  node: Pick<FlowNode, 'parameters'>,
  describe: (template: string) => string,
): string {
  const parameters: Record<string, ReadonlyJson> = Object.fromEntries(
    Object.entries(nodeType.parameters.properties).map(([name, schema]) => [
      name,
      summaryValue(
        schema,
        Object.hasOwn(node.parameters, name) ? node.parameters[name] : undefined,
        describe,
      ),
    ]),
  );
  const context: EvaluationContext = { ...BASE_CONTEXT, roots: { [SUMMARY_ROOTS[0]]: parameters } };
  const parsed = parseTemplate(nodeType.display.businessSummary);
  const text = parsed.parts
    .map((part, index) => (part.kind === 'text' ? part.value : interpolationText(parsed, index, context)))
    .join('');
  return truncate(text);
}
