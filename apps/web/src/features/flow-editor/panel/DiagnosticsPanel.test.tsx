// @vitest-environment jsdom
import '../../../test/dom-setup';

import { edgeIdSchema, nodeIdSchema, type FlowNode, type NodeId } from '@nodeinfinite/contracts';
import { createFlowValidator, type FlowValidationResult } from '@nodeinfinite/flow-rules';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '../../../components/ui/toast';
import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import type { FlowSnapshot } from '../../flow-document';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import type { PendingItem } from '../model/pending-items';
import { DiagnosticsPanel, type DiagnosticsPanelProps, type DiagnosticsTab } from './DiagnosticsPanel';
import { fixLabel } from './ProblemsList';

const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, type: string, label: string, y = 0): FlowNode {
  return { id: n(id), key: id, type, typeVersion: 1, label, parameters: {}, position: { x: 0, y } };
}

/** Sin disparador (problema del proceso), dos emails sin completar y una conexión a una salida que no existe. */
function flow(): { snapshot: FlowSnapshot; validation: FlowValidationResult } {
  const store = createTestFlowStore();
  seedFlow(store, {
    nodes: [
      node('wait', 'core.wait', 'Esperar', 0),
      node('mail', 'core.sendEmail', 'Avisar', 200),
      node('confirm', 'core.sendEmail', 'Confirmar', 400),
    ],
    edges: [
      {
        id: edgeIdSchema.parse('e1'),
        source: { nodeId: n('wait'), port: 'main' },
        target: { nodeId: n('mail'), port: 'main' },
      },
      {
        id: edgeIdSchema.parse('e2'),
        source: { nodeId: n('mail'), port: 'main' },
        target: { nodeId: n('confirm'), port: 'main' },
      },
      {
        id: edgeIdSchema.parse('e3'),
        source: { nodeId: n('wait'), port: 'nope' },
        target: { nodeId: n('confirm'), port: 'main' },
      },
    ],
  });
  const snapshot = store.getSnapshot();
  const validation = createFlowValidator({ catalog: fixtureCatalogIndex, mode: 'draft' }).validate(
    snapshot.definition,
  );
  return { snapshot, validation };
}

const pendingItems: readonly PendingItem[] = [
  {
    kind: 'automationRequest',
    elementId: 'asked',
    label: 'Le confirmo el horario',
    note: 'Por WhatsApp',
    requestedAt: '2026-11-26T15:00:00.000Z',
  },
  { kind: 'orphanBinding', elementId: 'gone', nodeIds: [n('mail')], reason: 'elementMissing' },
  { kind: 'orphanBinding', elementId: 'partial', nodeIds: [n('missing')], reason: 'nodesMissing' },
  {
    kind: 'stepInProgress',
    elementId: 'agenda',
    label: 'Reviso la agenda',
    nodeIds: [n('mail'), n('confirm')],
    errorCount: 1,
  },
];

function renderPanel(tab: DiagnosticsTab, overrides: Partial<DiagnosticsPanelProps> = {}) {
  const data = flow();
  const props: DiagnosticsPanelProps = {
    snapshot: data.snapshot,
    catalog: fixtureCatalogIndex,
    validation: data.validation,
    pending: pendingItems,
    expanded: true,
    tab,
    onExpandedChange: vi.fn(),
    onTabChange: vi.fn(),
    onGoToNode: vi.fn(),
    onGoToEdge: vi.fn(),
    onApplyFix: vi.fn(),
    onShowInBoard: vi.fn(),
    onConvertElement: vi.fn(),
    onOpenConnections: vi.fn(),
    ...overrides,
  };
  const view = render(
    <ToastProvider>
      <DiagnosticsPanel {...props} />
    </ToastProvider>,
  );
  return { ...data, props, view };
}

