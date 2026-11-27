import type { BoardElement } from '@nodeinfinite/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import type { UndoStackEvent } from '../../../shared/undo';
import { BoardStore } from './board-store';

function sequentialIds() {
  let next = 0;
  return () => `id-${++next}`;
}

const sticky = (id: string, frameId?: string): BoardElement => ({
  id,
  kind: 'sticky',
  color: 'yellow',
  text: `Nota ${id}`,
  geometry: { x: 10, y: 20, width: 200, height: 140 },
  ...(frameId ? { frameId } : {}),
});

const frame = (id: string): BoardElement => ({
  id,
  kind: 'frame',
  title: 'Turnos',
  geometry: { x: 0, y: 0, width: 800, height: 400 },
});

describe('BoardStore', () => {
  let store: BoardStore;

  beforeEach(() => {
    store = new BoardStore({ generateId: sequentialIds() });
  });

  it('pone los marcos antes que su contenido', () => {
    store.addElements([sticky('a', 'f'), frame('f')]);
    expect(store.getSnapshot().elements.map((element) => element.id)).toEqual(['f', 'a']);
  });

  it('avisa a los suscriptores cuando cambia el documento', () => {
    let calls = 0;
    store.subscribe(() => calls++);
    store.addElements([sticky('a')]);
    expect(calls).toBeGreaterThan(0);
  });

  it('borrar un marco borra su contenido y sus conectores', () => {
    store.addElements([frame('f'), sticky('a', 'f'), sticky('b', 'f'), sticky('c')]);
    store.addConnector({ from: 'a', to: 'b' });
    store.addConnector({ from: 'b', to: 'c' });

    const removed = store.remove({ elementIds: ['f'] });

    expect(removed).toBe(3);
    const snapshot = store.getSnapshot();
    expect(snapshot.elements.map((element) => element.id)).toEqual(['c']);
    expect(snapshot.connectors).toEqual([]);
  });

  it('deshace y rehace un borrado', () => {
    store.addElements([sticky('a')]);
    store.remove({ elementIds: ['a'] });
    expect(store.getSnapshot().elements).toHaveLength(0);

    store.undo();
    expect(store.getSnapshot().elements).toHaveLength(1);

    store.redo();
    expect(store.getSnapshot().elements).toHaveLength(0);
  });

  it('no registra en el historial los cambios que no son del usuario', () => {
    const remote = new Y.Doc();
    remote.getMap('elements').set('x', sticky('x'));

    Y.applyUpdate(store.doc, Y.encodeStateAsUpdate(remote));

    expect(store.getSnapshot().elements).toHaveLength(1);
    expect(store.getSnapshot().canUndo).toBe(false);
  });

  it('no crea conectores repetidos, hacia sí mismo ni hacia elementos inexistentes', () => {
    store.addElements([sticky('a'), sticky('b')]);
    expect(store.addConnector({ from: 'a', to: 'b' })).toBe('id-1');
    expect(store.addConnector({ from: 'a', to: 'b' })).toBeNull();
    expect(store.addConnector({ from: 'a', to: 'a' })).toBeNull();
    expect(store.addConnector({ from: 'a', to: 'nope' })).toBeNull();
  });

  it('mueve un elemento adentro y afuera de un marco', () => {
    store.addElements([frame('f'), sticky('a')]);

    store.applyGeometry([{ id: 'a', x: 40, y: 60, frameId: 'f' }]);
    expect(store.getElement('a')).toMatchObject({ frameId: 'f', geometry: { x: 40, y: 60 } });

    store.applyGeometry([{ id: 'a', x: 500, y: 600, frameId: null }]);
    expect(store.getElement('a')).not.toHaveProperty('frameId');
  });

  it('un texto suelto que queda vacío se elimina', () => {
    store.addElements([
      { id: 't', kind: 'text', text: 'Hola', geometry: { x: 0, y: 0, width: 100, height: 40 } },
    ]);
    store.setElementText('t', '   ');
    expect(store.getElement('t')).toBeUndefined();
  });

  it('el texto de un marco es su nombre', () => {
    store.addElements([frame('f')]);
    store.setElementText('f', '  Stock  ');
    expect(store.getElement('f')).toMatchObject({ title: 'Stock' });
  });

  it('ignora datos inválidos que lleguen al documento', () => {
    store.doc.getMap('elements').set('roto', { id: 'roto', kind: 'sticky' });
    expect(store.getSnapshot().elements).toHaveLength(0);
  });
});

