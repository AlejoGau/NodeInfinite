import { describe, expect, it } from 'vitest';

import { messages } from './es';
import { boardConversionMessages } from './es/board-conversion';
import { catalogMessages } from './es/catalog';
import { coreMessages } from './es/core';
import { flowEditorMessages } from './es/flow-editor';
import { flowInspectorMessages } from './es/flow-inspector';
import { flowPanelMessages } from './es/flow-panel';
import { starterTemplateMessages } from './es/starter-templates';
import { uiMessages } from './es/ui';
import { workspaceMessages } from './es/workspace';
import { interpolate, t } from './t';

/** Cada módulo con el prefijo que le toca (docs/12 §9.7). El de core agrupa los prefijos de antes. */
const modules: readonly {
  readonly name: string;
  readonly prefix: string | null;
  readonly entries: object;
}[] = [
  { name: 'core', prefix: null, entries: coreMessages },
  { name: 'ui', prefix: 'ui.', entries: uiMessages },
  { name: 'catalog', prefix: 'catalog.', entries: catalogMessages },
  { name: 'flow-editor', prefix: 'flowEditor.', entries: flowEditorMessages },
  { name: 'flow-panel', prefix: 'flowPanel.', entries: flowPanelMessages },
  { name: 'flow-inspector', prefix: 'inspector.', entries: flowInspectorMessages },
  { name: 'board-conversion', prefix: 'conversion.', entries: boardConversionMessages },
  { name: 'workspace', prefix: 'workspace.', entries: workspaceMessages },
  { name: 'starter-templates', prefix: 'starterTemplate.', entries: starterTemplateMessages },
];

describe('messages', () => {
  it('ninguna clave se repite entre módulos', () => {
    const owners = new Map<string, string[]>();
    for (const { name, entries } of modules) {
      for (const key of Object.keys(entries)) owners.set(key, [...(owners.get(key) ?? []), name]);
    }
    const repeated = [...owners].filter(([, names]) => names.length > 1);
    expect(repeated).toEqual([]);
  });

  it('messages tiene todas las claves de todos los módulos', () => {
    const total = modules.reduce((sum, { entries }) => sum + Object.keys(entries).length, 0);
    expect(Object.keys(messages)).toHaveLength(total);
  });

  it('cada módulo usa solo su prefijo', () => {
    for (const { name, prefix, entries } of modules) {
      if (prefix === null) continue;
      const foreign = Object.keys(entries).filter((key) => !key.startsWith(prefix));
      expect(foreign, name).toEqual([]);
    }
  });

  it('las claves de core no usan los prefijos de las features nuevas', () => {
    const featurePrefixes = modules.flatMap(({ prefix }) => (prefix === null ? [] : [prefix]));
    const clashing = Object.keys(coreMessages).filter((key) =>
      featurePrefixes.some((prefix) => key.startsWith(prefix)),
    );
    expect(clashing).toEqual([]);
  });

  it('ningún texto está vacío', () => {
    const empty = Object.entries(messages).filter(([, text]) => text.trim() === '');
    expect(empty).toEqual([]);
  });
});

describe('interpolate', () => {
  it('reemplaza cada {param} por su valor', () => {
    expect(interpolate('Pregunta {current} de {total}', { current: 2, total: 5 })).toBe('Pregunta 2 de 5');
  });

  it('sin params devuelve el texto tal cual', () => {
    expect(interpolate('Hola {name}')).toBe('Hola {name}');
  });

  it('deja a la vista el marcador de un parámetro que falta', () => {
    expect(interpolate('{a} y {b}', { a: 'uno' })).toBe('uno y {b}');
  });

  it('no toca las llaves dobles ni lo que no es {palabra}', () => {
    expect(interpolate('falta cerrar con }} y {{ x }} {no válido}', { x: 1 })).toBe(
      'falta cerrar con }} y {{ x }} {no válido}',
    );
  });

  it('no usa propiedades heredadas', () => {
    expect(interpolate('{constructor} {toString}', {})).toBe('{constructor} {toString}');
  });

  it('no vuelve a reemplazar dentro de un valor', () => {
    expect(interpolate('{a}', { a: '{b}', b: 'no' })).toBe('{b}');
  });

  it('t usa interpolate con los mensajes', () => {
    expect(t('onboarding.progress', { current: 1, total: 5 })).toBe('Pregunta 1 de 5');
    expect(t('board.toast.deletedMany', { count: 3 })).toBe('3 elementos eliminados');
  });
});
