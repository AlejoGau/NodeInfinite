// @vitest-environment jsdom
import '../../../test/dom-setup';

import { bindingIdSchema, nodeIdSchema, processIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../../components/ui/toast';
import { connector, frame, sticky } from '../../../test/fixtures/board';
import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { fixtureCatalogSource } from '../../../test/fixtures/catalog-source';
import {
  FlowDocumentRegistry,
  FlowRegistryProvider,
  memoryFlowPersistence,
  type FlowPersistenceFactory,
} from '../../flow-document';
import { seedFlow, sequentialFlowIds } from '../../flow-document/testing';
import { UndoCoordinator } from '../../../shared/undo-coordinator';
import { NodeCatalogProvider } from '../../node-catalog';
import { BoardStore } from '../model/board-store';
import { ConvertElementDialog } from './ConvertElementDialog';

const PROCESS = processIdSchema.parse('turnos');
const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, type: string, label: string): FlowNode {
  return { id: n(id), key: id, type, typeVersion: 1, label, parameters: {}, position: { x: 0, y: 0 } };
}

function setup(options: { persistence?: FlowPersistenceFactory; seed?: boolean } = {}) {
  const boardStore = new BoardStore();
  boardStore.addElements(
    [
      frame('turnos', 'Turnos y reservas'),
      sticky('agenda', 'Reviso la agenda', 'turnos', 40),
      sticky('recordatorio', 'Le mando un recordatorio', 'turnos', 280),
    ],
    [connector('agenda', 'recordatorio')],
  );
  const registry = new FlowDocumentRegistry({
    persistence: options.persistence ?? memoryFlowPersistence,
    generateId: sequentialFlowIds(),
  });
  const store = registry.get(PROCESS).store;
  if (options.seed !== false) {
    // «Reviso la agenda» ya está automatizado; además hay un paso automatizado suelto.
    seedFlow(store, {
      nodes: [
        node('start', 'core.manualTrigger', 'Recibir turno'),
        node('free', 'core.setFields', 'Armar datos'),
      ],
      bindings: [{ id: bindingIdSchema.parse('b-agenda'), elementId: 'agenda', nodeIds: [n('start')] }],
    });
  }
  const undo = new UndoCoordinator();
  undo.register(boardStore.undoTarget());
  undo.register(store.undoTarget('board'));
  const onClose = vi.fn();
  render(
    <ToastProvider>
      <NodeCatalogProvider source={fixtureCatalogSource}>
        <FlowRegistryProvider registry={registry}>
          <ConvertElementDialog
            elementId="recordatorio"
            processId={PROCESS}
            board={boardStore.getSnapshot()}
            catalog={fixtureCatalogIndex}
            history={{ surface: 'board', coordinator: undo }}
            onClose={onClose}
            onShowInTechnicalView={() => {}}
          />
        </FlowRegistryProvider>
      </NodeCatalogProvider>
    </ToastProvider>,
  );
  return { store, boardStore, undo, onClose };
}

async function openDialog() {
  return screen.findByRole('dialog', { name: 'Convertir en paso automatizado' });
}

