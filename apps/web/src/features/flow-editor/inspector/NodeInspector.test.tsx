// @vitest-environment jsdom
import '../../../test/dom-setup';

import {
  createCatalogIndex,
  edgeIdSchema,
  nodeIdSchema,
  type CatalogNodeType,
  type FlowEdge,
  type FlowNode,
  type JsonValue,
} from '@nodeinfinite/contracts';
import { resolvePorts, validateFlow } from '@nodeinfinite/flow-rules';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMemo } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../../components/ui/toast';
import { fixtureCatalog, fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { useFlowSnapshot, type FlowStore } from '../../flow-document';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { NodeInspector, type InspectorFocus, type NodeInspectorProps } from './NodeInspector';

/** El catálogo de prueba más un disparador con salida conocida: así hay datos con tipo para comparar. */
const manualTrigger = fixtureCatalogIndex.latest('core.manualTrigger');
if (manualTrigger === undefined) throw new Error('falta el disparador manual');
const receiveBooking: CatalogNodeType = {
  ...manualTrigger,
  type: 'test.receiveBooking',
  display: { ...manualTrigger.display, name: 'Recibir turno', businessSummary: 'Recibe un turno' },
  output: {
    kind: 'static',
    schema: {
      type: 'object',
      properties: { email: { type: 'string', title: 'Email' }, cantidad: { type: 'integer' } },
    },
  },
};
const catalog = createCatalogIndex({
  ...fixtureCatalog,
  hash: 'inspector-test',
  nodeTypes: [...fixtureCatalog.nodeTypes, receiveBooking],
});

const id = (value: string) => nodeIdSchema.parse(value);

function flowNode(
  nodeId: string,
  key: string,
  type: string,
  label: string,
  parameters: Record<string, JsonValue> = {},
): FlowNode {
  return { id: id(nodeId), key, type, typeVersion: 1, label, parameters, position: { x: 0, y: Number(nodeId.slice(1)) * 160 } };
}

function edge(edgeId: string, from: string, port: string, to: string): FlowEdge {
  return { id: edgeIdSchema.parse(edgeId), source: { nodeId: id(from), port }, target: { nodeId: id(to), port: 'main' } };
}

function seeded(): FlowStore {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      flowNode('n1', 'recibir_turno', 'test.receiveBooking', 'Recibir turno'),
      flowNode('n2', 'enviar_recordatorio', 'core.sendEmail', 'Enviar recordatorio', {
        to: { $expr: '{{ nodes.recibir_turno.output.email }}' },
      }),
      flowNode('n3', 'elegir', 'core.switch', 'Elegir', {
        value: { $expr: '{{ nodes.recibir_turno.output.cantidad }}' },
        cases: [
          { id: 'c1', label: '', equals: 1 },
          { id: 'c2', label: '', equals: 2 },
        ],
      }),
      flowNode('n4', 'avisar', 'core.sendEmail', 'Avisar'),
      flowNode('n5', 'condicion', 'core.condition', '¿Hay lugar?', {
        combine: 'all',
        rules: [{ left: { $expr: '{{ nodes.recibir_turno.output.cantidad }}' }, operator: 'equals' }],
      }),
    ],
    edges: [
      edge('e1', 'n1', 'main', 'n2'),
      edge('e2', 'n2', 'main', 'n3'),
      edge('e3', 'n3', 'case:c2', 'n4'),
      edge('e4', 'n1', 'main', 'n5'),
    ],
  });
  return store;
}

const EMPTY_BOARD: NodeInspectorProps['board'] = { label: () => undefined, unboundSteps: [], suggestedEdges: [] };

function Harness({ store, nodeId, focus }: { store: FlowStore; nodeId: string; focus: InspectorFocus | null }) {
  const snapshot = useFlowSnapshot(store);
  const validation = useMemo(() => validateFlow(snapshot.definition, { catalog, mode: 'draft' }), [snapshot.definition]);
  return (
    <NodeInspector
      presence="entering"
      store={store}
      catalog={catalog}
      validation={validation}
      nodeId={id(nodeId)}
      board={EMPTY_BOARD}
      focus={focus}
      readOnly={false}
      onClose={vi.fn()}
      onShowInBoard={vi.fn()}
      onDeleteNode={vi.fn()}
      onOpenConnections={vi.fn()}
    />
  );
}

function renderInspector(nodeId: string, focus: InspectorFocus | null = null) {
  const store = seeded();
  render(
    <ToastProvider>
      <Harness store={store} nodeId={nodeId} focus={focus} />
    </ToastProvider>,
  );
  return { store, user: userEvent.setup() };
}

