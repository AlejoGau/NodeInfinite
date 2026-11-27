import type { JsonValue, ObjectParameterSchema } from '@nodeinfinite/contracts';
import type { ReactNode } from 'react';

import { describeFields, isPlainObject, type FieldDescriptor } from '../schema-form-model';

export type ObjectFieldProps = {
  descriptor: FieldDescriptor;
  schema: ObjectParameterSchema;
  value: JsonValue | undefined;
  error?: string | undefined;
  renderField: (descriptor: FieldDescriptor, value: JsonValue | undefined) => ReactNode;
};

/** Un grupo de campos: `<fieldset>` con su `legend`. */
export function ObjectField({ descriptor, schema, value, error, renderField }: ObjectFieldProps) {
  const record = isPlainObject(value) ? value : {};
  const fields = describeFields(schema, record, descriptor.path);
  return (
    <fieldset
      data-parameter-path={descriptor.pathKey}
      className="flex flex-col gap-4 rounded-lg border border-border p-3"
    >
      <legend className="px-1 text-sm font-semibold text-foreground">{descriptor.label}</legend>
      {descriptor.help !== undefined && <p className="text-sm text-muted-foreground">{descriptor.help}</p>}
      {error !== undefined && <p className="text-sm text-danger">{error}</p>}
      {fields.map((field) => (
        <div key={field.pathKey}>
          {renderField(field, Object.hasOwn(record, field.name) ? record[field.name] : undefined)}
        </div>
      ))}
    </fieldset>
  );
}
