import type { JsonValue } from '@nodeinfinite/contracts';

import { CheckboxGroup } from '../../../../components/ui/CheckboxGroup';
import type { FieldControlProps } from '../../../../components/ui/Field';
import type { FieldOption } from '../schema-form-model';

export type CheckboxesFieldProps = {
  fieldProps: FieldControlProps;
  options: readonly FieldOption[];
  value: JsonValue | undefined;
  readOnly: boolean;
  onCommit: (value: string[]) => boolean;
};

/** Una lista de valores de un enum, como casillas. */
export function CheckboxesField({ fieldProps, options, value, readOnly, onCommit }: CheckboxesFieldProps) {
  const values = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  return (
    <CheckboxGroup
      id={fieldProps.id}
      values={values}
      options={options.map((option) => ({ ...option, disabled: readOnly }))}
      onChange={(next) => {
        onCommit(next);
      }}
      {...(fieldProps['aria-describedby'] !== undefined && { 'aria-describedby': fieldProps['aria-describedby'] })}
      {...(fieldProps['aria-invalid'] !== undefined && { 'aria-invalid': fieldProps['aria-invalid'] })}
      {...(fieldProps.required !== undefined && { required: fieldProps.required })}
    />
  );
}
