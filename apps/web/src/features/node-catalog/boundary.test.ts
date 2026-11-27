import { describe, expect, it } from 'vitest';

/**
 * El front no importa código de nodos (docs/12-vista-tecnica.md §2, D2). ESLint no ve los import() dinámicos: este test
 * recorre el código de apps/web/src y falla si encuentra node-sdk, un subpath de nodes-core que no sea el catálogo, o
 * el catálogo fuera de su único archivo.
 */
const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const THIS_FILE = '/src/features/node-catalog/boundary.test.ts';
const CATALOG_FILE = '/src/features/node-catalog/local-catalog-source.ts';
const SDK = ['@nodeinfinite', 'node-sdk'].join('/');
const NODES_CORE = /@nodeinfinite\/nodes-core(\/[\w./-]*)?/g;
const CATALOG_SUBPATH = '/catalog.json';
const CATALOG_IMPORT = `@nodeinfinite/nodes-core${CATALOG_SUBPATH}`;

function violations(path: string, source: string): string[] {
  const found: string[] = [];
  if (source.includes(SDK)) found.push(`${path}: menciona ${SDK}`);
  for (const match of source.matchAll(NODES_CORE)) {
    if (match[1] !== CATALOG_SUBPATH) found.push(`${path}: importa ${match[0]}`);
  }
  if (source.includes('catalog.json') && path !== CATALOG_FILE) {
    found.push(`${path}: usa el catálogo fuera de ${CATALOG_FILE}`);
  }
  return found;
}

describe('límites del front', () => {
  it('recorre el código de la app, incluido el archivo del catálogo', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(sources[CATALOG_FILE]).toContain(CATALOG_IMPORT);
  });

  it('nadie importa node-sdk ni código de nodes-core; el catálogo, solo local-catalog-source.ts', () => {
    const found = Object.entries(sources)
      .filter(([path]) => path !== THIS_FILE)
      .flatMap(([path, source]) => violations(path, source));
    expect(found).toEqual([]);
  });

  it('detecta las violaciones', () => {
    const core = ['@nodeinfinite', 'nodes-core'].join('/');
    expect(violations('/src/x.ts', `import('${SDK}')`)).toHaveLength(1);
    expect(violations('/src/x.ts', `import { coreNodeTypes } from '${core}';`)).toHaveLength(1);
    expect(violations('/src/x.ts', `await import('${core}/src/index')`)).toHaveLength(1);
    expect(violations('/src/x.ts', `await import('${CATALOG_IMPORT}')`)).toHaveLength(1);
    expect(violations(CATALOG_FILE, `await import('${CATALOG_IMPORT}')`)).toEqual([]);
  });
});
