// @vitest-environment jsdom
import '../../../test/dom-setup';

import { edgeIdSchema, nodeIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../../components/ui/toast';
import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import type { FlowStore } from '../../flow-document';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { ConnectionsDialog, type ConnectionsTab } from './ConnectionsDialog';

const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, type: string, label: string): FlowNode {
  return { id: n(id), key: id, type, typeVersion: 1, label, parameters: {}, position: { x: 0, y: 0 } };
}

function seeded(): FlowStore {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      node('start', 'core.manualTrigger', 'Recibir turno'),
      node('cond', 'core.condition', '¿Hay lugar?'),
      node('wait', 'core.wait', 'Esperar respuesta'),
      node('mail', 'core.sendEmail', 'Avisar'),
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

function renderDialog(store: FlowStore, nodeId: string, initialTab: ConnectionsTab) {
  const onClose = vi.fn();
  render(
    <ToastProvider>
      <ConnectionsDialog
        store={store}
        catalog={fixtureCatalogIndex}
        nodeId={n(nodeId)}
        initialTab={initialTab}
        onClose={onClose}
      />
    </ToastProvider>,
  );
  return { onClose, dialog: screen.getByRole('dialog') };
}

function option(dialog: HTMLElement, label: string): HTMLElement {
  const found = within(dialog)
    .getAllByRole('option')
    .find((element) => element.textContent?.includes(label));
  if (!found) throw new Error(`no hay opción ${label}`);
  return found;
}

describe('ConnectionsDialog', () => {
  it('conecta sin arrastrar, desde la salida elegida', async () => {
    const user = userEvent.setup();
    const store = seeded();
    const { dialog } = renderDialog(store, 'cond', 'connect');

    const outputs = within(dialog).getByRole('radiogroup', { name: 'Salida' });
    await user.click(within(outputs).getByRole('radio', { name: 'No' }));
    await user.click(option(dialog, 'Avisar'));

    expect(store.getSnapshot().definition.edges).toContainEqual(
      expect.objectContaining({
        source: { nodeId: 'cond', port: 'false' },
        target: { nodeId: 'mail', port: 'main' },
      }),
    );
    expect(await screen.findByText('Conectado: «¿Hay lugar?» → «Avisar»')).toBeTruthy();
  });

  it('muestra los destinos inválidos con aria-disabled y su motivo', async () => {
    const user = userEvent.setup();
    const store = seeded();
    const { dialog } = renderDialog(store, 'cond', 'connect');

    expect(option(dialog, 'Recibir turno').getAttribute('aria-disabled')).toBe('true');
    expect(option(dialog, 'Recibir turno').textContent).toContain('Es un disparador');
    expect(option(dialog, '¿Hay lugar?').textContent).toContain('Es el mismo nodo');
    expect(option(dialog, 'Esperar respuesta').textContent).toContain('Ya está conectado');
    expect(option(dialog, 'Avisar').getAttribute('aria-disabled')).toBeNull();

    // Elegir uno deshabilitado no conecta.
    await user.click(option(dialog, 'Esperar respuesta'));
    expect(store.getSnapshot().definition.edges).toHaveLength(2);
  });

  it('marca el ciclo como motivo', () => {
    const { dialog } = renderDialog(seeded(), 'wait', 'connect');
    const cond = option(dialog, '¿Hay lugar?');
    expect(cond.getAttribute('aria-disabled')).toBe('true');
    expect(cond.textContent).toContain('Formaría un ciclo');
  });

  it('lista las conexiones de entrada y salida y las quita, con «Deshacer»', async () => {
    const user = userEvent.setup();
    const store = seeded();
    const { dialog } = renderDialog(store, 'cond', 'list');

    expect(within(dialog).getByText('Entra desde «Recibir turno»')).toBeTruthy();
    await user.click(
      within(dialog).getByRole('button', { name: 'Quitar: Sale por «Sí» hacia «Esperar respuesta»' }),
    );
    expect(store.getSnapshot().edgesById.has(edgeIdSchema.parse('e2'))).toBe(false);
    expect(within(dialog).queryByText('Sale por «Sí» hacia «Esperar respuesta»')).toBeNull();

    await user.click(await screen.findByText('Deshacer', { selector: 'button' }));
    expect(store.getSnapshot().edgesById.has(edgeIdSchema.parse('e2'))).toBe(true);
  });
});
