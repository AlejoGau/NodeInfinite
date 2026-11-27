import {
  hasOwnKeys,
  isJsonList,
  isJsonObject,
  readItem,
  toBoundedTemplateText,
  type ReadonlyJson,
} from '../values';
import type { FunctionCall, FunctionImplementations } from './index';

const DEFAULT_SEPARATOR = ', ';

/** En unidades UTF-16, como los tramos y las comparaciones: un emoji puede contar 2. */
function length(call: FunctionCall): number {
  const value = call.value(0);
  return isJsonList(value) ? value.length : call.text(0).length;
}

/** Elemento en la posición que elige `pick` según el largo; una lista vacía da null. No copia la lista. */
function itemAt(call: FunctionCall, pick: (length: number) => number): ReadonlyJson {
  const value = call.value(0);
  return isJsonList(value) ? readItem(value, pick(value.length)) : call.mismatch(0, 'list', value);
}

/** Arma el texto de a un elemento y corta apenas supera maxStringLength. */
function join(call: FunctionCall): string {
  const items = call.list(0);
  const separator = call.optionalText(1, DEFAULT_SEPARATOR);
  const max = call.limits.maxStringLength;
  let joined = '';
  for (const [position, item] of items.entries()) {
    const piece = toBoundedTemplateText(item, max - joined.length);
    if (piece === null) return call.failWith('EXPR_STRING_TOO_LONG', null, { max });
    joined += position === 0 ? piece : separator + piece;
    if (joined.length > max) return call.failWith('EXPR_STRING_TOO_LONG', null, { max });
  }
  return joined;
}

function isEmpty(call: FunctionCall): boolean {
  const value = call.value(0);
  if (value === null || value === '') return true;
  if (isJsonList(value)) return value.length === 0;
  return isJsonObject(value) && !hasOwnKeys(value);
}

export const listFunctions = {
  length,
  first: (call) => itemAt(call, () => 0),
  last: (call) => itemAt(call, (size) => size - 1),
  join,
  isEmpty,
} satisfies FunctionImplementations;
