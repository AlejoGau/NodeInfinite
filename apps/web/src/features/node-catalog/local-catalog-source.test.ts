import { NODE_CATALOG_FORMAT_VERSION } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalog } from '../../test/fixtures/catalog';
import { createNodeCatalogSource } from './catalog-source';
import { localNodeCatalogSource } from './local-catalog-source';

describe('localNodeCatalogSource', () => {
  it('parsea el catálogo que genera nodes-core (el marcador o el real)', async () => {
    const result = await localNodeCatalogSource.load();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.formatVersion).toBe(NODE_CATALOG_FORMAT_VERSION);
  });
});

describe('createNodeCatalogSource', () => {
  it('acepta el marcador vacío y un catálogo con tipos', async () => {
    const markerCatalog = { formatVersion: 1, hash: '0000000000000000', nodeTypes: [] };
    const marker = await createNodeCatalogSource(async () => markerCatalog).load();
    expect(marker).toEqual({ ok: true, value: markerCatalog });

    const full = await createNodeCatalogSource(async () => fixtureCatalog).load();
    expect(full.ok && full.value.nodeTypes.length).toBe(fixtureCatalog.nodeTypes.length);
  });

  it('un JSON inválido da CATALOG_INVALID con la cantidad de problemas', async () => {
    const result = await createNodeCatalogSource(async () => ({ formatVersion: 2, nodeTypes: 'x' })).load();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('CATALOG_INVALID');
      expect(result.error.code === 'CATALOG_INVALID' && result.error.issueCount).toBeGreaterThan(0);
    }
  });

  it('un import que falla da CATALOG_UNAVAILABLE', async () => {
    const result = await createNodeCatalogSource(() => Promise.reject(new Error('chunk'))).load();
    expect(result).toEqual({ ok: false, error: { code: 'CATALOG_UNAVAILABLE' } });
  });
});
