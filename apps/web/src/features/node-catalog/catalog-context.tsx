import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import { NodeCatalogLoader, type NodeCatalogState } from './catalog-loader';
import type { NodeCatalogSource } from './catalog-source';

const NodeCatalogContext = createContext<NodeCatalogLoader | null>(null);

/** Carga el catálogo una vez para toda la pantalla. La fuente se toma al montar: cambiarla después no recarga. */
export function NodeCatalogProvider({
  source,
  children,
}: {
  source: NodeCatalogSource;
  children: ReactNode;
}) {
  const [loader] = useState(() => new NodeCatalogLoader(source));
  useEffect(() => {
    loader.load();
    return () => loader.dispose();
  }, [loader]);
  return <NodeCatalogContext.Provider value={loader}>{children}</NodeCatalogContext.Provider>;
}

export function useNodeCatalog(): NodeCatalogState {
  const loader = useContext(NodeCatalogContext);
  if (!loader) throw new Error('useNodeCatalog debe usarse dentro de <NodeCatalogProvider>');
  return useSyncExternalStore(loader.subscribe, loader.getSnapshot, loader.getSnapshot);
}
