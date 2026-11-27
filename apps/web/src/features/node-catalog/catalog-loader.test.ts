import { err, ok, type NodeCatalog, type Result } from '@nodeinfinite/contracts';
import { describe, expect, it, vi } from 'vitest';

import { fixtureCatalog } from '../../test/fixtures/catalog';
import { NodeCatalogLoader, type NodeCatalogState } from './catalog-loader';
import type { CatalogLoadError, NodeCatalogSource } from './catalog-source';

type Pending = {
  resolve: (result: Result<NodeCatalog, CatalogLoadError>) => void;
  signal: AbortSignal | undefined;
};

function controllableSource() {
  const pending: Pending[] = [];
  const source: NodeCatalogSource = {
    load: (signal) => new Promise((resolve) => pending.push({ resolve, signal })),
  };
  return { source, pending };
}

describe('NodeCatalogLoader', () => {
  it('pasa por loading, error y ready, y reintenta', async () => {
    const { source, pending } = controllableSource();
    const loader = new NodeCatalogLoader(source);
    const seen: NodeCatalogState['status'][] = [];
    loader.subscribe(() => seen.push(loader.getSnapshot().status));

    expect(loader.getSnapshot()).toEqual({ status: 'loading' });
    loader.load();
    loader.load();
    expect(pending).toHaveLength(1);

    pending[0]?.resolve(err({ code: 'CATALOG_UNAVAILABLE' }));
    await vi.waitFor(() => expect(loader.getSnapshot().status).toBe('error'));
    const failed = loader.getSnapshot();
    if (failed.status !== 'error') throw new Error('esperaba error');
    expect(failed.error).toEqual({ code: 'CATALOG_UNAVAILABLE' });

    failed.retry();
    expect(loader.getSnapshot().status).toBe('loading');
    expect(pending).toHaveLength(2);
    pending[1]?.resolve(ok(fixtureCatalog));
    await vi.waitFor(() => expect(loader.getSnapshot().status).toBe('ready'));
    const ready = loader.getSnapshot();
    expect(ready.status === 'ready' && ready.catalog.hash).toBe(fixtureCatalog.hash);
    expect(seen).toEqual(['error', 'loading', 'ready']);

    loader.load();
    expect(pending).toHaveLength(2);
  });

  it('una fuente que rechaza da CATALOG_UNAVAILABLE', async () => {
    const loader = new NodeCatalogLoader({ load: () => Promise.reject(new Error('red')) });
    loader.load();
    await vi.waitFor(() => expect(loader.getSnapshot().status).toBe('error'));
  });

  it('dispose aborta y descarta el resultado; un load posterior vuelve a empezar', async () => {
    const { source, pending } = controllableSource();
    const loader = new NodeCatalogLoader(source);
    loader.load();
    loader.dispose();
    expect(pending[0]?.signal?.aborted).toBe(true);
    pending[0]?.resolve(ok(fixtureCatalog));
    await Promise.resolve();
    expect(loader.getSnapshot().status).toBe('loading');

    loader.load();
    pending[1]?.resolve(ok(fixtureCatalog));
    await vi.waitFor(() => expect(loader.getSnapshot().status).toBe('ready'));
  });
});