function outputs(store: FlowStore, nodeId: string): readonly string[] {
  const node = store.getNode(id(nodeId));
  const nodeType = node && catalog.getNodeType(node.type, node.typeVersion);
  if (!node || !nodeType) throw new Error('falta el nodo');
  return resolvePorts(nodeType, node).outputs.map((port) => port.name);
}

describe('NodeInspector', () => {
  it('es un <aside> «Inspector del nodo»; sendEmail muestra Para, Asunto y Mensaje con etiqueta visible', () => {
    renderInspector('n2');
    const inspector = screen.getByRole('complementary', { name: 'Inspector del nodo' });
    for (const label of ['Para', 'Asunto', 'Mensaje']) {
      const control = within(inspector).getByLabelText(new RegExp(`^${label}`));
      const visibleLabel = inspector.querySelector(`label[for="${control.id}"]`);
      expect(visibleLabel?.textContent).toBe(`${label} (obligatorio)`);
    }
    expect(screen.getByText('Enviar email · Acción')).toBeTruthy();
    // En el resumen de negocio y en los chips del campo.
    expect(screen.getAllByText('Email · de «Recibir turno»')).toHaveLength(2);
  });

  it('un obligatorio vacío muestra el error al salir del campo, con aria-invalid', async () => {
    const { user } = renderInspector('n2');
    const subject = screen.getByLabelText(/^Asunto/);
    expect(subject.getAttribute('aria-invalid')).toBeNull();
    await user.click(subject);
    await user.tab();
    expect(subject.getAttribute('aria-invalid')).toBe('true');
    const errorId = subject.getAttribute('aria-describedby')?.split(' ')[0] ?? '';
    expect(document.getElementById(errorId)?.textContent).toBe('«Asunto» es obligatorio.');
  });

  it('renombrar la clave muestra la vista previa, actualiza la expresión de otro nodo y avisa', async () => {
    const { store, user } = renderInspector('n1');
    await user.click(screen.getByRole('button', { name: 'Cambiar la clave «recibir_turno»' }));
    const input = screen.getByLabelText('Clave');
    await user.clear(input);
    await user.type(input, 'turno_nuevo');
    expect(screen.getByText('Se van a actualizar 3 referencias en 3 nodos.')).toBeTruthy();
    await user.keyboard('{Enter}');

    expect(store.getNode(id('n2'))?.parameters.to).toEqual({ $expr: '{{ nodes.turno_nuevo.output.email }}' });
    expect(store.getNode(id('n1'))?.key).toBe('turno_nuevo');
    expect(screen.getByText('Clave cambiada · se actualizaron 3 referencias')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(store.getNode(id('n1'))?.key).toBe('recibir_turno');
  });

  it('una clave inválida o tomada da un error junto al campo', async () => {
    const { store, user } = renderInspector('n1');
    await user.click(screen.getByRole('button', { name: 'Cambiar la clave «recibir_turno»' }));
    const input = screen.getByLabelText('Clave');
    await user.clear(input);
    await user.type(input, 'Turno');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Usá minúsculas, números y guiones bajos, por ejemplo recibir_turno.')).toBeTruthy();

    await user.clear(input);
    await user.type(input, 'avisar');
    expect(screen.getByText('Ya la usa «Avisar».')).toBeTruthy();
    await user.keyboard('{Enter}');
    expect(store.getNode(id('n1'))?.key).toBe('recibir_turno');

    await user.keyboard('{Escape}');
    expect(screen.queryByLabelText('Clave')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Inspector del nodo' })).toBeTruthy();
  });

  it('agregar y quitar un caso del Switch cambia los puertos del store', async () => {
    const { store, user } = renderInspector('n3');
    expect(outputs(store, 'n3')).toEqual(['case:c1', 'case:c2', 'fallback']);
    await user.click(screen.getByRole('button', { name: 'Agregar caso' }));
    expect(outputs(store, 'n3')).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Quitar «Caso 3»' }));
    expect(outputs(store, 'n3')).toEqual(['case:c1', 'case:c2', 'fallback']);
  });

  it('quitar un caso conectado avisa, y «Deshacer» restaura la conexión', async () => {
    const { store, user } = renderInspector('n3');
    const connected = edgeIdSchema.parse('e3');
    await user.click(screen.getByRole('button', { name: 'Quitar «Caso 2»' }));
    expect(store.getSnapshot().edgesById.has(connected)).toBe(false);
    expect(screen.getByText('Se quitó «Caso 2» y su conexión')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(store.getSnapshot().edgesById.has(connected)).toBe(true);
    expect(outputs(store, 'n3')).toEqual(['case:c1', 'case:c2', 'fallback']);
  });

  it('en Configuración, continue agrega el puerto error, «Desactivar» funciona y X/Y mueven el nodo', async () => {
    const { store, user } = renderInspector('n4');
    await user.click(screen.getByRole('tab', { name: 'Configuración' }));
    await user.click(screen.getByRole('radio', { name: 'Seguir por la salida «error»' }));
    expect(outputs(store, 'n4')).toEqual(['main', 'error']);

    await user.click(screen.getByRole('checkbox', { name: 'Desactivar este nodo' }));
    expect(store.getNode(id('n4'))?.disabled).toBe(true);

    const x = screen.getByLabelText('X');
    await user.clear(x);
    await user.type(x, '37');
    await user.tab();
    const y = screen.getByLabelText('Y');
    await user.clear(y);
    await user.type(y, '100{Enter}');
    expect(store.getNode(id('n4'))?.position).toEqual({ x: 32, y: 96 });
    expect(screen.getByText('Este nodo tiene efectos reales: por ejemplo, envía emails de verdad.')).toBeTruthy();
    expect((screen.getByLabelText(/^Credencial SMTP/) as HTMLSelectElement).disabled).toBe(true);
  });

  it('focus.parameterPath abre la pestaña, enfoca ese campo y muestra su error enseguida', () => {
    renderInspector('n2', { parameterPath: ['subject'], tab: 'parameters', nonce: 1 });
    const subject = screen.getByLabelText(/^Asunto/);
    expect(document.activeElement).toBe(subject);
    expect(subject.getAttribute('aria-invalid')).toBe('true');
  });

  it('«Comparar con» guarda el número como número, inferido del lado izquierdo', async () => {
    const { store, user } = renderInspector('n5');
    const rule = () => {
      const rules = store.getNode(id('n5'))?.parameters.rules;
      return Array.isArray(rules) ? rules[0] : undefined;
    };
    const mode = screen.getByRole('radiogroup', { name: 'Modo de «Comparar con»' });
    await user.click(within(mode).getByRole('radio', { name: 'Fijo' }));
    const kind = screen.getByLabelText('Tipo de «Comparar con»') as HTMLSelectElement;
    expect(kind.value).toBe('number');
    expect(screen.getByText(/Se guarda como número, igual que el valor con el que se compara\./)).toBeTruthy();

    await user.type(screen.getByLabelText(/^Comparar con/), '5');
    await user.tab();
    expect(rule()).toMatchObject({ right: 5 });

    await user.selectOptions(kind, 'text');
    expect(rule()).toMatchObject({ right: '5' });
    await user.selectOptions(kind, 'boolean');
    expect(rule()).toMatchObject({ right: false });
  });

  it('Esc cierra el inspector', async () => {
    const onClose = vi.fn();
    const store = seeded();
    function Closable() {
      const snapshot = useFlowSnapshot(store);
      const validation = useMemo(() => validateFlow(snapshot.definition, { catalog, mode: 'draft' }), [snapshot.definition]);
      return (
        <NodeInspector
          presence="entering"
          store={store}
          catalog={catalog}
          validation={validation}
          nodeId={id('n4')}
          board={EMPTY_BOARD}
          focus={null}
          readOnly={false}
          onClose={onClose}
          onShowInBoard={vi.fn()}
          onDeleteNode={vi.fn()}
          onOpenConnections={vi.fn()}
        />
      );
    }
    render(
      <ToastProvider>
        <Closable />
      </ToastProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByLabelText(/^Asunto/));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('límites del inspector', () => {
  const sources = import.meta.glob<string>('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
  const FORBIDDEN = /from\s+['"](?:\.\.\/)+(?:flow-editor\/)?(?:canvas|palette|panel|model)(?:\/[^'"]*)?['"]/;

  it('ningún archivo de inspector/ importa de canvas/, palette/, panel/ ni model/', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    const found = Object.entries(sources)
      .filter(([path]) => !path.endsWith('NodeInspector.test.tsx'))
      .filter(([, source]) => FORBIDDEN.test(source))
      .map(([path]) => path);
    expect(found).toEqual([]);
  });

  it('la regla detecta una importación prohibida', () => {
    expect(FORBIDDEN.test("import { GRID } from '../model';")).toBe(true);
    expect(FORBIDDEN.test("import { FlowCanvas } from '../../flow-editor/canvas/FlowCanvas';")).toBe(true);
    expect(FORBIDDEN.test("import { t } from '../../../i18n/t';")).toBe(false);
  });
});
