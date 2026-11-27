import { describe, expect, it } from 'vitest';

import { evaluateTemplate, type EvaluationContext } from './evaluate';
import { parseTemplate } from './template';
import type { ReadonlyJson } from './values';

const baseContext = { now: '2026-11-26T12:00:00.000Z', timezone: 'UTC', locale: 'es-AR' } as const;

function evaluateWith(roots: Record<string, unknown>, template: string, as?: 'text') {
  const context: EvaluationContext = { ...baseContext, roots: roots as Record<string, ReadonlyJson> };
  return evaluateTemplate(parseTemplate(template), context, as === undefined ? {} : { as });
}

const plainRoots = { vars: { nombre: 'Ana', lista: [1, 2] }, nodes: { a: { output: { x: 1 } } } };

describe('seguridad: prototipos', () => {
  it.each([
    '{{ vars.constructor }}',
    '{{ vars.__proto__ }}',
    '{{ vars.prototype }}',
    '{{ vars.toString }}',
    '{{ vars.hasOwnProperty }}',
    '{{ vars.constructor.constructor }}',
    "{{ vars['constructor'] }}",
    "{{ vars['__proto__'] }}",
    '{{ vars.lista.constructor }}',
    '{{ vars.lista.map }}',
    '{{ vars.nombre.constructor }}',
    '{{ [].constructor }}',
    "{{ 'x'.toString }}",
    '{{ nodes.a.output.constructor.prototype }}',
  ])('%s da null', (template) => {
    expect(evaluateWith(plainRoots, template)).toEqual({ ok: true, value: null });
  });

  it('__proto__, constructor y prototype dan null aunque el objeto los tenga como propios', () => {
    const ownForbidden = JSON.parse(
      '{"__proto__": {"x": 1}, "constructor": 2, "prototype": 3, "ok": 4}',
    ) as Record<string, unknown>;
    const roots = { vars: ownForbidden };
    for (const name of ['__proto__', 'constructor', 'prototype']) {
      expect(evaluateWith(roots, `{{ vars["${name}"] }}`)).toEqual({ ok: true, value: null });
    }
    expect(evaluateWith(roots, '{{ vars.ok }}')).toEqual({ ok: true, value: 4 });
  });

  it('las funciones de la lista no se pueden reemplazar por métodos de Object', () => {
    for (const name of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
      expect(evaluateWith(plainRoots, `{{ ${name}() }}`)).toMatchObject({
        ok: false,
        error: { code: 'EXPR_UNKNOWN_FUNCTION' },
      });
    }
  });

  it('sin acceso a globales', () => {
    for (const name of [
      'globalThis',
      'window',
      'process',
      'require',
      'Function',
      'eval',
      'constructor',
      'Object',
      '__proto__',
    ]) {
      expect(evaluateWith(plainRoots, `{{ ${name} }}`)).toMatchObject({
        ok: false,
        error: { code: 'EXPR_UNKNOWN_ROOT' },
      });
    }
  });

  it('no se puede llamar a un miembro', () => {
    expect(parseTemplate('{{ vars.nombre.toUpperCase() }}').issues).toMatchObject([
      { params: { reason: 'callNotAllowed' } },
    ]);
  });

  it('evaluar no modifica las raíces ni los prototipos', () => {
    const roots = cloneJson(plainRoots);
    evaluateWith(
      roots,
      "{{ vars.__proto__ }} {{ vars.lista == [1, 2] }} {{ upper(vars.nombre) }} {{ split('a,b', ',') }}",
    );
    expect(roots).toEqual(plainRoots);
    expect(Object.prototype).not.toHaveProperty('x');
  });
});

