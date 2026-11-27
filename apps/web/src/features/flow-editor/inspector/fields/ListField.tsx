import type { ArrayParameterSchema, JsonValue } from '@nodeinfinite/contracts';
import { ArrowDown, ArrowUp, CircleAlert, Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '../../../../components/ui/Button';
import { t } from '../../../../i18n/t';
import { newId } from '../../../../shared/ids';
import {
  describeFields,
  isPlainObject,
  itemIdField,
  moveItem,
  newListItem,
  pathKeyOf,
  widgetFor,
  type FieldDescriptor,
} from '../schema-form-model';

export type ListFieldProps = {
  descriptor: FieldDescriptor;
  schema: ArrayParameterSchema;
  value: JsonValue | undefined;
  /** El id del contenedor. */
  id: string;
  /** Errores de la lista (mínimo, máximo, repetidos). */
  error?: string | undefined;
  readOnly: boolean;
  onCommit: (items: JsonValue[]) => boolean;
  renderField: (descriptor: FieldDescriptor, value: JsonValue | undefined) => ReactNode;
  /** Genera los autoId; por defecto, newId(). */
  generateId?: () => string;
};

/** El título de la tarjeta de un ítem: «Caso 1», «Caso 2»… */
export function itemTitle(schema: ArrayParameterSchema, index: number): string {
  return t('inspector.list.item', {
    title: schema['x-ui']?.itemTitle ?? t('inspector.list.itemFallback'),
    n: index + 1,
  });
}

/** El descriptor de un ítem que no es un objeto (la tarjeta tiene un solo campo). */
function scalarItemDescriptor(
  schema: ArrayParameterSchema,
  descriptor: FieldDescriptor,
  index: number,
): FieldDescriptor {
  const path = [...descriptor.path, index];
  return {
    name: String(index),
    path,
    pathKey: pathKeyOf(path),
    schema: schema.items,
    widget: widgetFor(schema.items),
    label: itemTitle(schema, index),
    required: true,
    advanced: false,
    expression: schema.items['x-expression'] === true,
  };
}

/**
 * Lista de ítems como tarjetas, sin arrastre (docs/12-vista-tecnica.md §10.6): «Subir», «Bajar», «Quitar» y
 * «Agregar caso» al final. Los campos autoId se generan con newId(). Quitar un caso conectado poda su conexión: el
 * aviso con «Deshacer» lo da quien guarda.
 */
export function ListField({
  descriptor,
  schema,
  value,
  id,
  error,
  readOnly,
  onCommit,
  renderField,
  generateId = newId,
}: ListFieldProps) {
  const items: JsonValue[] = Array.isArray(value) ? value : [];
  const idField = itemIdField(schema.items);
  const atMax = schema.maxItems !== undefined && items.length >= schema.maxItems;
  const atMin = schema.minItems !== undefined && items.length <= schema.minItems;
  const errorId = error !== undefined ? `${id}-error` : undefined;

  const move = (from: number, to: number) => {
    if (!readOnly) onCommit([...moveItem(items, from, to)]);
  };
  const remove = (index: number) => {
    if (!readOnly && !atMin) onCommit(items.filter((_, position) => position !== index));
  };
  const add = () => {
    if (!readOnly && !atMax) onCommit([...items, newListItem(schema.items, generateId)]);
  };

  const keyOf = (item: JsonValue, index: number): string => {
    const itemId = idField !== undefined && isPlainObject(item) ? item[idField] : undefined;
    return typeof itemId === 'string' && itemId !== '' ? `id:${itemId}` : `index:${index}`;
  };

  return (
    <fieldset id={id} data-parameter-path={descriptor.pathKey} aria-describedby={errorId} className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-semibold text-foreground">
        {descriptor.label}
        {descriptor.required && (
          <span className="font-normal text-muted-foreground">{` ${t('ui.field.required')}`}</span>
        )}
      </legend>
      {descriptor.help !== undefined && <p className="text-sm text-muted-foreground">{descriptor.help}</p>}
      {error !== undefined && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-danger">
          <CircleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {items.length === 0 && <p className="text-sm text-muted-foreground">{t('inspector.list.empty')}</p>}
      <ol className="flex flex-col gap-3">
        {items.map((item, index) => {
          const title = itemTitle(schema, index);
          const record = isPlainObject(item) ? item : {};
          const fields =
            schema.items.type === 'object' ? describeFields(schema.items, record, [...descriptor.path, index]) : null;
          return (
            <li
              key={keyOf(item, index)}
              className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-foreground">{title}</h4>
                {!readOnly && (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<ArrowUp aria-hidden="true" size={14} />}
                      aria-label={t('inspector.list.moveUpAria', { item: title })}
                      aria-disabled={index === 0 || undefined}
                      onClick={() => {
                        if (index > 0) move(index, index - 1);
                      }}
                    >
                      {t('inspector.list.moveUp')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<ArrowDown aria-hidden="true" size={14} />}
                      aria-label={t('inspector.list.moveDownAria', { item: title })}
                      aria-disabled={index === items.length - 1 || undefined}
                      onClick={() => {
                        if (index < items.length - 1) move(index, index + 1);
                      }}
                    >
                      {t('inspector.list.moveDown')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 aria-hidden="true" size={14} />}
                      aria-label={t('inspector.list.removeAria', { item: title })}
                      aria-disabled={atMin || undefined}
                      title={atMin ? t('inspector.list.atMin', { min: schema.minItems ?? 0 }) : undefined}
                      onClick={() => remove(index)}
                    >
                      {t('inspector.list.remove')}
                    </Button>
                  </div>
                )}
              </div>
              {fields === null
                ? renderField(scalarItemDescriptor(schema, descriptor, index), item)
                : fields.map((field) => (
                    <div key={field.pathKey}>
                      {renderField(field, Object.hasOwn(record, field.name) ? record[field.name] : undefined)}
                    </div>
                  ))}
            </li>
          );
        })}
      </ol>
      {!readOnly && (
        <div className="flex flex-col items-start gap-1">
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus aria-hidden="true" size={14} />}
            aria-disabled={atMax || undefined}
            onClick={add}
          >
            {schema['x-ui']?.addLabel ?? t('inspector.list.add')}
          </Button>
          {atMax && (
            <p className="text-sm text-muted-foreground">
              {t('inspector.list.atMax', { max: schema.maxItems ?? 0 })}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
