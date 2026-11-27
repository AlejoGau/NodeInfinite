import { describe, expect, it } from 'vitest';

import { renameNodeKey } from './rename';

describe('renameNodeKey', () => {
  it('con punto', () => {
    expect(renameNodeKey('Hola {{ nodes.recibir.output.nombre }}', 'recibir', 'recibir_turno')).toEqual({
      source: 'Hola {{ nodes.recibir_turno.output.nombre }}',
      replacements: 1,
      skippedInterpolations: 0,
    });
  });

  it('con corchetes y las dos comillas, conservando cada comilla', () => {
    expect(
      renameNodeKey('{{ nodes["recibir"].output }} {{ nodes[\'recibir\'].status }}', 'recibir', 'turno'),
    ).toEqual({
      source: '{{ nodes["turno"].output }} {{ nodes[\'turno\'].status }}',
      replacements: 2,
      skippedInterpolations: 0,
    });
  });

  it('varias apariciones, también dentro de la misma interpolación', () => {
    const template = '{{ nodes.a.output.x + nodes.a.output.y }} y {{ upper(nodes.a.output.z) }}';
    expect(renameNodeKey(template, 'a', 'bb')).toEqual({
      source: '{{ nodes.bb.output.x + nodes.bb.output.y }} y {{ upper(nodes.bb.output.z) }}',
      replacements: 3,
      skippedInterpolations: 0,
    });
  });

  it('renombrar recibir no toca recibir_turno, y al revés', () => {
    const template =
      '{{ nodes.recibir.output }} {{ nodes.recibir_turno.output }} {{ nodes["recibir_turno_2"].output }}';
    expect(renameNodeKey(template, 'recibir', 'x').source).toBe(
      '{{ nodes.x.output }} {{ nodes.recibir_turno.output }} {{ nodes["recibir_turno_2"].output }}',
    );
    expect(renameNodeKey(template, 'recibir_turno', 'x').source).toBe(
      '{{ nodes.recibir.output }} {{ nodes.x.output }} {{ nodes["recibir_turno_2"].output }}',
    );
  });

  it('deja intactos los textos entre comillas y el texto fuera de las llaves', () => {
    const template = "nodes.a.output {{ 'nodes.a.output' + nodes.a.output }} \\{{ nodes.a.output }}";
    expect(renameNodeKey(template, 'a', 'b')).toEqual({
      source: "nodes.a.output {{ 'nodes.a.output' + nodes.b.output }} \\{{ nodes.a.output }}",
      replacements: 1,
      skippedInterpolations: 0,
    });
  });

  it('saltea y cuenta las interpolaciones rotas', () => {
    const template =
      '{{ nodes.a.output + }} {{ nodes.a.output }} {{ nodes.a.output == 1 == 2 }} {{ nodes.a.output';
    expect(renameNodeKey(template, 'a', 'b')).toEqual({
      source: '{{ nodes.a.output + }} {{ nodes.b.output }} {{ nodes.a.output == 1 == 2 }} {{ nodes.a.output',
      replacements: 1,
      skippedInterpolations: 3,
    });
  });

  it('no toca otras raíces ni accesos que no son claves', () => {
    const template = '{{ vars.a }} {{ nodes.b.output.a }} {{ nodes[a].output }}';
    expect(renameNodeKey(template, 'a', 'z')).toEqual({
      source: template,
      replacements: 0,
      skippedInterpolations: 0,
    });
  });

  it('una clave nueva que no es identificador pasa a corchetes', () => {
    expect(renameNodeKey('{{ nodes . a.output }} {{ nodes["a"].output }}', 'a', 'otra-clave').source).toBe(
      '{{ nodes["otra-clave"].output }} {{ nodes["otra-clave"].output }}',
    );
  });

  it('escapa la comilla de la clave nueva dentro de corchetes', () => {
    expect(renameNodeKey("{{ nodes['a'].output }}", 'a', "it's").source).toBe("{{ nodes['it\\'s'].output }}");
  });

  it('renombra también en una plantilla más larga que el límite de análisis', () => {
    const template = `{{ nodes.a.output }}${' '.repeat(10_000)}`;
    expect(renameNodeKey(template, 'a', 'b').replacements).toBe(1);
  });

  it('sin interpolaciones no cambia nada', () => {
    expect(renameNodeKey('texto fijo', 'a', 'b')).toEqual({
      source: 'texto fijo',
      replacements: 0,
      skippedInterpolations: 0,
    });
  });
});
