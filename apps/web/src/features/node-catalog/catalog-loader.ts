import { createCatalogIndex, type CatalogIndex } from '@nodeinfinite/contracts';

import type { CatalogLoadError, NodeCatalogSource } from './catalog-source';

export type NodeCatalogState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly catalog: CatalogIndex }
  | { readonly status: 'error'; readonly error: CatalogLoadError; readonly retry: () => void };

const LOADING: NodeCatalogState = { status: 'loading' };

/**
 * Store externo de la carga del catálogo (compatible con useSyncExternalStore): el resultado se notifica desde el
 * callback de la promesa, nunca desde un efecto.
 */
export class NodeCatalogLoader {
  private state: NodeCatalogState = LOADING;
  private controller: AbortController | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly source: NodeCatalogSource) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): NodeCatalogState => this.state;

  /** Idempotente: no hace nada si ya cargó o si hay una carga en curso. Después de un error, reintenta. */
  load(): void {
    if (this.state.status === 'ready' || this.controller) return;
    if (this.state.status === 'error') this.setState(LOADING);

    const controller = new AbortController();
    this.controller = controller;
    this.source.load(controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        this.controller = null;
        this.setState(
          result.ok
            ? { status: 'ready', catalog: createCatalogIndex(result.value) }
            : { status: 'error', error: result.error, retry: this.retry },
        );
      },
      () => {
        if (controller.signal.aborted) return;
        this.controller = null;
        this.setState({ status: 'error', error: { code: 'CATALOG_UNAVAILABLE' }, retry: this.retry });
      },
    );
  }

  /**
   * Aborta la carga en curso. El loader se puede volver a usar: un load() posterior empieza de nuevo (así sobrevive
   * al montaje doble de StrictMode).
   */
  dispose(): void {
    this.controller?.abort();
    this.controller = null;
  }

  private readonly retry = (): void => this.load();

  private setState(state: NodeCatalogState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
