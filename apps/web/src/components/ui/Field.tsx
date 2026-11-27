import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { t } from '../../i18n/t';

/** Lo que el control recibe de su campo: las relaciones accesibles con la etiqueta, la ayuda y el error. */
export type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  required?: boolean;
};

export type FieldProps = {
  id: string;
  label: string;
  required?: boolean;
  help?: ReactNode;
  error?: string;
  children: (fieldProps: FieldControlProps) => ReactNode;
};

/** id de la etiqueta visible: los grupos (casillas, radios) la usan con `aria-labelledby`. */
export function fieldLabelId(id: string): string {
  return `${id}-label`;
}

/** Clases comunes de los controles de texto: borde de 3 : 1, foco visible e inválido con fondo y borde de peligro. */
export const controlClasses =
  'w-full rounded-md border border-control-border bg-surface text-sm text-foreground shadow-control placeholder:text-muted-foreground transition-colors duration-150 hover:border-foreground aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-tint disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Etiqueta visible, "(obligatorio)" escrito, ayuda y error (con ícono y texto). El control se dibuja con `children`,
 * que recibe los atributos para conectarse.
 */
export function Field({ id, label, required = false, help, error, children }: FieldProps) {
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, helpId].filter(Boolean).join(' ');
  const fieldProps: FieldControlProps = {
    id,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(error ? { 'aria-invalid': true } : {}),
    ...(required ? { required: true } : {}),
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label id={fieldLabelId(id)} htmlFor={id} className="text-sm font-semibold text-foreground">
        {label}
        {required && (
          <span className="font-normal text-muted-foreground">{` ${t('ui.field.required')}`}</span>
        )}
      </label>
      {children(fieldProps)}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-danger">
          <CircleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {help && (
        <p id={helpId} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
    </div>
  );
}
