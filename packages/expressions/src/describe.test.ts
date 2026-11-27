import { describe, expect, it } from 'vitest';

import { describeTemplate } from './describe';
import { parseTemplate } from './template';

const describeSource = (template: string) => describeTemplate(parseTemplate(template));

describe('describeTemplate', () => {
  it('texto, referencia, expresión e inválida', () => {
    expect(
      describeSource('Hola {{ nodes.a.output.nombre }}, {{ upper(nodes.a.output.x) }} {{ a + }}'),
    ).toEqual([
      { kind: 'text', text: 'Hola ' },
      {
        kind: 'reference',
        source: 'nodes.a.output.nombre',
        span: { start: 5, end: 32 },
        reference: {
          key: 'a',
          keySpan: { start: 14, end: 15 },
          keyNotation: 'dot',
          property: 'output',
          path: [{ kind: 'field', name: 'nombre' }],
          span: { start: 8, end: 29 },
        },
      },
      { kind: 'text', text: ', ' },
      {
        kind: 'expression',
        source: 'upper(nodes.a.output.x)',
        span: { start: 34, end: 63 },
        references: [expect.objectContaining({ key: 'a', path: [{ kind: 'field', name: 'x' }] })],
      },
      { kind: 'text', text: ' ' },
      { kind: 'invalid', source: 'a +', span: { start: 64, end: 73 } },
    ]);
  });

  it('.status y nodes["clave"] también son referencias completas', () => {
    expect(describeSource('{{ nodes.a.status }}')[0]).toMatchObject({
      kind: 'reference',
      reference: { property: 'status' },
    });
    expect(describeSource('{{ nodes["a"].output }}')[0]).toMatchObject({
      kind: 'reference',
      reference: { keyNotation: 'bracket' },
    });
    expect(describeSource('{{ (nodes.a.output) }}')[0]).toMatchObject({ kind: 'reference' });
  });

  it('una referencia incompleta o con un camino dinámico es una expresión', () => {
    expect(describeSource('{{ nodes.a }}')[0]).toMatchObject({ kind: 'expression' });
    expect(describeSource('{{ nodes.a.output[vars.i] }}')[0]).toMatchObject({ kind: 'expression' });
  });

  it('dos referencias, o una con algo más, son una expresión', () => {
    expect(describeSource('{{ nodes.a.output ?? nodes.b.output }}')[0]).toMatchObject({
      kind: 'expression',
      references: [expect.objectContaining({ key: 'a' }), expect.objectContaining({ key: 'b' })],
    });
    expect(describeSource('{{ nodes.a.output.x + 1 }}')[0]).toMatchObject({ kind: 'expression' });
  });

  it('una expresión sin referencias a nodos', () => {
    expect(describeSource('{{ execution.id }}')).toEqual([
      { kind: 'expression', source: 'execution.id', references: [], span: { start: 0, end: 18 } },
    ]);
  });

  it('el texto llega sin escapes', () => {
    expect(describeSource('\\{{ literal }}')).toEqual([{ kind: 'text', text: '{{ literal }}' }]);
  });

  it('una interpolación sin cerrar es inválida', () => {
    expect(describeSource('a {{ nodes.a.output')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'invalid', source: 'nodes.a.output', span: { start: 2, end: 19 } },
    ]);
  });
});
