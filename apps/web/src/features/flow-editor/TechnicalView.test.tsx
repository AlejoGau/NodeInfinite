// @vitest-environment jsdom
import '../../test/dom-setup';

import { nodeIdSchema, processIdSchema } from '@nodeinfinite/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ToastProvider } from '../../components/ui/toast';
import { useMediaQuery } from '../../shared/use-media-query';
import { connector, frame, sticky } from '../../test/fixtures/board';
import { fixtureCatalog } from '../../test/fixtures/catalog';
import { fixtureCatalogSource } from '../../test/fixtures/catalog-source';
import { stubViewportWidth } from '../../test/viewport';
import { BoardStore } from '../board/model/board-store';
import { FlowDocumentRegistry, FlowRegistryProvider, memoryFlowPersistence } from '../flow-document';
import { seedFlow, sequentialFlowIds } from '../flow-document/testing';
import { createNodeCatalogSource, NodeCatalogProvider, type NodeCatalogSource } from '../node-catalog';
import { TechnicalView } from './TechnicalView';

const PROCESS = processIdSchema.parse('turnos');

/** Como HomeScreen: solo lectura por debajo de 1024 px. */
function ViewHarness({ boardStore }: { boardStore: BoardStore }) {
  const wide = useMediaQuery('(min-width: 1024px)');
  return (
    <div style={{ width: 1400, height: 900 }}>
      <TechnicalView
        processId={PROCESS}
        boardStore={boardStore}
        focusNodeId={null}
        readOnly={!wide}
        topBarSlot={null}
        initialViewport={null}
        onViewportChange={() => {}}
        onSelectNode={() => {}}
        onShowInBoard={() => {}}
        onGoToBoard={() => {}}
      />
    </div>
  );
}

function renderView(options: { source?: NodeCatalogSource; width?: number; withEmail?: boolean } = {}) {
  stubViewportWidth(options.width ?? 1440);
  const boardStore = new BoardStore();
  boardStore.addElements(
    [
      frame('turnos', 'Turnos y reservas'),
      sticky('agenda', 'Reviso la agenda', 'turnos', 40),
      sticky('confirmo', 'Le confirmo el horario', 'turnos', 280),
    ],
    [connector('agenda', 'confirmo')],
  );
  const registry = new FlowDocumentRegistry({
    persistence: memoryFlowPersistence,
    generateId: sequentialFlowIds(),
  });
  if (options.withEmail) {
    seedFlow(registry.get(PROCESS).store, {
      nodes: [
        {
          id: nodeIdSchema.parse('email'),
          key: 'avisar',
          type: 'core.sendEmail',
          typeVersion: 1,
          label: 'Avisar',
          parameters: {},
          position: { x: 0, y: 0 },
        },
      ],
    });
  }
  render(
    <ToastProvider>
      <NodeCatalogProvider source={options.source ?? fixtureCatalogSource}>
        <FlowRegistryProvider registry={registry}>
          <ViewHarness boardStore={boardStore} />
        </FlowRegistryProvider>
      </NodeCatalogProvider>
    </ToastProvider>,
  );
}

describe('TechnicalView', () => {
  it('mientras carga el catálogo, lo dice con un estado; el encabezado nombra el proceso', () => {
    renderView({ source: { load: () => new Promise(() => {}) } });
    expect(screen.getByText('Cargando el flujo…').closest('[role="status"]')).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Vista técnica: «Turnos y reservas»' }),
    ).toBeTruthy();
  });

  it('si el catálogo no carga, lo explica y «Reintentar» lo vuelve a pedir', async () => {
    const user = userEvent.setup();
    let calls = 0;
    const source = createNodeCatalogSource(async () => {
      calls += 1;
      if (calls === 1) throw new Error('sin red');
      return fixtureCatalog;
    });
    renderView({ source });

    expect(await screen.findByText('No se pudo cargar el catálogo de nodos')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Este proceso todavía no tiene nodos')).toBeTruthy();
  });

  it('un flujo vacío ofrece agregar un disparador o convertir un paso, y Ctrl+K abre la paleta', async () => {
    const user = userEvent.setup();
    renderView();

    expect(await screen.findByText('Este proceso todavía no tiene nodos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Convertir un paso del tablero' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Agregar un disparador' }));
    expect(await screen.findByRole('dialog', { name: 'Agregar un disparador' })).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByRole('dialog', { name: 'Agregar nodo' })).toBeTruthy();
  });

  it('entre 768 y 1023 px muestra el banner de solo lectura y no deja agregar nodos', async () => {
    renderView({ width: 900 });
    expect(await screen.findByText('Para editar el flujo, usá una pantalla de 1024 px o más.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Agregar un disparador' })).toBeNull();
  });

  it('«Ir» de un problema abre el inspector y enfoca el campo', async () => {
    const user = userEvent.setup();
    renderView({ withEmail: true });

    await user.click(await screen.findByRole('tab', { name: /^Problemas/ }));
    const panel = screen.getByRole('region', { name: 'Diagnósticos' });
    // El último es «"Para" es obligatorio» (el primero, la credencial, no apunta a un campo).
    const buttons = await within(panel).findAllByRole('button', { name: 'Ir' });
    expect(panel.textContent).toContain('Error: «Para» es obligatorio.');
    await user.click(buttons[buttons.length - 1]!);

    const inspector = await screen.findByRole('complementary', { name: 'Inspector del nodo' });
    await waitFor(() => expect(inspector.contains(document.activeElement)).toBe(true));
    expect(document.activeElement?.closest<HTMLElement>('[data-parameter-path]')?.dataset.parameterPath).toBe(
      'to',
    );
    expect(['INPUT', 'TEXTAREA', 'SELECT']).toContain(document.activeElement?.tagName);
  });
});
