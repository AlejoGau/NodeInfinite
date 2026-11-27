import { describe, expect, it } from 'vitest';

import { deriveNodeKey, isValidNodeKey, nearestKey, planNodeKeyRename } from './keys';
import { makeFlow, makeNode, manualTrigger, nodeId, sendEmail, setFields } from './test-fixtures';

describe('isValidNodeKey', () => {
  it.each([
    ['recibir_turno', true],
    ['paso_1_aviso', true],
    ['a', true],
    ['', false],
    ['1paso', false],
    ['Recibir', false],
    ['doble__guion', false],
    ['final_', false],
    ['a'.repeat(64), true],
    ['a'.repeat(65), false],
  ])('%s → %s', (key, expected) => {
    expect(isValidNodeKey(key)).toBe(expected);
  });
});

describe('deriveNodeKey', () => {
  const none = new Set<string>();
  it.each([
    ['Reviso la agenda', 'reviso_la_agenda'],
    ['¿Hay lugar?', 'hay_lugar'],
    ['Ñandú', 'nandu'],
    ['1° aviso', 'paso_1_aviso'],
    ['  Enviar   email -- al cliente!! ', 'enviar_email_al_cliente'],
    ['Confirmación del turno al paciente por correo electrónico', 'confirmacion_del_turno_al_paciente_por'],
    ['a'.repeat(50), 'a'.repeat(40)],
    ['', 'send_email'],
    ['¡¿?!', 'send_email'],
  ])('%s → %s', (label, expected) => {
    const key = deriveNodeKey(label, none, 'core.sendEmail');
    expect(key).toBe(expected);
    expect(isValidNodeKey(key)).toBe(true);
  });

  it('si está tomada agrega _2, _3…', () => {
    expect(deriveNodeKey('Hay lugar', new Set(['hay_lugar']), 'core.condition')).toBe('hay_lugar_2');
    expect(deriveNodeKey('Hay lugar', new Set(['hay_lugar', 'hay_lugar_2']), 'core.condition')).toBe(
      'hay_lugar_3',
    );
  });
});

describe('nearestKey', () => {
  it('sugiere a distancia ≤ 2, la más corta y después alfabética', () => {
    expect(nearestKey('recibir_turn', ['recibir_turno', 'otro'])).toBe('recibir_turno');
    expect(nearestKey('abc', ['abd', 'abcde', 'abe'])).toBe('abd');
    expect(nearestKey('abc', ['xyz'])).toBeNull();
    expect(nearestKey('abc', ['abc'])).toBeNull();
    expect(nearestKey('ab', ['abxy', 'a'])).toBe('a');
  });
});

describe('planNodeKeyRename', () => {
  const expr = (template: string) => ({ $expr: template });
  const definition = makeFlow({
    nodes: [
      makeNode('origen', manualTrigger, { key: 'recibir' }),
      makeNode('datos', setFields, {
        parameters: {
          fields: [
            { name: 'a', value: expr('{{ nodes.recibir.output.x }} y {{ nodes["recibir"].status }}') },
            { name: 'b', value: expr('{{ nodes.recibir_2.output }}') },
            { name: 'c', value: 'nodes.recibir sin llaves' },
          ],
        },
      }),
      makeNode('mail', sendEmail, {
        parameters: {
          to: expr('{{ nodes.recibir.output.email }}'),
          subject: expr('{{ nodes.recibir.output. }} roto'),
          body: expr('{{ nodes.otro.output }} {{ ( }}'),
        },
      }),
    ],
  });

  it('planea sin escribir: valores nuevos por parámetro de primer nivel, en varios nodos y anidados', () => {
    const plan = planNodeKeyRename(definition, nodeId('origen'), 'recibir_turno');
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.value).toMatchObject({
      oldKey: 'recibir',
      newKey: 'recibir_turno',
      replacedReferences: 3,
      affectedNodes: 2,
    });
    expect(plan.value.skippedInterpolations).toBe(1);
    expect(plan.value.parameterUpdates).toEqual([
      {
        nodeId: 'datos',
        name: 'fields',
        value: [
          {
            name: 'a',
            value: expr('{{ nodes.recibir_turno.output.x }} y {{ nodes["recibir_turno"].status }}'),
          },
          { name: 'b', value: expr('{{ nodes.recibir_2.output }}') },
          { name: 'c', value: 'nodes.recibir sin llaves' },
        ],
      },
      { nodeId: 'mail', name: 'to', value: expr('{{ nodes.recibir_turno.output.email }}') },
    ]);
    expect(definition.nodes[0]?.key).toBe('recibir');
  });

  it('rechaza nodo inexistente, clave inválida o tomada', () => {
    expect(planNodeKeyRename(definition, nodeId('nada'), 'x')).toEqual({
      ok: false,
      error: { code: 'NODE_NOT_FOUND' },
    });
    expect(planNodeKeyRename(definition, nodeId('origen'), 'Mal')).toEqual({
      ok: false,
      error: { code: 'KEY_INVALID' },
    });
    expect(planNodeKeyRename(definition, nodeId('origen'), 'datos')).toEqual({
      ok: false,
      error: { code: 'KEY_TAKEN', nodeId: 'datos' },
    });
  });

  it('la misma clave no cambia nada', () => {
    const plan = planNodeKeyRename(definition, nodeId('origen'), 'recibir');
    expect(plan.ok && plan.value.parameterUpdates).toEqual([]);
  });

  it('si otro nodo comparte la clave vieja, las referencias no se mueven', () => {
    const shared = makeFlow({
      nodes: [...definition.nodes, makeNode('copia', manualTrigger, { key: 'recibir' })],
    });
    const plan = planNodeKeyRename(shared, nodeId('origen'), 'nuevo');
    expect(plan.ok && plan.value.replacedReferences).toBe(0);
  });
});
