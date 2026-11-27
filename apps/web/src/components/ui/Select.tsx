import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';

import { cx } from '../../shared/dom';
import { controlClasses } from './Field';

export type SelectOption = { value: string; label: string; disabled?: boolean };

export type SelectProps = Omit<ComponentProps<'select'>, 'value' | 'onChange' | 'children'> & {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
};

/** Selector nativo, controlado: el teclado y los lectores de pantalla ya lo entienden. */
export function Select({ value, onChange, options, className, ...rest }: SelectProps) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cx(controlClasses, 'h-10 appearance-none pr-9 pl-3', className)}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        size={16}
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}
