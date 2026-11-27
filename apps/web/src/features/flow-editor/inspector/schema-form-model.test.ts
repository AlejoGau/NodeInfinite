import type { ObjectParameterSchema, ParameterSchema } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import {
  comparisonPartnerPath,
  convertTypedValue,
  describeFields,
  enumOptions,
  humanizeKey,
  moveItem,
  newListItem,
  parseNumberText,
  parseTypedValue,
  textAreaRows,
  textInputAttributes,
  typedValueKindOf,
  widgetFor,
  type FieldWidget,
} from './schema-form-model';

function parametersOf(type: string): ObjectParameterSchema {
  const nodeType = fixtureCatalogIndex.latest(type);
  if (nodeType === undefined) throw new Error(`falta ${type} en el catálogo de prueba`);
  return nodeType.parameters;
}

describe('widgetFor: la tabla de §10.6', () => {
  const cases: readonly [string, ParameterSchema, FieldWidget][] = [
    ['string', { type: 'string' }, 'text'],
    ['string con widget textarea', { type: 'string', 'x-ui': { widget: 'textarea' } }, 'textarea'],
    ['string con maxLength > 200', { type: 'string', maxLength: 201 }, 'textarea'],
    ['string con maxLength 200', { type: 'string', maxLength: 200 }, 'text'],
    ['string con widget code', { type: 'string', 'x-ui': { widget: 'code' } }, 'code'],
    ['string con enum', { type: 'string', enum: ['a', 'b'] }, 'select'],
    ['string con enum y widget radio', { type: 'string', enum: ['a'], 'x-ui': { widget: 'radio' } }, 'radio'],
    ['string date-time', { type: 'string', format: 'date-time' }, 'dateTime'],
    ['number', { type: 'number' }, 'number'],
    ['integer', { type: 'integer' }, 'number'],
    ['boolean', { type: 'boolean' }, 'boolean'],
    ['array de enums', { type: 'array', items: { type: 'string', enum: ['a', 'b'] } }, 'checkboxes'],
    ['array de objetos', { type: 'array', items: { type: 'object', properties: {} } }, 'list'],
    ['object', { type: 'object', properties: {} }, 'object'],
    ['cualquier valor', {}, 'any'],
    ['widget hidden', { type: 'string', 'x-ui': { widget: 'hidden' } }, 'hidden'],
  ];
  it.each(cases)('%s', (_name, schema, widget) => {
    expect(widgetFor(schema)).toBe(widget);
  });
});

describe('describeFields', () => {
  it('sendEmail: Para, Asunto y Mensaje, obligatorios, con su camino', () => {
    const fields = describeFields(parametersOf('core.sendEmail'), {});
    expect(fields.map((field) => [field.label, field.widget, field.required, field.pathKey, field.expression])).toEqual([
      ['Para', 'text', true, 'to', true],
      ['Asunto', 'textarea', true, 'subject', true], // maxLength 300 > 200
      ['Mensaje', 'textarea', true, 'body', true],
    ]);
  });

  it('showWhen saca el campo y requiredWhenShown lo hace obligatorio cuando se muestra', () => {
    const wait = parametersOf('core.wait');
    expect(describeFields(wait, { mode: 'duration' }).map((field) => field.name)).toEqual(['mode', 'amount', 'unit']);
    const until = describeFields(wait, { mode: 'until' });
    expect(until.map((field) => field.name)).toEqual(['mode', 'until']);
    expect(until.find((field) => field.name === 'until')?.required).toBe(true);
  });

  it('los campos hidden no se muestran y el camino incluye el índice del ítem', () => {
    const switchCase = parametersOf('core.switch').properties.cases;
    if (switchCase?.type !== 'array' || switchCase.items.type !== 'object') throw new Error('forma inesperada');
    const fields = describeFields(switchCase.items, { id: 'c1', label: '' }, ['cases', 1]);
    expect(fields.map((field) => field.pathKey)).toEqual(['cases.1.label', 'cases.1.equals']);
  });

  it('marca los avanzados y toma title o la clave humanizada', () => {
    const schema: ObjectParameterSchema = {
      type: 'object',
      properties: {
        fecha_turno: { type: 'string', 'x-ui': { advanced: true } },
        nombre: { type: 'string', title: 'Nombre completo', description: 'Como figura en el DNI' },
      },
    };
    const [fecha, nombre] = describeFields(schema, {});
    expect(fecha).toMatchObject({ label: 'Fecha turno', advanced: true, required: false });
    expect(nombre).toMatchObject({ label: 'Nombre completo', help: 'Como figura en el DNI', advanced: false });
  });
});

