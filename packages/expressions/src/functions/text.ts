import { isJsonList, jsonEquals, listItems, toBoundedTemplateText } from '../values';
import type { FunctionCall, FunctionImplementations } from './index';

function capitalize(text: string): string {
  const [first = '', ...rest] = text;
  return first.toUpperCase() + rest.join('').toLowerCase();
}

/** Todas las apariciones literales, sin expresiones regulares. El largo se calcula antes de armar el texto. */
function replaceAll(call: FunctionCall): string {
  const text = call.text(0);
  const search = call.text(1);
  const replacement = call.text(2);
  // Un texto vacío no aparece "entre" cada carácter: se devuelve igual.
  if (search === '') return text;
  let occurrences = 0;
  for (let at = text.indexOf(search); at >= 0; at = text.indexOf(search, at + search.length)) occurrences++;
  const resultLength = text.length + occurrences * (replacement.length - search.length);
  const max = call.limits.maxStringLength;
  if (resultLength > max) call.failWith('EXPR_STRING_TOO_LONG', null, { max });
  return text.split(search).join(replacement);
}

/** Con separador vacío, separa por caracteres (puntos de código, para no partir un emoji). */
function split(call: FunctionCall): string[] {
  const text = call.text(0);
  const separator = call.text(1);
  return separator === '' ? Array.from(text) : text.split(separator);
}

function contains(call: FunctionCall): boolean {
  const haystack = call.value(0);
  if (isJsonList(haystack)) {
    const needle = call.value(1);
    return listItems(haystack).some((item) => jsonEquals(item, needle));
  }
  return call.text(0).includes(call.text(1));
}

function text(call: FunctionCall): string {
  const max = call.limits.maxStringLength;
  return toBoundedTemplateText(call.value(0), max) ?? call.failWith('EXPR_STRING_TOO_LONG', 0, { max });
}

export const textFunctions = {
  upper: (call) => call.text(0).toUpperCase(),
  lower: (call) => call.text(0).toLowerCase(),
  trim: (call) => call.text(0).trim(),
  capitalize: (call) => capitalize(call.text(0)),
  replace: replaceAll,
  split,
  contains,
  startsWith: (call) => call.text(0).startsWith(call.text(1)),
  endsWith: (call) => call.text(0).endsWith(call.text(1)),
  text,
} satisfies FunctionImplementations;
