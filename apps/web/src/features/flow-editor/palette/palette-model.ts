import {
  NODE_CATEGORIES,
  type CatalogIndex,
  type CatalogNodeType,
  type FlowNode,
  type NodeCategory,
  type NodeId,
  type PortRef,
} from '@nodeinfinite/contracts';

import { nodeCategoryLabels } from '../../../i18n/es';
import { t } from '../../../i18n/t';
import { normalizeSearchText, searchCatalog, type CatalogMatch } from '../../node-catalog';

/** Modelo puro de la paleta (docs/12-vista-tecnica.md §10.4): qué grupos se muestran según el modo y la búsqueda. */

export type PaletteRequest =
  | { readonly kind: 'add' }
  | { readonly kind: 'addTrigger' }
  | {
      readonly kind: 'after';
      readonly source: PortRef;
      readonly sourceLabel: string;
      readonly portLabel: string;
    };
export type PaletteAction = 'fitView' | 'showProblems' | 'goToBoard' | 'connectExisting';
export type PaletteResult =
  | { readonly kind: 'nodeType'; readonly nodeType: CatalogNodeType }
  | { readonly kind: 'goToNode'; readonly nodeId: NodeId }
  | { readonly kind: 'action'; readonly action: PaletteAction };

export type NodeTypeEntry = {
  readonly kind: 'nodeType';
  readonly id: string;
  readonly nodeType: CatalogNodeType;
  readonly matchedKeywords: readonly string[];
};
export type PaletteEntry =
  | NodeTypeEntry
  | {
      readonly kind: 'goToNode';
      readonly id: string;
      readonly node: FlowNode;
      readonly nodeType: CatalogNodeType | undefined;
    }
  | { readonly kind: 'action'; readonly id: string; readonly action: PaletteAction; readonly label: string };

export type EntryGroup<T> = { readonly id: string; readonly label: string; readonly items: readonly T[] };

export const SUGGESTED_LIMIT = 5;
export const GO_TO_NODE_LIMIT = 8;

const ACTION_LABELS: Readonly<Record<PaletteAction, () => string>> = {
  fitView: () => t('flowEditor.palette.action.fitView'),
  showProblems: () => t('flowEditor.palette.action.showProblems'),
  goToBoard: () => t('flowEditor.palette.action.goToBoard'),
  connectExisting: () => t('flowEditor.palette.action.connectExisting'),
};

function matchesAllWords(text: string, words: readonly string[]): boolean {
  const haystack = normalizeSearchText(text).join(' ');
  return words.every((word) => haystack.includes(word));
}

/**
 * Los tipos de nodo agrupados: «Sugeridos» arriba (si hay sugerencias) y después uno por categoría, en el orden del
 * catálogo. Con texto, cada categoría muestra solo los tipos que coinciden. Lo usan la paleta y NodeTypeList.
 */
export function buildNodeTypeGroups(input: {
  readonly catalog: CatalogIndex;
  readonly query: string;
  readonly suggestions?: readonly CatalogMatch[];
  readonly suggestionsLabel?: string;
  readonly includeCategories?: readonly NodeCategory[];
  readonly excludeCategories?: readonly NodeCategory[];
  /** Categorías que van al final (por ejemplo, los disparadores si el flujo ya tiene uno). */
  readonly lastCategories?: readonly NodeCategory[];
}): readonly EntryGroup<NodeTypeEntry>[] {
  const { catalog, query } = input;
  const filter = {
    ...(input.includeCategories ? { includeCategories: input.includeCategories } : {}),
    ...(input.excludeCategories ? { excludeCategories: input.excludeCategories } : {}),
  };
  const matches = searchCatalog(catalog, query, filter);
  const matchByType = new Map(matches.map((match) => [match.nodeType.type, match]));
  const groups: EntryGroup<NodeTypeEntry>[] = [];
  const suggestions = input.suggestions ?? [];
  if (suggestions.length > 0) {
    groups.push({
      id: 'suggested',
      label: input.suggestionsLabel ?? t('flowEditor.palette.suggested'),
      items: suggestions.map((match) => ({
        kind: 'nodeType',
        id: `suggested:${match.nodeType.type}`,
        nodeType: match.nodeType,
        matchedKeywords: match.matchedKeywords,
      })),
    });
  }

  const last = new Set(input.lastCategories ?? []);
  const ordered = [
    ...NODE_CATEGORIES.filter((category) => !last.has(category)),
    ...NODE_CATEGORIES.filter((category) => last.has(category)),
  ];
  const byCategory = catalog.byCategory();
  for (const category of ordered) {
    const items = (byCategory.get(category) ?? []).flatMap((nodeType): NodeTypeEntry[] => {
      // Sin texto, searchCatalog devuelve todos los tipos de las categorías pedidas.
      const match = matchByType.get(nodeType.type);
      if (match === undefined) return [];
      return [
        {
          kind: 'nodeType',
          id: `type:${category}:${nodeType.type}`,
          nodeType,
          matchedKeywords: match.matchedKeywords,
        },
      ];
    });
    if (items.length > 0) groups.push({ id: category, label: nodeCategoryLabels[category], items });
  }
  return groups;
}

