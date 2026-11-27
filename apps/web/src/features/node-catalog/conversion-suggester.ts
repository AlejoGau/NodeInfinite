import type { CatalogIndex, JsonValue, NodeCategory } from '@nodeinfinite/contracts';

import { suggestNodeTypes } from './catalog-search';

/**
 * Puerto de ADR-0010 para sugerir cómo automatizar un paso del tablero (D14). Sin TenantContext: lo agrega el backend
 * cuando lo envuelva. La IA implementa el mismo puerto más adelante.
 */
export type ConversionSuggestionInput = {
  readonly element: {
    readonly text: string;
    readonly kind: 'sticky' | 'rectangle' | 'diamond' | 'ellipse' | 'text';
  };
  readonly neighbors: readonly { readonly text: string; readonly direction: 'incoming' | 'outgoing' }[];
  readonly frameName?: string;
  readonly catalog: CatalogIndex;
};

export type ConversionSuggestion = {
  readonly nodes: readonly {
    readonly type: string;
    readonly typeVersion: number;
    readonly label: string;
    readonly parameters: Readonly<Record<string, JsonValue>>;
  }[];
  readonly edges: readonly { readonly from: number; readonly to: number }[];
  /** De 0 a 1. */
  readonly confidence: number;
  /** La IA, en lenguaje de negocio; '' en la implementación por palabras clave. */
  readonly explanation: string;
  readonly matchedKeywords: readonly string[];
};

export interface ConversionSuggester {
  suggest(input: ConversionSuggestionInput, signal?: AbortSignal): Promise<readonly ConversionSuggestion[]>;
}

const MAX_SUGGESTIONS = 3;
const MAX_LABEL_LENGTH = 120;
/** Con este puntaje o más, la sugerencia es tan segura como puede serlo una búsqueda por palabras. */
const FULL_CONFIDENCE_SCORE = 10;

function firstLine(text: string): string {
  return (text.trim().split(/\r?\n/, 1)[0] ?? '').trim().slice(0, MAX_LABEL_LENGTH);
}

/** Un rombo es una decisión; un paso sin nada que llegue a él puede ser lo que empieza el proceso. */
function preferredCategories(input: ConversionSuggestionInput): NodeCategory[] {
  const categories: NodeCategory[] = [];
  if (input.element.kind === 'diamond') categories.push('logic');
  if (!input.neighbors.some((neighbor) => neighbor.direction === 'incoming')) categories.push('trigger');
  return categories;
}

/** Un nodo por sugerencia, hasta 3. Al rombo le suma preferCategories ['logic']; sin vecinos de entrada, ['trigger']. */
export const keywordConversionSuggester: ConversionSuggester = {
  suggest(input, signal) {
    if (signal?.aborted) return Promise.resolve([]);
    const matches = suggestNodeTypes(input.catalog, {
      text: input.element.text,
      preferCategories: preferredCategories(input),
      limit: MAX_SUGGESTIONS,
    });
    const label = firstLine(input.element.text);
    return Promise.resolve(
      matches.map((match) => ({
        nodes: [
          {
            type: match.nodeType.type,
            typeVersion: match.nodeType.version,
            label: label || match.nodeType.display.name,
            parameters: {},
          },
        ],
        edges: [],
        confidence: Math.min(1, match.score / FULL_CONFIDENCE_SCORE),
        explanation: '',
        matchedKeywords: match.matchedKeywords,
      })),
    );
  },
};
