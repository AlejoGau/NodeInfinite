import { describe, expect, it } from 'vitest';

import { effectivePolicy, removedOutputPorts, resolveOutputShape, resolvePorts } from './ports';
import { condition, manualTrigger, sendEmail, setFields, switchNode } from './test-fixtures';

const names = (ports: readonly { readonly name: string }[]): string[] => ports.map((port) => port.name);

describe('resolvePorts', () => {
  it('estáticos: entrada y salidas del catálogo', () => {
    const ports = resolvePorts(condition, { parameters: {} });
    expect(ports.inputs).toEqual([{ name: 'main', label: 'Entrada', origin: 'static' }]);
    expect(ports.outputs).toEqual([
      { name: 'true', label: 'Sí', origin: 'static' },
      { name: 'false', label: 'No', origin: 'static' },
    ]);
  });

  it('dinámicos: una salida por caso, con fallbackLabel si el label está vacío o es una expresión', () => {
    const ports = resolvePorts(switchNode, {
      parameters: {
        cases: [
          { id: 'x1', label: 'Particular', equals: 'p' },
          { id: 'x2', label: '  ', equals: 'o' },
          { id: 'x3', label: { $expr: '{{ 1 }}' }, equals: 'q' },
        ],
      },
    });
    expect(ports.outputs).toEqual([
      { name: 'case:x1', label: 'Particular', origin: 'dynamic' },
      { name: 'case:x2', label: 'Caso 2', origin: 'dynamic' },
      { name: 'case:x3', label: 'Caso 3', origin: 'dynamic' },
      { name: 'fallback', label: 'Ninguno coincide', origin: 'static' },
    ]);
  });

  it('ignora los ítems sin id, con id que no es texto o repetido, y respeta maxPorts', () => {
    const ports = resolvePorts(switchNode, {
      parameters: {
        cases: [
          { label: 'Sin id' },
          { id: '' },
          { id: { $expr: '{{ 1 }}' } },
          'no es un objeto',
          { id: 'a', label: 'Primero' },
          { id: 'a', label: 'Repetido' },
          { id: 'b' },
          { id: 'c' },
          { id: 'd' },
        ],
      },
    });
    expect(names(ports.outputs)).toEqual(['case:a', 'case:b', 'case:c', 'fallback']);
    expect(ports.outputs[0]?.label).toBe('Primero');
  });

  it('la lista como expresión no da salidas dinámicas', () => {
    expect(names(resolvePorts(switchNode, { parameters: { cases: { $expr: '{{ 1 }}' } } }).outputs)).toEqual([
      'fallback',
    ]);
  });

  it('agrega "error" al final solo con onError continue y si el tipo lo admite', () => {
    expect(names(resolvePorts(sendEmail, { parameters: {} }).outputs)).toEqual(['main']);
    const continuing = resolvePorts(sendEmail, { parameters: {}, policy: { onError: 'continue' } });
    expect(continuing.outputs.at(-1)).toEqual({ name: 'error', origin: 'error' });
    const trigger = resolvePorts(manualTrigger, { parameters: {}, policy: { onError: 'continue' } });
    expect(names(trigger.outputs)).toEqual(['main']);
    expect(trigger.inputs).toEqual([]);
  });
});

describe('effectivePolicy', () => {
  it('usa la del nodo, después la del catálogo y después fail', () => {
    expect(effectivePolicy(sendEmail, { policy: { onError: 'continue' } })).toEqual({ onError: 'continue' });
    expect(effectivePolicy(sendEmail, {}).retry?.maxAttempts).toBe(3);
    expect(effectivePolicy(condition, {})).toEqual({ onError: 'fail' });
  });
});

describe('removedOutputPorts', () => {
  it('lista las salidas que ya no están', () => {
    const before = resolvePorts(switchNode, {
      parameters: { cases: [{ id: 'a' }, { id: 'b' }] },
      policy: { onError: 'continue' },
    });
    const after = resolvePorts(switchNode, { parameters: { cases: [{ id: 'b' }] } });
    expect(removedOutputPorts(before, after)).toEqual(['case:a', 'error']);
    expect(removedOutputPorts(after, before)).toEqual([]);
  });
});

describe('resolveOutputShape', () => {
  it('estática: el schema del catálogo', () => {
    expect(resolveOutputShape(sendEmail, { parameters: {} })).toMatchObject({ type: 'object' });
    expect(resolveOutputShape({ ...sendEmail, output: undefined }, { parameters: {} })).toBeUndefined();
  });

  it('fromParameter: una propiedad por nombre, cerrada', () => {
    const shape = resolveOutputShape(setFields, {
      parameters: { fields: [{ name: 'cliente' }, { name: 'cliente' }, { name: 'email' }, { name: '' }] },
    });
    expect(shape).toEqual({ type: 'object', properties: { cliente: {}, email: {} } });
  });

  it('fromParameter con un nombre o la lista como expresión: abierta', () => {
    expect(
      resolveOutputShape(setFields, { parameters: { fields: [{ name: { $expr: '{{ 1 }}' } }] } }),
    ).toEqual({
      type: 'object',
      properties: {},
      additionalProperties: true,
    });
    expect(resolveOutputShape(setFields, { parameters: { fields: { $expr: '{{ 1 }}' } } })).toMatchObject({
      additionalProperties: true,
    });
  });

  it('un nombre como "__proto__" es una propiedad propia', () => {
    const shape = resolveOutputShape(setFields, { parameters: { fields: [{ name: '__proto__' }] } });
    expect(shape?.type === 'object' && Object.hasOwn(shape.properties, '__proto__')).toBe(true);
  });
});
