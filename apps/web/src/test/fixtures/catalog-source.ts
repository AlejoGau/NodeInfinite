import { createNodeCatalogSource } from '../../features/node-catalog/catalog-source';
import { fixtureCatalog } from './catalog';

/** Fuente del catálogo para los tests de interfaz: el fixture escrito a mano, no el catálogo real de nodes-core. */
export const fixtureCatalogSource = createNodeCatalogSource(async () => fixtureCatalog);
