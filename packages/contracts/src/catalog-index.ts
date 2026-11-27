import { NODE_CATEGORIES, type CatalogNodeType, type NodeCatalog, type NodeCategory } from './node-catalog';

export interface CatalogLookup {
  getNodeType(type: string, version: number): CatalogNodeType | undefined;
}
export interface CatalogIndex extends CatalogLookup {
  readonly hash: string;
  /** La versión más alta de un tipo. */
  latest(type: string): CatalogNodeType | undefined;
  /** Solo la última versión de cada tipo, en el orden del catálogo: lo que se ofrece para agregar. */
  listLatest(): readonly CatalogNodeType[];
  /** listLatest agrupado, en el orden de NODE_CATEGORIES; incluye las categorías vacías. */
  byCategory(): ReadonlyMap<NodeCategory, readonly CatalogNodeType[]>;
}

function versionKey(type: string, version: number): string {
  return `${type}@${version}`;
}

/**
 * Sin reglas: solo índices calculados una vez.
 *
 * Si un `type` + `version` se repite (buildCatalog no lo permite, pero el catálogo puede venir de afuera), gana el
 * primero. `listLatest` ubica cada tipo donde aparece por primera vez en el catálogo.
 */
export function createCatalogIndex(catalog: NodeCatalog): CatalogIndex {
  const byVersion = new Map<string, CatalogNodeType>();
  const latestByType = new Map<string, CatalogNodeType>();

  for (const nodeType of catalog.nodeTypes) {
    const key = versionKey(nodeType.type, nodeType.version);
    if (byVersion.has(key)) continue;
    byVersion.set(key, nodeType);

    const current = latestByType.get(nodeType.type);
    if (!current || nodeType.version > current.version) latestByType.set(nodeType.type, nodeType);
  }

  const latestList: readonly CatalogNodeType[] = Object.freeze([...latestByType.values()]);
  const groups: ReadonlyMap<NodeCategory, readonly CatalogNodeType[]> = new Map(
    NODE_CATEGORIES.map((category) => [
      category,
      Object.freeze(latestList.filter((nodeType) => nodeType.category === category)),
    ]),
  );

  return {
    hash: catalog.hash,
    getNodeType: (type, version) => byVersion.get(versionKey(type, version)),
    latest: (type) => latestByType.get(type),
    listLatest: () => latestList,
    byCategory: () => groups,
  };
}
