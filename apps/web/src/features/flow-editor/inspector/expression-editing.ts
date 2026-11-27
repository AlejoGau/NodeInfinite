import {
  isExpressionValue,
  type ExpressionValue,
  type JsonValue,
  type ParameterSchema,
} from '@nodeinfinite/contracts';
import { shapeFields, type ScopeNode, type ShapeFieldKind } from '@nodeinfinite/flow-rules';
import {
  collectNodeReferences,
  parseTemplate,
  type NodeReference,
  type ParsedTemplate,
} from '@nodeinfinite/expressions';

import { humanizeKey, parseNumberText, type TypedValueKind } from './schema-form-model';

/**
 * Edición de expresiones (docs/12-vista-tecnica.md §10.6), pura: pasar de Fijo a Expresión y de vuelta, insertar en
 * el cursor y describir las referencias para los chips.
 */

export type EditMode = 'fixed' | 'expression';

export function modeOf(value: JsonValue | undefined): EditMode | undefined {
  if (value === undefined) return undefined;
  return isExpressionValue(value) ? 'expression' : 'fixed';
}

/** De Fijo a Expresión: un texto `v` → `{ $expr: v }`; otro tipo → `{{ <JSON> }}`; vacío → `{ $expr: '' }`. */
export function toExpression(value: JsonValue | undefined): ExpressionValue {
  if (isExpressionValue(value)) return value;
  if (value === undefined || value === '') return { $expr: '' };
  if (typeof value === 'string') return { $expr: value };
  return { $expr: `{{ ${JSON.stringify(value)} }}` };
}

export type FixedConversion = {
  /** `undefined` borra el parámetro. */
  readonly value: JsonValue | undefined;
  /** Se perdió la expresión: el inspector avisa con «Deshacer». */
  readonly lost: boolean;
};

