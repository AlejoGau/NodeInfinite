import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';

import { cx } from '../../shared/dom';
import { hueClasses } from '../../shared/palette';
import type { OptionVisual } from './option-visuals';

type ChoiceCardsProps<T extends string> = {
  name: string;
  /** id del título de la pregunta, que nombra al grupo. */
  labelledBy: string;
  mode: 'single' | 'multi';
  options: readonly T[];
  labels: Record<T, string>;
  visuals: Record<T, OptionVisual>;
  value: readonly T[];
  onChange: (next: T[]) => void;
};

/**
 * Opciones como tarjetas grandes con ícono y color propios. Los inputs son nativos (ocultos a la
 * vista, no al teclado): teclado y lectores de pantalla funcionan sin trucos. La elegida se marca
 * con borde, fondo y tilde, no solo con color.
 */
export function ChoiceCards<T extends string>({
  name,
  labelledBy,
  mode,
  options,
  labels,
  visuals,
  value,
  onChange,
}: ChoiceCardsProps<T>) {
  const selected = new Set(value);

  const toggle = (option: T, checked: boolean) => {
    if (mode === 'single') {
      onChange([option]);
      return;
    }
    onChange(checked ? [...value, option] : value.filter((item) => item !== option));
  };

  return (
    <div
      role={mode === 'single' ? 'radiogroup' : 'group'}
      aria-labelledby={labelledBy}
      className="grid gap-3 sm:grid-cols-2"
    >
      {options.map((option, index) => {
        const checked = selected.has(option);
        const { icon: Icon, hue } = visuals[option];
        return (
          <label
            key={option}
            style={{ '--i': index } as CSSProperties}
            className={cx(
              'nf-stagger group relative flex min-h-16 items-center gap-3 rounded-xl border bg-surface px-3.5 py-3 text-base font-semibold shadow-control',
              'transition-[translate,scale,box-shadow,border-color,background-color] duration-200 ease-out',
              'hover:-translate-y-0.5 hover:border-control-border hover:shadow-raised active:translate-y-0 active:scale-[0.99]',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
              checked ? 'border-primary bg-primary-tint shadow-raised' : 'border-border-strong',
            )}
          >
            <input
              type={mode === 'single' ? 'radio' : 'checkbox'}
              name={name}
              value={option}
              checked={checked}
              onChange={(event) => toggle(option, event.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={cx(
                'grid size-10 shrink-0 place-items-center rounded-lg transition-transform duration-200 ease-out group-hover:scale-105',
                hueClasses[hue].tile,
              )}
            >
              <Icon size={20} strokeWidth={2.25} />
            </span>
            <span className="flex-1">{labels[option]}</span>
            <span
              aria-hidden="true"
              className={cx(
                'grid size-6 shrink-0 place-items-center border-2 transition-[background-color,border-color] duration-200',
                mode === 'multi' ? 'rounded-md' : 'rounded-full',
                checked
                  ? 'nf-pop border-primary bg-primary text-primary-foreground'
                  : 'border-border-strong bg-surface group-hover:border-control-border',
              )}
            >
              {checked && <Check size={14} strokeWidth={3} />}
            </span>
          </label>
        );
      })}
    </div>
  );
}
