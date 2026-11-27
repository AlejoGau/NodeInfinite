import { StickyNote, Workflow, type LucideIcon } from 'lucide-react';
import type { MouseEvent } from 'react';

import type { WorkspaceView } from '../../app/navigation';
import type { MessageKey } from '../../i18n/es';
import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';

export type ViewSwitchProps = {
  view: WorkspaceView;
  boardHref: string;
  flowHref: string;
  /** False por debajo de 768 px: «Técnica» queda con aria-disabled y un tooltip que explica por qué. */
  flowAvailable: boolean;
  onNavigate: (view: WorkspaceView) => void;
};

const VIEWS: ReadonlyArray<{ view: WorkspaceView; label: MessageKey; icon: LucideIcon }> = [
  { view: 'board', label: 'workspace.view.board', icon: StickyNote },
  { view: 'flow', label: 'workspace.view.flow', icon: Workflow },
];

/**
 * Cambio de vista (docs/12-vista-tecnica.md §10.1): dos enlaces con aspecto de control segmentado. Son enlaces de
 * verdad (se pueden abrir en otra pestaña); el clic normal navega con pushState.
 */
export function ViewSwitch({ view, boardHref, flowHref, flowAvailable, onNavigate }: ViewSwitchProps) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>, target: WorkspaceView) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (target === 'flow' && !flowAvailable) return;
    onNavigate(target);
  };

  return (
    <nav aria-label={t('workspace.view.label')}>
      <div className="relative grid grid-cols-2 rounded-lg border border-border bg-surface-muted p-0.5">
        <span
          aria-hidden="true"
          className={cx(
            'absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-primary-tint shadow-control',
            'transition-[translate] duration-200 ease-(--ease-out) motion-reduce:transition-none',
            view === 'flow' && 'translate-x-full',
          )}
        />
        {VIEWS.map(({ view: target, label, icon: Icon }) => {
          const active = view === target;
          const disabled = target === 'flow' && !flowAvailable;
          return (
            <a
              key={target}
              href={target === 'board' ? boardHref : flowHref}
              aria-current={active ? 'page' : undefined}
              aria-disabled={disabled || undefined}
              data-tooltip={disabled ? t('workspace.view.flowUnavailable') : undefined}
              onClick={(event) => onClick(event, target)}
              className={cx(
                'relative inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-semibold',
                'transition-colors duration-150',
                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                disabled && 'nf-tooltip cursor-not-allowed opacity-60 hover:text-muted-foreground',
              )}
            >
              <Icon aria-hidden="true" size={16} />
              {t(label)}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
