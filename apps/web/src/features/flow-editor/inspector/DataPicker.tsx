import type { ScopeNode } from '@nodeinfinite/flow-rules';
import { ChevronRight, CirclePlus, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { Popover } from '../../../components/ui/Popover';
import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';
import { CategoryTile } from '../../node-catalog';
import { flattenPicker, pickerKeyMove, type PickerKey, type PickerRow } from './data-picker-model';

const TREE_KEYS: ReadonlySet<string> = new Set(['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End']);

function isPickerKey(key: string): key is PickerKey {
  return TREE_KEYS.has(key);
}

export type DataPickerProps = {
  scope: readonly ScopeNode[];
  disabled?: boolean;
  /** Inserta `{{ nodes.<key>.output.<campo> }}`; el picker se cierra solo. */
  onInsert: (template: string) => void;
};

/** «Insertar dato»: los ancestros del nodo y los campos de su salida, como un árbol (role=tree) en un popover. */
export function DataPicker({ scope, disabled = false, onInsert }: DataPickerProps) {
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (!disabled) setOpen((current) => !current);
        }}
        className={cx(
          'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-foreground',
          'transition-[scale,background-color] duration-150 ease-out hover:bg-surface-muted active:scale-[0.97]',
          disabled && 'opacity-50 hover:bg-transparent',
        )}
      >
        <CirclePlus aria-hidden="true" size={16} />
        {t('inspector.picker.open')}
      </button>
      <Popover anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} placement="bottom-start" labelledBy={titleId}>
        <p id={titleId} className="mb-2 text-sm font-semibold text-foreground">
          {t('inspector.picker.title')}
        </p>
        {scope.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('inspector.picker.empty')}</p>
        ) : (
          <DataTree
            scope={scope}
            labelledBy={titleId}
            onInsert={(template) => {
              setOpen(false);
              onInsert(template);
            }}
          />
        )}
      </Popover>
    </>
  );
}

function DataTree({
  scope,
  labelledBy,
  onInsert,
}: {
  scope: readonly ScopeNode[];
  labelledBy: string;
  onInsert: (template: string) => void;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useMemo(() => flattenPicker(scope, expanded), [scope, expanded]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = rows.find((row) => row.id === activeId) ?? rows[0];
  const items = useRef(new Map<string, HTMLLIElement>());
  const focusRequested = useRef(false);

  useEffect(() => {
    if (!focusRequested.current || active === undefined) return;
    focusRequested.current = false;
    items.current.get(active.id)?.focus();
  });

  const toggle = (id: string, expand: boolean) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (expand) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const choose = (row: PickerRow) => {
    setActiveId(row.id);
    if (row.kind === 'node') toggle(row.id, !row.expanded);
    else onInsert(row.template);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (active === undefined) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(active);
      return;
    }
    if (!isPickerKey(event.key)) return;
    event.preventDefault();
    const move = pickerKeyMove(rows, active.id, event.key);
    if (move.kind === 'none') return;
    focusRequested.current = true;
    if (move.kind === 'toggle') toggle(move.id, move.expand);
    setActiveId(move.id);
  };

  return (
    <ul role="tree" aria-labelledby={labelledBy} onKeyDown={onKeyDown} className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
      {rows.map((row) => {
        const isActive = row.id === active?.id;
        const expandable = row.kind === 'node' || (row.kind === 'field' && row.expandable);
        const isExpanded = row.kind !== 'allData' && row.expanded;
        return (
          <li
            key={row.id}
            ref={(element) => {
              if (element) items.current.set(row.id, element);
              else items.current.delete(row.id);
            }}
            role="treeitem"
            aria-level={row.level}
            aria-expanded={expandable ? isExpanded : undefined}
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => choose(row)}
            style={{ paddingLeft: `${(row.level - 1) * 20 + 4}px` }}
            className={cx(
              'flex min-h-9 cursor-pointer items-center gap-2 rounded-md py-1 pr-2 text-sm text-foreground',
              isActive ? 'bg-surface-muted' : 'hover:bg-surface-muted',
            )}
          >
            <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center">
              {expandable && (
                <ChevronRight size={14} className={cx('transition-[rotate] duration-150', isExpanded && 'rotate-90')} />
              )}
            </span>
            <PickerRowContent row={row} />
          </li>
        );
      })}
    </ul>
  );
}

function PickerRowContent({ row }: { row: PickerRow }) {
  if (row.kind === 'node') {
    const { node } = row;
    return (
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
        {node.category !== undefined && <CategoryTile category={node.category} size="sm" />}
        <span className="truncate font-medium">{node.label}</span>
        <span className="text-xs text-muted-foreground">
          {node.distance === 1
            ? t('inspector.picker.distanceOne')
            : t('inspector.picker.distanceOther', { count: node.distance })}
        </span>
        {!node.alwaysRuns && (
          <span className="inline-flex items-center gap-1 text-xs text-warning">
            <TriangleAlert aria-hidden="true" size={12} />
            {t('inspector.picker.mayBeMissing')}
          </span>
        )}
      </span>
    );
  }
  if (row.kind === 'allData') {
    return <span className="truncate">{t('inspector.picker.allData', { node: row.node.label })}</span>;
  }
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      <span className="truncate">{row.isFirstItem ? t('inspector.picker.firstItem') : row.label}</span>
      <span className="text-xs text-muted-foreground">{t(`inspector.shapeKind.${row.fieldKind}`)}</span>
    </span>
  );
}
