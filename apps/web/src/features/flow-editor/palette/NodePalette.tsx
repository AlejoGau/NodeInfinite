import type { CatalogIndex, FlowNode } from '@nodeinfinite/contracts';
import { Cable, CircleX, Maximize2, Presentation, type LucideIcon } from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';

import { Dialog } from '../../../components/ui/Dialog';
import { SearchableList } from '../../../components/ui/SearchableList';
import { t } from '../../../i18n/t';
import { CategoryTile } from '../../node-catalog';
import { NodeTypeRow } from './NodeTypeList';
import {
  buildPaletteGroups,
  entryResult,
  paletteTitle,
  type PaletteAction,
  type PaletteEntry,
  type PaletteRequest,
  type PaletteResult,
} from './palette-model';

export type NodePaletteProps = {
  request: PaletteRequest;
  catalog: CatalogIndex;
  nodes: readonly FlowNode[];
  hasTrigger: boolean;
  onChoose: (result: PaletteResult) => void;
  onClose: () => void;
};

const ACTION_ICONS: Readonly<Record<PaletteAction, LucideIcon>> = {
  fitView: Maximize2,
  showProblems: CircleX,
  goToBoard: Presentation,
  connectExisting: Cable,
};

/** Paleta para agregar nodos, ir a uno o lanzar una acción (docs/12-vista-tecnica.md §10.4). */
export function NodePalette({ request, catalog, nodes, hasTrigger, onChoose, onClose }: NodePaletteProps) {
  const [query, setQuery] = useState('');
  const groups = buildPaletteGroups({ request, catalog, query, nodes, hasTrigger });
  const searchRef = useRef<HTMLElement | null>(null);

  return (
    <Dialog
      open
      onClose={onClose}
      title={paletteTitle(request)}
      size="md"
      initialFocusRef={searchRef}
      footer={<p className="mr-auto text-xs text-muted-foreground">{t('flowEditor.palette.keyboardHint')}</p>}
    >
      <div ref={(element) => focusTarget(searchRef, element)} className="contents">
        <SearchableList<PaletteEntry>
          label={t('flowEditor.palette.searchLabel')}
          placeholder={t('flowEditor.palette.placeholder')}
          query={query}
          onQueryChange={setQuery}
          groups={groups}
          getItemId={(entry) => entry.id}
          renderItem={(entry) => <PaletteEntryRow entry={entry} />}
          onSelect={(entry) => onChoose(entryResult(entry))}
          emptyMessage={t('flowEditor.palette.empty', { query: query.trim() })}
        />
      </div>
    </Dialog>
  );
}

/** El Dialog enfoca su `initialFocusRef` al abrir: acá, el buscador que está dentro de `container`. */
export function focusTarget(target: RefObject<HTMLElement | null>, container: HTMLElement | null): void {
  target.current = container?.querySelector<HTMLElement>('input') ?? null;
}

function PaletteEntryRow({ entry }: { entry: PaletteEntry }) {
  switch (entry.kind) {
    case 'nodeType':
      return <NodeTypeRow nodeType={entry.nodeType} matchedKeywords={entry.matchedKeywords} />;
    case 'goToNode':
      return (
        <div className="flex items-center gap-3">
          {entry.nodeType ? (
            <CategoryTile category={entry.nodeType.category} icon={entry.nodeType.display.icon} size="md" />
          ) : (
            <span aria-hidden="true" className="size-7 shrink-0 rounded-md bg-category-subprocess" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{entry.node.label}</p>
            <p className="truncate font-mono text-xs text-muted-foreground">{entry.node.key}</p>
          </div>
        </div>
      );
    case 'action': {
      const Icon = ACTION_ICONS[entry.action];
      return (
        <div className="flex items-center gap-3">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-muted">
            <Icon aria-hidden="true" size={16} />
          </span>
          <p className="truncate font-medium">{entry.label}</p>
        </div>
      );
    }
  }
}
