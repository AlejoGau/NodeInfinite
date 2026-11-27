import { useId } from 'react';

import { Checkbox } from './Checkbox';
import { fieldLabelId } from './Field';

export type ChoiceOption = { value: string; label: string; description?: string; disabled?: boolean };

export type CheckboxGroupProps = {
  /** El id de su Field: el grupo toma la etiqueta visible con `aria-labelledby`. */
  id?: string;
  /** Nombre accesible si no está dentro de un Field. */
  label?: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
  options: readonly ChoiceOption[];
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  required?: boolean;
};

/** Varias casillas para una lista de valores, controlada. El orden de `values` sigue el de las opciones. */
export function CheckboxGroup({
  id,
  label,
  values,
  onChange,
  options,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  required,
}: CheckboxGroupProps) {
  const generatedId = useId();
  const groupId = id ?? generatedId;
  const selected = new Set(values);

  const toggle = (value: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(value);
    else next.delete(value);
    onChange(options.map((option) => option.value).filter((optionValue) => next.has(optionValue)));
  };

  return (
    <div
      id={groupId}
      role="group"
      aria-labelledby={label ? undefined : fieldLabelId(groupId)}
      aria-label={label}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required={required || undefined}
      className="flex flex-col gap-2"
    >
      {options.map((option) => (
        <Checkbox
          key={option.value}
          id={`${groupId}-${option.value}`}
          checked={selected.has(option.value)}
          onChange={(checked) => toggle(option.value, checked)}
          label={option.label}
          description={option.description}
          disabled={option.disabled}
        />
      ))}
    </div>
  );
}
