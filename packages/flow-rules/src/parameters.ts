import {
  isExpressionValue,
  type ArrayParameterSchema,
  type FlowDiagnosticCode,
  type JsonValue,
  type NumberParameterSchema,
  type ObjectParameterSchema,
  type ParameterPath,
  type ParameterSchema,
  type StringFormat,
  type StringParameterSchema,
} from '@nodeinfinite/contracts';
import { parseTemplate } from '@nodeinfinite/expressions';

import { isPlainRecord } from './ports';

export type ParameterIssueCode = Extract<FlowDiagnosticCode, `FLOW_PARAMETER_${string}`>;
export type ParameterIssue = {
  readonly code: ParameterIssueCode;
  readonly path: ParameterPath;
  readonly params: Readonly<Record<string, string | number>>;
  readonly fix?: 'convertToExpression';
};
export type ExpressionSite = {
  readonly path: ParameterPath;
  readonly template: string;
  readonly schema: ParameterSchema;
};

type JsonRecord = { readonly [key: string]: JsonValue };

function ownValue(record: JsonRecord, key: string): JsonValue | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function ownProperty(schema: ObjectParameterSchema, name: string): ParameterSchema | undefined {
  return Object.hasOwn(schema.properties, name) ? schema.properties[name] : undefined;
}

function isObjectSchema(schema: ParameterSchema | undefined): schema is ObjectParameterSchema {
  return schema?.type === 'object';
}

