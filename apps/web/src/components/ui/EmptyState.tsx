import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cx } from '../../shared/dom';

export type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  body: ReactNode;
  actions?: ReactNode;
  tone?: 'neutral' | 'error';
};

/** Estado vacío o de error de una pantalla: ícono, título, explicación y acciones. */
export function EmptyState({ icon: Icon, title, body, actions, tone = 'neutral' }: EmptyStateProps) {
  return (
    <div className="nf-enter mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-10 text-center">
      <span
        aria-hidden="true"
        className={cx(
          'inline-flex size-12 items-center justify-center rounded-xl',
          tone === 'error' ? 'bg-danger-tint text-danger' : 'bg-primary-tint text-primary',
        )}
      >
        <Icon size={24} />
      </span>
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
      <div className="text-sm text-muted-foreground">{body}</div>
      {actions && <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}