/** Un valor fijo sirve para el schema si tiene su tipo (un campo de cualquier valor acepta todo). */
function fitsSchema(value: JsonValue, schema: ParameterSchema): boolean {
  switch (schema.type) {
    case undefined:
      return true;
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number';
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}

/**
 * Un texto sin interpolaciones, en el tipo del campo. En un campo de cualquier valor, `preferredKind` decide: si se
 * compara con un número, "5" es 5 (nunca un número guardado como texto).
 */
function fixedFromText(text: string, schema: ParameterSchema, preferredKind: TypedValueKind | undefined): JsonValue | undefined {
  const wantsNumber =
    schema.type === 'number' || schema.type === 'integer' || (schema.type === undefined && preferredKind === 'number');
  const wantsBoolean = schema.type === 'boolean' || (schema.type === undefined && preferredKind === 'boolean');
  if (wantsNumber) {
    const parsed = parseNumberText(text);
    return parsed !== undefined && fitsSchema(parsed, schema) ? parsed : undefined;
  }
  if (wantsBoolean) return text === 'true' ? true : text === 'false' ? false : undefined;
  return schema.type === 'string' || schema.type === undefined ? text : undefined;
}

/**
 * De Expresión a Fijo: sin interpolaciones vuelve a ser texto (o número o sí/no, según el campo); una sola
 * interpolación con un literal, su valor; si no, el `default` o vacío, y `lost`.
 */
export function toFixed(
  expression: ExpressionValue,
  schema: ParameterSchema,
  preferredKind?: TypedValueKind,
): FixedConversion {
  const source = expression.$expr;
  if (source === '') return { value: schema.default, lost: false };
  const parsed = parseTemplate(source);
  const interpolations = parsed.parts.filter((part) => part.kind === 'interpolation');
  if (interpolations.length === 0) {
    const value = fixedFromText(source, schema, preferredKind);
    if (value !== undefined) return { value, lost: false };
    return { value: schema.default, lost: true };
  }
  const [only] = interpolations;
  if (
    parsed.isSingleExpression &&
    interpolations.length === 1 &&
    only?.kind === 'interpolation' &&
    only.expression?.kind === 'literal' &&
    fitsSchema(only.expression.value, schema)
  ) {
    return { value: only.expression.value, lost: false };
  }
  return { value: schema.default, lost: true };
}

export type TextSelection = { readonly start: number; readonly end: number };
export type TextEdit = { readonly text: string; readonly cursor: number };

/** Reemplaza la selección por `insert` y deja el cursor al final de lo insertado. */
export function insertAtCursor(text: string, selection: TextSelection, insert: string): TextEdit {
  const start = Math.max(0, Math.min(selection.start, text.length));
  const end = Math.max(start, Math.min(selection.end, text.length));
  return { text: text.slice(0, start) + insert + text.slice(end), cursor: start + insert.length };
}

/**
 * Lo que queda al insertar un dato desde el selector. En Expresión, en el cursor. En Fijo, un texto pasa a Expresión
 * conservándolo (lo insertado va al final); cualquier otro valor se reemplaza por la referencia.
 */
export function insertReference(
  value: JsonValue | undefined,
  selection: TextSelection | null,
  template: string,
): TextEdit {
  if (isExpressionValue(value)) {
    const source = value.$expr;
    return insertAtCursor(source, selection ?? { start: source.length, end: source.length }, template);
  }
  if (typeof value === 'string' && value !== '') {
    const separator = /\s$/.test(value) ? '' : ' ';
    return insertAtCursor(value, { start: value.length, end: value.length }, separator + template);
  }
  return { text: template, cursor: template.length };
}

/** Abrir el autocompletado solo al escribir `{{` o `.` (o con Ctrl+Espacio, que decide quien escucha el teclado). */
export function shouldOpenCompletions(text: string, cursor: number): boolean {
  const before = text.slice(0, cursor);
  return /\{\{\s*$/.test(before) || before.endsWith('.');
}

// ---------------------------------------------------------------------------------------------------------------
// Referencias legibles

export type ReferenceDescription =
  | { readonly kind: 'field'; readonly field: string }
  | { readonly kind: 'output' }
  | { readonly kind: 'status' };

/** «Email» de `.output.cliente.email`; `.output` solo → todos los datos; `.status` → el estado. */
export function describeReference(reference: NodeReference): ReferenceDescription {
  if (reference.property === 'status') return { kind: 'status' };
  const fields = reference.path.flatMap((segment) => (segment.kind === 'field' ? [segment.name] : []));
  const last = fields[fields.length - 1];
  return last === undefined ? { kind: 'output' } : { kind: 'field', field: humanizeKey(last) };
}

/** Camino de campos de una referencia (los índices como números); null si tiene partes dinámicas. */
function staticPath(reference: NodeReference): (string | number)[] | null {
  const path: (string | number)[] = [];
  for (const segment of reference.path) {
    if (segment.kind === 'dynamic') return null;
    path.push(segment.kind === 'field' ? segment.name : segment.index);
  }
  return path;
}

/** Si la plantilla es exactamente una referencia, el tipo del campo al que apunta según la forma de la salida. */
export function referencedFieldKind(
  template: string | ParsedTemplate,
  scope: readonly ScopeNode[],
): ShapeFieldKind | undefined {
  const parsed = typeof template === 'string' ? parseTemplate(template) : template;
  if (!parsed.isSingleExpression) return undefined;
  const references = collectNodeReferences(parsed);
  const [reference] = references;
  if (references.length !== 1 || reference === undefined || reference.property !== 'output') return undefined;
  const path = staticPath(reference);
  const last = path?.[path.length - 1];
  if (path === null || last === undefined || typeof last !== 'string') return undefined;
  const node = scope.find((candidate) => candidate.key === reference.key);
  return shapeFields(node?.outputShape, path.slice(0, -1)).find((field) => field.name === last)?.kind;
}

/**
 * El tipo que conviene para un valor fijo comparado con `partner`: el tipo de su valor fijo, o el del campo al que
 * apunta su expresión. `undefined` si no se sabe.
 */
export function inferComparisonKind(
  partner: JsonValue | undefined,
  scope: readonly ScopeNode[],
): TypedValueKind | undefined {
  if (partner === undefined) return undefined;
  if (isExpressionValue(partner)) {
    const kind = referencedFieldKind(partner.$expr, scope);
    if (kind === 'text' || kind === 'number' || kind === 'boolean') return kind;
    return undefined;
  }
  if (typeof partner === 'string') return 'text';
  if (typeof partner === 'number') return 'number';
  if (typeof partner === 'boolean') return 'boolean';
  return undefined;
}
