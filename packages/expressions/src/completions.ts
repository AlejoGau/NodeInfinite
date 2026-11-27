import { CONTEXT_MEMBERS, isContextRoot } from './analyze';
import { FUNCTION_SIGNATURES, type ExpressionFunctionName } from './functions/index';
import { isIdentifierName, isIdentifierPart, tokenize, type Punctuator, type Token } from './lexer';
import { NODES_ROOT } from './references';
import { scanTemplate } from './template';

export type CompletionProvider = {
  readonly roots: readonly string[];
  readonly functions: readonly ExpressionFunctionName[];
  nodeKeys(): readonly { readonly key: string; readonly label: string; readonly detail?: string }[];
  fields(
    key: string,
    path: readonly (string | number)[],
  ): readonly { readonly name: string; readonly label?: string; readonly detail?: string }[];
};

export type CompletionItem = {
  readonly kind: 'root' | 'node' | 'nodeProperty' | 'field' | 'function';
  readonly label: string;
  readonly insertText: string;
  readonly detail?: string;
};

export type CompletionResult = {
  readonly replaceFrom: number;
  readonly replaceTo: number;
  readonly items: readonly CompletionItem[];
};

const NODE_PROPERTIES = ['output', 'status'] as const;

/** Después de estos tokens empieza un operando: ahí se ofrecen raíces y funciones. */
const OPERAND_PUNCTUATORS: ReadonlySet<Punctuator> = new Set([
  '(',
  '[',
  ',',
  '?',
  ':',
  '+',
  '-',
  '*',
  '/',
  '%',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  '??',
]);
const OPERAND_KEYWORDS: ReadonlySet<string> = new Set(['and', 'or', 'not']);

function startsOperand(token: Token | undefined): boolean {
  if (token === undefined) return true;
  if (token.kind === 'punctuator') return OPERAND_PUNCTUATORS.has(token.value);
  return token.kind === 'name' && OPERAND_KEYWORDS.has(token.value);
}

function isPunctuator(token: Token | undefined, value: Punctuator): boolean {
  return token?.kind === 'punctuator' && token.value === value;
}

/**
 * El camino de accesos con que terminan los tokens (`nodes.clave.output.items[0]` → ['nodes', 'clave', 'output',
 * 'items', 0]), o null si no terminan en una cadena que empiece por un nombre suelto.
 */
function trailingAccessPath(tokens: readonly Token[]): (string | number)[] | null {
  const path: (string | number)[] = [];
  let index = tokens.length - 1;
  for (;;) {
    const token = tokens[index];
    if (isPunctuator(token, ']')) {
      const literal = tokens[index - 1];
      if (!isPunctuator(tokens[index - 2], '[') || (literal?.kind !== 'string' && literal?.kind !== 'number'))
        return null;
      path.unshift(literal.value);
      index -= 3;
      continue;
    }
    if (token?.kind !== 'name') return null;
    path.unshift(token.value);
    if (!isPunctuator(tokens[index - 1], '.')) return path;
    index -= 2;
  }
}

function rootAndFunctionItems(provider: CompletionProvider): CompletionItem[] {
  const roots = provider.roots.map((root): CompletionItem => ({
    kind: 'root',
    label: root,
    insertText: root,
  }));
  const functions = provider.functions.map((name): CompletionItem => ({
    kind: 'function',
    label: name,
    insertText: FUNCTION_SIGNATURES[name].maxArgs === 0 ? `${name}()` : `${name}(`,
  }));
  return [...roots, ...functions];
}

function withDetail(item: Omit<CompletionItem, 'detail'>, detail: string | undefined): CompletionItem {
  return detail === undefined ? item : { ...item, detail };
}

function memberItems(path: readonly (string | number)[], provider: CompletionProvider): CompletionItem[] {
  const [root, key, property, ...fieldPath] = path;
  if (typeof root !== 'string' || !provider.roots.includes(root)) return [];
  if (root !== NODES_ROOT) {
    const members: readonly string[] = isContextRoot(root) ? CONTEXT_MEMBERS[root] : [];
    return key === undefined ? members.map((name) => ({ kind: 'field', label: name, insertText: name })) : [];
  }
  if (key === undefined) {
    return provider
      .nodeKeys()
      .map((node) => withDetail({ kind: 'node', label: node.label, insertText: node.key }, node.detail));
  }
  if (typeof key !== 'string') return [];
  if (property === undefined)
    return NODE_PROPERTIES.map((name) => ({ kind: 'nodeProperty', label: name, insertText: name }));
  if (property !== 'output') return [];
  // Un campo que no es identificador necesita corchetes y no se puede escribir después de un punto: lo ofrece
  // el selector de datos, no el autocompletado.
  return provider
    .fields(key, fieldPath)
    .filter((field) => isIdentifierName(field.name))
    .map((field) =>
      withDetail({ kind: 'field', label: field.label ?? field.name, insertText: field.name }, field.detail),
    );
}

/** null si el cursor no está dentro de una interpolación. Contextos: al empezar un identificador; después de "nodes.";
 *  después de "nodes.<key>." (output o status); después de "nodes.<key>.output." y más campos. */
export function getCompletions(
  source: string,
  cursor: number,
  provider: CompletionProvider,
): CompletionResult | null {
  const interpolation = scanTemplate(source).find(
    (segment) =>
      segment.kind === 'interpolation' &&
      segment.innerSpan.start <= cursor &&
      cursor <= segment.innerSpan.end,
  );
  if (interpolation === undefined || interpolation.kind !== 'interpolation') return null;
  const { innerSpan } = interpolation;

  let wordStart = cursor;
  while (wordStart > innerSpan.start && isIdentifierPart(source[wordStart - 1])) wordStart--;
  let wordEnd = cursor;
  while (wordEnd < innerSpan.end && isIdentifierPart(source[wordEnd])) wordEnd++;
  const word = source.slice(wordStart, cursor).toLowerCase();
  const result = (items: readonly CompletionItem[]): CompletionResult => ({
    replaceFrom: wordStart,
    replaceTo: wordEnd,
    items: items.filter((item) => item.insertText.toLowerCase().startsWith(word)),
  });

  const lexed = tokenize(source, innerSpan.start, wordStart);
  // Dentro de un texto entre comillas, después de un número o con algo que no se entiende antes: no se sugiere nada.
  if (lexed.error !== null || /^[0-9]/.test(word)) return result([]);
  const tokens = lexed.tokens.slice(0, -1);
  const previous = tokens.at(-1);
  if (isPunctuator(previous, '.')) {
    const path = trailingAccessPath(tokens.slice(0, -1));
    return result(path === null ? [] : memberItems(path, provider));
  }
  return result(startsOperand(previous) ? rootAndFunctionItems(provider) : []);
}
