import { bindingIdSchema, edgeIdSchema, nodeIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { applyDiagnosticFix } from './apply-fix';
import { createTestFlowStore, seedFlow } from './testing';

const n = (value: string) => nodeIdSchema.parse(value);

function node(id: string, key: string, parameters: FlowNode['parameters'] = {}): FlowNode {
  return {
    id: n(id),
    key,
    type: 'core.sendEmail',
    typeVersion: 1,
    label: key,
    parameters,
    position: { x: 0, y: 0 },
  };
}

function setup() {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      node('n1', 'recibir_turno'),
      node('n2', 'confirmar', {
        to: { $expr: '{{ nodes.recibir_turnos.output.email }}' },
        body: 'Hola {{ nombre }}',
        cases: [{ id: 'c1', equals: { $expr: '{{ nodes.recibir_turnos.output.tipo }}' } }],
        count: 3,
      }),
    ],
    edges: [
      {
        id: edgeIdSchema.parse('e1'),
        source: { nodeId: n('n1'), port: 'main' },
        target: { nodeId: n('n2'), port: 'main' },
      },
    ],
    bindings: [
      { id: bindingIdSchema.parse('b1'), elementId: 'el-1', nodeIds: [n('n2')] },
      { id: bindingIdSchema.parse('b2'), elementId: 'el-2', nodeIds: [n('n1'), n('gone')] },
    ],
  });
  return store;
}

describe('applyDiagnosticFix', () => {
  it('removeEdge quita la conexión', () => {
    const store = setup();
    expect(
      applyDiagnosticFix(store, { kind: 'removeEdge', edgeId: edgeIdSchema.parse('e1') }, 'flowEditor'),
    ).toBe(true);
    expect(store.getSnapshot().definition.edges).toEqual([]);
    expect(
      applyDiagnosticFix(store, { kind: 'removeEdge', edgeId: edgeIdSchema.parse('e1') }, 'flowEditor'),
    ).toBe(false);
  });

  it('replaceReference renombra la clave dentro del { $expr } del camino, también anidado', () => {
    const store = setup();
    const fix = {
      kind: 'replaceReference' as const,
      nodeId: n('n2'),
      fromKey: 'recibir_turnos',
      toKey: 'recibir_turno',
    };

    expect(applyDiagnosticFix(store, { ...fix, parameterPath: ['to'] }, 'flowEditor')).toBe(true);
    expect(store.getNode(n('n2'))?.parameters.to).toEqual({
      $expr: '{{ nodes.recibir_turno.output.email }}',
    });

    expect(applyDiagnosticFix(store, { ...fix, parameterPath: ['cases', 0, 'equals'] }, 'flowEditor')).toBe(
      true,
    );
    expect(store.getNode(n('n2'))?.parameters.cases).toEqual([
      { id: 'c1', equals: { $expr: '{{ nodes.recibir_turno.output.tipo }}' } },
    ]);

    // Ya no hay nada que renombrar, o el camino no es una expresión.
    expect(applyDiagnosticFix(store, { ...fix, parameterPath: ['to'] }, 'flowEditor')).toBe(false);
    expect(applyDiagnosticFix(store, { ...fix, parameterPath: ['body'] }, 'flowEditor')).toBe(false);
    expect(applyDiagnosticFix(store, { ...fix, parameterPath: ['nope'] }, 'flowEditor')).toBe(false);
  });

  it('convertToExpression pasa un texto fijo a { $expr }', () => {
    const store = setup();
    const fix = { kind: 'convertToExpression' as const, nodeId: n('n2'), parameterPath: ['body'] };
    expect(applyDiagnosticFix(store, fix, 'flowEditor')).toBe(true);
    expect(store.getNode(n('n2'))?.parameters.body).toEqual({ $expr: 'Hola {{ nombre }}' });
    expect(applyDiagnosticFix(store, { ...fix, parameterPath: ['count'] }, 'flowEditor')).toBe(false);
  });

  it('unbindElement y pruneBinding usan la superficie que se les pasa', () => {
    const store = setup();
    expect(applyDiagnosticFix(store, { kind: 'unbindElement', elementId: 'el-1' }, 'board')).toBe(true);
    expect(store.getSnapshot().bindingByElementId.has('el-1')).toBe(false);
    expect(store.getSnapshot().history.board.canUndo).toBe(true);

    expect(applyDiagnosticFix(store, { kind: 'pruneBinding', elementId: 'el-2' }, 'flowEditor')).toBe(true);
    expect(store.getSnapshot().bindingByElementId.get('el-2')?.nodeIds).toEqual(['n1']);
    expect(store.getSnapshot().history.flowEditor.canUndo).toBe(true);
  });

  it('editKey y addTrigger los resuelve la UI', () => {
    const store = setup();
    const revision = store.getSnapshot().revision;
    expect(applyDiagnosticFix(store, { kind: 'editKey', nodeId: n('n1') }, 'flowEditor')).toBe(false);
    expect(applyDiagnosticFix(store, { kind: 'addTrigger' }, 'flowEditor')).toBe(false);
    expect(store.getSnapshot().revision).toBe(revision);
  });
});
