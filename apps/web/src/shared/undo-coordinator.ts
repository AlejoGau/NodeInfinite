import type { UndoTarget } from './undo';

/** Acciones seguidas de un mismo target: un tramo de la pila. */
type Run = { readonly targetId: string; count: number };

export type UndoCoordinatorSnapshot = { readonly canUndo: boolean; readonly canRedo: boolean };

/**
 * Ordena varias historias de deshacer como si fueran una sola (docs/12-vista-tecnica.md §9.6, D7): `Ctrl+Z` en la
 * vista negocio deshace lo último que hizo el usuario, en el tablero o en un flujo.
 *
 * - Lleva una pila de ids de target por acción. Las acciones seguidas de un mismo target forman un tramo con un
 *   contador, así dos acciones seguidas del tablero son dos pasos de deshacer.
 * - 'added' suma al tramo del tope (o apila uno nuevo si el tope es de otro target) y vacía la pila de rehacer.
 *   'updated' (la última acción del target se agrandó) solo vacía la de rehacer: sigue siendo un paso.
 * - undo: desapila hasta un target que puede deshacer, lo deshace y lo apila en rehacer. Si un target ya no puede
 *   deshacer (lo deshizo su propio aviso, por ejemplo), sus tramos se saltean.
 * - 'cleared' quita los tramos de ese target: esa historia ya no puede volver.
 * - Liberar el registro no los quita: el target queda dormido (no se deshace en él, y undo saltea sus tramos) pero se
 *   lo sigue escuchando. Si el mismo id se vuelve a registrar (el marco borrado volvió con un Ctrl+Z), sus tramos
 *   siguen en su lugar; si su historia se limpia (o se destruye, que la limpia), se olvidan.
 */
export class UndoCoordinator {
  private readonly targets = new Map<string, UndoTarget>();
  private readonly releases = new Map<string, () => void>();
  /** Targets liberados cuya historia todavía puede volver: id → dejar de escucharlo. */
  private readonly dormant = new Map<string, () => void>();
  private undoRuns: Run[] = [];
  private redoRuns: Run[] = [];
  private readonly listeners = new Set<() => void>();
  private snapshot: UndoCoordinatorSnapshot = { canUndo: false, canRedo: false };

  register(target: UndoTarget): () => void {
    this.releases.get(target.id)?.();
    this.wake(target.id);
    this.targets.set(target.id, target);
    const unsubscribe = target.onStackEvent((event) => {
      if (event === 'added') {
        this.onAdded(target.id);
      } else if (event === 'updated') {
        this.redoRuns = [];
      } else {
        this.forget(target.id);
        if (this.dormant.get(target.id) === unsubscribe) this.wake(target.id);
      }
      this.refresh();
    });
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (this.releases.get(target.id) !== release) {
        unsubscribe();
        return;
      }
      this.releases.delete(target.id);
      this.targets.delete(target.id);
      this.dormant.set(target.id, unsubscribe);
      this.refresh();
    };
    this.releases.set(target.id, release);
    this.refresh();
    return release;
  }

  /** Deshace en el target de la última acción nueva; saltea los que ya no pueden deshacer. */
  undo(): boolean {
    const done = this.step(this.undoRuns, this.redoRuns, (target) => target.canUndo() && target.undo());
    this.refresh();
    return done;
  }

  /**
   * El «Deshacer» de un aviso: deshace solo si lo último de la historia es de `targetId` y `isLatest` confirma que el
   * paso del target es el del aviso. Si no, no hace nada y devuelve false. Pasa por la pila: rehacer lo recupera.
   */
  undoIfLatest(targetId: string, isLatest: () => boolean): boolean {
    if (this.latestUndoableTargetId() !== targetId || !isLatest()) return false;
    return this.undo();
  }

  redo(): boolean {
    const done = this.step(this.redoRuns, this.undoRuns, (target) => target.canRedo() && target.redo());
    this.refresh();
    return done;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): UndoCoordinatorSnapshot => this.snapshot;

  // ---------- Internos ----------

  /** El target que deshace el próximo undo(): el del tramo más alto que todavía puede deshacer. */
  private latestUndoableTargetId(): string | undefined {
    for (let index = this.undoRuns.length - 1; index >= 0; index -= 1) {
      const run = this.undoRuns[index];
      if (run && this.targets.get(run.targetId)?.canUndo() === true) return run.targetId;
    }
    return undefined;
  }

  private onAdded(targetId: string): void {
    pushRun(this.undoRuns, targetId);
    this.redoRuns = [];
  }

  /** Deja de escuchar al target dormido de ese id, si hay; sus tramos quedan. */
  private wake(targetId: string): void {
    const unsubscribe = this.dormant.get(targetId);
    if (!unsubscribe) return;
    this.dormant.delete(targetId);
    unsubscribe();
  }

  private forget(targetId: string): void {
    this.undoRuns = this.undoRuns.filter((run) => run.targetId !== targetId);
    this.redoRuns = this.redoRuns.filter((run) => run.targetId !== targetId);
  }

  private step(from: Run[], to: Run[], apply: (target: UndoTarget) => boolean): boolean {
    while (from.length > 0) {
      const top = from[from.length - 1];
      if (!top) break;
      top.count -= 1;
      if (top.count <= 0) from.pop();
      const target = this.targets.get(top.targetId);
      if (target && apply(target)) {
        pushRun(to, top.targetId);
        return true;
      }
    }
    return false;
  }

  private refresh(): void {
    const canUndo = this.undoRuns.some((run) => this.targets.get(run.targetId)?.canUndo() === true);
    const canRedo = this.redoRuns.some((run) => this.targets.get(run.targetId)?.canRedo() === true);
    if (canUndo === this.snapshot.canUndo && canRedo === this.snapshot.canRedo) return;
    this.snapshot = { canUndo, canRedo };
    for (const listener of this.listeners) listener();
  }
}

function pushRun(runs: Run[], targetId: string): void {
  const top = runs[runs.length - 1];
  if (top?.targetId === targetId) top.count += 1;
  else runs.push({ targetId, count: 1 });
}
