import type { JsonValue } from '@nodeinfinite/contracts';

import type { FieldControlProps } from '../../../../components/ui/Field';
import { TextInput } from '../../../../components/ui/TextInput';
import { useFieldDraft } from '../use-field-draft';

export type DateTimeFieldProps = {
  fieldProps: FieldControlProps;
  value: JsonValue | undefined;
  readOnly: boolean;
  onCommit: (value: string | undefined) => boolean;
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO → el valor de un `datetime-local` en la zona del navegador ("2026-11-27T09:30"). Vacío si no es una fecha. */
export function isoToLocalInput(iso: JsonValue | undefined): string {
  if (typeof iso !== 'string' || iso === '') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** El valor de un `datetime-local` (hora del navegador) → ISO en UTC. `undefined` si está vacío o no es una fecha. */
export function localInputToIso(local: string): string | undefined {
  if (local === '') return undefined;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Fecha y hora: `datetime-local`, convertida a ISO con la zona del navegador (lo dice la ayuda del campo). */
export function DateTimeField({ fieldProps, value, readOnly, onCommit }: DateTimeFieldProps) {
  const draft = useFieldDraft<string>({
    value: isoToLocalInput(value),
    onCommit: (local) => onCommit(localInputToIso(local)),
    commitOnEnter: true,
  });
  return (
    <TextInput
      {...fieldProps}
      type="datetime-local"
      value={draft.draft}
      onChange={draft.setDraft}
      onBlur={draft.onBlur}
      onKeyDown={draft.onKeyDown}
      readOnly={readOnly}
    />
  );
}
