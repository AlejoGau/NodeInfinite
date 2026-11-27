import { z } from 'zod';

import type { ParameterUi, ShowWhen } from '@nodeinfinite/contracts';

export { z };

export type ParameterJsonMeta = {
  title?: string;
  description?: string;
  'x-expression'?: true;
  'x-ui'?: ParameterUi;
};

/** Registro propio: lo lee toJSONSchema({ metadata }). Nada va al globalRegistry de Zod. */
export const parameterMetadata: z.core.$ZodRegistry<ParameterJsonMeta> = z.registry<ParameterJsonMeta>();

export type FieldMeta = {
  /** Obligatorio: todo campo tiene título visible. */
  title: string;
  description?: string;
  widget?: ParameterUi['widget'];
  placeholder?: string;
  enumLabels?: Readonly<Record<string, string>>;
  showWhen?: ShowWhen;
  requiredWhenShown?: boolean;
  autoId?: boolean;
  uniqueBy?: string;
  itemTitle?: string;
  addLabel?: string;
  advanced?: boolean;
};

function mergeMeta(schema: z.ZodType, next: ParameterJsonMeta): void {
  const current = parameterMetadata.get(schema) ?? {};
  const ui = current['x-ui'] || next['x-ui'] ? { ...current['x-ui'], ...next['x-ui'] } : undefined;
  parameterMetadata.add(schema, { ...current, ...next, ...(ui ? { 'x-ui': ui } : {}) });
}

/** Marca un campo que acepta expresiones. Se aplica al schema base: `field(expr(z.email()), {...}).optional()`. */
export function expr<S extends z.ZodType>(schema: S): S {
  mergeMeta(schema, { 'x-expression': true });
  return schema;
}

function uiFrom(meta: FieldMeta): ParameterUi {
  const ui: ParameterUi = {};
  if (meta.widget !== undefined) ui.widget = meta.widget;
  if (meta.placeholder !== undefined) ui.placeholder = meta.placeholder;
  if (meta.enumLabels !== undefined) ui.enumLabels = { ...meta.enumLabels };
  if (meta.showWhen !== undefined) ui.showWhen = meta.showWhen;
  if (meta.requiredWhenShown !== undefined) ui.requiredWhenShown = meta.requiredWhenShown;
  if (meta.autoId !== undefined) ui.autoId = meta.autoId;
  if (meta.uniqueBy !== undefined) ui.uniqueBy = meta.uniqueBy;
  if (meta.itemTitle !== undefined) ui.itemTitle = meta.itemTitle;
  if (meta.addLabel !== undefined) ui.addLabel = meta.addLabel;
  if (meta.advanced !== undefined) ui.advanced = meta.advanced;
  return ui;
}

/** Título, ayuda y pistas de formulario. Combina con lo que ya tenga el schema en el registro. */
export function field<S extends z.ZodType>(schema: S, meta: FieldMeta): S {
  const ui = uiFrom(meta);
  mergeMeta(schema, {
    title: meta.title,
    ...(meta.description !== undefined ? { description: meta.description } : {}),
    ...(Object.keys(ui).length > 0 ? { 'x-ui': ui } : {}),
  });
  return schema;
}

/** Los envoltorios que no cambian qué es el campo: `.optional()`, `.default()`, `.nullable()`… */
export function unwrapField(schema: z.core.$ZodType): z.core.$ZodType | undefined {
  if (
    schema instanceof z.core.$ZodOptional ||
    schema instanceof z.core.$ZodDefault ||
    schema instanceof z.core.$ZodPrefault ||
    schema instanceof z.core.$ZodNullable ||
    schema instanceof z.core.$ZodNonOptional ||
    schema instanceof z.core.$ZodReadonly
  ) {
    return schema._zod.def.innerType;
  }
  return undefined;
}

/** El schema base de un campo, sin sus envoltorios. */
export function baseOfField(schema: z.core.$ZodType): z.core.$ZodType {
  let current = schema;
  for (let inner = unwrapField(current); inner !== undefined; inner = unwrapField(current)) current = inner;
  return current;
}

/** Los metadatos de un campo, juntando los del schema base y los de sus envoltorios (gana el de afuera). */
export function fieldMeta(schema: z.core.$ZodType): ParameterJsonMeta {
  const levels: z.core.$ZodType[] = [];
  for (
    let current: z.core.$ZodType | undefined = schema;
    current !== undefined;
    current = unwrapField(current)
  ) {
    levels.push(current);
  }
  return levels.reverse().reduce<ParameterJsonMeta>((merged, level) => {
    const meta = parameterMetadata.get(level);
    if (!meta) return merged;
    const ui = merged['x-ui'] || meta['x-ui'] ? { ...merged['x-ui'], ...meta['x-ui'] } : undefined;
    return { ...merged, ...meta, ...(ui ? { 'x-ui': ui } : {}) };
  }, {});
}
