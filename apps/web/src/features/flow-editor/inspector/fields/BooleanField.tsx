import { Checkbox } from '../../../../components/ui/Checkbox';
import type { FieldControlProps } from '../../../../components/ui/Field';

export type BooleanFieldProps = {
  fieldProps: FieldControlProps;
  label: string;
  value: boolean;
  readOnly: boolean;
  onCommit: (value: boolean) => boolean;
};

/** Casilla con su etiqueta: se guarda al marcarla. */
export function BooleanField({ fieldProps, label, value, readOnly, onCommit }: BooleanFieldProps) {
  const { required: _required, ...rest } = fieldProps;
  return (
    <Checkbox
      {...rest}
      checked={value}
      disabled={readOnly}
      label={label}
      onChange={(checked) => {
        onCommit(checked);
      }}
    />
  );
}
