import {
  isExpressionValue,
  type JsonValue,
  type ObjectParameterSchema,
  type ParameterPath,
  type ParameterSchema,
  type StringFormat,
  type StringParameterSchema,
} from '@nodeinfinite/contracts';
import { isFieldRequired, isFieldVisible } from '@nodeinfinite/flow-rules';

/**
 * El formulario generado del inspector (docs/12-vista-tecnica.md §10.6), puro: schema → descriptores de campo.
 * Los componentes de fields/ dibujan cada descriptor; acá solo se decide qué control lleva y con qué datos.
 */

export type FieldWidget =
  | 'text'
  | 'textarea'
  | 'code'
  | 'select'
  | 'radio'
  | 'dateTime'
  | 'number'
  | 'boolean'
  | 'checkboxes'
  | 'list'
  | 'object'
  | 'any'
  | 'hidden';

export type FieldOption = { readonly value: string; readonly label: string };

export type FieldDescriptor = {
  /** Nombre de la propiedad dentro de su objeto. */
  readonly name: string;
  /** Camino completo dentro de los parámetros del nodo: ["cases", 1, "equals"]. */
  readonly path: ParameterPath;
  /** El camino unido con ".": el valor de data-parameter-path. */
  readonly pathKey: string;
  readonly schema: ParameterSchema;
  readonly widget: FieldWidget;
  readonly label: string;
  readonly help?: string;
  readonly placeholder?: string;
  readonly required: boolean;
  readonly advanced: boolean;
  /** Acepta el modo Expresión (`x-expression`). */
  readonly expression: boolean;
};

/** Más largo que esto, un texto se edita en varias líneas. */
const LONG_TEXT_LENGTH = 200;

export function pathKeyOf(path: ParameterPath): string {
  return path.join('.');
}

/** Control de un schema, según la tabla de §10.6. */
export function widgetFor(schema: ParameterSchema): FieldWidget {
  const widget = schema['x-ui']?.widget;
  if (widget === 'hidden') return 'hidden';
  switch (schema.type) {
    case 'string':
      if (schema.enum !== undefined) return widget === 'radio' ? 'radio' : 'select';
      if (widget === 'code') return 'code';
      if (widget === 'textarea' || (schema.maxLength ?? 0) > LONG_TEXT_LENGTH) return 'textarea';
      if (schema.format === 'date-time') return 'dateTime';
      return 'text';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      if (schema.items.type === 'string' && schema.items.enum !== undefined) return 'checkboxes';
      return 'list';
    case 'object':
      return 'object';
    case undefined:
      return 'any';
  }
}

/** title, o la clave humanizada ("fecha_turno" → "Fecha turno"; "includeInput" → "Include input"). */
export function humanizeKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[_\s-]+/)
    .filter((word) => word !== '')
    .map((word) => word.toLowerCase())
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function isPlainObject(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !isExpressionValue(value);
}

/** Los campos visibles de un objeto, en el orden del schema. `showWhen` saca los que no corresponden. */
export function describeFields(
  schema: ObjectParameterSchema,
  value: Readonly<Record<string, JsonValue>>,
  basePath: ParameterPath = [],
): readonly FieldDescriptor[] {
  const descriptors: FieldDescriptor[] = [];
  for (const [name, property] of Object.entries(schema.properties)) {
    const widget = widgetFor(property);
    if (widget === 'hidden' || !isFieldVisible(property, value)) continue;
    const path = [...basePath, name];
    const ui = property['x-ui'];
    descriptors.push({
      name,
      path,
      pathKey: pathKeyOf(path),
      schema: property,
      widget,
      label: property.title ?? humanizeKey(name),
      ...(property.description !== undefined && { help: property.description }),
      ...(ui?.placeholder !== undefined && { placeholder: ui.placeholder }),
      required: isFieldRequired(schema, name, value),
      advanced: ui?.advanced === true,
      expression: property['x-expression'] === true,
    });
  }
  return descriptors;
}

/** Opciones de un enum de texto, con su enumLabel. */
export function enumOptions(schema: StringParameterSchema): readonly FieldOption[] {
  const labels = schema['x-ui']?.enumLabels;
  return (schema.enum ?? []).map((value) => ({
    value,
    label: labels !== undefined && Object.hasOwn(labels, value) ? (labels[value] ?? value) : value,
  }));
}

/** type e inputMode de un campo de texto según su formato. */
export function textInputAttributes(format: StringFormat | undefined): {
  readonly type: 'text' | 'email' | 'url' | 'date' | 'time';
  readonly inputMode?: 'email' | 'url';
} {
  switch (format) {
    case 'email':
      return { type: 'email', inputMode: 'email' };
    case 'uri':
      return { type: 'url', inputMode: 'url' };
    case 'date':
      return { type: 'date' };
    case 'time':
      return { type: 'time' };
    default:
      return { type: 'text' };
  }
}

/** Filas de un TextArea: entre 3 y 12, según el largo del texto. */
export function textAreaRows(text: string, min = 3, max = 12): number {
  const lines = text.split('\n').length;
  return Math.min(max, Math.max(min, lines));
}

