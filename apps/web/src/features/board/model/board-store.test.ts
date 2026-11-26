import type { BoardElement } from '@nodeinfinite/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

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
    store.addElements([{ id: 't', kind: 'text', text: 'Hola', geometry: { x: 0, y: 0, width: 100, height: 40 } }]);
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
