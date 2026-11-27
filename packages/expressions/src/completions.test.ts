import { describe, expect, it } from 'vitest';

import { EXPRESSION_ROOTS } from './analyze';
import { getCompletions, type CompletionProvider } from './completions';

const provider: CompletionProvider = {
  roots: EXPRESSION_ROOTS.filter((root) => root !== 'loop'),
  functions: ['upper', 'lower', 'now', 'length'],
  nodeKeys: () => [
    { key: 'recibir_turno', label: 'Recibir turno', detail: 'a 1 paso' },
    { key: 'revisar_agenda', label: 'Revisar agenda' },
  ],
  fields: (key, path) => {
    if (key !== 'recibir_turno') return [];
    if (path.length === 0) {
      return [
        { name: 'cliente', label: 'Cliente' },
        { name: 'items', label: 'Ítems', detail: 'lista' },
        { name: 'con espacio' },
      ];
    }
    if (path.length === 1 && path[0] === 'cliente')
      return [{ name: 'email', label: 'Email' }, { name: 'nombre' }];
    if (path.length === 2 && path[0] === 'items' && path[1] === 0) return [{ name: 'precio' }];
    return [];
  },
};

/** El cursor va donde está la barra vertical, que se saca del texto. */
function complete(templateWithCursor: string) {
  const cursor = templateWithCursor.indexOf('|');
  const source = templateWithCursor.replace('|', '');
  return getCompletions(source, cursor, provider);
}

const labels = (template: string) => complete(template)?.items.map((item) => item.label);

describe('getCompletions', () => {
  it('al empezar un identificador: raíces y funciones', () => {
    expect(complete('{{ | }}')).toEqual({
      replaceFrom: 3,
      replaceTo: 3,
      items: [
        { kind: 'root', label: 'nodes', insertText: 'nodes' },
        { kind: 'root', label: 'vars', insertText: 'vars' },
        { kind: 'root', label: 'execution', insertText: 'execution' },
        { kind: 'root', label: 'process', insertText: 'process' },
        { kind: 'function', label: 'upper', insertText: 'upper(' },
        { kind: 'function', label: 'lower', insertText: 'lower(' },
        { kind: 'function', label: 'now', insertText: 'now()' },
        { kind: 'function', label: 'length', insertText: 'length(' },
      ],
    });
  });

  it('filtra por lo escrito, sin distinguir mayúsculas, y reemplaza la palabra entera', () => {
    expect(complete('{{ Nod|x }}')).toEqual({
      replaceFrom: 3,
      replaceTo: 7,
      items: [{ kind: 'root', label: 'nodes', insertText: 'nodes' }],
    });
    // Filtra por lo que está antes del cursor.
    expect(labels('{{ No|des }}')).toEqual(['nodes', 'now']);
    expect(labels('{{ l| }}')).toEqual(['lower', 'length']);
  });

  it('después de un operador, una coma o un paréntesis también empieza un identificador', () => {
    expect(labels('{{ 1 + v| }}')).toEqual(['vars']);
    expect(labels('{{ upper(| }}')).toContain('nodes');
    expect(labels('{{ f(a, p| }}')).toEqual(['process']);
    expect(labels('{{ a and n| }}')).toEqual(['nodes', 'now']);
    expect(labels('{{ a && n| }}')).toEqual(['nodes', 'now']);
  });

  it('después de "nodes.": las claves, con su label y detalle', () => {
    expect(complete('{{ nodes.| }}')).toEqual({
      replaceFrom: 9,
      replaceTo: 9,
      items: [
        { kind: 'node', label: 'Recibir turno', insertText: 'recibir_turno', detail: 'a 1 paso' },
        { kind: 'node', label: 'Revisar agenda', insertText: 'revisar_agenda' },
      ],
    });
    expect(complete('{{ nodes.rec| }}')?.items.map((item) => item.insertText)).toEqual(['recibir_turno']);
  });

  it('después de "nodes.<clave>.": output y status', () => {
    expect(complete('{{ nodes.recibir_turno.| }}')?.items).toEqual([
      { kind: 'nodeProperty', label: 'output', insertText: 'output' },
      { kind: 'nodeProperty', label: 'status', insertText: 'status' },
    ]);
    expect(labels('{{ nodes["recibir_turno"].s| }}')).toEqual(['status']);
  });

  it('después de "nodes.<clave>.output." y más campos', () => {
    expect(complete('{{ nodes.recibir_turno.output.| }}')?.items).toEqual([
      { kind: 'field', label: 'Cliente', insertText: 'cliente' },
      { kind: 'field', label: 'Ítems', insertText: 'items', detail: 'lista' },
    ]);
    expect(labels('{{ nodes.recibir_turno.output.cliente.| }}')).toEqual(['Email', 'nombre']);
    expect(labels('{{ nodes.recibir_turno.output.items[0].| }}')).toEqual(['precio']);
    expect(labels("{{ nodes.recibir_turno.output['cliente'].e| }}")).toEqual(['Email']);
  });

  it('después de .status o de un campo sin hijos no hay sugerencias', () => {
    expect(complete('{{ nodes.recibir_turno.status.| }}')?.items).toEqual([]);
    expect(complete('{{ nodes.otro.output.| }}')?.items).toEqual([]);
  });

  it('los miembros fijos de execution y process', () => {
    expect(labels('{{ execution.| }}')).toEqual(['id', 'startedAt', 'test']);
    expect(labels('{{ process.n| }}')).toEqual(['name']);
    expect(labels('{{ loop.| }}')).toEqual([]);
    expect(labels('{{ vars.| }}')).toEqual([]);
  });

  it('funciona en una interpolación sin cerrar, mientras se escribe', () => {
    expect(labels('Hola {{ nodes.recibir_turno.out|')).toEqual(['output']);
  });

  it('null fuera de las llaves', () => {
    expect(complete('Hola | {{ a }}')).toBeNull();
    expect(complete('|{{ a }}')).toBeNull();
    expect(complete('{{ a }}|')).toBeNull();
    expect(complete('\\{{ | }}')).toBeNull();
    expect(getCompletions('{{ a }}', 99, provider)).toBeNull();
  });

  it('sin sugerencias dentro de un texto, después de un número o de un operando completo', () => {
    expect(complete("{{ 'nod| }}")?.items).toEqual([]);
    expect(complete('{{ 12| }}')?.items).toEqual([]);
    expect(complete('{{ a | }}')?.items).toEqual([]);
    expect(complete('{{ upper(x).| }}')?.items).toEqual([]);
  });

  it('en la segunda interpolación, con los offsets de la plantilla completa', () => {
    expect(complete('{{ a }} y {{ nodes.re| }}')).toMatchObject({ replaceFrom: 19, replaceTo: 21 });
  });
});
