import { err, nodeCatalogSchema, ok, type NodeCatalog, type Result } from '@nodeinfinite/contracts';

export type CatalogLoadError =
  | { readonly code: 'CATALOG_UNAVAILABLE' }
  | { readonly code: 'CATALOG_INVALID'; readonly issueCount: number };

/** De dónde sale el catálogo de nodos: hoy un JSON generado, mañana GET /catalog/node-types (docs/12 §9.3). */
export interface NodeCatalogSource {
  load(signal?: AbortSignal): Promise<Result<NodeCatalog, CatalogLoadError>>;
}

/** Para tests y para la futura fuente HTTP: parsea con nodeCatalogSchema lo que devuelve `load`. */
export function createNodeCatalogSource(load: () => Promise<unknown>): NodeCatalogSource {
  return {
    async load(signal) {
      let raw: unknown;
      try {
        raw = await load();
      } catch {
        return err({ code: 'CATALOG_UNAVAILABLE' });
      }
      if (signal?.aborted) return err({ code: 'CATALOG_UNAVAILABLE' });
      const parsed = nodeCatalogSchema.safeParse(raw);
      return parsed.success
        ? ok(parsed.data)
        : err({ code: 'CATALOG_INVALID', issueCount: parsed.error.issues.length });
    },
  };
}