/** Los valores efectivos de un objeto: lo que tiene, y el `default` de lo que falta (como lo completaría Zod). */
function withDefaults(schema: ObjectParameterSchema, value: JsonRecord): JsonRecord {
  const missingDefaults = Object.entries(schema.properties).filter(
    ([name, property]) => property.default !== undefined && !Object.hasOwn(value, name),
  );
  if (missingDefaults.length === 0) return value;
  return {
    ...Object.fromEntries(missingDefaults.map(([name, property]) => [name, property.default ?? null])),
    ...value,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Visibilidad y obligatoriedad

/** x-ui.showWhen contra los hermanos. Si el hermano del que depende es una expresión, el campo cuenta como visible. */
export function isFieldVisible(
  schema: ParameterSchema,
  siblings: Readonly<Record<string, JsonValue>>,
): boolean {
  const showWhen = schema['x-ui']?.showWhen;
  if (showWhen === undefined) return true;
  const sibling = ownValue(siblings, showWhen.field);
  if (isExpressionValue(sibling)) return true;
  const matches = (options: readonly JsonValue[]): boolean =>
    sibling !== undefined && options.some((option) => option === sibling);
  return 'in' in showWhen ? matches(showWhen.in) : !matches(showWhen.notIn);
}

/** Campo requerido: está en `required` y es visible, o tiene requiredWhenShown y es visible. */
export function isFieldRequired(
  parent: ObjectParameterSchema,
  name: string,
  siblings: Readonly<Record<string, JsonValue>>,
): boolean {
  const property = ownProperty(parent, name);
  if (property === undefined) return false;
  const declared = (parent.required ?? []).includes(name) || property['x-ui']?.requiredWhenShown === true;
  return declared && isFieldVisible(property, siblings);
}

// ---------------------------------------------------------------------------------------------------------------
// Validación

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const DATE_TIME =
  /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function isValidDate(text: string): boolean {
  const match = DATE.exec(text);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const FORMAT_CHECKS: Readonly<Record<StringFormat, (text: string) => boolean>> = {
  email: (text) => EMAIL.test(text),
  uri: (text) => {
    if (!URL.canParse(text)) return false;
    const { protocol } = new URL(text);
    return protocol === 'http:' || protocol === 'https:';
  },
  'date-time': (text) => {
    const match = DATE_TIME.exec(text);
    return match !== null && isValidDate(match[1] ?? '');
  },
  date: isValidDate,
  time: (text) => TIME.test(text),
};

/** El catálogo es nuestro y confiable (ADR-0016); un patrón que no compila no rompe la validación. */
const patternCache = new Map<string, RegExp | null>();
function compilePattern(pattern: string): RegExp | null {
  if (!patternCache.has(pattern)) {
    let compiled: RegExp | null;
    try {
      compiled = new RegExp(pattern, 'u');
    } catch {
      compiled = null;
    }
    patternCache.set(pattern, compiled);
  }
  return patternCache.get(pattern) ?? null;
}

const LITERAL_EXPECTED = { number: 'number', integer: 'integer', boolean: 'boolean' } as const;

class ParameterValidator {
  readonly issues: ParameterIssue[] = [];
  readonly expressions: ExpressionSite[] = [];

  private report(
    code: ParameterIssueCode,
    path: ParameterPath,
    params: Readonly<Record<string, string | number>> = {},
    fix?: 'convertToExpression',
  ): void {
    this.issues.push(fix === undefined ? { code, path, params } : { code, path, params, fix });
  }

  object(
    schema: ObjectParameterSchema,
    value: JsonRecord,
    path: ParameterPath,
    skip?: ReadonlySet<string>,
  ): void {
    const effective = withDefaults(schema, value);
    for (const [name, property] of Object.entries(schema.properties)) {
      if (skip?.has(name) === true || !isFieldVisible(property, effective)) continue;
      const fieldPath = [...path, name];
      const fieldValue = ownValue(value, name);
      const isRequired = isFieldRequired(schema, name, effective);
      if (fieldValue === undefined) {
        if (isRequired && property.default === undefined) this.report('FLOW_PARAMETER_REQUIRED', fieldPath);
        continue;
      }
      const isEmpty = fieldValue === '' || (isExpressionValue(fieldValue) && fieldValue.$expr === '');
      if (isRequired && isEmpty) {
        this.report('FLOW_PARAMETER_REQUIRED', fieldPath);
        continue;
      }
      this.value(property, fieldValue, fieldPath);
    }

    const extra = schema.additionalProperties;
    for (const [name, extraValue] of Object.entries(value)) {
      if (Object.hasOwn(schema.properties, name)) continue;
      if (typeof extra === 'object') this.value(extra, extraValue, [...path, name]);
      else if (extra !== true) this.report('FLOW_PARAMETER_UNKNOWN', [...path, name], { name });
    }
  }

  value(schema: ParameterSchema, value: JsonValue, path: ParameterPath): void {
    if (isExpressionValue(value)) {
      this.expression(schema, value.$expr, path);
      return;
    }
    const acceptsText = schema.type === 'string' || schema.type === undefined;
    if (acceptsText && typeof value === 'string' && value.includes('{{')) {
      const acceptsExpressions = schema['x-expression'] === true;
      this.report(
        'FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION',
        path,
        {},
        acceptsExpressions ? 'convertToExpression' : undefined,
      );
    }
    switch (schema.type) {
      case undefined:
        // Cualquier valor, también null (así llegan los campos que admiten null).
        return;
      case 'string':
        this.string(schema, value, path);
        return;
      case 'number':
      case 'integer':
        this.number(schema, value, path);
        return;
      case 'boolean':
        if (typeof value !== 'boolean') this.report('FLOW_PARAMETER_TYPE', path, { expected: 'boolean' });
        return;
      case 'array':
        this.array(schema, value, path);
        return;
      case 'object':
        if (isPlainRecord(value)) this.object(schema, value, path);
        else this.report('FLOW_PARAMETER_TYPE', path, { expected: 'object' });
        return;
    }
  }

  private expression(schema: ParameterSchema, template: string, path: ParameterPath): void {
    if (schema['x-expression'] !== true) {
      this.report('FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED', path);
      return;
    }
    this.expressions.push({ path, template, schema });
    if (schema.type === 'number' || schema.type === 'integer' || schema.type === 'boolean') {
      const parsed = parseTemplate(template);
      const hasData = parsed.parts.some((part) => part.kind === 'interpolation');
      if (hasData && !parsed.isSingleExpression) {
        this.report('FLOW_PARAMETER_EXPRESSION_ALWAYS_TEXT', path, {
          expected: LITERAL_EXPECTED[schema.type],
        });
      }
    }
  }

  private string(schema: StringParameterSchema, value: JsonValue, path: ParameterPath): void {
    if (typeof value !== 'string') {
      this.report('FLOW_PARAMETER_TYPE', path, { expected: 'text' });
      return;
    }
    if (schema.enum !== undefined) {
      if (!schema.enum.includes(value)) this.report('FLOW_PARAMETER_ENUM', path);
      return;
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      this.report('FLOW_PARAMETER_TOO_SHORT', path, { min: schema.minLength });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      this.report('FLOW_PARAMETER_TOO_LONG', path, { max: schema.maxLength });
    }
    if (schema.format !== undefined) {
      if (!FORMAT_CHECKS[schema.format](value))
        this.report('FLOW_PARAMETER_FORMAT', path, { format: schema.format });
    } else if (schema.pattern !== undefined) {
      const pattern = compilePattern(schema.pattern);
      if (pattern !== null && !pattern.test(value)) this.report('FLOW_PARAMETER_PATTERN', path);
    }
  }

  private number(schema: NumberParameterSchema, value: JsonValue, path: ParameterPath): void {
    if (typeof value !== 'number') {
      this.report('FLOW_PARAMETER_TYPE', path, { expected: schema.type });
      return;
    }
    if (schema.type === 'integer' && !Number.isInteger(value))
      this.report('FLOW_PARAMETER_NOT_INTEGER', path);
    if (schema.minimum !== undefined && value < schema.minimum) {
      this.report('FLOW_PARAMETER_TOO_SMALL', path, { min: schema.minimum });
    } else if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      this.report('FLOW_PARAMETER_TOO_SMALL', path, { min: schema.exclusiveMinimum });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      this.report('FLOW_PARAMETER_TOO_LARGE', path, { max: schema.maximum });
    } else if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) {
      this.report('FLOW_PARAMETER_TOO_LARGE', path, { max: schema.exclusiveMaximum });
    }
  }

  private array(schema: ArrayParameterSchema, value: JsonValue, path: ParameterPath): void {
    if (!Array.isArray(value)) {
      this.report('FLOW_PARAMETER_TYPE', path, { expected: 'list' });
      return;
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      this.report('FLOW_PARAMETER_TOO_FEW_ITEMS', path, { min: schema.minItems });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      this.report('FLOW_PARAMETER_TOO_MANY_ITEMS', path, { max: schema.maxItems });
    }

    const items = schema.items;
    if (!isObjectSchema(items)) {
      value.forEach((item, index) => this.value(items, item, [...path, index]));
      return;
    }
    const autoIdFields = new Set(
      Object.entries(items.properties)
        .filter(([, property]) => property['x-ui']?.autoId === true)
        .map(([name]) => name),
    );
    value.forEach((item, index) => {
      if (isPlainRecord(item)) this.object(items, item, [...path, index], autoIdFields);
      else this.value(items, item, [...path, index]);
    });
    for (const field of autoIdFields) this.itemIds(value, field, path);
    const uniqueBy = schema['x-ui']?.uniqueBy;
    if (uniqueBy !== undefined) this.uniqueItems(value, uniqueBy, path);
  }

  /** Los campos autoId los genera el formulario: vacíos o repetidos son un solo problema, FLOW_PARAMETER_ITEM_ID. */
  private itemIds(list: readonly JsonValue[], field: string, path: ParameterPath): void {
    const seen = new Set<string>();
    list.forEach((item, index) => {
      if (!isPlainRecord(item)) return;
      const id = ownValue(item, field);
      const isValid = typeof id === 'string' && id.trim() !== '' && !seen.has(id);
      if (typeof id === 'string') seen.add(id);
      if (!isValid) this.report('FLOW_PARAMETER_ITEM_ID', [...path, index, field]);
    });
  }

  private uniqueItems(list: readonly JsonValue[], field: string, path: ParameterPath): void {
    const seen = new Set<string>();
    list.forEach((item, index) => {
      if (!isPlainRecord(item)) return;
      const raw = ownValue(item, field);
      if (typeof raw !== 'string' || raw.trim() === '') return;
      const value = raw.trim();
      if (seen.has(value)) this.report('FLOW_PARAMETER_DUPLICATE_ITEM', [...path, index, field], { value });
      seen.add(value);
    });
  }
}

/** Recorre el valor contra el dialecto. Nunca lanza. */
export function validateParameters(
  schema: ObjectParameterSchema,
  parameters: Readonly<Record<string, JsonValue>>,
): { readonly issues: readonly ParameterIssue[]; readonly expressions: readonly ExpressionSite[] } {
  const validator = new ParameterValidator();
  validator.object(schema, parameters, []);
  return { issues: validator.issues, expressions: validator.expressions };
}

// ---------------------------------------------------------------------------------------------------------------
// Valores por defecto

function cloneJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(cloneJson);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, cloneJson(child)]));
  }
  return value;
}

