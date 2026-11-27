import { useId, type ComponentProps, type ReactNode } from 'react';

import { cx } from '../../shared/dom';

export type CheckboxProps = Omit<ComponentProps<'input'>, 'type' | 'checked' | 'onChange' | 'children'> & {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
};

/** Clases de la casilla y del radio nativos: tamaño de 16 px con área de clic en toda la fila. */
export const choiceInputClasses = 'mt-0.5 size-4 shrink-0 accent-primary disabled:cursor-not-allowed';

/** Casilla nativa con etiqueta visible, controlada. */
export function Checkbox({
  checked,
  onChange,
  label,
  description,
  id,
  className,
  disabled,
  'aria-describedby': describedByFromField,
  ...rest
}: CheckboxProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descriptionId = description ? `${inputId}-description` : undefined;
  const describedBy = [describedByFromField, descriptionId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('flex items-start gap-2.5', disabled && 'opacity-60', className)}>
      <input
        type="checkbox"
        id={inputId}
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.checked)}
        className={choiceInputClasses}
        {...rest}
      />
      <span className="flex flex-col">
        <label htmlFor={inputId} className="text-sm text-foreground">
          {label}
        </label>
        {description && (
          <span id={descriptionId} className="text-sm text-muted-foreground">
            {description}
          </span>
        )}
      </span>
    </div>
  );
}
