import type { CatalogLookup, FlowDefinition, NodeId, ParameterSchema } from '@nodeinfinite/contracts';
import {
  buildExpressionScope,
  shapeFields,
  type FlowAncestry,
  type ScopeNode,
  type ShapeFieldKind,
} from '@nodeinfinite/flow-rules';
import { formatNodeReference, wrapInterpolation } from '@nodeinfinite/expressions';

/**
 * El selector de datos (docs/12-vista-tecnica.md §10.6), puro: los ancestros del nodo con los campos de su salida,
 * como un árbol que se aplana según lo que está abierto.
 */

export function pickerScope(
  definition: FlowDefinition,
  nodeId: NodeId,
  catalog: CatalogLookup,
  ancestry: FlowAncestry,
): readonly ScopeNode[] {
  // Un ancestro sin clave no se puede referir.
  return buildExpressionScope(definition, nodeId, catalog, ancestry).filter((node) => node.key !== '');
}

/** `{{ nodes.<key>.output.<campo> }}`. */
export function referenceTemplate(key: string, path: readonly (string | number)[]): string {
  return wrapInterpolation(formatNodeReference(key, 'output', path));
}

export type PickerRow =
  | {
      readonly kind: 'node';
      readonly id: string;
      readonly level: 1;
      readonly parentId: null;
      readonly node: ScopeNode;
      readonly expanded: boolean;
    }
  | {
      readonly kind: 'field';
      readonly id: string;
      readonly level: number;
      readonly parentId: string;
      readonly label: string;
      readonly fieldKind: ShapeFieldKind;
      /** Un ítem `[0]` de una lista: «[0] primer elemento». */
      readonly isFirstItem: boolean;
      readonly expandable: boolean;
      readonly expanded: boolean;
      readonly template: string;
    }
  | {
      readonly kind: 'allData';
      readonly id: string;
      readonly level: 2;
      readonly parentId: string;
      readonly node: ScopeNode;
      readonly template: string;
    };

export function nodeRowId(node: ScopeNode): string {
  return `node:${node.nodeId}`;
}

function fieldRowId(node: ScopeNode, path: readonly (string | number)[]): string {
  return `field:${node.nodeId}:${JSON.stringify(path)}`;
}

/** Hijos de un campo: los de un objeto, o el primer ítem de una lista. Hasta 4 niveles (shapeFields). */
function childEntries(
  shape: ParameterSchema | undefined,
  path: readonly (string | number)[],
  kind: ShapeFieldKind,
): readonly { readonly segment: string | number; readonly label: string; readonly kind: ShapeFieldKind }[] {
  if (kind === 'object') {
    return shapeFields(shape, path).map((field) => ({ segment: field.name, label: field.label, kind: field.kind }));
  }
  if (kind === 'list') {
    return [{ segment: 0, label: '[0]', kind: listItemKind(shape, path) }];
  }
  return [];
}

/** Los ítems de una lista: un objeto si la forma dice sus campos; si no, un valor cualquiera. */
function listItemKind(shape: ParameterSchema | undefined, path: readonly (string | number)[]): ShapeFieldKind {
  return shapeFields(shape, [...path, 0]).length > 0 ? 'object' : 'any';
}

function hasChildren(shape: ParameterSchema | undefined, path: readonly (string | number)[], kind: ShapeFieldKind): boolean {
  return childEntries(shape, path, kind).length > 0;
}

/** Las filas visibles, en orden: cada ancestro y, si está abierto, sus campos (o «Todos los datos de X»). */
export function flattenPicker(scope: readonly ScopeNode[], expanded: ReadonlySet<string>): readonly PickerRow[] {
  const rows: PickerRow[] = [];
  for (const node of scope) {
    const id = nodeRowId(node);
    const isExpanded = expanded.has(id);
    rows.push({ kind: 'node', id, level: 1, parentId: null, node, expanded: isExpanded });
    if (!isExpanded) continue;
    const fields = shapeFields(node.outputShape, []);
    if (fields.length === 0) {
      rows.push({
        kind: 'allData',
        id: `all:${node.nodeId}`,
        level: 2,
        parentId: id,
        node,
        template: referenceTemplate(node.key, []),
      });
      continue;
    }
    for (const field of fields) pushField(rows, node, [field.name], field.label, field.kind, 2, id, expanded);
  }
  return rows;
}

function pushField(
  rows: PickerRow[],
  node: ScopeNode,
  path: readonly (string | number)[],
  label: string,
  fieldKind: ShapeFieldKind,
  level: number,
  parentId: string,
  expanded: ReadonlySet<string>,
): void {
  const id = fieldRowId(node, path);
  const expandable = hasChildren(node.outputShape, path, fieldKind);
  const isExpanded = expandable && expanded.has(id);
  rows.push({
    kind: 'field',
    id,
    level,
    parentId,
    label,
    fieldKind,
    isFirstItem: typeof path[path.length - 1] === 'number',
    expandable,
    expanded: isExpanded,
    template: referenceTemplate(node.key, path),
  });
  if (!isExpanded) return;
  for (const child of childEntries(node.outputShape, path, fieldKind)) {
    pushField(rows, node, [...path, child.segment], child.label, child.kind, level + 1, id, expanded);
  }
}

export type PickerKey = 'ArrowDown' | 'ArrowUp' | 'ArrowRight' | 'ArrowLeft' | 'Home' | 'End';

export type PickerMove =
  | { readonly kind: 'focus'; readonly id: string }
  | { readonly kind: 'toggle'; readonly id: string; readonly expand: boolean }
  | { readonly kind: 'none' };

/** El teclado de un árbol (APG): flechas arriba y abajo recorren, derecha abre o entra, izquierda cierra o sube. */
export function pickerKeyMove(rows: readonly PickerRow[], activeId: string, key: PickerKey): PickerMove {
  const index = rows.findIndex((row) => row.id === activeId);
  const row = rows[index];
  if (row === undefined) {
    const first = rows[0];
    return first === undefined ? { kind: 'none' } : { kind: 'focus', id: first.id };
  }
  const focus = (target: PickerRow | undefined): PickerMove =>
    target === undefined ? { kind: 'none' } : { kind: 'focus', id: target.id };
  switch (key) {
    case 'ArrowDown':
      return focus(rows[index + 1]);
    case 'ArrowUp':
      return focus(rows[index - 1]);
    case 'Home':
      return focus(rows[0]);
    case 'End':
      return focus(rows[rows.length - 1]);
    case 'ArrowRight': {
      const expandable = row.kind === 'node' || (row.kind === 'field' && row.expandable);
      const isExpanded = row.kind !== 'allData' && row.expanded;
      if (!expandable) return { kind: 'none' };
      if (!isExpanded) return { kind: 'toggle', id: row.id, expand: true };
      const child = rows[index + 1];
      return child?.parentId === row.id ? focus(child) : { kind: 'none' };
    }
    case 'ArrowLeft': {
      if (row.kind !== 'allData' && row.expanded) return { kind: 'toggle', id: row.id, expand: false };
      return row.parentId === null ? { kind: 'none' } : { kind: 'focus', id: row.parentId };
    }
  }
}
