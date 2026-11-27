// @vitest-environment jsdom
import '../../../test/dom-setup';

import { nodeIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { NodePalette } from './NodePalette';
import { NodeTypeList } from './NodeTypeList';
import type { PaletteRequest } from './palette-model';

const nodes: readonly FlowNode[] = [
  {
    id: nodeIdSchema.parse('n1'),
    key: 'recibir_turno',
    type: 'core.manualTrigger',
    typeVersion: 1,
    label: 'Recibir turno',
    parameters: {},
    position: { x: 0, y: 0 },
  },
];

function renderPalette(request: PaletteRequest, hasTrigger = true) {
  const onChoose = vi.fn();
  const onClose = vi.fn();
  render(
    <NodePalette
      request={request}
      catalog={fixtureCatalogIndex}
      nodes={nodes}
      hasTrigger={hasTrigger}
      onChoose={onChoose}
      onClose={onClose}
    />,
  );
  return { onChoose, onClose, dialog: screen.getByRole('dialog') };
}

describe('NodePalette', () => {
  it('con «email» sugiere «Enviar email» primero y Enter lo elige', async () => {
    const user = userEvent.setup();
    const { onChoose, dialog } = renderPalette({ kind: 'add' });
    const search = within(dialog).getByRole('combobox', { name: 'Buscar un nodo o una acción' });
    expect(document.activeElement).toBe(search);

    await user.type(search, 'email');
    expect(within(dialog).getByRole('group', { name: 'Sugeridos' })).toBeTruthy();
    await user.keyboard('{Enter}');
    expect(onChoose).toHaveBeenCalledWith({
      kind: 'nodeType',
      nodeType: expect.objectContaining({ type: 'core.sendEmail' }),
    });
  });

  it('agrupa por categoría y ofrece las acciones', async () => {
    const user = userEvent.setup();
    const { onChoose, dialog } = renderPalette({ kind: 'add' });
    expect(within(dialog).getByRole('group', { name: 'Lógica' })).toBeTruthy();
    const actions = within(dialog).getByRole('group', { name: 'Acciones' });
    await user.click(within(actions).getByText('Ver problemas'));
    expect(onChoose).toHaveBeenCalledWith({ kind: 'action', action: 'showProblems' });
  });

  it('«Ir a un nodo» busca por label y clave', async () => {
    const user = userEvent.setup();
    const { onChoose, dialog } = renderPalette({ kind: 'add' });
    await user.type(within(dialog).getByRole('combobox'), 'recibir');
    const group = within(dialog).getByRole('group', { name: 'Ir a un nodo' });
    await user.click(within(group).getByText('Recibir turno'));
    expect(onChoose).toHaveBeenCalledWith({ kind: 'goToNode', nodeId: 'n1' });
  });

  it('en modo «después de» no hay disparadores y está «Conectar con un nodo que ya existe…»', async () => {
    const user = userEvent.setup();
    const { onChoose, dialog } = renderPalette({
      kind: 'after',
      source: { nodeId: nodeIdSchema.parse('n1'), port: 'main' },
      sourceLabel: 'Recibir turno',
      portLabel: 'Salida',
    });
    expect(screen.getByRole('heading', { name: 'Después de «Recibir turno» · Salida' })).toBeTruthy();
    expect(within(dialog).queryByRole('group', { name: 'Disparador' })).toBeNull();
    await user.click(within(dialog).getByText('Conectar con un nodo que ya existe…'));
    expect(onChoose).toHaveBeenCalledWith({ kind: 'action', action: 'connectExisting' });
  });

  it('sin resultados explica qué probar, y Esc cierra', async () => {
    const user = userEvent.setup();
    const { onClose, dialog } = renderPalette({ kind: 'add' });
    await user.type(within(dialog).getByRole('combobox'), 'xyz');
    expect(
      within(dialog).getByText(
        'No encontramos «xyz». Probá con otras palabras, como «email», «esperar» o «decidir».',
      ),
    ).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});

describe('NodeTypeList', () => {
  it('muestra las sugerencias con su descripción, excluye categorías y elige', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const sendEmail = fixtureCatalogIndex.latest('core.sendEmail');
    if (!sendEmail) throw new Error('falta core.sendEmail');
    render(
      <NodeTypeList
        label="Tipo de nodo"
        catalog={fixtureCatalogIndex}
        query=""
        onQueryChange={() => {}}
        suggestions={[{ nodeType: sendEmail, score: 3, matchedKeywords: ['avisar'] }]}
        suggestionsLabel="Para este paso"
        describeSuggestion={() => 'Porque dice «avisar»'}
        excludeCategories={['trigger']}
        onChoose={onChoose}
        emptyMessage="Nada"
      />,
    );
    const suggested = screen.getByRole('group', { name: 'Para este paso' });
    expect(within(suggested).getByText(/Porque dice «avisar»/)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Disparador' })).toBeNull();
    await user.click(within(suggested).getByText('Enviar email'));
    expect(onChoose).toHaveBeenCalledWith(sendEmail);
  });
});