function autoIdFieldsOf(schema: ObjectParameterSchema): readonly string[] {
  return Object.entries(schema.properties)
    .filter(([, property]) => property['x-ui']?.autoId === true)
    .map(([name]) => name);
}

function defaultList(schema: ArrayParameterSchema, generateId: () => string): JsonValue[] | undefined {
  const items = schema.items;
  if (schema.default !== undefined) {
    const copy = schema.default.map(cloneJson);
    if (!isObjectSchema(items)) return copy;
    const autoIds = autoIdFieldsOf(items);
    return copy.map((item) =>
      isPlainRecord(item) && autoIds.length > 0
        ? { ...item, ...Object.fromEntries(autoIds.map((field) => [field, generateId()])) }
        : item,
    );
  }
  const count = schema.minItems ?? 0;
  if (count < 1) return undefined;
  if (isObjectSchema(items))
    return Array.from({ length: count }, () => defaultObject(items, generateId, true));
  if (items.default === undefined) return undefined;
  const itemDefault = items.default;
  return Array.from({ length: count }, () => cloneJson(itemDefault));
}

function defaultObject(
  schema: ObjectParameterSchema,
  generateId: () => string,
  isListItem: boolean,
): Record<string, JsonValue> {
  const entries: [string, JsonValue][] = [];
  for (const [name, property] of Object.entries(schema.properties)) {
    if (isListItem && property['x-ui']?.autoId === true) {
      entries.push([name, generateId()]);
    } else if (property.type === 'array') {
      const list = defaultList(property, generateId);
      if (list !== undefined) entries.push([name, list]);
    } else if (property.default !== undefined) {
      entries.push([name, cloneJson(property.default)]);
    } else if (property.type === 'object') {
      const nested = defaultObject(property, generateId, false);
      if (Object.keys(nested).length > 0) entries.push([name, nested]);
    }
  }
  return Object.fromEntries(entries);
}