describe('seguridad: getters', () => {
  function rootsWithGetter() {
    const calls: string[] = [];
    const secreto = {};
    Object.defineProperty(secreto, 'clave', {
      enumerable: true,
      get() {
        calls.push('clave');
        return 'filtrada';
      },
    });
    const lista: unknown[] = [1];
    Object.defineProperty(lista, 1, {
      enumerable: true,
      get() {
        calls.push('lista[1]');
        return 'filtrada';
      },
    });
    const roots: Record<string, unknown> = { vars: { secreto, lista } };
    Object.defineProperty(roots, 'nodes', {
      enumerable: true,
      get() {
        calls.push('nodes');
        return {};
      },
    });
    return { roots, calls };
  }

  it.each([
    ['{{ vars.secreto.clave }}', null],
    ["{{ vars.secreto['clave'] }}", null],
    ['{{ vars.lista[1] }}', null],
    ['{{ nodes }}', null],
    ['{{ nodes.a.output }}', null],
    ['{{ vars.secreto }}', { clave: null }],
    ['{{ vars.lista }}', [1, null]],
    ['{{ vars.secreto == vars.secreto }}', true],
    ['{{ length(vars.lista) }}', 2],
    ['{{ contains(vars.lista, 2) }}', false],
    ['{{ join(vars.lista) }}', '1, '],
    ['{{ last(vars.lista) }}', null],
    ['{{ isEmpty(vars.secreto) }}', false],
    ['{{ text(vars.secreto) }}', '{"clave":null}'],
  ])('%s no ejecuta el getter', (template, expected) => {
    const { roots, calls } = rootsWithGetter();
    expect(evaluateWith(roots, template)).toEqual({ ok: true, value: expected });
    expect(calls).toEqual([]);
  });

  it('tampoco al pasar a texto ni al comparar con otro objeto', () => {
    const { roots, calls } = rootsWithGetter();
    expect(evaluateWith(roots, 'v={{ vars }}')).toEqual({
      ok: true,
      value: 'v={"secreto":{"clave":null},"lista":[1,null]}',
    });
    expect(evaluateWith(roots, '{{ vars.secreto == vars.lista }}')).toEqual({ ok: true, value: false });
    expect(calls).toEqual([]);
  });
});

describe('seguridad: valores que no son JSON', () => {
  class Cliente {
    nombre = 'Ana';
  }
  const roots = {
    vars: {
      funcion: () => 'ejecutada',
      fecha: new Date(0),
      instancia: new Cliente(),
      mapa: new Map([['a', 1]]),
      simbolo: Symbol('s'),
      grande: 10n,
      noNumero: Number.NaN,
      indefinido: undefined,
      sinPrototipo: Object.assign(Object.create(null) as object, { a: 1 }),
    },
  };

  it.each([
    ['{{ vars.funcion }}', null],
    ['{{ vars.fecha }}', null],
    ['{{ vars.instancia.nombre }}', null],
    ['{{ vars.mapa }}', null],
    ['{{ vars.simbolo }}', null],
    ['{{ vars.grande }}', null],
    ['{{ vars.noNumero }}', null],
    ['{{ vars.indefinido }}', null],
    ['{{ vars.sinPrototipo.a }}', 1],
  ])('%s → %j', (template, expected) => {
    expect(evaluateWith(roots, template)).toEqual({ ok: true, value: expected });
  });
});

describe('seguridad: valores enormes de las raíces', () => {
  it('un valor muy anidado no agota la pila al serializarlo ni al compararlo', () => {
    const nest = (levels: number): unknown => {
      let value: unknown = 1;
      for (let level = 0; level < levels; level++) value = [value];
      return value;
    };
    const roots = { vars: { deep: nest(100_000), igual: nest(100_000), distinto: nest(99_999) } };
    expect(evaluateWith(roots, '{{ vars.deep == vars.igual }}')).toEqual({ ok: true, value: true });
    expect(evaluateWith(roots, '{{ vars.deep == vars.distinto }}')).toEqual({ ok: true, value: false });
    expect(evaluateWith(roots, 'x {{ vars.deep }}')).toMatchObject({ ok: true });
    expect(evaluateWith(roots, '{{ vars.deep }}')).toMatchObject({ ok: true });
  });

  it('un resultado que supera maxResultLength se corta', () => {
    const roots = { vars: { big: 'x'.repeat(1_000_001) } };
    expect(evaluateWith(roots, '{{ vars.big }}')).toMatchObject({
      ok: false,
      error: { code: 'EXPR_RESULT_TOO_LARGE' },
    });
    expect(evaluateWith(roots, 'a{{ vars.big }}')).toMatchObject({
      ok: false,
      error: { code: 'EXPR_RESULT_TOO_LARGE' },
    });
  });
});

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
