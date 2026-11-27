import { describe, expect, it } from 'vitest';

import { analyzeTemplate, type ExprNode } from '@nodeinfinite/expressions';
import { checkNodeContract } from '@nodeinfinite/node-sdk';

import { coreNodeTypes } from './index';

/** Los nombres de `parameters.<nombre>` que usa una expresión. */
function parameterNames(node: ExprNode, names: Set<string>): Set<string> {
  switch (node.kind) {
    case 'member':
      if (node.object.kind === 'identifier' && node.object.name === 'parameters') names.add(node.property);
      parameterNames(node.object, names);
      break;
    case 'index':
      parameterNames(node.object, names);
      parameterNames(node.index, names);
      break;
    case 'list':
      node.items.forEach((item) => parameterNames(item, names));
      break;
    case 'call':
      node.args.forEach((arg) => parameterNames(arg, names));
      break;
    case 'unary':
      parameterNames(node.operand, names);
      break;
    case 'binary':
      parameterNames(node.left, names);
      parameterNames(node.right, names);
      break;
    case 'conditional':
      parameterNames(node.test, names);
      parameterNames(node.consequent, names);
      parameterNames(node.alternate, names);
      break;
    case 'literal':
    case 'identifier':
      break;
  }
  return names;
}

describe('contrato de los nodos básicos', () => {
  it('son 12 tipos distintos', () => {
    expect(new Set(coreNodeTypes.map((definition) => definition.type)).size).toBe(12);
  });

  describe.each(coreNodeTypes.map((definition) => [definition.type, definition] as const))(
    '%s',
    (_type, definition) => {
      it('cumple el contrato', () => {
        expect(checkNodeContract(definition)).toEqual([]);
      });

      it('su businessSummary analiza sin problemas y solo usa parámetros que existen', () => {
        const analysis = analyzeTemplate(definition.display.businessSummary, {
          knownRoots: ['parameters'],
          allowedRoots: ['parameters'],
        });
        expect(analysis.issues).toEqual([]);

        const used = new Set<string>();
        for (const part of analysis.parsed.parts) {
          if (part.kind === 'interpolation' && part.expression) parameterNames(part.expression, used);
        }
        const declared = Object.keys(definition.parameters.shape);
        for (const name of used) expect(declared).toContain(name);
      });
    },
  );
});
