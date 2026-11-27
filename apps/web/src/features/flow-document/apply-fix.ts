import {
  getJsonAtPath,
  isExpressionValue,
  setJsonAtPath,
  type DiagnosticFix,
  type JsonValue,
  type NodeId,
  type ParameterPath,
} from '@nodeinfinite/contracts';
import { renameNodeKey } from '@nodeinfinite/expressions';

import type { EditSurface, FlowStore } from './flow-store';

/**
 * Aplica los arreglos de un clic que son escrituras (docs/12-vista-tecnica.md §9.2). Devuelve true si cambió algo.
 * `editKey` y `addTrigger` devuelven false: los resuelve la UI (enfocar la clave, abrir la paleta).
 *
 * `surface` vale para los arreglos de vínculos, que también se ofrecen desde el tablero. Los de nodos y conexiones son
 * del editor técnico.
 */
export function applyDiagnosticFix(store: FlowStore, fix: DiagnosticFix, surface: EditSurface): boolean {
  switch (fix.kind) {
    case 'removeEdge':
      return store.removeEdges([fix.edgeId]) > 0;
    case 'replaceReference':
      return updateParameterAt(store, fix.nodeId, fix.parameterPath, (current) => {
        if (!isExpressionValue(current)) return undefined;
        const renamed = renameNodeKey(current.$expr, fix.fromKey, fix.toKey);
        return renamed.replacements > 0 ? { $expr: renamed.source } : undefined;
      });
    case 'convertToExpression':
      return updateParameterAt(store, fix.nodeId, fix.parameterPath, (current) =>
        typeof current === 'string' ? { $expr: current } : undefined,
      );
    case 'unbindElement':
      return store.unbindElement(fix.elementId, surface);
    case 'pruneBinding':
      return store.pruneBinding(fix.elementId, surface);
    case 'editKey':
    case 'addTrigger':
      return false;
  }
}

/**
 * Lee el valor en `path` (el primer segmento es el parámetro), lo transforma y escribe el parámetro entero.
 * `transform` devuelve undefined si no hay nada que cambiar.
 */
function updateParameterAt(
  store: FlowStore,
  nodeId: NodeId,
  path: ParameterPath,
  transform: (current: JsonValue | undefined) => JsonValue | undefined,
): boolean {
  const [name, ...rest] = path;
  const node = store.getNode(nodeId);
  if (typeof name !== 'string' || !node || !Object.hasOwn(node.parameters, name)) return false;
  const parameter = node.parameters[name];
  if (parameter === undefined) return false;

  const next = transform(getJsonAtPath(parameter, rest));
  if (next === undefined) return false;
  return store.setParameter(nodeId, name, setJsonAtPath(parameter, rest, next)).ok;
}
