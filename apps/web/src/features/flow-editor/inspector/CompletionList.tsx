import { EXPRESSION_FUNCTION_NAMES, type CompletionItem, type ExpressionFunctionName } from '@nodeinfinite/expressions';

import { expressionFunctionLabels } from '../../../i18n/es/flow-inspector';
import { t } from '../../../i18n/t';
import { cx } from '../../../shared/dom';

export function completionOptionId(listId: string, index: number): string {
  return `${listId}-option-${index}`;
}

function isFunctionName(name: string): name is ExpressionFunctionName {
  return (EXPRESSION_FUNCTION_NAMES as readonly string[]).includes(name);
}

/** Lo que se lee al lado de cada sugerencia: la descripción de una función, la clave de un nodo, el tipo. */
function itemDetail(item: CompletionItem): string {
  if (item.kind === 'function') {
    const name = item.label.replace(/\($/, '');
    return isFunctionName(name) ? expressionFunctionLabels[name] : t('inspector.completion.function');
  }
  if (item.kind === 'nodeProperty') {
    if (item.insertText === 'output') return t('inspector.completion.output');
    if (item.insertText === 'status') return t('inspector.completion.status');
  }
  if (item.detail !== undefined) return item.detail;
  return t(`inspector.completion.${item.kind}`);
}

export type CompletionListProps = {
  id: string;
  label: string;
  items: readonly CompletionItem[];
  activeIndex: number;
  onChoose: (index: number) => void;
  onActivate: (index: number) => void;
};

/**
 * Las sugerencias del editor de expresiones: un listbox que maneja el teclado del editor (aria-activedescendant).
 * El foco no sale del editor: el clic se toma en mousedown, antes de que el editor lo pierda.
 */
export function CompletionList({ id, label, items, activeIndex, onChoose, onActivate }: CompletionListProps) {
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={label}
      className="nf-enter absolute top-full right-0 left-0 z-(--z-index-overlay) mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-overlay"
    >
      {items.map((item, index) => {
        const active = index === activeIndex;
        const showsKey = item.kind === 'node' && item.insertText !== item.label;
        return (
          <li
            key={`${item.kind}:${item.insertText}`}
            id={completionOptionId(id, index)}
            role="option"
            aria-selected={active}
            onMouseDown={(event) => {
              event.preventDefault();
              onChoose(index);
            }}
            onMouseEnter={() => onActivate(index)}
            className={cx(
              'flex cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-sm',
              active ? 'bg-surface-muted text-foreground' : 'text-foreground',
            )}
          >
            <span className="flex items-baseline gap-2">
              <span className="font-mono">{item.label}</span>
              {showsKey && <span className="font-mono text-xs text-muted-foreground">{item.insertText}</span>}
            </span>
            <span className="text-xs text-muted-foreground">{itemDetail(item)}</span>
          </li>
        );
      })}
    </ul>
  );
}
