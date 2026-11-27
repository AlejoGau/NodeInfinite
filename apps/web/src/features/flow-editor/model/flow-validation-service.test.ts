import { nodeIdSchema, processIdSchema, type FlowNode } from '@nodeinfinite/contracts';
import type { BoardContext } from '@nodeinfinite/flow-rules';
import { describe, expect, it, vi } from 'vitest';

import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { createTestFlowStore, seedFlow } from '../../flow-document/testing';
import { EMPTY_SUMMARY, FlowValidationService, type ScheduleFn } from './flow-validation-service';

const n = (id: string) => nodeIdSchema.parse(id);

function node(id: string, type: string, y = 0): FlowNode {
  return { id: n(id), key: id, type, typeVersion: 1, label: id, parameters: {}, position: { x: 0, y } };
}

/** Un schedule que no corre solo: los tests deciden cuándo pasan los 120 ms. */
function fakeSchedule() {
  const pending: { callback: () => void; ms: number; cancelled: boolean }[] = [];
  const schedule: ScheduleFn = (callback, ms) => {
    const entry = { callback, ms, cancelled: false };
    pending.push(entry);
    return () => {
      entry.cancelled = true;
    };
  };
  const flush = () => {
    for (const entry of pending.splice(0)) if (!entry.cancelled) entry.callback();
  };
  const active = () => pending.filter((entry) => !entry.cancelled);
  return { schedule, flush, active };
}

function setup(board?: () => BoardContext | undefined) {
  const store = createTestFlowStore();
  seedFlow(store, { nodes: [node('trigger', 'core.manualTrigger'), node('email', 'core.sendEmail', 200)] });
  const timers = fakeSchedule();
  const service = new FlowValidationService({
    store,
    catalog: fixtureCatalogIndex,
    getBoardContext: board ?? (() => undefined),
    schedule: timers.schedule,
  });
  service.start();
  return { store, timers, service };
}

describe('FlowValidationService', () => {
  it('calcula la primera validación en el constructor', () => {
    const { service } = setup();
    expect(service.getSnapshot().errorCount).toBeGreaterThan(0);
    expect(service.getNodeSummary(n('email')).errors).toBeGreaterThan(0);
  });

  it('espera 120 ms después del último cambio y avisa una sola vez', () => {
    const { store, timers, service } = setup();
    const listener = vi.fn();
    service.subscribe(listener);
    const before = service.getSnapshot();

    store.setNodeLabel(n('email'), '');
    store.setNodeLabel(n('trigger'), '');
    expect(timers.active()).toHaveLength(1);
    expect(timers.active()[0]?.ms).toBe(120);
    expect(service.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();

    timers.flush();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(service.getSnapshot()).not.toBe(before);
    expect(service.getSnapshot().diagnostics.some((d) => d.code === 'FLOW_NODE_LABEL_EMPTY')).toBe(true);
  });

  it('getNodeSummary conserva la referencia si las cuentas no cambiaron y comparte EMPTY_SUMMARY', () => {
    const { store, timers, service } = setup();
    const emailSummary = service.getNodeSummary(n('email'));
    expect(service.getNodeSummary(n('trigger'))).toBe(EMPTY_SUMMARY);
    expect(service.getNodeSummary(n('missing'))).toBe(EMPTY_SUMMARY);

    store.moveNodes([{ id: n('trigger'), position: { x: 32, y: 0 } }]);
    timers.flush();
    expect(service.getNodeSummary(n('email'))).toBe(emailSummary);

    store.setNodeLabel(n('email'), '');
    timers.flush();
    const changed = service.getNodeSummary(n('email'));
    expect(changed).not.toBe(emailSummary);
    expect(changed.errors + changed.warnings).toBe(emailSummary.errors + emailSummary.warnings + 1);
  });

  it('refresh revalida ya con el tablero nuevo y cancela lo pendiente', () => {
    const board: { current: BoardContext | undefined } = { current: undefined };
    const { store, timers, service } = setup(() => board.current);
    store.bindElement('sticky-1', [n('email')]);
    timers.flush();
    expect(service.getSnapshot().byElementId.size).toBe(0);

    board.current = { processId: processIdSchema.parse('process-1'), elements: new Map() };
    store.setNodeLabel(n('trigger'), 'Inicio');
    service.refresh();
    expect(timers.active()).toHaveLength(0);
    expect(service.getSnapshot().byElementId.get('sticky-1')?.[0]?.code).toBe('FLOW_BINDING_ELEMENT_MISSING');
  });

  it('crearlo no se suscribe al store: escucha recién con start()', () => {
    const store = createTestFlowStore();
    seedFlow(store, { nodes: [node('email', 'core.sendEmail')] });
    const subscribe = vi.spyOn(store, 'subscribe');
    const timers = fakeSchedule();
    const service = new FlowValidationService({
      store,
      catalog: fixtureCatalogIndex,
      getBoardContext: () => undefined,
      schedule: timers.schedule,
    });
    expect(subscribe).not.toHaveBeenCalled();
    store.setNodeLabel(n('email'), '');
    expect(timers.active()).toHaveLength(0);

    service.start();
    service.start();
    expect(subscribe).toHaveBeenCalledTimes(1);
    service.dispose();
  });

  it('start() después de dispose() vuelve a escuchar y revalida (montaje doble de StrictMode)', () => {
    const { store, timers, service } = setup();
    service.dispose();
    store.setNodeLabel(n('email'), '');
    expect(timers.active()).toHaveLength(0);

    service.start();
    expect(service.getSnapshot().diagnostics.some((d) => d.code === 'FLOW_NODE_LABEL_EMPTY')).toBe(true);
    store.setNodeLabel(n('trigger'), '');
    expect(timers.active()).toHaveLength(1);
  });

  it('dispose deja de escuchar al store', () => {
    const { store, timers, service } = setup();
    service.dispose();
    store.setNodeLabel(n('email'), '');
    expect(timers.active()).toHaveLength(0);
  });
});
