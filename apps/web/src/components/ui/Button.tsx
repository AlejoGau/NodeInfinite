import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cx } from '../../shared/dom';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

/*
 * Estados distintos y consistentes: reposo, hover (se eleva), presionado (se hunde), foco y
 * deshabilitado. Solo se animan transform, sombra y colores.
 */
const variantClasses: Record<Variant, string> = {
  primary:
    'bg-primary text-primary-foreground shadow-button hover:-translate-y-px hover:bg-primary-strong hover:shadow-button-hover dark:hover:bg-primary-strong',
  secondary:
    'border border-border-strong bg-surface text-foreground shadow-control hover:-translate-y-px hover:border-control-border hover:bg-surface-muted',
  ghost: 'text-foreground hover:bg-surface-muted',
  danger: 'bg-danger text-white shadow-button hover:-translate-y-px hover:brightness-110',
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-9 rounded-lg px-3 text-sm gap-1.5',
  md: 'h-11 rounded-lg px-4 text-[15px] gap-2',
  lg: 'h-12 rounded-xl px-6 text-base gap-2',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  /** Ícono al principio. */
  icon?: ReactNode;
  /** Ícono al final; se desplaza un poco al pasar el mouse (por ejemplo, una flecha). */
  trailingIcon?: ReactNode;
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  trailingIcon,
  loading = false,
  disabled,
  className,
  children,
  type,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'group/button relative inline-flex shrink-0 items-center justify-center font-semibold tracking-[-0.01em] whitespace-nowrap',
        'transition-[translate,scale,box-shadow,background-color,border-color,filter] duration-150 ease-out',
        'active:translate-y-0 active:scale-[0.97] active:shadow-none',
        'disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : icon}
      {children}
      {trailingIcon && (
        <span
          aria-hidden="true"
          className="inline-flex transition-transform duration-200 ease-out group-hover/button:translate-x-0.5"
        >
          {trailingIcon}
        </span>
      )}
    </button>
  );
}
