import { describe, expect, it } from 'vitest';

import { analyzeTemplate, EXPRESSION_ROOTS } from './analyze';
import { getCompletions } from './completions';
import { describeTemplate } from './describe';
import { evaluateTemplate, type EvaluationContext } from './evaluate';
import { EXPRESSION_FUNCTION_NAMES } from './functions/index';
import { renameNodeKey } from './rename';
import { parseTemplate } from './template';

/** Generador congruencial propio (constantes de Numerical Recipes): mismo resultado en cada corrida. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Pedazos de plantilla, válidos e inválidos, para que las combinaciones toquen todos los caminos. */
const FRAGMENTS = [
  '{{',
  '}}',
  '{{ ',
  ' }}',
  '\\{{',
  '{',
  '}',
  ' ',
  'texto ',
  '\n',
  'nodes',
  'nodes.a',
  '.output',
  '.status',
  '.x',
  '[0]',
  '["a"]',
  "['b']",
  '[',
  ']',
  '(',
  ')',
  ',',
  '.',
  '?.',
  'vars',
  'vars.lista',
  'execution.id',
  'loop.item',
  'desconocido',
  ...EXPRESSION_FUNCTION_NAMES.map((name) => `${name}(`),
  '+',
  '-',
  '*',
  '/',
  '%',
  '==',
  '!=',
  '<',
  '<=',
  '>',
  '>=',
  '??',
  '?',
  ':',
  'and',
  'or',
  'not',
  '&&',
  '||',
  '!',
  '===',
  '=',
  '@',
  '#',
  '0',
  '1',
  '2.5',
  '1e',
  '99999999999999999999',
  'true',
  'false',
  'null',
  "'a'",
  '"b"',
  "'",
  '"',
  "'}}'",
  '\\',
  "'\\n'",
  "'\\q'",
  '"2026-11-26T12:00:00Z"',
  "'dd/MM/yyyy'",
  "'UTC'",
  '😀',
  'ñ',
];

function randomTemplate(random: () => number): string {
  const length = Math.floor(random() * 24);
  let template = '';
  for (let index = 0; index < length; index++) {
    template += FRAGMENTS[Math.floor(random() * FRAGMENTS.length)] ?? '';
  }
  return template;
}

const context: EvaluationContext = {
  roots: {
    nodes: { a: { output: { x: [1, 'a', null] }, status: 'succeeded' } },
    vars: { lista: [1, 2, 3] },
    execution: { id: 'exe_1', startedAt: '2026-11-26T12:00:00.000Z', test: true },
    process: { id: 'proc_1', name: 'Turnos' },
  },
  now: '2026-11-26T12:00:00.000Z',
  timezone: 'America/Argentina/Buenos_Aires',
  locale: 'es-AR',
};

const TEMPLATE_COUNT = 2_000;

describe('robustez', () => {
  const random = createRandom(20_261_126);
  const templates = Array.from({ length: TEMPLATE_COUNT }, () => randomTemplate(random));

  it('el generador es determinista', () => {
    const again = createRandom(20_261_126);
    expect(Array.from({ length: 5 }, () => randomTemplate(again))).toEqual(templates.slice(0, 5));
  });

  it(`${TEMPLATE_COUNT} plantillas pseudoaleatorias: parseTemplate nunca lanza y evaluateTemplate siempre termina`, () => {
    let evaluated = 0;
    for (const template of templates) {
      const parsed = parseTemplate(template);
      const result = evaluateTemplate(parsed, context);
      expect(typeof result.ok).toBe('boolean');
      evaluated++;
    }
    expect(evaluated).toBe(TEMPLATE_COUNT);
  });

  it('las plantillas generadas cubren tanto válidas como inválidas', () => {
    const valid = templates.filter(
      (template) => parseTemplate(template).issues.length === 0 && template.includes('{{'),
    );
    const invalid = templates.filter((template) => parseTemplate(template).issues.length > 0);
    expect(valid.length).toBeGreaterThan(50);
    expect(invalid.length).toBeGreaterThan(50);
  });

  it('el análisis, los chips, el renombre y el autocompletado tampoco lanzan', () => {
    const options = { knownRoots: EXPRESSION_ROOTS, allowedRoots: EXPRESSION_ROOTS };
    const provider = {
      roots: EXPRESSION_ROOTS,
      functions: EXPRESSION_FUNCTION_NAMES,
      nodeKeys: () => [{ key: 'a', label: 'A' }],
      fields: () => [{ name: 'x' }],
    };
    for (const template of templates) {
      const parsed = parseTemplate(template);
      expect(() => analyzeTemplate(parsed, options)).not.toThrow();
      expect(() => describeTemplate(parsed)).not.toThrow();
      expect(() => renameNodeKey(template, 'a', 'b')).not.toThrow();
      const cursor = Math.floor(random() * (template.length + 1));
      expect(() => getCompletions(template, cursor, provider)).not.toThrow();
    }
  });

  it('renombrar y volver deja la plantilla igual', () => {
    for (const template of templates) {
      if (template.includes('nodes.b') || template.includes('"b"') || template.includes("'b'")) continue;
      const there = renameNodeKey(template, 'a', 'b');
      expect(renameNodeKey(there.source, 'b', 'a').source).toBe(template);
    }
  });
});
