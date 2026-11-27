import { createNodeCatalogSource, type NodeCatalogSource } from './catalog-source';

/**
 * El catálogo que genera nodes-core, importado como dato (D2). Es el ÚNICO archivo de apps/web que lo importa, y lo
 * hace con import() dinámico: no entra al bundle inicial y el front nunca ve el código de los nodos.
 */
export const localNodeCatalogSource: NodeCatalogSource = createNodeCatalogSource(
  async () => (await import('@nodeinfinite/nodes-core/catalog.json')).default,
);
