import {
  EXPRESSION_SYNTAX_REASONS,
  FLOW_DIAGNOSTIC_CODES,
  MAX_EXPRESSION_TEMPLATE_LENGTH,
} from '@nodeinfinite/contracts';
import { DEFAULT_EXPRESSION_LIMITS, SYNTAX_REASONS } from '@nodeinfinite/expressions';
import { describe, expect, it } from 'vitest';

import { DIAGNOSTIC_SEVERITY } from './severity';

describe('consistencia entre contracts, expressions y flow-rules', () => {
  it('EXPRESSION_SYNTAX_REASONS de contracts es igual a SYNTAX_REASONS de expressions', () => {
    expect([...EXPRESSION_SYNTAX_REASONS]).toEqual([...SYNTAX_REASONS]);
  });

  it('MAX_EXPRESSION_TEMPLATE_LENGTH es igual a maxTemplateLength', () => {
    expect(MAX_EXPRESSION_TEMPLATE_LENGTH).toBe(DEFAULT_EXPRESSION_LIMITS.maxTemplateLength);
  });

  it('DIAGNOSTIC_SEVERITY tiene exactamente las claves de FLOW_DIAGNOSTIC_CODES', () => {
    expect(Object.keys(DIAGNOSTIC_SEVERITY).sort()).toEqual([...FLOW_DIAGNOSTIC_CODES].sort());
  });
});