/** Toma los `default`. Una lista con `default` lo usa (regenerando los campos autoId); si no tiene y minItems ≥ 1,
 *  arma esa cantidad de ítems con los defaults de sus campos y genera los autoId con generateId. */
export function defaultParameters(
  schema: ObjectParameterSchema,
  generateId: () => string,
): Record<string, JsonValue> {
  return defaultObject(schema, generateId, false);
}

// ---------------------------------------------------------------------------------------------------------------
// Caminos

/** Todos los { $expr } con su camino. */
export function listExpressionSites(
  parameters: Readonly<Record<string, JsonValue>>,
): readonly { readonly path: ParameterPath; readonly template: string }[] {
  const sites: { path: ParameterPath; template: string }[] = [];
  const visit = (value: JsonValue, path: ParameterPath): void => {
    if (isExpressionValue(value)) {
      sites.push({ path, template: value.$expr });
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, [...path, index]));
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, child] of Object.entries(value)) visit(child, [...path, key]);
    }
  };
  for (const [name, value] of Object.entries(parameters)) visit(value, [name]);
  return sites;
}

function childSchema(schema: ParameterSchema, segment: string | number): ParameterSchema | undefined {
  if (typeof segment === 'number') return schema.type === 'array' ? schema.items : undefined;
  if (schema.type !== 'object') return undefined;
  const property = ownProperty(schema, segment);
  if (property !== undefined) return property;
  return typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined;
}

export function schemaAtPath(
  schema: ObjectParameterSchema,
  path: ParameterPath,
): ParameterSchema | undefined {
  let current: ParameterSchema | undefined = schema;
  for (const segment of path) {
    if (current === undefined) return undefined;
    current = childSchema(current, segment);
  }
  return current;
}

/** "fecha_turno" → "Fecha turno"; "includeInput" → "Include input". */
function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[_\s-]+/)
    .filter((word) => word !== '')
    .map((word) => word.toLowerCase())
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Para los mensajes: title, o la clave humanizada ("fecha_turno" → "Fecha turno"); en un índice, "<itemTitle> <n>". */
export function parameterLabelAt(schema: ObjectParameterSchema, path: ParameterPath): string {
  const last = path[path.length - 1];
  if (last === undefined) return schema.title ?? '';
  const parentPath = path.slice(0, -1);
  if (typeof last === 'number') {
    const list = schemaAtPath(schema, parentPath);
    const parentKey = parentPath[parentPath.length - 1];
    const base =
      list?.['x-ui']?.itemTitle ?? list?.title ?? (typeof parentKey === 'string' ? humanize(parentKey) : '');
    return `${base} ${last + 1}`.trim();
  }
  return schemaAtPath(schema, path)?.title ?? humanize(last);
}
