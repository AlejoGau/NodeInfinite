import { err, ok, type NodeCatalog, type Result } from '@nodeinfinite/contracts';

import { buildCatalog, type CatalogBuildIssue } from './catalog';
import type { AnyNodeType } from './define-node';

function versionKey(type: string, version: number): string {
  return `${type}@${version}`;
}

/** Los tipos de nodo que conoce un proceso (motor o api). Inmutable: se arma una vez, al arrancar. */
export class NodeRegistry {
  private readonly byVersion: ReadonlyMap<string, AnyNodeType>;
  private readonly latestByType: ReadonlyMap<string, AnyNodeType>;

  private constructor(
    private readonly definitions: readonly AnyNodeType[],
    private readonly builtCatalog: NodeCatalog,
  ) {
    const byVersion = new Map<string, AnyNodeType>();
    const latestByType = new Map<string, AnyNodeType>();
    for (const definition of definitions) {
      byVersion.set(versionKey(definition.type, definition.version), definition);
      const current = latestByType.get(definition.type);
      if (!current || definition.version > current.version) latestByType.set(definition.type, definition);
    }
    this.byVersion = byVersion;
    this.latestByType = latestByType;
  }

  /** Falla con los mismos problemas que buildCatalog: un registro siempre tiene un catálogo válido. */
  static create(definitions: readonly AnyNodeType[]): Result<NodeRegistry, CatalogBuildIssue[]> {
    const catalog = buildCatalog(definitions);
    if (!catalog.ok) return err(catalog.error);
    return ok(new NodeRegistry(Object.freeze([...definitions]), catalog.value));
  }

  get(type: string, version: number): AnyNodeType | undefined {
    return this.byVersion.get(versionKey(type, version));
  }

  latest(type: string): AnyNodeType | undefined {
    return this.latestByType.get(type);
  }

  list(): readonly AnyNodeType[] {
    return this.definitions;
  }

  /** Se calcula una vez; es lo que va a servir GET /catalog/node-types. */
  catalog(): NodeCatalog {
    return this.builtCatalog;
  }
}
