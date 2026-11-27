// @vitest-environment jsdom
import '../../../test/dom-setup';

import { edgeIdSchema, nodeIdSchema, type FlowNode, type NodeId } from '@nodeinfinite/contracts';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlowProvider } from '@xyflow/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider, useToast } from '../../../components/ui/toast';
import { t } from '../../../i18n/t';
import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import type { FlowStore } from '../../flow-document';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { addNodeFromPalette } from '../model/canvas-commands';
import { FlowValidationService } from '../model/flow-validation-service';
import { NodePalette } from '../palette/NodePalette';
import type { PaletteRequest } from '../palette/palette-model';
import { FlowCanvas, type FlowFocusRequest } from './FlowCanvas';

const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, type: string, label: string, x: number): FlowNode {
  return { id: n(id), key: id, type, typeVersion: 1, label, parameters: {}, position: { x, y: 0 } };
}

function seeded(): FlowStore {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      node('start', 'core.manualTrigger', 'Recibir turno', 0),
      node('cond', 'core.condition', '¿Hay lugar?', 400),
      node('wait', 'core.wait', 'Esperar respuesta', 800),
    ],
    edges: [
      {
        id: edgeIdSchema.parse('e1'),
        source: { nodeId: n('start'), port: 'main' },
        target: { nodeId: n('cond'), port: 'main' },
      },
      {
        id: edgeIdSchema.parse('e2'),
        source: { nodeId: n('cond'), port: 'true' },
        target: { nodeId: n('wait'), port: 'main' },
      },
    ],
  });
  return store;
}

type HarnessProps = {
  store: FlowStore;
  readOnly?: boolean;
  hasConvertibleSteps?: boolean;
  onOpenInspector?: (nodeId: NodeId) => void;
  onSelectionChange?: (nodeIds: readonly NodeId[]) => void;
};

/** Compone el lienzo y la paleta como lo hace la vista técnica: la paleta elige, canvas-commands agrega. */
function Harness({
  store,
  readOnly = false,
  hasConvertibleSteps = false,
  onOpenInspector,
  onSelectionChange,
}: HarnessProps) {
  const showToast = useToast();
  const [validation] = useState(
    () =>
      new FlowValidationService({ store, catalog: fixtureCatalogIndex, getBoardContext: () => undefined }),
  );
  const [selected, setSelected] = useState<readonly NodeId[]>([]);
  const [palette, setPalette] = useState<PaletteRequest | null>(null);
  const [focus, setFocus] = useState<FlowFocusRequest | null>(null);

  const select = (ids: readonly NodeId[]) => {
    setSelected(ids);
    onSelectionChange?.(ids);
  };

  return (
    <div style={{ width: 1200, height: 800 }}>
      <FlowCanvas
        store={store}
        catalog={fixtureCatalogIndex}
        validation={validation}
        bindingLabels={new Map()}
        selectedNodeIds={selected}
        focusRequest={focus}
        readOnly={readOnly}
        hasConvertibleSteps={hasConvertibleSteps}
        initialViewport={{ x: 0, y: 0, zoom: 1 }}
        onViewportChange={() => {}}
        onSelectionChange={select}
        onOpenInspector={(id) => onOpenInspector?.(id)}
        onOpenConnections={() => {}}
        onShowInBoard={() => {}}
        onRequestPalette={setPalette}
        onConvertFromBoard={() => {}}
      />
      {palette && (
        <NodePalette
          request={palette}
          catalog={fixtureCatalogIndex}
          nodes={store.getSnapshot().definition.nodes}
          hasTrigger={store.getSnapshot().definition.nodes.some((item) => item.type === 'core.manualTrigger')}
          onClose={() => setPalette(null)}
          onChoose={(result) => {
            if (result.kind !== 'nodeType') return;
            const added = addNodeFromPalette(store, fixtureCatalogIndex, result.nodeType, palette, {
              selectedNodeIds: selected,
              viewCenter: { x: 600, y: 400 },
            });
            if (!added.ok) return;
            setPalette(null);
            select([added.value.nodeId]);
            setFocus({ nodeIds: [added.value.nodeId], select: true, nonce: Date.now() });
            onOpenInspector?.(added.value.nodeId);
            showToast(t('flowEditor.toast.nodeAdded', { label: result.nodeType.display.name }));
          }}
        />
      )}
    </div>
  );
}

