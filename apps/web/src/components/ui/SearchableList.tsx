import { Search } from 'lucide-react';
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import { cx } from '../../shared/dom';
import { controlClasses } from './Field';

export type SearchableListGroup<T> = { id: string; label: string; items: readonly T[] };

export type SearchableListItemState = { readonly active: boolean; readonly disabled: boolean };

export type SearchableListProps<T> = {
  /** Nombre accesible del buscador y de la lista. */
  label: string;
  placeholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  groups: readonly SearchableListGroup<T>[];
  getItemId: (item: T) => string;
  isItemDisabled?: (item: T) => boolean;
  /** Se muestra dentro de la opción deshabilitada: el teclado llega a ella y se lee por qué no se puede elegir. */
  getDisabledReason?: (item: T) => string | undefined;
  renderItem: (item: T, state: SearchableListItemState) => ReactNode;
  onSelect: (item: T) => void;
  emptyMessage: string;
  autoFocus?: boolean;
};

/**
 * Buscador con lista agrupada (patrón *combobox*): el foco queda en el campo y la opción activa se indica con
 * `aria-activedescendant`. Flechas para moverse (también por las deshabilitadas, para leer el motivo), `Home` y `End`
 * y `Enter` para elegir.
 */
export function SearchableList<T>({
  label,
  placeholder,
  query,
  onQueryChange,
  groups,
  getItemId,
  isItemDisabled,
  getDisabledReason,
  renderItem,
  onSelect,
  emptyMessage,
  autoFocus = false,
}: SearchableListProps<T>) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (item: T) => `${baseId}-option-${getItemId(item)}`;
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  const items = groups.flatMap((group) => group.items);
  // La opción activa se deriva: si la que estaba ya no está (cambió la búsqueda), es la primera.
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => getItemId(item) === activeItemId),
  );
  const activeItem = items[activeIndex];
  const disabled = (item: T) => isItemDisabled?.(item) ?? false;

  const activate = (index: number) => {
    const item = items[index];
    if (!item) return;
    setActiveItemId(getItemId(item));
    document.getElementById(optionId(item))?.scrollIntoView?.({ block: 'nearest' });
  };

  const choose = (item: T) => {
    if (!disabled(item)) onSelect(item);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (items.length === 0) return;
    const last = items.length - 1;
    if (event.key === 'ArrowDown') activate(activeIndex >= last ? 0 : activeIndex + 1);
    else if (event.key === 'ArrowUp') activate(activeIndex <= 0 ? last : activeIndex - 1);
    else if (event.key === 'Home' && event.ctrlKey) activate(0);
    else if (event.key === 'End' && event.ctrlKey) activate(last);
    else if (event.key === 'Enter' && activeItem !== undefined) choose(activeItem);
    else return;
    event.preventDefault();
  };

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="relative">
        <Search
          aria-hidden="true"
          size={16}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeItem !== undefined ? optionId(activeItem) : undefined}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={onKeyDown}
          className={cx(controlClasses, 'h-10 pr-3 pl-9')}
        />
      </div>
      {items.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <div id={listId} role="listbox" aria-label={label} className="min-h-0 flex-1 overflow-y-auto">
          {groups
            .filter((group) => group.items.length > 0)
            .map((group) => {
              const groupLabelId = `${baseId}-group-${group.id}`;
              return (
                <div key={group.id} role="group" aria-labelledby={groupLabelId} className="py-1">
                  <div
                    id={groupLabelId}
                    role="presentation"
                    className="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                  >
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const itemId = getItemId(item);
                    const isActive = activeItem !== undefined && getItemId(activeItem) === itemId;
                    const isDisabled = disabled(item);
                    const reason = isDisabled ? getDisabledReason?.(item) : undefined;
                    return (
                      <div
                        key={itemId}
                        id={optionId(item)}
                        role="option"
                        aria-selected={isActive}
                        aria-disabled={isDisabled || undefined}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseMove={() => {
                          if (!isActive) setActiveItemId(itemId);
                        }}
                        onClick={() => choose(item)}
                        className={cx(
                          'flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-foreground',
                          isActive && 'bg-surface-muted',
                          isDisabled && 'cursor-not-allowed opacity-60',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          {renderItem(item, { active: isActive, disabled: isDisabled })}
                        </div>
                        {reason && <span className="shrink-0 text-xs text-muted-foreground">{reason}</span>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
