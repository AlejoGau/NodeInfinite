import type { CatalogIndex, CatalogNodeType, NodeCategory } from '@nodeinfinite/contracts';

/**
 * Búsqueda en el catálogo por palabras, en español (docs/12-vista-tecnica.md §9.3). La usan la paleta de la vista
 * técnica y las sugerencias del diálogo de conversión del tablero.
 */
export type CatalogMatch = {
  readonly nodeType: CatalogNodeType;
  readonly score: number;
  /** Las keywords del catálogo que coincidieron, en el orden del catálogo: arman la razón de una sugerencia. */
  readonly matchedKeywords: readonly string[];
};

const STOP_WORDS = new Set(
  'el la los las un una unos unas de del al a y o que se lo le les por para con en mi su me te'.split(' '),
);
const PUNCTUATION = /[¿?¡!.,;:()"']/g;
const DIACRITICS = /\p{Diacritic}/gu;

const SCORE = {
  keywordPhrase: 4,
  keywordExact: 3,
  keywordStem: 2,
  nameWord: 2,
  descriptionWord: 1,
  preferredCategory: 3,
} as const;

/** Sin tildes, en minúsculas, sin signos y sin palabras vacías. */
export function normalizeSearchText(text: string): readonly string[] {
  return text
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .replace(PUNCTUATION, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

/**
 * Raíz común: comparten un prefijo de al menos max(4, min(largo) − 2) letras. "reviso" ~ "revisar", "mando" ~
 * "mandar"; "casa" no ~ "caso".
 */
export function sharesStem(a: string, b: string): boolean {
  if (a === b) return true;
  const shortest = Math.min(a.length, b.length);
  const prefix = Math.max(4, shortest - 2);
  return shortest >= prefix && a.slice(0, prefix) === b.slice(0, prefix);
}

type NormalizedType = {
  readonly nodeType: CatalogNodeType;
  readonly keywords: readonly { readonly text: string; readonly words: readonly string[] }[];
  readonly nameWords: readonly string[];
  readonly descriptionWords: readonly string[];
};

/** Normalizar el catálogo es lo caro: se hace una vez por índice. */
const normalizedByCatalog = new WeakMap<CatalogIndex, readonly NormalizedType[]>();

function normalizedTypes(catalog: CatalogIndex): readonly NormalizedType[] {
  const cached = normalizedByCatalog.get(catalog);
  if (cached) return cached;
  const types = catalog.listLatest().map((nodeType) => ({
    nodeType,
    keywords: nodeType.display.keywords.map((text) => ({ text, words: normalizeSearchText(text) })),
    nameWords: [...new Set(normalizeSearchText(nodeType.display.name))],
    descriptionWords: [...new Set(normalizeSearchText(nodeType.display.description))],
  }));
  normalizedByCatalog.set(catalog, types);
  return types;
}

/** Las palabras de la frase aparecen seguidas en la consulta (cada una, exacta o por raíz). */
function containsPhrase(query: readonly string[], phrase: readonly string[]): boolean {
  for (let start = 0; start + phrase.length <= query.length; start++) {
    if (phrase.every((word, offset) => sharesStem(word, query[start + offset] ?? ''))) return true;
  }
  return false;
}

function scoreType(
  type: NormalizedType,
  query: readonly string[],
  preferred: ReadonlySet<NodeCategory>,
): CatalogMatch {
  let score = preferred.has(type.nodeType.category) ? SCORE.preferredCategory : 0;
  const matchedKeywords: string[] = [];

  for (const keyword of type.keywords) {
    let points = 0;
    if (keyword.words.length > 1) {
      if (containsPhrase(query, keyword.words)) points = SCORE.keywordPhrase;
    } else if (keyword.words[0] !== undefined) {
      const word = keyword.words[0];
      if (query.includes(word)) points = SCORE.keywordExact;
      else if (query.some((queryWord) => sharesStem(queryWord, word))) points = SCORE.keywordStem;
    }
    if (points > 0) {
      score += points;
      matchedKeywords.push(keyword.text);
    }
  }
  const matches = (word: string) => query.some((queryWord) => sharesStem(queryWord, word));
  score += type.nameWords.filter(matches).length * SCORE.nameWord;
  score += type.descriptionWords.filter(matches).length * SCORE.descriptionWord;

  return { nodeType: type.nodeType, score, matchedKeywords };
}

function rank(
  catalog: CatalogIndex,
  query: readonly string[],
  preferred: ReadonlySet<NodeCategory>,
  accept: (nodeType: CatalogNodeType) => boolean,
): CatalogMatch[] {
  return normalizedTypes(catalog)
    .filter((type) => accept(type.nodeType))
    .map((type) => scoreType(type, query, preferred))
    .filter((match) => match.score > 0)
    .sort(
      (a, b) => b.score - a.score || a.nodeType.display.name.localeCompare(b.nodeType.display.name, 'es'),
    );
}

function categoryFilter(options?: {
  readonly includeCategories?: readonly NodeCategory[];
  readonly excludeCategories?: readonly NodeCategory[];
}): (nodeType: CatalogNodeType) => boolean {
  const include = options?.includeCategories ? new Set(options.includeCategories) : null;
  const exclude = new Set(options?.excludeCategories ?? []);
  return (nodeType) =>
    (include === null || include.has(nodeType.category)) && !exclude.has(nodeType.category);
}

/**
 * Los tipos (última versión) que coinciden con la consulta, del más al menos relevante; a igual puntaje, por nombre.
 * Consulta vacía: todos, en el orden del catálogo, con puntaje 0.
 */
export function searchCatalog(
  catalog: CatalogIndex,
  query: string,
  options?: {
    readonly includeCategories?: readonly NodeCategory[];
    readonly excludeCategories?: readonly NodeCategory[];
  },
): readonly CatalogMatch[] {
  const accept = categoryFilter(options);
  const words = normalizeSearchText(query);
  if (words.length === 0) {
    return catalog
      .listLatest()
      .filter(accept)
      .map((nodeType) => ({ nodeType, score: 0, matchedKeywords: [] }));
  }
  return rank(catalog, words, new Set(), accept);
}

/** Sugerencias para un texto (un paso del tablero): las categorías preferidas suman aunque no haya otra coincidencia. */
export function suggestNodeTypes(
  catalog: CatalogIndex,
  input: {
    readonly text: string;
    readonly preferCategories?: readonly NodeCategory[];
    readonly limit?: number;
  },
): readonly CatalogMatch[] {
  const limit = input.limit ?? 3;
  return rank(
    catalog,
    normalizeSearchText(input.text),
    new Set(input.preferCategories ?? []),
    () => true,
  ).slice(0, limit);
}
