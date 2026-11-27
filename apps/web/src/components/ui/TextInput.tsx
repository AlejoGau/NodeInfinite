import type { ComponentProps } from 'react';

import { cx } from '../../shared/dom';
import { controlClasses } from './Field';

export type TextInputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
};

/** Campo de texto controlado. Los `aria-*` llegan desde Field. */
export function TextInput({ value, onChange, className, type, ...rest }: TextInputProps) {
  return (
    <input
      type={type ?? 'text'}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cx(controlClasses, 'h-10 px-3', className)}
      {...rest}
    />
  );
}
