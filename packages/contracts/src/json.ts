import { z } from 'zod';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

/**
 * Niveles de listas y objetos anidados que admite un valor JSON. Zod y JSON.stringify recorren con recursión: un valor
 * mucho más profundo agota la pila y lanza en vez de fallar. Un valor más profundo que esto se rechaza como inválido.
 */
export const MAX_JSON_DEPTH = 64;

/**
 * True si `value` no anida más de `maxDepth` listas u objetos (un primitivo tiene profundidad 0; `[]`, 1). Iterativo:
 * no usa la pila de llamadas, así que no lanza por profundo que sea el valor.
 */
export function isWithinJsonDepth(value: unknown, maxDepth: number = MAX_JSON_DEPTH): boolean {
  const pending: { readonly value: unknown; readonly depth: number }[] = [{ value, depth: 0 }];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (typeof next.value !== 'object' || next.value === null) continue;
    const depth = next.depth + 1;
    if (depth > maxDepth) return false;
    const children: readonly unknown[] = Array.isArray(next.value) ? next.value : Object.values(next.value);
    for (const child of children) pending.push({ value: child, depth });
  }
  return true;
}

export const jsonPrimitiveSchema = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
const jsonTreeSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([jsonPrimitiveSchema, z.array(jsonTreeSchema), z.record(z.string(), jsonTreeSchema)]),
);
/** La profundidad se mide antes de entrar a la parte recursiva: un valor demasiado profundo falla sin lanzar. */
export const jsonValueSchema: z.ZodType<JsonValue> = z
  .unknown()
  .refine((value) => isWithinJsonDepth(value), { abort: true })
  .pipe(jsonTreeSchema);

export const MAX_EXPRESSION_TEMPLATE_LENGTH = 10_000;

/** Parámetro en modo Expresión (ADR-0016). `$expr` es una clave reservada. */
export const expressionValueSchema = z.strictObject({
  $expr: z.string().max(MAX_EXPRESSION_TEMPLATE_LENGTH),
});
export type ExpressionValue = z.infer<typeof expressionValueSchema>;

/** True solo para objetos con exactamente una clave `$expr` de tipo string. */
export function isExpressionValue(value: unknown): value is ExpressionValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === '$expr' && '$expr' in value && typeof value.$expr === 'string';
}

/** Camino dentro de un valor JSON: ["cases", 2, "equals"]. */
export type JsonPath = readonly (string | number)[];

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isListIndex(index: number): boolean {
  return Number.isInteger(index) && index >= 0;
}

/** Lee sin lanzar; `undefined` si el camino no existe. Solo propiedades propias. */
export function getJsonAtPath(value: JsonValue, path: JsonPath): JsonValue | undefined {
  let current: JsonValue | undefined = value;
  for (const segment of path) {
    current = childAt(current, segment);
    if (current === undefined) return undefined;
  }
  return current;
}

/** Un número solo indexa listas y un texto solo indexa objetos: no hay conversiones entre los dos. */
function childAt(container: JsonValue | undefined, segment: string | number): JsonValue | undefined {
  if (typeof segment === 'number') {
    if (!Array.isArray(container) || !isListIndex(segment)) return undefined;
    return container[segment];
  }
  if (!isJsonObject(container) || !Object.hasOwn(container, segment)) return undefined;
  return container[segment];
}

/**
 * Devuelve una copia con el cambio (inmutable). `undefined` borra la clave o el ítem. Crea objetos intermedios si faltan.
 *
 * - Lo que no cambia se comparte con el original, y un cambio que no cambia nada devuelve el mismo valor.
 * - Un segmento numérico crea una lista y uno de texto, un objeto; si en el camino hay un valor de otro tipo, se reemplaza.
 * - Un índice más allá del final de una lista no se escribe (dejaría huecos, que no son JSON); el final mismo agrega.
 * - Con el camino vacío devuelve `next`, o `value` si `next` es `undefined`: la raíz no se puede borrar.
 */
export function setJsonAtPath(value: JsonValue, path: JsonPath, next: JsonValue | undefined): JsonValue {
  return applyAtPath(value, path, next) ?? value;
}

/** `undefined` como resultado significa "quitar este valor de su contenedor". */
function applyAtPath(
  current: JsonValue | undefined,
  path: JsonPath,
  next: JsonValue | undefined,
): JsonValue | undefined {
  const [segment, ...rest] = path;
  if (segment === undefined) return next;
  if (typeof segment === 'number') return applyAtIndex(current, segment, rest, next);
  return applyAtKey(current, segment, rest, next);
}

function applyAtKey(
  current: JsonValue | undefined,
  key: string,
  rest: JsonPath,
  next: JsonValue | undefined,
): JsonValue | undefined {
  const isDeleting = next === undefined;
  if (!isJsonObject(current)) {
    if (isDeleting) return current;
    const child = applyAtPath(undefined, rest, next);
    return child === undefined ? current : { [key]: child };
  }

  const previousChild = Object.hasOwn(current, key) ? current[key] : undefined;
  if (isDeleting && previousChild === undefined) return current;
  const child = applyAtPath(previousChild, rest, next);
  if (child === previousChild) return current;
  return withKey(current, key, child);
}

function withKey(record: JsonObject, key: string, child: JsonValue | undefined): JsonObject {
  if (child !== undefined) return { ...record, [key]: child };
  const { [key]: _removed, ...remaining } = record;
  return remaining;
}

function applyAtIndex(
  current: JsonValue | undefined,
  index: number,
  rest: JsonPath,
  next: JsonValue | undefined,
): JsonValue | undefined {
  const isDeleting = next === undefined;
  if (!isListIndex(index)) return current;
  if (!Array.isArray(current)) {
    if (isDeleting || index > 0) return current;
    const item = applyAtPath(undefined, rest, next);
    return item === undefined ? current : [item];
  }

  if (index > current.length || (isDeleting && index === current.length)) return current;
  const previousItem = current[index];
  const item = applyAtPath(previousItem, rest, next);
  if (item === previousItem) return current;
  return withItem(current, index, item);
}

function withItem(list: readonly JsonValue[], index: number, item: JsonValue | undefined): JsonValue[] {
  if (item === undefined) return list.filter((_, position) => position !== index);
  const copy = [...list];
  copy[index] = item;
  return copy;
}
