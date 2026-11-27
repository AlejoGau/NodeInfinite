import type { FieldControlProps } from '../../../../components/ui/Field';
import { TextInput } from '../../../../components/ui/TextInput';
import { t } from '../../../../i18n/t';
import { parseNumberText } from '../schema-form-model';
import { useFieldDraft } from '../use-field-draft';

export type NumberFieldProps = {
  fieldProps: FieldControlProps;
  value: number | undefined;
  integer: boolean;
  /** Con límites, el campo los revisa antes de guardar (la configuración no pasa por el validador). */
  min?: number;
  max?: number;
  placeholder?: string;
  readOnly: boolean;
  /** `undefined` (campo vacío) borra el valor. */
  onCommit: (value: number | undefined) => boolean;
  /** El texto que no es un número no se guarda: el campo lo dice con este error. */
  onLocalError: (message: string | undefined) => void;
};

function rangeError(value: number, min: number | undefined, max: number | undefined): string | undefined {
  if (min !== undefined && value < min) return t('inspector.field.min', { min });
  if (max !== undefined && value > max) return t('inspector.field.max', { max });
  return undefined;
}

/** Número con teclado numérico; acepta coma decimal. Vacío borra. Nunca guarda un número como texto. */
export function NumberField({
  fieldProps,
  value,
  integer,
  min,
  max,
  placeholder,
  readOnly,
  onCommit,
  onLocalError,
}: NumberFieldProps) {
  const draft = useFieldDraft<string>({
    value: value === undefined ? '' : String(value),
    commitOnEnter: true,
    onCommit: (text) => {
      if (text.trim() === '') {
        onLocalError(undefined);
        return onCommit(undefined);
      }
      const parsed = parseNumberText(text);
      const problem =
        parsed === undefined
          ? t('inspector.field.notNumber')
          : integer && !Number.isInteger(parsed)
            ? t('inspector.field.notInteger')
            : rangeError(parsed, min, max);
      onLocalError(problem);
      if (problem !== undefined || parsed === undefined) return false;
      return onCommit(parsed);
    },
  });

  return (
    <TextInput
      {...fieldProps}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={draft.draft}
      onChange={draft.setDraft}
      onBlur={draft.onBlur}
      onKeyDown={draft.onKeyDown}
      placeholder={placeholder}
      readOnly={readOnly}
      className="tabular-nums"
    />
  );
}
