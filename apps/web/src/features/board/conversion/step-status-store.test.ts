import { processIdSchema, type CatalogNodeType } from '@nodeinfinite/contracts';
import { describe, expect, it, vi } from 'vitest';

import { UndoCoordinator } from '../../../shared/undo-coordinator';
import { fixtureCatalogIndex } from '../../../test/fixtures/catalog';
import { connector, frame, sticky } from '../../../test/fixtures/board';
import {
  FlowDocumentRegistry,
  memoryFlowPersistence,
  type FlowPersistenceFactory,
} from '../../flow-document';
import { sequentialFlowIds } from '../../flow-document/testing';
import { BoardStore } from '../model/board-store';
import { convertElementToNode } from './convert-element';
import { StepStatusStore } from './step-status-store';

const PROCESS = processIdSchema.parse('turnos');

function nodeType(type: string): CatalogNodeType {
  const found = fixtureCatalogIndex.latest(type);
  if (!found) throw new Error(`Falta ${type} en el fixture`);
  return found;
}

/** Ejecuta la validación con espera en el acto: los tests no dependen del reloj. */
const immediate = (callback: () => void) => {
  callback();
  return () => {};
};

function setup(options: { persistence?: FlowPersistenceFactory } = {}) {
  const boardStore = new BoardStore();
  const registry = new FlowDocumentRegistry({
    persistence: options.persistence ?? memoryFlowPersistence,
    generateId: sequentialFlowIds(),
  });
  const undo = new UndoCoordinator();
  const steps = new StepStatusStore({
    registry,
    boardStore,
    undo,
    getCatalog: () => fixtureCatalogIndex,
    schedule: immediate,
  });
  return { boardStore, registry, undo, steps };
}