function renderCanvas(props: HarnessProps) {
  return render(
    <ToastProvider>
      <ReactFlowProvider>
        <Harness {...props} />
      </ReactFlowProvider>
    </ToastProvider>,
  );
}

function nodeElement(name: RegExp): HTMLElement {
  return screen.getByRole('group', { name });
}

describe('FlowCanvas', () => {
  it('dibuja las tarjetas con label, tipo, nombre accesible y puertos con nombre', () => {
    renderCanvas({ store: seeded() });
    const cond = nodeElement(/^¿Hay lugar\?, Condición \(Lógica\)\. Clave: cond\./);
    expect(cond.getAttribute('aria-roledescription')).toBe('nodo');
    expect(within(cond).getByText('¿Hay lugar?')).toBeTruthy();
    expect(within(cond).getByText('Condición')).toBeTruthy();
    expect(within(cond).getByLabelText('Entrada «Entrada» de «¿Hay lugar?»')).toBeTruthy();
    expect(within(cond).getByLabelText('Salida «Sí» de «¿Hay lugar?»')).toBeTruthy();
    expect(within(cond).getByLabelText('Salida «No» de «¿Hay lugar?»')).toBeTruthy();
    // Un disparador no tiene entrada.
    const start = nodeElement(/^Recibir turno, Disparador manual/);
    expect(within(start).queryByLabelText(/^Entrada/)).toBeNull();
    // La ayuda de teclado describe a cada nodo.
    const help = document.getElementById(cond.getAttribute('aria-describedby') ?? '');
    expect(help?.textContent).toContain('Flechas para moverte entre nodos');
  });

  it('Ctrl+K, escribir «email» y Enter dejan el nodo en el store y piden el inspector', async () => {
    const user = userEvent.setup();
    const store = seeded();
    const onOpenInspector = vi.fn();
    renderCanvas({ store, onOpenInspector });

    nodeElement(/^Recibir turno/).focus();
    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Agregar nodo' });
    await user.type(within(dialog).getByRole('combobox'), 'email{Enter}');

    const created = store.getSnapshot().definition.nodes.find((item) => item.type === 'core.sendEmail');
    expect(created).toBeDefined();
    expect(onOpenInspector).toHaveBeenCalledWith(created?.id);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Nodo «Enviar email» agregado')).toBeTruthy();
  });

  it('el «+» de «Sí» abre la paleta sin disparadores y crea el nodo y la conexión', async () => {
    const user = userEvent.setup();
    const store = seeded();
    renderCanvas({ store });

    await user.click(
      screen.getByRole('button', { name: 'Agregar un nodo después de «¿Hay lugar?» (salida «Sí»)' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Después de «¿Hay lugar?» · Sí' });
    expect(within(dialog).queryByText('Disparador manual')).toBeNull();
    expect(within(dialog).getByText('Conectar con un nodo que ya existe…')).toBeTruthy();

    await user.type(within(dialog).getByRole('combobox'), 'email{Enter}');
    const created = store.getSnapshot().definition.nodes.find((item) => item.type === 'core.sendEmail');
    expect(created).toBeDefined();
    const edge = store.getSnapshot().definition.edges.find((item) => item.target.nodeId === created?.id);
    expect(edge?.source).toEqual({ nodeId: 'cond', port: 'true' });
  });

  it('Supr elimina con aviso y «Deshacer» lo restaura', async () => {
    const user = userEvent.setup();
    const store = seeded();
    renderCanvas({ store });

    const wait = nodeElement(/^Esperar respuesta/);
    wait.focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{Delete}');
    expect(store.getNode(n('wait'))).toBeUndefined();

    expect(await screen.findByText('Nodo «Esperar respuesta» eliminado')).toBeTruthy();
    // El botón del aviso (el de la barra del lienzo es solo un ícono con aria-label).
    await user.click(screen.getByText('Deshacer', { selector: 'button' }));
    expect(store.getNode(n('wait'))).toBeDefined();
    expect(store.getSnapshot().definition.edges).toHaveLength(2);
  });

  it('Ctrl+Z y Ctrl+Y deshacen y rehacen', async () => {
    const user = userEvent.setup();
    const store = seeded();
    renderCanvas({ store });

    nodeElement(/^Esperar respuesta/).focus();
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(store.getNode(n('wait'))?.position).toEqual({ x: 800, y: 16 });
    await user.keyboard('{Control>}z{/Control}');
    expect(store.getNode(n('wait'))?.position).toEqual({ x: 800, y: 0 });
    await user.keyboard('{Control>}y{/Control}');
    expect(store.getNode(n('wait'))?.position).toEqual({ x: 800, y: 16 });
  });

  it('las flechas mueven la selección al vecino y lo enfocan', async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    renderCanvas({ store: seeded(), onSelectionChange });

    nodeElement(/^Recibir turno/).focus();
    await user.keyboard('{ArrowRight}');
    expect(onSelectionChange).toHaveBeenLastCalledWith(['cond']);
    expect(document.activeElement).toBe(nodeElement(/^¿Hay lugar\?/));
    await user.keyboard('{ArrowRight}');
    expect(onSelectionChange).toHaveBeenLastCalledWith(['wait']);
    await user.keyboard('{ArrowLeft}');
    expect(onSelectionChange).toHaveBeenLastCalledWith(['cond']);
  });

  it('Shift+→ mueve el nodo 16 px', async () => {
    const user = userEvent.setup();
    const store = seeded();
    renderCanvas({ store });

    nodeElement(/^¿Hay lugar\?/).focus();
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    expect(store.getNode(n('cond'))?.position).toEqual({ x: 416, y: 0 });
  });

  it('Enter selecciona el nodo enfocado y, ya seleccionado, abre el inspector', async () => {
    const user = userEvent.setup();
    const onOpenInspector = vi.fn();
    renderCanvas({ store: seeded(), onOpenInspector });

    nodeElement(/^¿Hay lugar\?/).focus();
    await user.keyboard('{Enter}');
    expect(onOpenInspector).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onOpenInspector).toHaveBeenCalledWith('cond');
  });

  it('el estado vacío muestra sus acciones', async () => {
    const user = userEvent.setup();
    renderCanvas({ store: createTestFlowStore(), hasConvertibleSteps: true });

    expect(screen.getByText('Este proceso todavía no tiene nodos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Convertir un paso del tablero' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Agregar un disparador' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agregar un disparador' });
    expect(within(dialog).getByText('Disparador manual')).toBeTruthy();
    expect(within(dialog).queryByText('Enviar email')).toBeNull();
  });

  it('en solo lectura no se puede editar', async () => {
    const user = userEvent.setup();
    const store = seeded();
    renderCanvas({ store, readOnly: true });

    expect(screen.queryByRole('button', { name: /^Agregar un nodo después de/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Agregar nodo' }).getAttribute('aria-disabled')).toBe('true');

    const cond = nodeElement(/^¿Hay lugar\?/);
    cond.focus();
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await user.keyboard('{Enter}');
    await user.keyboard('{Delete}');
    await user.keyboard('{Control>}k{/Control}');
    expect(store.getNode(n('cond'))?.position).toEqual({ x: 400, y: 0 });
    expect(store.getNode(n('cond'))).toBeDefined();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Esc limpia la selección', () => {
    const onSelectionChange = vi.fn();
    renderCanvas({ store: seeded(), onSelectionChange });
    const cond = nodeElement(/^¿Hay lugar\?/);
    fireEvent.keyDown(cond, { key: 'Enter' });
    act(() => {
      fireEvent.keyDown(cond, { key: 'Escape' });
    });
    expect(onSelectionChange).toHaveBeenLastCalledWith([]);
  });

  it('muestra el resumen de problemas en la tarjeta después de validar', async () => {
    const store = seeded();
    seedFlow(store, { nodes: [node('mail', 'core.sendEmail', 'Avisar', 1200)] });
    renderCanvas({ store });
    const mail = await waitFor(() => nodeElement(/^Avisar, Enviar email/));
    expect(within(mail).getByText(/\d+ errores?/)).toBeTruthy();
  });
});
