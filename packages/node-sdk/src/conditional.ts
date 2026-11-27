import type { JsonPrimitive, ShowWhen } from '@nodeinfinite/contracts';

import { baseOfField, fieldMeta, z } from './parameters';

/**
 * Obligatoriedad condicional (x-ui.showWhen + requiredWhenShown): un campo opcional en Zod que es obligatorio cuando
 * se muestra. Se aplica con un superRefine en la raíz, que no cambia el JSON Schema.
 *
 * El plan se calcula una vez por tipo de nodo, al definirlo; cada parse solo recorre los campos que lo necesitan.
 */

export const REQUIRED_WHEN_SHOWN_ISSUE = 'REQUIRED_WHEN_SHOWN';

type ConditionalField = { readonly name: string; readonly title: string; readonly showWhen: ShowWhen };
type ConditionalPlan = {
  readonly fields: readonly ConditionalField[];
  /** Objetos anidados y listas de objetos con campos condicionales adentro. */
  readonly nested: readonly {
    readonly name: string;
    readonly list: boolean;
    readonly plan: ConditionalPlan;
  }[];
};

function planFor(object: z.core.$ZodObject): ConditionalPlan | undefined {
  const fields: ConditionalField[] = [];
  const nested: { name: string; list: boolean; plan: ConditionalPlan }[] = [];

  for (const [name, schema] of Object.entries(object._zod.def.shape)) {
    const meta = fieldMeta(schema);
    const ui = meta['x-ui'];
    if (ui?.requiredWhenShown === true && ui.showWhen !== undefined) {
      fields.push({ name, title: meta.title ?? name, showWhen: ui.showWhen });
    }

    const base = baseOfField(schema);
    if (base instanceof z.core.$ZodObject) {
      const plan = planFor(base);
      if (plan) nested.push({ name, list: false, plan });
    } else if (base instanceof z.core.$ZodArray) {
      const element = baseOfField(base._zod.def.element);
      const plan = element instanceof z.core.$ZodObject ? planFor(element) : undefined;
      if (plan) nested.push({ name, list: true, plan });
    }
  }

  return fields.length > 0 || nested.length > 0 ? { fields, nested } : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Igual que en flow-rules: si el hermano del que depende es una expresión sin resolver, cuenta como visible. */
export function isShown(showWhen: ShowWhen, siblings: Readonly<Record<string, unknown>>): boolean {
  const value = siblings[showWhen.field];
  if (isRecord(value) && Object.keys(value).length === 1 && typeof value['$expr'] === 'string') return true;
  const matches = (options: readonly JsonPrimitive[]) => options.some((option) => option === value);
  return 'in' in showWhen ? matches(showWhen.in) : !matches(showWhen.notIn);
}

/** Como FLOW_PARAMETER_REQUIRED: ausente, '' o { $expr: '' }. */
function isMissing(value: unknown): boolean {
  if (value === undefined || value === '') return true;
  return isRecord(value) && Object.keys(value).length === 1 && value['$expr'] === '';
}

function checkPlan(
  plan: ConditionalPlan,
  value: unknown,
  path: readonly (string | number)[],
  ctx: z.core.$RefinementCtx,
): void {
  if (!isRecord(value)) return;
  for (const conditional of plan.fields) {
    if (!isShown(conditional.showWhen, value) || !isMissing(value[conditional.name])) continue;
    ctx.addIssue({
      code: 'custom',
      path: [...path, conditional.name],
      message: `«${conditional.title}» es obligatorio.`,
      params: { code: REQUIRED_WHEN_SHOWN_ISSUE },
    });
  }
  for (const child of plan.nested) {
    const childValue = value[child.name];
    if (!child.list) {
      checkPlan(child.plan, childValue, [...path, child.name], ctx);
    } else if (Array.isArray(childValue)) {
      childValue.forEach((item: unknown, index) =>
        checkPlan(child.plan, item, [...path, child.name, index], ctx),
      );
    }
  }
}

/** Devuelve el mismo schema si no hay campos condicionales; si no, una copia con el superRefine en la raíz. */
export function withConditionalRequirements<P extends z.ZodObject>(parameters: P): P {
  const plan = planFor(parameters);
  if (!plan) return parameters;
  return parameters.superRefine((value, ctx) => checkPlan(plan, value, [], ctx));
}