/** El proceso de turnos: tres pasos unidos y una nota suelta dentro del marco. */
function seedTurnos(boardStore: BoardStore) {
  boardStore.addElements(
    [
      frame('turnos', 'Turnos y reservas'),
      sticky('pide', 'El cliente pide turno', 'turnos', 40),
      sticky('agenda', 'Reviso la agenda', 'turnos', 280),
      sticky('confirmo', 'Le confirmo el horario', 'turnos', 520),
      sticky('suelta', 'Comprar tinturas', 'turnos', 760),
    ],
    [connector('pide', 'agenda'), connector('agenda', 'confirmo')],
  );
  boardStore.clearHistory();
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function contentElement(boardStore: BoardStore, id: string) {
  const element = boardStore.getElement(id);
  if (!element || element.kind === 'frame') throw new Error(`Falta el elemento ${id}`);
  return element;
}

describe('StepStatusStore', () => {
  it('retiene el flujo de cada marco que aparece y lo libera cuando el marco desaparece', () => {
    const { boardStore, registry, steps } = setup();
    const releases = new Map<string, ReturnType<typeof vi.fn>>();
    const retain = registry.retain.bind(registry);
    vi.spyOn(registry, 'retain').mockImplementation((processId) => {
      const release = vi.fn(retain(processId));
      releases.set(processId, release);
      return release;
    });
    const disconnect = steps.connect();

    boardStore.addElements([frame('turnos', 'Turnos'), frame('ventas', 'Ventas')]);
    expect([...releases.keys()].sort()).toEqual(['turnos', 'ventas']);

    boardStore.remove({ elementIds: ['ventas'] });
    expect(releases.get('ventas')).toHaveBeenCalledTimes(1);
    expect(releases.get('turnos')).not.toHaveBeenCalled();

    disconnect();
    expect(releases.get('turnos')).toHaveBeenCalledTimes(1);
  });

  it('calcula los tres estados: documentación (sin insignia), a automatizar y en construcción', async () => {
    const { boardStore, registry, steps } = setup();
    seedTurnos(boardStore);
    steps.connect();
    await flush();

    expect(steps.api.getStatus('agenda')).toBeNull();

    boardStore.requestAutomation('agenda', 'Que avise solo');
    expect(steps.api.getStatus('agenda')).toMatchObject({
      status: 'automationRequested',
      processId: 'turnos',
    });

    const store = registry.get(PROCESS).store;
    const converted = convertElementToNode({
      store,
      element: contentElement(boardStore, 'confirmo'),
      nodeType: nodeType('core.sendEmail'),
    });
    expect(converted.ok).toBe(true);
    const info = steps.api.getStatus('confirmo');
    expect(info).toMatchObject({ status: 'inProgress', category: 'action', processId: 'turnos' });
    // El email recién creado no tiene destinatario ni asunto: le falta configurar cosas.
    expect(info?.errorCount).toBeGreaterThan(0);
    // Misma referencia mientras no cambie.
    boardStore.setElementText('suelta', 'Comprar tinturas y guantes');
    expect(steps.api.getStatus('confirmo')).toBe(info);
  });

  it('no muestra nada mientras el flujo del marco carga', () => {
    const { boardStore, steps } = setup({
      persistence: () => ({ whenSynced: new Promise(() => {}), destroy: () => {} }),
    });
    seedTurnos(boardStore);
    boardStore.requestAutomation('agenda');
    steps.connect();

    expect(steps.api.getStatus('agenda')).toBeNull();
    expect(steps.api.getCoverage('turnos')).toBeNull();
  });

  it('calcula la cobertura por marco: pasos unidos o vinculados y cuántos están en construcción', async () => {
    const { boardStore, registry, steps } = setup();
    seedTurnos(boardStore);
    steps.connect();
    await flush();
    expect(steps.api.getCoverage('turnos')).toEqual({ inProgress: 0, steps: 3 });

    convertElementToNode({
      store: registry.get(PROCESS).store,
      element: contentElement(boardStore, 'agenda'),
      nodeType: nodeType('core.condition'),
    });
    expect(steps.api.getCoverage('turnos')).toEqual({ inProgress: 1, steps: 3 });
    expect(steps.getNodeCount('turnos')).toBe(1);
  });

  it('registra la historia «desde el tablero» de cada flujo: deshacer en el tablero quita la conversión', async () => {
    const { boardStore, registry, undo, steps } = setup();
    const register = vi.spyOn(undo, 'register');
    undo.register(boardStore.undoTarget());
    seedTurnos(boardStore);
    steps.connect();
    await flush();
    expect(register.mock.calls.map(([target]) => target.id)).toContain('flow:turnos:board');

    boardStore.setElementText('suelta', 'Comprar tinturas y guantes');
    const store = registry.get(PROCESS).store;
    convertElementToNode({
      store,
      element: contentElement(boardStore, 'confirmo'),
      nodeType: nodeType('core.sendEmail'),
    });
    expect(steps.api.getStatus('confirmo')?.status).toBe('inProgress');

    // Lo último fue la conversión: se deshace primero, nodo y vínculo juntos.
    expect(undo.undo()).toBe(true);
    expect(steps.api.getStatus('confirmo')).toBeNull();
    expect(store.getSnapshot().definition.nodes).toHaveLength(0);
    // Después, el cambio del tablero.
    expect(undo.undo()).toBe(true);
    expect(contentElement(boardStore, 'suelta').text).toBe('Comprar tinturas');
  });

  it('borrar el marco y deshacerlo no hace olvidar la conversión: el siguiente Ctrl+Z la quita a ella', async () => {
    const { boardStore, registry, undo, steps } = setup();
    undo.register(boardStore.undoTarget());
    boardStore.addElements([frame('turnos', 'Turnos y reservas')]);
    steps.connect();
    await flush();

    boardStore.addElements([sticky('x', 'Le confirmo el horario', 'turnos')]);
    const store = registry.get(PROCESS).store;
    convertElementToNode({
      store,
      element: contentElement(boardStore, 'x'),
      nodeType: nodeType('core.sendEmail'),
    });
    boardStore.remove({ elementIds: ['turnos'] });
    expect(boardStore.getElement('x')).toBeUndefined();

    // Vuelven el marco y la nota; el flujo sigue con su nodo y su vínculo.
    expect(undo.undo()).toBe(true);
    expect(boardStore.getElement('x')).toBeDefined();
    expect(registry.get(PROCESS).store).toBe(store);
    expect(store.getSnapshot().definition.nodes).toHaveLength(1);

    // Lo anterior al borrado fue la conversión, no la creación de la nota.
    expect(undo.undo()).toBe(true);
    expect(boardStore.getElement('x')).toBeDefined();
    expect(store.getSnapshot().definition.nodes).toHaveLength(0);
    expect(store.getSnapshot().definition.bindings).toHaveLength(0);

    expect(undo.undo()).toBe(true);
    expect(boardStore.getElement('x')).toBeUndefined();
  });

  it('el pedido de automatización abierto se recuerda en la API y avisa', () => {
    const { boardStore, steps } = setup();
    seedTurnos(boardStore);
    steps.connect();
    const listener = vi.fn();
    steps.api.subscribe(listener);

    steps.api.requestAutomation('agenda');
    expect(steps.api.getAutomationRequestTarget()).toBe('agenda');
    steps.api.closeAutomationRequest();
    expect(steps.api.getAutomationRequestTarget()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
