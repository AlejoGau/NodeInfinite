import {
  edgeIdSchema,
  nodeIdSchema,
  type FlowDefinition,
  type FlowEdge,
  type FlowNode,
  type JsonValue,
} from '@nodeinfinite/contracts';
import { emptyFlowDefinition, validateFlow, type ScopeNode } from '@nodeinfinite/flow-rules';
import { describe, expect, it } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { flattenPicker, nodeRowId, pickerKeyMove, pickerScope, referenceTemplate } from './data-picker-model';

function flowNode(id: string, key: string, type: string, label: string, parameters: Record<string, JsonValue> = {}, y = 0): FlowNode {
  return { id: nodeIdSchema.parse(id), key, type, typeVersion: 1, label, parameters, position: { x: 0, y } };
}

function edge(id: string, from: string, to: string, port = 'main'): FlowEdge {
  return {
    id: edgeIdSchema.parse(id),
    source: { nodeId: nodeIdSchema.parse(from), port },
    target: { nodeId: nodeIdSchema.parse(to), port: 'main' },
  };
}

/** inicio → datos → condicion →(true) avisar; suelto no está conectado. */
function definition(): FlowDefinition {
  return {
    ...emptyFlowDefinition(),
    nodes: [
      flowNode('n1', 'inicio', 'core.manualTrigger', 'Inicio'),
      flowNode('n2', 'datos', 'core.setFields', 'Datos', { fields: [{ name: 'total', value: 1 }] }, 100),
      flowNode('n3', 'condicion', 'core.condition', '¿Hay lugar?', {}, 200),
      flowNode('n4', 'avisar', 'core.sendEmail', 'Avisar', {}, 300),
      flowNode('n5', 'suelto', 'core.setFields', 'Suelto', {}, 400),
    ],
    edges: [edge('e1', 'n1', 'n2'), edge('e2', 'n2', 'n3'), edge('e3', 'n3', 'n4', 'true')],
  };
}

function scopeOf(nodeId: string): readonly ScopeNode[] {
  const flow = definition();
  const validation = validateFlow(flow, { catalog: fixtureCatalogIndex, mode: 'draft' });
  return pickerScope(flow, nodeIdSchema.parse(nodeId), fixtureCatalogIndex, validation.ancestry);
}

describe('pickerScope', () => {
  it('solo los ancestros, del más cercano al más lejano, con su distancia', () => {
    const scope = scopeOf('n4');
    expect(scope.map((node) => [node.key, node.distance])).toEqual([
      ['condicion', 1],
      ['datos', 2],
      ['inicio', 3],
    ]);
  });

  it('sin ancestros, vacío', () => {
    expect(scopeOf('n1')).toEqual([]);
  });
});

describe('flattenPicker', () => {
  it('cerrado: una fila por ancestro', () => {
    const rows = flattenPicker(scopeOf('n4'), new Set());
    expect(rows.map((row) => row.kind)).toEqual(['node', 'node', 'node']);
  });

  it('abierto: los campos de su salida, con la plantilla de cada uno', () => {
    const scope = scopeOf('n4');
    const datos = scope.find((node) => node.key === 'datos');
    if (datos === undefined) throw new Error('falta datos');
    const rows = flattenPicker(scope, new Set([nodeRowId(datos)]));
    const field = rows.find((row) => row.kind === 'field');
    expect(field).toMatchObject({ label: 'total', level: 2, template: '{{ nodes.datos.output.total }}' });
  });

  it('sin forma conocida: «Todos los datos»', () => {
    const scope = scopeOf('n4');
    const inicio = scope.find((node) => node.key === 'inicio');
    if (inicio === undefined) throw new Error('falta inicio');
    const rows = flattenPicker(scope, new Set([nodeRowId(inicio)]));
    expect(rows.find((row) => row.kind === 'allData')).toMatchObject({ template: '{{ nodes.inicio.output }}' });
  });

  it('las listas ofrecen su primer elemento y los objetos se abren', () => {
    const node: ScopeNode = {
      nodeId: nodeIdSchema.parse('x'),
      key: 'pedido',
      label: 'Pedido',
      category: 'trigger',
      distance: 1,
      alwaysRuns: false,
      outputShape: {
        type: 'object',
        properties: {
          items: { type: 'array', items: { type: 'object', properties: { precio: { type: 'number' } } } },
        },
      },
    };
    const closed = flattenPicker([node], new Set([nodeRowId(node)]));
    const items = closed.find((row) => row.kind === 'field');
    if (items?.kind !== 'field') throw new Error('falta items');
    expect(items.expandable).toBe(true);
    const withItems = flattenPicker([node], new Set([nodeRowId(node), items.id]));
    const first = withItems.find((row) => row.kind === 'field' && row.isFirstItem);
    if (first?.kind !== 'field') throw new Error('falta el primer elemento');
    const open = flattenPicker([node], new Set([nodeRowId(node), items.id, first.id]));
    expect(open.at(-1)).toMatchObject({ label: 'precio', level: 4, template: '{{ nodes.pedido.output.items[0].precio }}' });
  });

  it('referenceTemplate', () => {
    expect(referenceTemplate('a', ['cliente', 'email'])).toBe('{{ nodes.a.output.cliente.email }}');
  });
});

describe('pickerKeyMove', () => {
  const scope = scopeOf('n4');
  const [first, second] = scope;
  if (first === undefined || second === undefined) throw new Error('faltan ancestros');

  it('flechas arriba y abajo recorren; derecha abre; izquierda cierra o sube', () => {
    const rows = flattenPicker(scope, new Set());
    expect(pickerKeyMove(rows, nodeRowId(first), 'ArrowDown')).toEqual({ kind: 'focus', id: nodeRowId(second) });
    expect(pickerKeyMove(rows, nodeRowId(first), 'ArrowRight')).toEqual({
      kind: 'toggle',
      id: nodeRowId(first),
      expand: true,
    });
    const open = flattenPicker(scope, new Set([nodeRowId(second)]));
    const child = open.find((row) => row.parentId === nodeRowId(second));
    if (child === undefined) throw new Error('falta el hijo');
    expect(pickerKeyMove(open, nodeRowId(second), 'ArrowRight')).toEqual({ kind: 'focus', id: child.id });
    expect(pickerKeyMove(open, child.id, 'ArrowLeft')).toEqual({ kind: 'focus', id: nodeRowId(second) });
    expect(pickerKeyMove(open, nodeRowId(second), 'ArrowLeft')).toEqual({
      kind: 'toggle',
      id: nodeRowId(second),
      expand: false,
    });
    expect(pickerKeyMove(open, nodeRowId(first), 'End')).toEqual({ kind: 'focus', id: open.at(-1)?.id });
  });
});
