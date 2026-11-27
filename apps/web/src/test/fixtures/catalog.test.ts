import { NODE_CATEGORIES, nodeCatalogSchema, type ParameterSchema } from '@nodeinfinite/contracts';
import { describe, expect, it } from 'vitest';

import { fixtureCatalog, fixtureCatalogIndex } from './catalog';

/** Recorre todos los campos de un schema, con su camino: "rules.items.left". */
function* fields(schema: ParameterSchema, path: string): Generator<readonly [string, ParameterSchema]> {
  if (schema.type === 'object') {
    for (const [name, child] of Object.entries(schema.properties)) {
      yield [`${path}${name}`, child];
      yield* fields(child, `${path}${name}.`);
    }
  } else if (schema.type === 'array') {
    yield* fields(schema.items, `${path}items.`);
  }
}

describe('fixtureCatalog', () => {
  it('parsea con nodeCatalogSchema sin perder nada', () => {
    expect(nodeCatalogSchema.parse(fixtureCatalog)).toEqual(fixtureCatalog);
  });

  it('es un dato: sobrevive a JSON.stringify igual que el catálogo generado', () => {
    expect(JSON.parse(JSON.stringify(fixtureCatalog))).toEqual(fixtureCatalog);
  });

  it('tiene los seis tipos, en el orden de buildCatalog', () => {
    expect(fixtureCatalog.nodeTypes.map((nodeType) => nodeType.type)).toEqual([
      'core.manualTrigger',
      'core.sendEmail',
      'core.condition',
      'core.switch',
      'core.wait',
      'core.setFields',
    ]);
    const categoryOrder = fixtureCatalog.nodeTypes.map((nodeType) =>
      NODE_CATEGORIES.indexOf(nodeType.category),
    );
    expect(categoryOrder).toEqual([...categoryOrder].sort((a, b) => a - b));
  });

  it('cumple las reglas del contrato que verifica checkNodeContract', () => {
    for (const nodeType of fixtureCatalog.nodeTypes) {
      const { keywords } = nodeType.display;
      expect(keywords.length, nodeType.type).toBeGreaterThanOrEqual(3);
      expect(new Set(keywords).size, nodeType.type).toBe(keywords.length);
      expect(
        keywords.every((keyword) => keyword === keyword.toLowerCase()),
        nodeType.type,
      ).toBe(true);

      const untitled = [...fields(nodeType.parameters, '')]
        .filter(([, field]) => !field.title)
        .map(([path]) => path);
      expect(untitled, nodeType.type).toEqual([]);
    }
  });

  it('el índice ofrece la última versión de cada tipo', () => {
    expect(fixtureCatalogIndex.listLatest()).toHaveLength(6);
    expect(fixtureCatalogIndex.latest('core.switch')?.outputs).toMatchObject({
      kind: 'fromParameter',
      prefix: 'case:',
      nameField: 'id',
      labelField: 'label',
    });
    expect(fixtureCatalogIndex.byCategory().get('human')).toEqual([]);
  });

  it('los ids de los casos del Switch se generan solos y no se muestran', () => {
    const cases = fixtureCatalogIndex.latest('core.switch')?.parameters.properties.cases;
    expect(
      cases?.type === 'array' && cases.items.type === 'object' && cases.items.properties.id,
    ).toMatchObject({
      'x-ui': { widget: 'hidden', autoId: true },
    });
  });

  it('Enviar email pide la credencial smtp y trae su política por defecto', () => {
    const sendEmail = fixtureCatalogIndex.getNodeType('core.sendEmail', 1);
    expect(sendEmail?.credentials).toEqual([{ name: 'smtp', type: 'smtp', required: true }]);
    expect(sendEmail?.defaultPolicy?.onError).toBe('fail');
  });
});