describe('DiagnosticsPanel', () => {
  it('es una sección «Diagnósticos» con tres pestañas y un botón para expandir', async () => {
    const user = userEvent.setup();
    const onTabChange = vi.fn();
    const onExpandedChange = vi.fn();
    renderPanel('problems', { expanded: false, onTabChange, onExpandedChange });

    const section = screen.getByRole('region', { name: 'Diagnósticos' });
    expect(within(section).getAllByRole('tab')).toHaveLength(3);
    expect(within(section).queryByRole('tabpanel')).toBeNull();
    const expand = within(section).getByRole('button', { name: 'Expandir el panel de diagnósticos' });
    expect(expand.getAttribute('aria-expanded')).toBe('false');

    await user.click(within(section).getByRole('tab', { name: /^Pendientes/ }));
    expect(onTabChange).toHaveBeenCalledWith('pending');
    expect(onExpandedChange).toHaveBeenCalledWith(true);
  });

  it('agrupa los problemas: «Proceso» primero y después por nodo', () => {
    const { validation } = renderPanel('problems');
    const panel = screen.getByRole('tabpanel');
    const groups = within(panel)
      .getAllByRole('region')
      .map((group) => group.getAttribute('aria-label'));
    expect(groups[0]).toBe('Proceso');
    expect(groups).toEqual(expect.arrayContaining(['Avisar', 'Confirmar']));
    expect(validation.flowLevel.some((diagnostic) => diagnostic.code === 'FLOW_NO_TRIGGER')).toBe(true);
    const avisar = within(panel).getByRole('region', { name: 'Avisar' });
    expect(within(avisar).getByText('Enviar email')).toBeTruthy();
  });

  it('«Ir» llama a onGoToNode con el parameterPath del problema', async () => {
    const user = userEvent.setup();
    const onGoToNode = vi.fn();
    const { validation } = renderPanel('problems', { onGoToNode });
    const first = validation.byNodeId.get(n('mail'))?.[0];
    if (first?.target.kind !== 'node') throw new Error('se esperaba un problema del nodo');

    const avisar = within(screen.getByRole('tabpanel')).getByRole('region', { name: 'Avisar' });
    const [goTo] = within(avisar).getAllByRole('button', { name: 'Ir' });
    if (!goTo) throw new Error('falta «Ir»');
    await user.click(goTo);
    expect(onGoToNode).toHaveBeenCalledWith('mail', first.target.parameterPath);
  });

  it('cada arreglo llama a onApplyFix con su fix', async () => {
    const user = userEvent.setup();
    const onApplyFix = vi.fn();
    const { validation } = renderPanel('problems', { onApplyFix });
    const withFix = validation.diagnostics.flatMap((diagnostic) => (diagnostic.fix ? [diagnostic.fix] : []));
    expect(withFix.length).toBeGreaterThan(0);

    const panel = screen.getByRole('tabpanel');
    for (const [index, fix] of withFix.entries()) {
      const buttons = within(panel).getAllByRole('button', { name: fixLabel(fix) });
      const sameBefore = withFix.slice(0, index).filter((other) => fixLabel(other) === fixLabel(fix)).length;
      const button = buttons[sameBefore];
      if (!button) throw new Error(`falta el botón de ${fix.kind}`);
      await user.click(button);
      expect(onApplyFix).toHaveBeenLastCalledWith(fix);
    }
  });

  it('una conexión con problemas ofrece «Ver» y «Quitar conexión»', async () => {
    const user = userEvent.setup();
    const onGoToEdge = vi.fn();
    renderPanel('problems', { onGoToEdge });
    const edges = within(screen.getByRole('tabpanel')).getByRole('region', { name: 'Conexiones' });
    await user.click(within(edges).getByRole('button', { name: 'Ver' }));
    expect(onGoToEdge).toHaveBeenCalledWith('e3');
    expect(within(edges).getByRole('button', { name: 'Quitar conexión' })).toBeTruthy();
  });

  it('la lista de pasos es una tabla en orden topológico', async () => {
    const user = userEvent.setup();
    const onOpenConnections = vi.fn();
    renderPanel('steps', { onOpenConnections });
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('rowheader')[0]?.textContent)).toEqual([
      'EsperarEsperar',
      'AvisarEnviar email',
      'ConfirmarEnviar email',
    ]);
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Nodo', 'Entra desde', 'Sale hacia', 'Problemas', 'Acciones']);
    await user.click(within(table).getByRole('button', { name: 'Conexiones de «Avisar»' }));
    expect(onOpenConnections).toHaveBeenCalledWith('mail');
  });

  it('Pendientes muestra los tres tipos con sus acciones', async () => {
    const user = userEvent.setup();
    const onConvertElement = vi.fn();
    const onApplyFix = vi.fn();
    const onGoToNode = vi.fn<(nodeId: NodeId) => void>();
    const onShowInBoard = vi.fn();
    renderPanel('pending', { onConvertElement, onApplyFix, onGoToNode, onShowInBoard });
    const panel = screen.getByRole('tabpanel');

    expect(within(panel).getByText(/Le confirmo el horario · pedido el/)).toBeTruthy();
    expect(within(panel).getByText('«Por WhatsApp»')).toBeTruthy();
    await user.click(within(panel).getByRole('button', { name: 'Convertir' }));
    expect(onConvertElement).toHaveBeenCalledWith('asked');

    expect(within(panel).getByText('El paso del tablero ya no existe')).toBeTruthy();
    await user.click(within(panel).getByRole('button', { name: 'Desvincular' }));
    expect(onApplyFix).toHaveBeenCalledWith({ kind: 'unbindElement', elementId: 'gone' });
    expect(within(panel).getByText('Faltan nodos del vínculo')).toBeTruthy();
    await user.click(within(panel).getByRole('button', { name: 'Quitar nodos que no existen' }));
    expect(onApplyFix).toHaveBeenCalledWith({ kind: 'pruneBinding', elementId: 'partial' });

    expect(within(panel).getByText('Reviso la agenda → 2 nodos · 1 problema')).toBeTruthy();
    await user.click(within(panel).getByRole('button', { name: 'Ver' }));
    expect(onGoToNode).toHaveBeenCalledWith('mail');
    await user.click(within(panel).getByRole('button', { name: 'Ver en el tablero' }));
    expect(onShowInBoard).toHaveBeenCalledWith('agenda');

    // El contador de Pendientes suma pedidos y vínculos huérfanos.
    expect(screen.getByRole('tab', { name: /^Pendientes/ }).textContent).toContain('3');
  });

  it('sin problemas lo dice con ícono y texto', () => {
    const empty: FlowValidationResult = {
      ...flow().validation,
      diagnostics: [],
      flowLevel: [],
      errorCount: 0,
      warningCount: 0,
    };
    renderPanel('problems', { validation: empty });
    expect(
      screen.getByText('No hay problemas. Cuando haya servidor, este flujo se va a poder publicar.'),
    ).toBeTruthy();
  });

  it('anuncia el cambio de totales agrupado a 1 s', () => {
    vi.useFakeTimers();
    try {
      const { props, view, validation } = renderPanel('problems');
      const status = screen.getByRole('status');
      const fewer: FlowValidationResult = { ...validation, errorCount: 1, warningCount: 1 };
      view.rerender(
        <ToastProvider>
          <DiagnosticsPanel {...props} validation={fewer} />
        </ToastProvider>,
      );
      act(() => vi.advanceTimersByTime(500));
      expect(status.textContent).not.toContain('Diagnósticos:');
      act(() => vi.advanceTimersByTime(600));
      expect(status.textContent).toContain('Diagnósticos: 1 error, 1 advertencia');
    } finally {
      vi.useRealTimers();
    }
  });
});