/** Un ítem nuevo de una lista: los default de sus campos y los autoId generados. */
export function newListItem(itemSchema: ParameterSchema, generateId: () => string): JsonValue {
  switch (itemSchema.type) {
    case 'object': {
      const item: Record<string, JsonValue> = {};
      for (const [name, property] of Object.entries(itemSchema.properties)) {
        if (property['x-ui']?.autoId === true) item[name] = generateId();
        else if (property.default !== undefined) item[name] = property.default;
      }
      return item;
    }
    case 'string':
      return itemSchema.default ?? itemSchema.enum?.[0] ?? '';
    case 'number':
    case 'integer':
      return itemSchema.default ?? 0;
    case 'boolean':
      return itemSchema.default ?? false;
    case 'array':
      return itemSchema.default ?? [];
    case undefined:
      return itemSchema.default ?? '';
  }
}

/** Mueve un ítem; fuera de rango devuelve la misma lista. */
export function moveItem<T>(items: readonly T[], from: number, to: number): readonly T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return items;
  next.splice(to, 0, moved);
  return next;
}

/** Nombre del campo de un ítem que identifica su tarjeta (el autoId, si hay). */
export function itemIdField(itemSchema: ParameterSchema): string | undefined {
  if (itemSchema.type !== 'object') return undefined;
  return Object.entries(itemSchema.properties).find(([, property]) => property['x-ui']?.autoId === true)?.[0];
}

// ---------------------------------------------------------------------------------------------------------------
// Valores tipados (decisión del responsable del producto, 2026-11-27): Condición y Switch comparan con igualdad JSON
// estricta, así que un campo que acepta cualquier valor guarda cada valor con su tipo. Nunca un número como texto.

export const TYPED_VALUE_KINDS = ['text', 'number', 'boolean', 'json'] as const;
export type TypedValueKind = (typeof TYPED_VALUE_KINDS)[number];

/** Tipo de un valor fijo; `undefined` si no hay valor. Listas, objetos y null se editan como JSON. */
export function typedValueKindOf(value: JsonValue | undefined): TypedValueKind | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return 'text';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'json';
}

/** Texto que se muestra en el editor de un valor tipado. */
export function typedValueText(value: JsonValue | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export type TypedValueParse =
  | { readonly ok: true; readonly value: JsonValue | undefined }
  | { readonly ok: false; readonly reason: 'notNumber' | 'notJson' };

/** Número escrito por una persona: acepta coma decimal. Vacío no es un número. */
export function parseNumberText(text: string): number | undefined {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(normalized)) return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * Convierte el texto del editor al tipo elegido. Un texto vacío es un texto vacío; en un número o un JSON vacío
 * borra el valor. JSON.parse es un parser de datos: no ejecuta nada.
 */
export function parseTypedValue(kind: TypedValueKind, text: string): TypedValueParse {
  switch (kind) {
    case 'text':
      return { ok: true, value: text };
    case 'boolean':
      return { ok: true, value: text === 'true' };
    case 'number': {
      if (text.trim() === '') return { ok: true, value: undefined };
      const parsed = parseNumberText(text);
      return parsed === undefined ? { ok: false, reason: 'notNumber' } : { ok: true, value: parsed };
    }
    case 'json': {
      if (text.trim() === '') return { ok: true, value: undefined };
      try {
        return { ok: true, value: JSON.parse(text) as JsonValue };
      } catch {
        return { ok: false, reason: 'notJson' };
      }
    }
  }
}

/** Pasa un valor de un tipo a otro sin perder lo que se pueda: "5" → 5, 5 → "5", "true" → true. */
export function convertTypedValue(value: JsonValue | undefined, kind: TypedValueKind): JsonValue | undefined {
  const text = typedValueText(value);
  switch (kind) {
    case 'text':
      return text;
    case 'number':
      return parseNumberText(text);
    case 'boolean':
      return text === 'true';
    case 'json':
      return value;
  }
}

/**
 * El campo con el que se compara un campo de cualquier valor: el campo de cualquier valor anterior más cercano,
 * entre los hermanos y después subiendo por los objetos que lo contienen. «Comparar con» (rules[i].right) → «Valor»
 * (rules[i].left); «Es igual a» (cases[i].equals) → «Valor a comparar» (value).
 */
export function comparisonPartnerPath(
  schema: ObjectParameterSchema,
  path: ParameterPath,
): ParameterPath | undefined {
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const segment = path[depth];
    if (typeof segment !== 'string') continue;
    const parentPath = path.slice(0, depth);
    const parent = objectSchemaAt(schema, parentPath);
    if (parent === undefined) continue;
    const names = Object.keys(parent.properties);
    const index = names.indexOf(segment);
    for (let candidate = index - 1; candidate >= 0; candidate--) {
      const name = names[candidate];
      if (name === undefined) continue;
      const property = parent.properties[name];
      if (property !== undefined && property.type === undefined) return [...parentPath, name];
    }
  }
  return undefined;
}

function objectSchemaAt(schema: ObjectParameterSchema, path: ParameterPath): ObjectParameterSchema | undefined {
  let current: ParameterSchema | undefined = schema;
  for (const segment of path) {
    if (current === undefined) return undefined;
    if (typeof segment === 'number') current = current.type === 'array' ? current.items : undefined;
    else current = current.type === 'object' && Object.hasOwn(current.properties, segment) ? current.properties[segment] : undefined;
  }
  return current?.type === 'object' ? current : undefined;
}
