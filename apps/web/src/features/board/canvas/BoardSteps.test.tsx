// @vitest-environment jsdom
import '../../../test/dom-setup';

import { processIdSchema } from '@nodeinfinite/contracts';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlowProvider } from '@xyflow/react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { describe, expect, it } from 'vitest';

import { ToastProvider } from '../../../components/ui/toast';
import { UndoCoordinator } from '../../../shared/undo-coordinator';
import { connector, frame, sticky } from '../../../test/fixtures/board';
import { fixtureCatalogSource } from '../../../test/fixtures/catalog-source';
import { stubViewportWidth } from '../../../test/viewport';
import { FlowDocumentRegistry, FlowRegistryProvider, memoryFlowPersistence } from '../../flow-document';
import { sequentialFlowIds } from '../../flow-document/testing';
import { NodeCatalogProvider, useNodeCatalog } from '../../node-catalog';
import { ConvertElementDialog, StepStatusStore, useBoardConversion, type BoardHistory } from '../conversion';
import { BoardStore } from '../model/board-store';
import { useBoardSnapshot } from '../use-board';
import { BoardCanvas, type FocusRequest } from './BoardCanvas';

const PROCESS = processIdSchema.parse('turnos');

type World = {
  boardStore: BoardStore;
  registry: FlowDocumentRegistry;
  undo: UndoCoordinator;
  steps: StepStatusStore;
};

function createWorld(): World {
  const boardStore = new BoardStore();
  boardStore.addElements(
    [
      frame('turnos', 'Turnos y reservas'),
      sticky('agenda', 'Reviso la agenda', 'turnos', 40),
      sticky('recordatorio', 'Le mando un recordatorio', 'turnos', 280),
      sticky('suelta', 'Comprar tinturas', undefined, 1600),
    ],
    [connector('agenda', 'recordatorio')],
  );
  boardStore.clearHistory();
  const registry = new FlowDocumentRegistry({
    persistence: memoryFlowPersistence,
    generateId: sequentialFlowIds(),
  });
  const undo = new UndoCoordinator();
  undo.register(boardStore.undoTarget());
  const steps = new StepStatusStore({ registry, boardStore, undo, getCatalog: () => null });
  return { boardStore, registry, undo, steps };
}

/** Compone el tablero como la vista negocio: estados de los pasos, deshacer coordinado y diálogo de conversión. */
function BoardHarness({ world, select }: { world: World; select: string }) {
  const { boardStore, undo, steps } = world;
  const board = useBoardSnapshot(boardStore);
  const catalogState = useNodeCatalog();
  const catalog = catalogState.status === 'ready' ? catalogState.catalog : null;
  const conversion = useBoardConversion();
  const undoState = useSyncExternalStore(undo.subscribe, undo.getSnapshot);
  const history = useMemo<BoardHistory>(
    () => ({
      ...undoState,
      undo: () => void undo.undo(),
      redo: () => void undo.redo(),
      undoIfLatest: (targetId, isLatest) => undo.undoIfLatest(targetId, isLatest),
    }),
    [undoState, undo],
  );
  const [focus] = useState<FocusRequest>({ elementId: select, nonce: 1, select: true });

  useEffect(() => steps.connect(), [steps]);
  useEffect(() => steps.setCatalog(catalog), [steps, catalog]);
  useEffect(() => {
    steps.setActions({ convert: conversion.start, showInTechnicalView: () => {}, openProcessFlow: () => {} });
  }, [steps, conversion.start]);

  return (
    <div style={{ width: 1200, height: 800 }}>
      <ReactFlowProvider>
        <BoardCanvas
          store={boardStore}
          focusRequest={focus}
          onOpenAssistant={() => {}}
          history={history}
          steps={steps.api}
        />
      </ReactFlowProvider>
      {conversion.elementId !== null && (
        <ConvertElementDialog
          elementId={conversion.elementId}
          processId={PROCESS}
          board={board}
          catalog={catalog}
          history={{ surface: 'board', coordinator: undo }}
          onClose={conversion.close}
          onShowInTechnicalView={() => {}}
        />
      )}
    </div>
  );
}

function renderBoard(select: string) {
  stubViewportWidth(1440);
  const world = createWorld();
  render(
    <ToastProvider>
      <NodeCatalogProvider source={fixtureCatalogSource}>
        <FlowRegistryProvider registry={world.registry}>
          <BoardHarness world={world} select={select} />
        </FlowRegistryProvider>
      </NodeCatalogProvider>
    </ToastProvider>,
  );
  return world;
}

function nodeLabel(id: string): string {
  return document.querySelector(`.react-flow__node[data-id="${id}"]`)?.getAttribute('aria-label') ?? '';
}

function badgeOf(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"] .nf-step-badge`);
}

