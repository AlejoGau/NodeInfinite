import type { JsonValue, StringParameterSchema } from '@nodeinfinite/contracts';

import type { FieldControlProps } from '../../../../components/ui/Field';
import { TextArea } from '../../../../components/ui/TextArea';
import { TextInput } from '../../../../components/ui/TextInput';
import { textAreaRows, textInputAttributes } from '../schema-form-model';
import { useFieldDraft } from '../use-field-draft';

export type StringFieldProps = {
  fieldProps: FieldControlProps;
  schema: StringParameterSchema;
  widget: 'text' | 'textarea' | 'code';
  value: JsonValue | undefined;
  placeholder?: string;
  readOnly: boolean;
  /** `undefined` borra el parámetro. */
  onCommit: (value: JsonValue | undefined) => boolean;
};

/** Texto de una línea, de varias (TextArea de 3 a 12 filas) o código (mono). Vacío borra el valor. */
export function StringField({ fieldProps, schema, widget, value, placeholder, readOnly, onCommit }: StringFieldProps) {
  const text = typeof value === 'string' ? value : '';
  const draft = useFieldDraft<string>({
    value: text,
    onCommit: (next) => onCommit(next === '' ? undefined : next),
    commitOnEnter: widget === 'text',
  });

  if (widget === 'text') {
    const attributes = textInputAttributes(schema.format);
    return (
      <TextInput
        {...fieldProps}
        type={attributes.type}
        {...(attributes.inputMode !== undefined && { inputMode: attributes.inputMode })}
        value={draft.draft}
        onChange={draft.setDraft}
        onBlur={draft.onBlur}
        onKeyDown={draft.onKeyDown}
        placeholder={placeholder}
        readOnly={readOnly}
        maxLength={schema.maxLength}
        spellCheck={schema.format === undefined}
      />
    );
  }
  return (
    <TextArea
      {...fieldProps}
      mono={widget === 'code'}
      rows={textAreaRows(draft.draft)}
      value={draft.draft}
      onChange={draft.setDraft}
      onBlur={draft.onBlur}
      placeholder={placeholder}
      readOnly={readOnly}
      maxLength={schema.maxLength}
      spellCheck={widget !== 'code'}
    />
  );
}
