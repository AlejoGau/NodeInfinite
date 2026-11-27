import { describe, expect, it } from 'vitest';

import { chainFlow, fixtureCatalogIndex } from './test-fixtures';
import { createFlowValidator, validateFlow } from './validate';

describe('rendimiento de validateFlow', () => {
  it('500 nodos en cadena, con 2 expresiones cada uno, se validan completos en menos de 1 000 ms', () => {
    const definition = chainFlow(500, 2);
    const options = { catalog: fixtureCatalogIndex, mode: 'draft' } as const;
    // Una pasada de calentamiento: el JIT no es lo que se mide.
    validateFlow(chainFlow(20, 2), options);

    const started = performance.now();
    const result = validateFlow(definition, options);
    const elapsed = performance.now() - started;

    expect(result.diagnostics).toEqual([]);
    expect(elapsed).toBeLessThan(1000);
  });

  it('con el validador incremental, volver a validar sin cambios es más barato que la primera vez', () => {
    const definition = chainFlow(500, 2);
    const validator = createFlowValidator({ catalog: fixtureCatalogIndex, mode: 'draft' });
    const firstStart = performance.now();
    validator.validate(definition);
    const first = performance.now() - firstStart;
    const secondStart = performance.now();
    validator.validate({ ...definition });
    const second = performance.now() - secondStart;
    expect(second).toBeLessThan(Math.max(first, 50));
  });
});