/** Los grupos de la paleta según el modo (docs/12 §10.4). */
export function buildPaletteGroups(input: {
  readonly request: PaletteRequest;
  readonly catalog: CatalogIndex;
  readonly query: string;
  readonly nodes: readonly FlowNode[];
  readonly hasTrigger: boolean;
}): readonly EntryGroup<PaletteEntry>[] {
  const { request, catalog, query } = input;
  const words = normalizeSearchText(query);
  const hasQuery = words.length > 0;

  if (request.kind === 'addTrigger') {
    return buildNodeTypeGroups({ catalog, query, includeCategories: ['trigger'] });
  }

  const excludeCategories: readonly NodeCategory[] = request.kind === 'after' ? ['trigger'] : [];
  const suggestions = hasQuery
    ? searchCatalog(catalog, query, { excludeCategories }).slice(0, SUGGESTED_LIMIT)
    : [];
  const groups: EntryGroup<PaletteEntry>[] = [
    ...buildNodeTypeGroups({
      catalog,
      query,
      suggestions,
      excludeCategories,
      ...(request.kind === 'add' && input.hasTrigger ? { lastCategories: ['trigger'] } : {}),
    }),
  ];

  if (request.kind === 'add' && hasQuery) {
    const nodes = input.nodes
      .filter((node) => matchesAllWords(`${node.label} ${node.key.replaceAll('_', ' ')}`, words))
      .slice(0, GO_TO_NODE_LIMIT)
      .map((node): PaletteEntry => ({
        kind: 'goToNode',
        id: `node:${node.id}`,
        node,
        nodeType: catalog.getNodeType(node.type, node.typeVersion),
      }));
    if (nodes.length > 0)
      groups.push({ id: 'goToNode', label: t('flowEditor.palette.goToNode'), items: nodes });
  }

  const actions: readonly PaletteAction[] =
    request.kind === 'after' ? ['connectExisting'] : ['fitView', 'showProblems', 'goToBoard'];
  const actionEntries = actions
    .map((action): PaletteEntry => ({
      kind: 'action',
      id: `action:${action}`,
      action,
      label: ACTION_LABELS[action](),
    }))
    .filter((entry) => !hasQuery || (entry.kind === 'action' && matchesAllWords(entry.label, words)));
  if (actionEntries.length > 0)
    groups.push({ id: 'actions', label: t('flowEditor.palette.actions'), items: actionEntries });
  return groups;
}

export function paletteTitle(request: PaletteRequest): string {
  if (request.kind === 'after')
    return t('flowEditor.palette.titleAfter', { node: request.sourceLabel, port: request.portLabel });
  return request.kind === 'addTrigger' ? t('flowEditor.palette.titleTrigger') : t('flowEditor.palette.title');
}

export function entryResult(entry: PaletteEntry): PaletteResult {
  switch (entry.kind) {
    case 'nodeType':
      return { kind: 'nodeType', nodeType: entry.nodeType };
    case 'goToNode':
      return { kind: 'goToNode', nodeId: entry.node.id };
    case 'action':
      return { kind: 'action', action: entry.action };
  }
}