describe('ConvertElementDialog', () => {
  it('habla de pasos: muestra el elemento, el proceso, las pestañas y las sugerencias con su razón, sin decir «nodo»', async () => {
    setup();
    const dialog = await openDialog();

    expect(within(dialog).getByText('«Le mando un recordatorio» · Proceso «Turnos y reservas»')).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: 'Tipo de paso nuevo' })).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: 'Usar pasos que ya existen (1)' })).toBeTruthy();
    await waitFor(() =>
      expect(dialog.textContent).toContain('Porque el paso habla de «mandar» y «recordatorio»'),
    );
    expect(dialog.textContent?.toLowerCase()).not.toMatch(/\bnodos?\b/);
  });

  it('mientras el flujo carga, muestra un esqueleto y no ofrece acciones', async () => {
    setup({ persistence: () => ({ whenSynced: new Promise(() => {}), destroy: () => {} }), seed: false });
    const dialog = await openDialog();
    expect(within(dialog).getByRole('status').textContent).toBe('Preparando el proceso…');
    expect(within(dialog).queryByRole('tab')).toBeNull();
  });

  it('después de convertir, ofrece unir con los pasos ya automatizados, sin marcar, y une las elegidas', async () => {
    const user = userEvent.setup();
    const { store, onClose } = setup();
    const dialog = await openDialog();

    await user.click(within(dialog).getAllByRole('option', { name: /Enviar email/ })[0]!);

    expect(
      await within(dialog).findByText(
        'En el tablero, este paso está unido a «Reviso la agenda», que ya está automatizado. ¿Unimos también la automatización?',
      ),
    ).toBeTruthy();
    const option = within(dialog).getByRole('checkbox', {
      name: 'De «Reviso la agenda» a «Le mando un recordatorio»',
    });
    expect((option as HTMLInputElement).checked).toBe(false);
    expect(store.getSnapshot().definition.edges).toHaveLength(0);

    await user.click(option);
    await user.click(within(dialog).getByRole('button', { name: 'Unir las elegidas' }));

    const [edge] = store.getSnapshot().definition.edges;
    expect(edge?.source).toEqual({ nodeId: 'start', port: 'main' });
    expect(store.getSnapshot().history.board.canUndo).toBe(true);
    expect(onClose).toHaveBeenCalled();
  });

  it('el «Deshacer» del aviso quita la conversión entera, con las uniones elegidas, y pasa por el coordinador', async () => {
    const user = userEvent.setup();
    const { store, undo } = setup();
    const dialog = await openDialog();

    await user.click(within(dialog).getAllByRole('option', { name: /Enviar email/ })[0]!);
    await user.click(
      await within(dialog).findByRole('checkbox', {
        name: 'De «Reviso la agenda» a «Le mando un recordatorio»',
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Unir las elegidas' }));
    expect(store.getSnapshot().definition.edges).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    const snapshot = store.getSnapshot();
    expect(snapshot.definition.nodes.map((node) => node.id)).toEqual(['free', 'start']);
    expect(snapshot.definition.edges).toEqual([]);
    expect(snapshot.bindingByElementId.has('recordatorio')).toBe(false);
    // Pasó por el coordinador: Ctrl+Y la vuelve a hacer entera.
    expect(undo.redo()).toBe(true);
    expect(store.getSnapshot().definition.edges).toHaveLength(1);
    expect(store.getSnapshot().bindingByElementId.has('recordatorio')).toBe(true);
  });

  it('si después hubo otro cambio en el tablero, el «Deshacer» del aviso no deshace nada y lo avisa', async () => {
    const user = userEvent.setup();
    const { store, boardStore, onClose } = setup();
    const dialog = await openDialog();

    await user.click(within(dialog).getAllByRole('option', { name: /Enviar email/ })[0]!);
    await user.click(await within(dialog).findByRole('button', { name: 'Ahora no' }));
    expect(onClose).toHaveBeenCalled();
    boardStore.setElementText('agenda', 'Reviso la agenda del día');

    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(store.getSnapshot().bindingByElementId.has('recordatorio')).toBe(true);
    expect(boardStore.getElement('agenda')).toMatchObject({ text: 'Reviso la agenda del día' });
    expect(await screen.findByText('Ya hiciste otros cambios: usá Ctrl+Z para deshacer.')).toBeTruthy();
  });

  it('«Usar pasos que ya existen» vincula el elemento con un paso automatizado suelto', async () => {
    const user = userEvent.setup();
    const { store, onClose } = setup();
    const dialog = await openDialog();

    await user.click(within(dialog).getByRole('tab', { name: 'Usar pasos que ya existen (1)' }));
    await user.click(within(dialog).getByRole('radio', { name: 'Armar datos · Definir campos' }));
    await user.click(within(dialog).getByRole('button', { name: 'Vincular' }));

    expect(store.getSnapshot().bindingByElementId.get('recordatorio')?.nodeIds).toEqual(['free']);
    expect(onClose).toHaveBeenCalled();
    expect(
      screen.getByText('«Le mando un recordatorio» ahora usa un paso automatizado que ya existía'),
    ).toBeTruthy();
  });
});
