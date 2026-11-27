/** Valor JSON de solo lectura: el dominio de las expresiones. No existe `undefined`: lo que falta es `null`. */
export type ReadonlyJson =
  null | boolean | number | string | readonly ReadonlyJson[] | { readonly [key: string]: ReadonlyJson };

export type JsonList = readonly ReadonlyJson[];
export type JsonObject = { readonly [key: string]: ReadonlyJson };
export type ValueKind = 'null' | 'boolean' | 'number' | 'text' | 'list' | 'object';

/** Nunca se leen, aunque un objeto los tenga como propios: cierran el camino a los prototipos. */
const FORBIDDEN_PROPERTIES: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export function isForbiddenProperty(name: string): boolean {
  return FORBIDDEN_PROPERTIES.has(name);
}

export function isJsonList(value: ReadonlyJson): value is JsonList {
  return Array.isArray(value);
}

export function isJsonObject(value: ReadonlyJson): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function kindOf(value: ReadonlyJson): ValueKind {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return 'text';
  return isJsonList(value) ? 'list' : 'object';
}

/**
 * Lleva a JSON lo que llega de afuera (las raíces del contexto) sin ejecutar código ajeno: funciones, símbolos,
 * `undefined`, números no finitos y objetos que no son planos (clases, Date, Map) cuentan como `null`. Las
 * listas y los objetos planos se devuelven tal cual y sus hijos se vuelven a pasar por acá al leerlos.
 */
export function toJsonValue(raw: unknown): ReadonlyJson {
  switch (typeof raw) {
    case 'string':
    case 'boolean':
      return raw;
    case 'number':
      return Number.isFinite(raw) ? raw : null;
    case 'object':
      if (raw === null) return null;
      if (Array.isArray(raw)) return raw;
      // Se lee siempre con readOwnValue, así que el objeto no necesita cumplir la forma para ser seguro.
      return isPlainObject(raw) ? (raw as JsonObject) : null;
    default:
      return null;
  }
}

function isPlainObject(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Valor de una propiedad propia. Un getter no se ejecuta: da `null`. */
function readOwnValue(container: object, key: string | number): ReadonlyJson {
  return toJsonValue(Object.getOwnPropertyDescriptor(container, key)?.value);
}

/** `a.b`: propiedad propia de un objeto plano. Un nombre prohibido, un getter o un no-objeto dan `null`. */
export function readProperty(container: ReadonlyJson, name: string): ReadonlyJson {
  if (!isJsonObject(container) || isForbiddenProperty(name)) return null;
  return readOwnValue(container, name);
}

/** `lista[i]`: el elemento si `i` es un entero no negativo dentro de la lista; si no, `null`. */
export function readItem(list: JsonList, index: number): ReadonlyJson {
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return null;
  return readOwnValue(list, index);
}

/** `a[i]`: lista con índice entero, u objeto con texto. Cualquier otra combinación da `null`. */
export function readIndexed(container: ReadonlyJson, index: ReadonlyJson): ReadonlyJson {
  if (isJsonList(container)) return typeof index === 'number' ? readItem(container, index) : null;
  return typeof index === 'string' ? readProperty(container, index) : null;
}

/** Copia de los elementos, leídos de forma segura. */
export function listItems(list: JsonList): ReadonlyJson[] {
  const items: ReadonlyJson[] = [];
  for (let index = 0; index < list.length; index++) items.push(readOwnValue(list, index));
  return items;
}

export function hasOwnKeys(value: JsonObject): boolean {
  return Object.keys(value).length > 0;
}

/** Falsos: `false`, `null`, `0`, `''` y `[]`. Todo lo demás es verdadero, incluido `{}`. */
export function isTruthy(value: ReadonlyJson): boolean {
  if (value === null || value === false || value === 0 || value === '') return false;
  return !(isJsonList(value) && value.length === 0);
}

/** Igualdad JSON en profundidad, sin conversiones; en los objetos no importa el orden de las claves. */
export function jsonEquals(left: ReadonlyJson, right: ReadonlyJson): boolean {
  // Iterativa a propósito: un valor muy anidado de las raíces no puede agotar la pila.
  const pending: [ReadonlyJson, ReadonlyJson][] = [[left, right]];
  for (let pair = pending.pop(); pair !== undefined; pair = pending.pop()) {
    const [a, b] = pair;
    if (a === b) continue;
    if (isJsonList(a) && isJsonList(b)) {
      if (a.length !== b.length) return false;
      for (let index = 0; index < a.length; index++)
        pending.push([readOwnValue(a, index), readOwnValue(b, index)]);
      continue;
    }
    if (isJsonObject(a) && isJsonObject(b)) {
      const keys = Object.keys(a);
      const otherKeys = new Set(Object.keys(b));
      if (keys.length !== otherKeys.size) return false;
      for (const key of keys) {
        if (!otherKeys.has(key)) return false;
        pending.push([readOwnValue(a, key), readOwnValue(b, key)]);
      }
      continue;
    }
    return false;
  }
  return true;
}

type OpenComposite =
  | { readonly kind: 'list'; readonly list: JsonList; next: number }
  | { readonly kind: 'object'; readonly object: JsonObject; readonly keys: readonly string[]; next: number };

/**
 * El mismo texto que `JSON.stringify` para un valor JSON, pero leyendo solo propiedades propias (un getter da
 * `null`) y cortando en cuanto supera `maxLength`: en ese caso devuelve `null`.
 */
export function serializeJson(
  value: ReadonlyJson,
  maxLength: number = Number.POSITIVE_INFINITY,
): string | null {
  // Iterativa a propósito, igual que jsonEquals.
  let output = '';
  const open: OpenComposite[] = [];
  const write = (item: ReadonlyJson): void => {
    if (isJsonList(item)) {
      output += '[';
      open.push({ kind: 'list', list: item, next: 0 });
    } else if (isJsonObject(item)) {
      output += '{';
      open.push({ kind: 'object', object: item, keys: Object.keys(item), next: 0 });
    } else {
      output += typeof item === 'string' ? JSON.stringify(item) : String(item);
    }
  };

  write(value);
  for (let top = open.at(-1); top !== undefined; top = open.at(-1)) {
    if (output.length > maxLength) return null;
    const size = top.kind === 'list' ? top.list.length : top.keys.length;
    if (top.next >= size) {
      output += top.kind === 'list' ? ']' : '}';
      open.pop();
      continue;
    }
    if (top.next > 0) output += ',';
    if (top.kind === 'list') {
      write(readOwnValue(top.list, top.next));
    } else {
      const key = top.keys[top.next] ?? '';
      output += `${JSON.stringify(key)}:`;
      write(readOwnValue(top.object, key));
    }
    top.next += 1;
  }
  return output.length > maxLength ? null : output;
}

/** Texto de un valor dentro de una plantilla, o `null` si supera `maxLength`. */
export function toBoundedTemplateText(value: ReadonlyJson, maxLength: number): string | null {
  if (value === null) return '';
  if (typeof value === 'string') return value.length > maxLength ? null : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return serializeJson(value, maxLength);
}

/** Texto tal cual; número con `String(n)`; `true`/`false`; `null` como `''`; listas y objetos como JSON. */
export function toTemplateText(value: ReadonlyJson): string {
  return toBoundedTemplateText(value, Number.POSITIVE_INFINITY) ?? '';
}

/** `-0` se muestra igual que `0`, pero se normaliza para que ningún resultado dependa de él. */
export function withoutNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}
