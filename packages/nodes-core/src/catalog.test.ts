import { describe, expect, it } from 'vitest';

import { KNOWN_NODE_ICONS, createCatalogIndex, nodeCatalogSchema } from '@nodeinfinite/contracts';
import { buildCatalog } from '@nodeinfinite/node-sdk';

import { coreNodeTypes } from './index';

describe('catálogo de nodos básicos', () => {
  const catalog = buildCatalog(coreNodeTypes);

  it('se construye sin problemas', () => {
    expect(catalog.ok ? [] : catalog.error).toEqual([]);
  });

  it('coincide con catalog/node-types.json (regenerar con npm run catalog:update)', async () => {
    if (!catalog.ok) throw new Error('El catálogo no se pudo construir.');
    await expect(JSON.stringify(catalog.value, null, 2) + '\n').toMatchFileSnapshot(
      '../catalog/node-types.json',
    );
  });

  it('parsea con nodeCatalogSchema y tiene los 12 tipos con íconos conocidos', () => {
    if (!catalog.ok) throw new Error('El catálogo no se pudo construir.');
    const parsed = nodeCatalogSchema.parse(JSON.parse(JSON.stringify(catalog.value)));
    expect(parsed.nodeTypes).toHaveLength(12);
    const icons: readonly string[] = KNOWN_NODE_ICONS;
    for (const nodeType of parsed.nodeTypes) expect(icons).toContain(nodeType.display.icon);
    expect(
      [...(createCatalogIndex(parsed).byCategory().get('trigger') ?? [])].map((type) => type.type),
    ).toEqual(['core.manualTrigger', 'core.schedule', 'core.webhook']);
  });

  it('las salidas de webhook, httpRequest, merge y switch entran en el dialecto', () => {
    if (!catalog.ok) throw new Error('El catálogo no se pudo construir.');
    const byType = new Map(catalog.value.nodeTypes.map((nodeType) => [nodeType.type, nodeType]));
    const outputOf = (type: string) => {
      const output = byType.get(type)?.output;
      if (output?.kind !== 'static' || output.schema.type !== 'object')
        throw new Error(`${type} sin salida objeto`);
      return output.schema.properties;
    };
    expect(outputOf('core.webhook')['query']).toMatchObject({ type: 'object', properties: {} });
    expect(outputOf('core.httpRequest')['headers']).toMatchObject({ type: 'object', properties: {} });
    expect(outputOf('core.merge')['branches']).toMatchObject({
      type: 'object',
      properties: {},
      additionalProperties: {},
    });
    expect(outputOf('core.switch')['matchedCase']).toEqual({
      title: 'Caso que coincidió',
      description: 'El identificador del caso, o vacío si ninguno coincidió.',
    });
  });

  it('solo Enviar email y Pedido HTTP declaran política por defecto', () => {
    if (!catalog.ok) throw new Error('El catálogo no se pudo construir.');
    const withPolicy = catalog.value.nodeTypes
      .filter((nodeType) => nodeType.defaultPolicy)
      .map((type) => type.type);
    expect(withPolicy.sort()).toEqual(['core.httpRequest', 'core.sendEmail']);
  });
});
