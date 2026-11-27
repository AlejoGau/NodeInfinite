import {
  FLOW_SCHEMA_VERSION,
  type Binding,
  type FlowEdge,
  type FlowNode,
  type JsonValue,
  type NodeId,
  type ProcessId,
} from '@nodeinfinite/contracts';
import * as Y from 'yjs';

import { NODE_FIELDS, NODE_PARAMETERS_FIELD, type FlowRoots, type NodeField } from './layout';
import { isYMap } from './read';

/**
 * Escritura del documento del flujo. Se llaman dentro de `doc.transact(…, origin)`, así varias escrituras son un
 * solo cambio para los demás clientes y para deshacer.
 *
 * Límite de Yjs: un valor de primer nivel que es un objeto con una clave propia `constructor` no se puede guardar
 * (Y.Map decide el tipo de contenido por `value.constructor` y lanza). Dentro de listas u objetos no hay problema.
 */

/**
 * Copia profunda, sin claves `undefined`. Lo que se guarda en Yjs nunca es un objeto del llamador: si el llamador
 * después lo modifica, el documento no cambia por debajo.
 */
function toPlainContent(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toPlainContent);
  if (typeof value !== 'object' || value === null) return value;
  const entries = Object.entries(value).filter(([, item]) => item !== undefined);
  return Object.fromEntries(entries.map(([key, item]) => [key, toPlainContent(item)]));
}

/** Crea el Y.Map del nodo con su Y.Map de parámetros. Si ya había un nodo con ese id, lo reemplaza entero. */
export function writeNode(roots: FlowRoots, node: FlowNode): void {
  const nodeMap = new Y.Map<unknown>();
  roots.nodes.set(node.id, nodeMap);
  for (const field of NODE_FIELDS) {
    const value = node[field];
    if (value !== undefined) nodeMap.set(field, toPlainContent(value));
  }
  const parameters = new Y.Map<unknown>();
  nodeMap.set(NODE_PARAMETERS_FIELD, parameters);
  for (const [name, value] of Object.entries(node.parameters)) parameters.set(name, toPlainContent(value));
}

export function getNodeMap(roots: FlowRoots, nodeId: NodeId): Y.Map<unknown> | undefined {
  const nodeMap = roots.nodes.get(nodeId);
  return isYMap(nodeMap) ? nodeMap : undefined;
}

/** `undefined` borra el campo. */
export function setNodeField<F extends Exclude<NodeField, 'id'>>(
  nodeMap: Y.Map<unknown>,
  field: F,
  value: FlowNode[F] | undefined,
): void {
  if (value === undefined) nodeMap.delete(field);
  else nodeMap.set(field, toPlainContent(value));
}

/** `undefined` borra el parámetro. Si al nodo le falta su Y.Map de parámetros (documento dañado), lo crea. */
export function setNodeParameter(nodeMap: Y.Map<unknown>, name: string, value: JsonValue | undefined): void {
  const current = nodeMap.get(NODE_PARAMETERS_FIELD);
  if (value === undefined) {
    if (isYMap(current)) current.delete(name);
    return;
  }
  const parameters = isYMap(current) ? current : createParametersMap(nodeMap);
  parameters.set(name, toPlainContent(value));
}

function createParametersMap(nodeMap: Y.Map<unknown>): Y.Map<unknown> {
  const parameters = new Y.Map<unknown>();
  nodeMap.set(NODE_PARAMETERS_FIELD, parameters);
  return parameters;
}

export function writeEdge(roots: FlowRoots, edge: FlowEdge): void {
  roots.edges.set(edge.id, toPlainContent(edge));
}

/** La clave es el elementId: dos vínculos del mismo elemento, aun concurrentes, dejan uno solo. */
export function writeBinding(roots: FlowRoots, binding: Binding): void {
  roots.bindings.set(binding.elementId, toPlainContent(binding));
}

/**
 * Escribe meta si falta. Devuelve true si escribió. Completa solo los campos que faltan: nunca pisa una versión de
 * esquema que ya está (podría ser la de un cliente más nuevo).
 */
export function ensureMeta(roots: FlowRoots, processId: ProcessId): boolean {
  let wrote = false;
  if (!roots.meta.has('schemaVersion')) {
    roots.meta.set('schemaVersion', FLOW_SCHEMA_VERSION);
    wrote = true;
  }
  if (!roots.meta.has('processId')) {
    roots.meta.set('processId', processId);
    wrote = true;
  }
  return wrote;
}
