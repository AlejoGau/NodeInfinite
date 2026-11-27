import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { undoManagerTarget, type UndoStackEvent, type UndoTarget } from './undo';
import { UndoCoordinator } from './undo-coordinator';

/** Una historia de mentira: cada acción es un número; deshacer la pasa a la pila de rehacer. */
class FakeTarget implements UndoTarget {
  readonly done: number[] = [];
  readonly undone: number[] = [];
  private readonly listeners = new Set<(event: UndoStackEvent) => void>();
  private next = 0;

  constructor(readonly id: string) {}

  act(): number {
    const action = ++this.next;
    this.done.push(action);
    this.undone.length = 0;
    this.emit('added');
    return action;
  }

  clear(): void {
    this.done.length = 0;
    this.undone.length = 0;
    this.emit('cleared');
  }

  /** Deshace por su cuenta (como el "Deshacer" de un aviso): no pasa por el coordinador. */
  undoOnItsOwn(): void {
    this.undo();
  }

  undo(): boolean {
    const action = this.done.pop();
    if (action === undefined) return false;
    this.undone.push(action);
    return true;
  }

  redo(): boolean {
    const action = this.undone.pop();
    if (action === undefined) return false;
    this.done.push(action);
    return true;
  }

  canUndo(): boolean {
    return this.done.length > 0;
  }

  canRedo(): boolean {
    return this.undone.length > 0;
  }

