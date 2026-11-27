import { flowNodeSchema } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { instantiateNode } from './instantiate';
import { sendEmail, switchNode } from './test-fixtures';

describe('instantiateNode', () => {
  const generateId = () => 'case_1';

  it('usa el nombre del tipo, deriva la clave y toma los defaults', () => {
    const node = instantiateNode(switchNode, {
      position: { x: 10, y: 20 },
      existingKeys: new Set(),
      generateId,
    });
    expect(node).toEqual({
      key: 'switch',
      type: 'core.switch',
      typeVersion: 1,
      label: 'Switch',
      parameters: { cases: [{ id: 'case_1', label: '' }] },
      position: { x: 10, y: 20 },
    });
    expect(flowNodeSchema.safeParse({ ...node, id: 'n1' }).success).toBe(true);
  });

  it('el label pedido se recorta a 120 y la clave evita las tomadas', () => {
    const node = instantiateNode(sendEmail, {
      position: { x: 0, y: 0 },
      label: `  Avisar ${'a'.repeat(200)}`,
      existingKeys: new Set(),
      generateId,
    });
    expect(node.label).toHaveLength(120);
    const second = instantiateNode(sendEmail, {
      position: { x: 0, y: 0 },
      label: 'Avisar al cliente',
      existingKeys: new Set(['avisar_al_cliente']),
      generateId,
    });
    expect(second.key).toBe('avisar_al_cliente_2');
    expect(second.policy).toBeUndefined();
  });

  it('un label en blanco usa el nombre del tipo', () => {
    expect(
      instantiateNode(sendEmail, {
        position: { x: 0, y: 0 },
        label: '   ',
        existingKeys: new Set(),
        generateId,
      }).label,
    ).toBe('Enviar email');
  });

  it('no deja medio par sustituto al recortar', () => {
    const label = `${'a'.repeat(119)}😀`;
    expect(
      instantiateNode(sendEmail, { position: { x: 0, y: 0 }, label, existingKeys: new Set(), generateId })
        .label,
    ).toBe('a'.repeat(119));
  });
});