describe('ayudas del formulario', () => {
  it('enumOptions usa enumLabels', () => {
    const combine = parametersOf('core.condition').properties.combine;
    if (combine?.type !== 'string') throw new Error('forma inesperada');
    expect(enumOptions(combine)).toEqual([
      { value: 'all', label: 'Se cumplen todas' },
      { value: 'any', label: 'Se cumple alguna' },
    ]);
  });

  it('textInputAttributes según el formato', () => {
    expect(textInputAttributes('email')).toEqual({ type: 'email', inputMode: 'email' });
    expect(textInputAttributes('uri')).toEqual({ type: 'url', inputMode: 'url' });
    expect(textInputAttributes(undefined)).toEqual({ type: 'text' });
  });

  it('textAreaRows queda entre 3 y 12', () => {
    expect(textAreaRows('')).toBe(3);
    expect(textAreaRows('a\nb\nc\nd')).toBe(4);
    expect(textAreaRows('\n'.repeat(40))).toBe(12);
    expect(textAreaRows('', 1, 8)).toBe(1);
  });

  it('humanizeKey', () => {
    expect(humanizeKey('fecha_turno')).toBe('Fecha turno');
    expect(humanizeKey('includeInput')).toBe('Include input');
  });

  it('newListItem genera los autoId y toma los default', () => {
    const cases = parametersOf('core.switch').properties.cases;
    if (cases?.type !== 'array') throw new Error('forma inesperada');
    expect(newListItem(cases.items, () => 'nuevo-id')).toEqual({ id: 'nuevo-id', label: '' });
    expect(newListItem({ type: 'number' }, () => 'x')).toBe(0);
  });

  it('moveItem mueve y deja igual fuera de rango', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    const items = ['a', 'b'];
    expect(moveItem(items, 1, 2)).toBe(items);
  });
});

describe('valores tipados (decisión del 2026-11-27)', () => {
  it('typedValueKindOf da el tipo JSON del valor', () => {
    expect(typedValueKindOf('5')).toBe('text');
    expect(typedValueKindOf(5)).toBe('number');
    expect(typedValueKindOf(false)).toBe('boolean');
    expect(typedValueKindOf([1])).toBe('json');
    expect(typedValueKindOf(undefined)).toBeUndefined();
  });

  it('parseTypedValue guarda un número como número y nunca como texto', () => {
    expect(parseTypedValue('number', '5')).toEqual({ ok: true, value: 5 });
    expect(parseTypedValue('number', '3,5')).toEqual({ ok: true, value: 3.5 });
    expect(parseTypedValue('number', 'cinco')).toEqual({ ok: false, reason: 'notNumber' });
    expect(parseTypedValue('number', '')).toEqual({ ok: true, value: undefined });
    expect(parseTypedValue('text', '5')).toEqual({ ok: true, value: '5' });
    expect(parseTypedValue('boolean', 'true')).toEqual({ ok: true, value: true });
    expect(parseTypedValue('json', '{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseTypedValue('json', '{a')).toEqual({ ok: false, reason: 'notJson' });
  });

  it('parseNumberText rechaza lo que no es un número entero', () => {
    expect(parseNumberText('12abc')).toBeUndefined();
    expect(parseNumberText('-0.5')).toBe(-0.5);
    expect(parseNumberText('1e3')).toBe(1000);
  });

  it('convertTypedValue conserva lo que puede al cambiar de tipo', () => {
    expect(convertTypedValue('5', 'number')).toBe(5);
    expect(convertTypedValue(5, 'text')).toBe('5');
    expect(convertTypedValue('true', 'boolean')).toBe(true);
    expect(convertTypedValue('hola', 'number')).toBeUndefined();
  });

  it('comparisonPartnerPath: «Comparar con» se compara con «Valor»; «Es igual a», con «Valor a comparar»', () => {
    expect(comparisonPartnerPath(parametersOf('core.condition'), ['rules', 0, 'right'])).toEqual(['rules', 0, 'left']);
    expect(comparisonPartnerPath(parametersOf('core.switch'), ['cases', 2, 'equals'])).toEqual(['value']);
    expect(comparisonPartnerPath(parametersOf('core.setFields'), ['fields', 0, 'value'])).toBeUndefined();
  });
});
