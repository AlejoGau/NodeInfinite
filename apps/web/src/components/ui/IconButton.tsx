import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { t } from '../../i18n/t';
import { cx } from '../../shared/dom';

export type TooltipSide = 'bottom' | 'top' | 'right';

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> & {
  /** Nombre accesible obligatorio: un botón de solo ícono no se entiende sin él. */
  label: string;
  icon: ReactNode;
  shortcut?: string;
  pressed?: boolean;
  size?: 'sm' | 'md' | 'lg';
  tooltipSide?: TooltipSide;
};

export function IconButton({
  label,
  icon,
  shortcut,
  pressed,
  size = 'md',
  tooltipSide = 'bottom',
  className,
  type,
  ...rest
}: IconButtonProps) {
  const tooltip = shortcut ? t('board.tool.withShortcut', { label, shortcut }) : label;
  return (
    <button
      type={type ?? 'button'}
      aria-label={label}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
      data-tooltip={tooltip}
      data-tooltip-side={tooltipSide}
      className={cx(
        'nf-tooltip inline-flex shrink-0 items-center justify-center rounded-lg text-foreground',
        'transition-[scale,background-color,color] duration-150 ease-out',
        'hover:bg-surface-muted active:scale-90 disabled:opacity-40 disabled:hover:bg-transparent',
        { sm: 'size-8', md: 'size-10', lg: 'size-11' }[size],
        pressed && 'bg-primary-tint text-primary',
        className,
      )}
      {...rest}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
    </button>
  );
}