describe('BoardStore · pedido de automatización', () => {
  const requestedAt = new Date('2026-11-26T12:00:00.000Z');
  let store: BoardStore;

  beforeEach(() => {
    store = new BoardStore({ generateId: sequentialIds(), now: () => requestedAt });
    store.addElements([frame('f'), sticky('a', 'f'), sticky('suelta')]);
    store.clearHistory();
  });

  it('se pide con la nota recortada y la fecha de now, y se quita', () => {
    expect(store.requestAutomation('a', `  ${'x'.repeat(600)}  `)).toBe(true);
    const request = store.getElement('a');
    expect(request?.kind === 'sticky' && request.automationRequest).toEqual({
      note: 'x'.repeat(500),
      requestedAt: '2026-11-26T12:00:00.000Z',
    });

    expect(store.requestAutomation('a', '   ')).toBe(true);
    expect(store.getElement('a')).toMatchObject({
      automationRequest: { requestedAt: '2026-11-26T12:00:00.000Z' },
    });
    expect(store.getElement('a')).not.toHaveProperty('automationRequest.note');

    expect(store.cancelAutomationRequest('a')).toBe(true);
    expect(store.getElement('a')).not.toHaveProperty('automationRequest');
    expect(store.cancelAutomationRequest('a')).toBe(false);
  });

  it('solo funciona con elementos de contenido dentro de un marco', () => {
    expect(store.requestAutomation('suelta')).toBe(false);
    expect(store.requestAutomation('f')).toBe(false);
    expect(store.requestAutomation('nope')).toBe(false);
    expect(store.getSnapshot().canUndo).toBe(false);
  });

  it('se conserva al mover y al editar el texto, y se borra con el elemento', () => {
    store.requestAutomation('a', 'Que se mande solo');
    store.applyGeometry([{ id: 'a', x: 90, y: 90, frameId: 'f' }]);
    store.setElementText('a', 'Le confirmo el horario');
    expect(store.getElement('a')).toMatchObject({
      text: 'Le confirmo el horario',
      geometry: { x: 90, y: 90 },
      automationRequest: { note: 'Que se mande solo' },
    });

    store.remove({ elementIds: ['a'] });
    expect(store.getElement('a')).toBeUndefined();
    store.undo();
    expect(store.getElement('a')).toMatchObject({ automationRequest: { note: 'Que se mande solo' } });
  });

  it('deshacer lo cubre', () => {
    store.requestAutomation('a');
    store.undo();
    expect(store.getElement('a')).not.toHaveProperty('automationRequest');
    store.redo();
    expect(store.getElement('a')).toHaveProperty('automationRequest');
  });

  it('undoTarget tiene id "board" y emite "added" solo con acciones nuevas', () => {
    const target = store.undoTarget();
    const events: UndoStackEvent[] = [];
    target.onStackEvent((event) => events.push(event));
    expect(target.id).toBe('board');

    store.requestAutomation('a');
    expect(events).toEqual(['added']);
    expect(target.canUndo()).toBe(true);
    expect(target.undo()).toBe(true);
    expect(target.redo()).toBe(true);
    expect(events).toEqual(['added']);
    store.clearHistory();
    expect(events).toEqual(['added', 'cleared']);
    expect(target.undo()).toBe(false);
  });
});

describe('BoardStore: el paso de un aviso con «Deshacer»', () => {
  it('deshace el paso solo si sigue siendo el último', () => {
    const store = new BoardStore({ generateId: sequentialIds() });
    store.addElements([sticky('a')]);
    const step = store.latestStep();
    expect(store.isLatestStep(step)).toBe(true);

    store.addElements([sticky('b')]);
    expect(store.isLatestStep(step)).toBe(false);
    expect(store.undoStep(step)).toBe(false);
    expect(store.getSnapshot().elementsById.has('a')).toBe(true);
    expect(store.getSnapshot().elementsById.has('b')).toBe(true);

    const latest = store.latestStep();
    expect(store.undoStep(latest)).toBe(true);
    expect(store.getSnapshot().elementsById.has('b')).toBe(false);
    // Ya deshecho, no se deshace otra vez.
    expect(store.undoStep(latest)).toBe(false);
    expect(store.getSnapshot().elementsById.has('a')).toBe(true);
  });

  it('sin historia, no hay paso', () => {
    const store = new BoardStore();
    expect(store.latestStep()).toBeNull();
    expect(store.undoStep(null)).toBe(false);
  });
});
