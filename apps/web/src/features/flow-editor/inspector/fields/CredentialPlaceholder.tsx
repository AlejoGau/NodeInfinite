import type { CredentialRequirement } from '@nodeinfinite/contracts';

import { Field } from '../../../../components/ui/Field';
import { Select } from '../../../../components/ui/Select';
import { t } from '../../../../i18n/t';

/**
 * Lugar preparado para elegir la credencial (docs/12 §1.2): deshabilitado hasta que haya servidor. Las credenciales
 * nunca se guardan en los parámetros del nodo.
 */
export function CredentialPlaceholder({ id, credential }: { id: string; credential: CredentialRequirement }) {
  const unavailable = t('inspector.settings.credentialUnavailable');
  return (
    <Field
      id={id}
      label={t('inspector.settings.credential', { type: credential.type.toUpperCase() })}
      required={credential.required}
    >
      {(fieldProps) => (
        <Select
          {...fieldProps}
          disabled
          value="unavailable"
          onChange={() => {}}
          options={[{ value: 'unavailable', label: unavailable }]}
        />
      )}
    </Field>
  );
}
