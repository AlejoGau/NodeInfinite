import type { ComponentProps } from 'react';

import { cx } from '../../shared/dom';
import { controlClasses } from './Field';

export type TextAreaProps = Omit<ComponentProps<'textarea'>, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  /** Fuente monoespaciada (Fira Code), para expresiones y código. */
  mono?: boolean;
};

/** Texto de varias líneas, controlado. */
export function TextArea({ value, onChange, mono = false, className, rows, ...rest }: TextAreaProps) {
  return (
    <textarea
      value={value}
      rows={rows ?? 4}
      onChange={(event) => onChange(event.target.value)}
      className={cx(
        controlClasses,
        'min-h-20 resize-y px-3 py-2 leading-relaxed',
        mono && 'font-mono',
        className,
      )}
      {...rest}
    />
  );
}
