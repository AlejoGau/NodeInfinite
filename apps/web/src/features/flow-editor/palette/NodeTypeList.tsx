import type { CatalogIndex, CatalogNodeType, NodeCategory } from '@nodeinfinite/contracts';

import { SearchableList } from '../../../components/ui/SearchableList';
import { t } from '../../../i18n/t';
import { CategoryTile, type CatalogMatch } from '../../node-catalog';
import { buildNodeTypeGroups } from './palette-model';

/** Lista de tipos reutilizable (la usa también el diálogo de conversión del tablero). */
export type NodeTypeListProps = {
  label: string;
  catalog: CatalogIndex;
  query: string;
  onQueryChange: (query: string) => void;
  suggestions?: readonly CatalogMatch[];
  suggestionsLabel?: string;
  describeSuggestion?: (match: CatalogMatch) => string;
  excludeCategories?: readonly NodeCategory[];
  onChoose: (nodeType: CatalogNodeType) => void;
  autoFocus?: boolean;
  emptyMessage: string;
};

/** Fila de un tipo: baldosa, nombre, descripción en una línea y las keywords que coinciden en negrita. */
export function NodeTypeRow({
  nodeType,
  matchedKeywords,
  detail,
}: {
  nodeType: CatalogNodeType;
  matchedKeywords: readonly string[];
  detail?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <CategoryTile category={nodeType.category} icon={nodeType.display.icon} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{nodeType.display.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {detail ?? nodeType.display.description}
          {matchedKeywords.length > 0 && (
            <>
              {' · '}
              {matchedKeywords.map((keyword, index) => (
                <span key={keyword}>
                  {index > 0 && ', '}
                  <strong className="font-semibold text-foreground">{keyword}</strong>
                </span>
              ))}
            </>
          )}
        </p>
      </div>
    </div>
  );
}

export function NodeTypeList({
  label,
  catalog,
  query,
  onQueryChange,
  suggestions,
  suggestionsLabel,
  describeSuggestion,
  excludeCategories,
  onChoose,
  autoFocus = false,
  emptyMessage,
}: NodeTypeListProps) {
  const groups = buildNodeTypeGroups({
    catalog,
    query,
    ...(suggestions ? { suggestions } : {}),
    ...(suggestionsLabel !== undefined ? { suggestionsLabel } : {}),
    ...(excludeCategories ? { excludeCategories } : {}),
  });
  const suggestionByType = new Map((suggestions ?? []).map((match) => [match.nodeType.type, match]));

  return (
    <SearchableList
      label={label}
      placeholder={t('flowEditor.palette.placeholder')}
      query={query}
      onQueryChange={onQueryChange}
      groups={groups}
      getItemId={(entry) => entry.id}
      renderItem={(entry) => {
        const suggestion = entry.id.startsWith('suggested:')
          ? suggestionByType.get(entry.nodeType.type)
          : undefined;
        const detail = suggestion && describeSuggestion ? describeSuggestion(suggestion) : undefined;
        return (
          <NodeTypeRow
            nodeType={entry.nodeType}
            matchedKeywords={entry.matchedKeywords}
            {...(detail !== undefined ? { detail } : {})}
          />
        );
      }}
      onSelect={(entry) => onChoose(entry.nodeType)}
      emptyMessage={emptyMessage}
      autoFocus={autoFocus}
    />
  );
}