  onStackEvent(listener: (event: UndoStackEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: UndoStackEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}

function setup() {
  const coordinator = new UndoCoordinator();
  const board = new FakeTarget('board');
  const flow = new FakeTarget('flow:p1:board');
  coordinator.register(board);
  coordinator.register(flow);
  return { coordinator, board, flow };
}

describe('UndoCoordinator', () => {
  it('deshace en el orden de las acciones, entre dos targets', () => {
    const { coordinator, board, flow } = setup();
    board.act();
    flow.act();
    board.act();
    board.act();

    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([1, 2]);
    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([1]);
    expect(coordinator.undo()).toBe(true);
    expect(flow.done).toEqual([]);
    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([]);
    expect(coordinator.undo()).toBe(false);
  });

  it('rehace en el orden inverso', () => {
    const { coordinator, board, flow } = setup();
    board.act();
    flow.act();
    coordinator.undo();
    coordinator.undo();

    expect(coordinator.redo()).toBe(true);
    expect(board.done).toEqual([1]);
    expect(flow.done).toEqual([]);
    expect(coordinator.redo()).toBe(true);
    expect(flow.done).toEqual([1]);
    expect(coordinator.redo()).toBe(false);
  });

  it('saltea los targets que ya no pueden deshacer', () => {
    const { coordinator, board, flow } = setup();
    board.act();
    flow.act();
    flow.undoOnItsOwn();

    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([]);
    expect(coordinator.getSnapshot()).toEqual({ canUndo: false, canRedo: true });
  });

  it('una acción nueva vacía rehacer', () => {
    const { coordinator, board, flow } = setup();
    board.act();
    coordinator.undo();
    expect(coordinator.getSnapshot().canRedo).toBe(true);

    flow.act();
    expect(coordinator.getSnapshot()).toEqual({ canUndo: true, canRedo: false });
    expect(coordinator.redo()).toBe(false);
  });

  it('cleared quita las acciones de ese target', () => {
    const { coordinator, board, flow } = setup();
    board.act();
    flow.act();
    flow.clear();
    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([]);
    expect(coordinator.getSnapshot().canUndo).toBe(false);
  });

  it('liberar deja dormido al target: no deshace en él, pero si vuelve con el mismo id conserva sus acciones', () => {
    const { coordinator, board, flow } = setup();
    board.act();
    flow.act();
    const release = coordinator.register(flow);
    board.act();

    release();
    expect(coordinator.getSnapshot().canUndo).toBe(true);
    coordinator.register(flow);
    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([1]);
    expect(coordinator.undo()).toBe(true);
    expect(flow.done).toEqual([]);
    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([]);
  });

  it('un target dormido cuya historia se limpia se olvida; uno sin registrar no cuenta', () => {
    const { coordinator, board, flow } = setup();
    flow.act();
    board.act();
    const release = coordinator.register(flow);
    release();
    flow.clear();
    flow.act();

    coordinator.register(flow);
    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([]);
    // La acción hecha después de limpiar no estaba en ningún tramo vivo del coordinador.
    expect(coordinator.undo()).toBe(false);

    const other = new FakeTarget('other');
    const releaseOther = coordinator.register(other);
    other.act();
    releaseOther();
    expect(coordinator.undo()).toBe(false);
    expect(other.done).toEqual([1]);
  });

  it('undoIfLatest deshace solo si lo último de la historia es de ese target y el paso esperado', () => {
    const { coordinator, board, flow } = setup();
    flow.act();
    board.act();
    expect(coordinator.undoIfLatest(flow.id, () => true)).toBe(false);
    expect(flow.done).toEqual([1]);

    expect(coordinator.undo()).toBe(true);
    expect(coordinator.undoIfLatest(flow.id, () => false)).toBe(false);
    expect(flow.done).toEqual([1]);
    expect(coordinator.undoIfLatest(flow.id, () => true)).toBe(true);
    expect(flow.done).toEqual([]);
    // Pasó por el coordinador: rehacer la recupera en orden.
    expect(coordinator.redo()).toBe(true);
    expect(flow.done).toEqual([1]);
  });

  it('un paso que se agranda ("updated") no es una acción nueva: no suma un Ctrl+Z de más', () => {
    const doc = new Y.Doc();
    const map = doc.getMap('data');
    const manager = new Y.UndoManager(map, { trackedOrigins: new Set(['me']), captureTimeout: 60_000 });
    const coordinator = new UndoCoordinator();
    const board = new FakeTarget('board');
    coordinator.register(board);
    coordinator.register(undoManagerTarget({ id: 'doc', manager }));

    doc.transact(() => map.set('a', 1), 'me');
    manager.stopCapturing();
    board.act();
    doc.transact(() => map.set('b', 2), 'me');
    doc.transact(() => map.set('c', 3), 'me');

    expect(coordinator.undo()).toBe(true);
    expect([...map.keys()]).toEqual(['a']);
    expect(coordinator.undo()).toBe(true);
    expect(board.done).toEqual([]);
    expect(map.has('a')).toBe(true);
    expect(coordinator.undo()).toBe(true);
    expect(map.size).toBe(0);
  });

  it('avisa a los suscriptores solo cuando cambia el snapshot', () => {
    const { coordinator, board } = setup();
    let calls = 0;
    coordinator.subscribe(() => calls++);
    const first = coordinator.getSnapshot();
    board.act();
    board.act();
    expect(calls).toBe(1);
    expect(coordinator.getSnapshot()).not.toBe(first);
  });

  it('con un Y.UndoManager, la historia propia del target no emite "added"', () => {
    const doc = new Y.Doc();
    const map = doc.getMap('data');
    const manager = new Y.UndoManager(map, { trackedOrigins: new Set(['me']), captureTimeout: 0 });
    const target = undoManagerTarget({ id: 'doc', manager });
    const events: UndoStackEvent[] = [];
    target.onStackEvent((event) => events.push(event));

    doc.transact(() => map.set('a', 1), 'me');
    expect(events).toEqual(['added']);
    target.undo();
    target.redo();
    expect(events).toEqual(['added']);
    doc.transact(() => map.set('b', 2), 'someone-else');
    expect(events).toEqual(['added']);
    manager.clear();
    expect(events).toEqual(['added', 'cleared']);

    const coordinator = new UndoCoordinator();
    coordinator.register(target);
    doc.transact(() => map.set('c', 3), 'me');
    expect(coordinator.undo()).toBe(true);
    expect(map.has('c')).toBe(false);
    expect(coordinator.redo()).toBe(true);
    expect(map.get('c')).toBe(3);
  });
});