describe('Pasos del tablero', () => {
  it('«Quiero que esto se haga solo» deja la insignia «A automatizar» con ícono y texto, y el estado en el nombre', async () => {
    const user = userEvent.setup();
    renderBoard('recordatorio');

    // Los botones de la barra del elemento están dentro del lienzo: se activan con click (d3-zoom no acepta el
    // mousedown sintético de user-event en jsdom).
    fireEvent.click(await screen.findByRole('button', { name: 'Quiero que esto se haga solo' }));
    const popover = await screen.findByRole('dialog', { name: 'Quiero que esto se haga solo' });
    await user.type(
      within(popover).getByLabelText('Nota para quien lo automatice (opcional)'),
      'Un día antes',
    );
    expect(within(popover).getByText('12 de 500')).toBeTruthy();
    await user.click(within(popover).getByRole('button', { name: 'Pedir automatización' }));

    await waitFor(() => expect(badgeOf('recordatorio')?.textContent).toBe('A automatizar'));
    expect(badgeOf('recordatorio')?.querySelector('svg')).toBeTruthy();
    expect(nodeLabel('recordatorio')).toBe('Nota: Le mando un recordatorio. Estado: A automatizar.');
    expect(screen.getByText('Pedido enviado al equipo técnico')).toBeTruthy();
    // Con el pedido activo, el botón queda presionado y lo quita.
    const cancel = screen.getByRole('button', { name: 'Quitar el pedido de automatización' });
    expect(cancel.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(cancel);
    await waitFor(() => expect(badgeOf('recordatorio')).toBeNull());
  });

  it('fuera de un marco, las acciones quedan con aria-disabled y explican por qué', async () => {
    renderBoard('suelta');

    const convert = await screen.findByRole('button', { name: 'Convertir en paso automatizado' });
    const request = screen.getByRole('button', { name: 'Quiero que esto se haga solo' });
    expect(convert.getAttribute('aria-disabled')).toBe('true');
    expect(request.getAttribute('aria-disabled')).toBe('true');

    fireEvent.click(convert);
    expect(await screen.findByText('Para automatizarlo, ponelo dentro de un proceso.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Convertir» sugiere con su razón; al elegir queda «En construcción», y Ctrl+Z en el tablero lo deshace', async () => {
    const user = userEvent.setup();
    const world = renderBoard('recordatorio');

    fireEvent.click(await screen.findByRole('button', { name: 'Convertir en paso automatizado' }));
    const dialog = await screen.findByRole('dialog', { name: 'Convertir en paso automatizado' });
    expect(within(dialog).getByText('Sugeridos para este paso')).toBeTruthy();
    await waitFor(() =>
      expect(dialog.textContent).toContain('Porque el paso habla de «mandar» y «recordatorio»'),
    );

    await user.click(within(dialog).getAllByRole('option', { name: /Enviar email/ })[0]!);

    await waitFor(() => expect(badgeOf('recordatorio')?.textContent).toBe('En construcción'));
    expect(nodeLabel('recordatorio')).toContain('Estado: En construcción.');
    expect(screen.getByText('«Le mando un recordatorio» ahora es un paso automatizado')).toBeTruthy();
    expect(world.registry.get(PROCESS).store.getSnapshot().bindingByElementId.has('recordatorio')).toBe(true);

    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(badgeOf('recordatorio')).toBeNull());
    expect(world.registry.get(PROCESS).store.getSnapshot().definition.nodes).toHaveLength(0);
  });

  it('borrar un paso automatizado no borra sus nodos: avisa que quedó pendiente de revisión', async () => {
    const user = userEvent.setup();
    const world = renderBoard('recordatorio');
    fireEvent.click(await screen.findByRole('button', { name: 'Convertir en paso automatizado' }));
    const dialog = await screen.findByRole('dialog', { name: 'Convertir en paso automatizado' });
    await user.click((await within(dialog).findAllByRole('option', { name: /Enviar email/ }))[0]!);
    await waitFor(() => expect(badgeOf('recordatorio')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));

    expect(
      await screen.findByText('Elemento eliminado. Su automatización quedó pendiente de revisión.'),
    ).toBeTruthy();
    expect(world.registry.get(PROCESS).store.getSnapshot().definition.nodes).toHaveLength(1);
  });

  it('el «Deshacer» de un aviso del tablero deshace su acción si sigue siendo la última', async () => {
    const world = renderBoard('agenda');
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    const toast = (await screen.findByText('Elemento eliminado')).parentElement!;

    fireEvent.click(within(toast).getByRole('button', { name: 'Deshacer' }));

    await waitFor(() => expect(world.boardStore.getSnapshot().elementsById.has('agenda')).toBe(true));
  });

  it('con otra acción después, el «Deshacer» viejo no deshace otra cosa: avisa que se use Ctrl+Z', async () => {
    const world = renderBoard('agenda');
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    const toast = (await screen.findByText('Elemento eliminado')).parentElement!;
    act(() => world.boardStore.addElements([sticky('nueva', 'Llamo al proveedor', 'turnos', 520)]));

    fireEvent.click(within(toast).getByRole('button', { name: 'Deshacer' }));

    expect(await screen.findByText('Ya hiciste otros cambios: usá Ctrl+Z para deshacer.')).toBeTruthy();
    const snapshot = world.boardStore.getSnapshot();
    expect(snapshot.elementsById.has('agenda')).toBe(false);
    expect(snapshot.elementsById.has('nueva')).toBe(true);
  });
});
