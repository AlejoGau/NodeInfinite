import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';

/** Dónde se guarda el documento de un flujo. Hoy IndexedDB; con servidor, el proveedor de colaboración. */
export type FlowPersistence = { readonly whenSynced: Promise<unknown>; destroy(): void | Promise<void> };
/** null: no hay almacenamiento (modo privado, jsdom); el flujo funciona en memoria. */
export type FlowPersistenceFactory = (documentName: string, doc: Y.Doc) => FlowPersistence | null;

/** IndexedDB del navegador, con el nombre "nodeinfinite:process:<processId>:flow". */
export const indexedDbFlowPersistence: FlowPersistenceFactory = (documentName, doc) => {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const provider = new IndexeddbPersistence(`nodeinfinite:${documentName}`, doc);
    return { whenSynced: provider.whenSynced, destroy: () => provider.destroy() };
  } catch {
    return null;
  }
};

/** Sin disco: ya está sincronizado. Para tests. */
export const memoryFlowPersistence: FlowPersistenceFactory = () => ({
  whenSynced: Promise.resolve(),
  destroy: () => {},
});
