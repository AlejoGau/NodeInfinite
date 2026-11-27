import { useId } from 'react';

import { choiceInputClasses } from './Checkbox';
import type { ChoiceOption } from './CheckboxGroup';
import { fieldLabelId } from './Field';
import { cx } from '../../shared/dom';

export type RadioGroupProps = {
  /** El id de su Field: el grupo toma la etiqueta visible con `aria-labelledby`. */
  id?: string;
  /** Nombre accesible si no está dentro de un Field. */
  label?: string;
  value: string | null;
  onChange: (value: string) => void;
  options: readonly ChoiceOption[];
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  required?: boolean;
};

/** Radios nativos (las flechas ya mueven y eligen), controlados. */
export function RadioGroup({
  id,
  label,
  value,
  onChange,
  options,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  required,
}: RadioGroupProps) {
  const generatedId = useId();
  const groupId = id ?? generatedId;

  return (
    <div
      id={groupId}
      role="radiogroup"
      aria-labelledby={label ? undefined : fieldLabelId(groupId)}
      aria-label={label}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required={required || undefined}
      className="flex flex-col gap-2"
    >
      {options.map((option) => {
        const optionId = `${groupId}-${option.value}`;
        const descriptionId = option.description ? `${optionId}-description` : undefined;
        return (
          <div key={option.value} className={cx('flex items-start gap-2.5', option.disabled && 'opacity-60')}>
            <input
              type="radio"
              id={optionId}
              name={groupId}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              aria-describedby={descriptionId}
              onChange={() => onChange(option.value)}
              className={choiceInputClasses}
            />
            <span className="flex flex-col">
              <label htmlFor={optionId} className="text-sm text-foreground">
                {option.label}
              </label>
              {option.description && (
                <span id={descriptionId} className="text-sm text-muted-foreground">
                  {option.description}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
