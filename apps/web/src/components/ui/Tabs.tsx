import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

import { cx } from '../../shared/dom';

export type TabItem = { id: string; label: string; badge?: string; disabled?: boolean };

export type TabsProps = {
  /** Nombre accesible de la lista de pestañas. */
  label: string;
  tabs: readonly TabItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  renderPanel: (id: string) => ReactNode;
};

type MaybeDisabled = { readonly disabled?: boolean | undefined };

/** Índice del siguiente ítem habilitado en esa dirección, dando la vuelta. Si no hay otro, `from`. */
export function nextEnabledIndex(items: readonly MaybeDisabled[], from: number, step: 1 | -1): number {
  const count = items.length;
  for (let offset = 1; offset <= count; offset++) {
    const index = (((from + step * offset) % count) + count) % count;
    if (!items[index]?.disabled) return index;
  }
  return from;
}

function edgeEnabledIndex(items: readonly MaybeDisabled[], edge: 'first' | 'last'): number {
  return edge === 'first' ? nextEnabledIndex(items, items.length - 1, 1) : nextEnabledIndex(items, 0, -1);
}

/** Pestañas con *roving tabindex*: flechas, `Home` y `End` mueven y seleccionan; las deshabilitadas se saltean. */
export function Tabs({ label, tabs, selectedId, onSelect, renderPanel }: TabsProps) {
  const baseId = useId();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const tabId = (id: string) => `${baseId}-tab-${id}`;
  const panelId = `${baseId}-panel`;

  const selectAt = (index: number) => {
    const tab = tabs[index];
    if (!tab || tab.disabled) return;
    onSelect(tab.id);
    buttons.current.get(tab.id)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = Math.max(
      0,
      tabs.findIndex((tab) => tab.id === selectedId),
    );
    let next: number;
    if (event.key === 'ArrowRight') next = nextEnabledIndex(tabs, current, 1);
    else if (event.key === 'ArrowLeft') next = nextEnabledIndex(tabs, current, -1);
    else if (event.key === 'Home') next = edgeEnabledIndex(tabs, 'first');
    else if (event.key === 'End') next = edgeEnabledIndex(tabs, 'last');
    else return;
    event.preventDefault();
    selectAt(next);
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="flex gap-1 border-b border-border px-1"
      >
        {tabs.map((tab) => {
          const selected = tab.id === selectedId;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                if (element) buttons.current.set(tab.id, element);
                else buttons.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={tabId(tab.id)}
              aria-selected={selected}
              aria-controls={panelId}
              aria-disabled={tab.disabled || undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                if (!tab.disabled) onSelect(tab.id);
              }}
              className={cx(
                '-mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors duration-150',
                selected
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
                tab.disabled && 'opacity-50 hover:text-muted-foreground',
              )}
            >
              {tab.label}
              {tab.badge !== undefined && (
                <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(selectedId)}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {renderPanel(selectedId)}
      </div>
    </div>
  );
}
