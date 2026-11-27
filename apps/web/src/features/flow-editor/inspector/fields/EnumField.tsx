import type { FieldControlProps } from '../../../../components/ui/Field';
import { RadioGroup } from '../../../../components/ui/RadioGroup';
import { Select, type SelectOption } from '../../../../components/ui/Select';
import { t } from '../../../../i18n/t';
import type { FieldOption } from '../schema-form-model';

export type EnumFieldProps = {
  fieldProps: FieldControlProps;
  widget: 'select' | 'radio';
  options: readonly FieldOption[];
  value: string | undefined;
  readOnly: boolean;
  onCommit: (value: string) => boolean;
};

const EMPTY = '';

/** Un valor de una lista cerrada: Select nativo o RadioGroup (`widget: radio`). Se guarda al elegir. */
export function EnumField({ fieldProps, widget, options, value, readOnly, onCommit }: EnumFieldProps) {
  if (widget === 'radio') {
    return (
      <RadioGroup
        id={fieldProps.id}
        value={value ?? null}
        options={options.map((option) => ({ ...option, disabled: readOnly }))}
        onChange={(next) => {
          onCommit(next);
        }}
        {...(fieldProps['aria-describedby'] !== undefined && { 'aria-describedby': fieldProps['aria-describedby'] })}
        {...(fieldProps.required !== undefined && { required: fieldProps.required })}
      />
    );
  }
  const known = value !== undefined && options.some((option) => option.value === value);
  const selectOptions: SelectOption[] = [
    ...(known ? [] : [{ value: EMPTY, label: t('inspector.field.selectPlaceholder'), disabled: true }]),
    ...options,
  ];
  return (
    <Select
      {...fieldProps}
      value={known ? value : EMPTY}
      options={selectOptions}
      disabled={readOnly}
      onChange={(next) => {
        if (next !== EMPTY) onCommit(next);
      }}
    />
  );
}
