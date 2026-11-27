import {
  err,
  isExpressionValue,
  MAX_NODE_KEY_LENGTH,
  NODE_KEY_PATTERN,
  ok,
  type FlowDefinition,
  type JsonValue,
  type NodeId,
  type Result,
} from '@nodeinfinite/contracts';
import { renameNodeKey } from '@nodeinfinite/expressions';

import { compareIds } from './graph';

/** NODE_KEY_PATTERN y largo ≤ MAX_NODE_KEY_LENGTH. */
export function isValidNodeKey(key: string): boolean {
  return key.length <= MAX_NODE_KEY_LENGTH && NODE_KEY_PATTERN.test(key);
}

const MAX_DERIVED_KEY_LENGTH = 40;
const DIGIT_PREFIX = 'paso_';
const EMPTY_FALLBACK = 'nodo';

function slugify(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (slug.length <= MAX_DERIVED_KEY_LENGTH) return slug;
  const cut = slug.slice(0, MAX_DERIVED_KEY_LENGTH);
  // Si el corte cae en medio de una palabra, se vuelve al último límite (salvo que sea una sola palabra larga).
  const isOnBoundary = slug[MAX_DERIVED_KEY_LENGTH] === '_';
  const lastBoundary = cut.lastIndexOf('_');
  const trimmed = isOnBoundary || lastBoundary <= 0 ? cut : cut.slice(0, lastBoundary);
  return trimmed.replace(/_+$/, '');
}

/** core.sendEmail → send_email. */
function keyFromType(type: string): string {
  const name = type.slice(type.lastIndexOf('.') + 1);
  return slugify(name.replace(/([a-z0-9])([A-Z])/g, '$1_$2'));
}

/**
 * "Reviso la agenda" → "reviso_la_agenda". NFD sin diacríticos, minúsculas, todo lo que no es [a-z0-9] → "_",
 * colapsar, recortar "_" de los bordes, cortar en 40 en un límite de palabra, "paso_" adelante si empieza con dígito.
 * Vacío: se arma desde el tipo (core.sendEmail → send_email). Tomada: _2, _3…
 * "¿Hay lugar?" → hay_lugar · "Ñandú" → nandu · "1° aviso" → paso_1_aviso
 */
export function deriveNodeKey(
  label: string,
  existingKeys: ReadonlySet<string>,
  fallbackType: string,
): string {
  let base = slugify(label);
  if (base === '') base = keyFromType(fallbackType);
  if (base === '') base = EMPTY_FALLBACK;
  if (/^[0-9]/.test(base)) base = DIGIT_PREFIX + base;
  if (!existingKeys.has(base)) return base;
  for (let suffix = 2; ; suffix++) {
    const candidate = `${base}_${suffix}`;
    if (!existingKeys.has(candidate)) return candidate;
  }
}

const MAX_SUGGESTION_DISTANCE = 2;

/** Levenshtein con corte: devuelve un valor > max apenas se sabe que lo supera. */
function boundedDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      current.push(value);
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
    previous = current;
  }
  return previous[b.length] ?? max + 1;
}

/** La clave más parecida a distancia de Levenshtein ≤ 2, o null. Desempate: la más corta y después alfabética. */
export function nearestKey(key: string, candidates: Iterable<string>): string | null {
  let best: { readonly key: string; readonly distance: number } | null = null;
  for (const candidate of new Set(candidates)) {
    if (candidate === key) continue;
    const distance = boundedDistance(key, candidate, MAX_SUGGESTION_DISTANCE);
    if (distance > MAX_SUGGESTION_DISTANCE) continue;
    const isBetter =
      best === null ||
      distance < best.distance ||
      (distance === best.distance &&
        (candidate.length < best.key.length ||
          (candidate.length === best.key.length && compareIds(candidate, best.key) < 0)));
    if (isBetter) best = { key: candidate, distance };
  }
  return best?.key ?? null;
}

export type KeyRenameError =
  | { readonly code: 'KEY_INVALID' }
  | { readonly code: 'KEY_TAKEN'; readonly nodeId: NodeId }
  | { readonly code: 'NODE_NOT_FOUND' };
export type KeyRenamePlan = {
  readonly nodeId: NodeId;
  readonly oldKey: string;
  readonly newKey: string;
  /** Un valor nuevo por cada parámetro de primer nivel con referencias a la clave vieja. */
  readonly parameterUpdates: readonly {
    readonly nodeId: NodeId;
    readonly name: string;
    readonly value: JsonValue;
  }[];
  readonly replacedReferences: number;
  /** Cantidad de nodos distintos que cambian (para la vista previa "3 referencias en 2 nodos"). */
  readonly affectedNodes: number;
  /** Interpolaciones con errores de sintaxis: no se pudieron revisar y no se tocan. */
  readonly skippedInterpolations: number;
};

type RenameTally = { replaced: number; skipped: number };

/** Copia del valor con la clave renombrada en cada { $expr }; comparte lo que no cambia. */
function renameInValue(value: JsonValue, oldKey: string, newKey: string, tally: RenameTally): JsonValue {
  if (isExpressionValue(value)) {
    const renamed = renameNodeKey(value.$expr, oldKey, newKey);
    // Una interpolación rota cuenta solo si la plantilla menciona la clave vieja: si no, no podía referirla.
    if (value.$expr.includes(oldKey)) tally.skipped += renamed.skippedInterpolations;
    if (renamed.replacements === 0) return value;
    tally.replaced += renamed.replacements;
    return { $expr: renamed.source };
  }
  if (Array.isArray(value)) {
    let changed = false;
    const items = value.map((item) => {
      const next = renameInValue(item, oldKey, newKey, tally);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? items : value;
  }
  if (typeof value === 'object' && value !== null) {
    let changed = false;
    const entries = Object.entries(value).map(([key, child]): [string, JsonValue] => {
      const next = renameInValue(child, oldKey, newKey, tally);
      if (next !== child) changed = true;
      return [key, next];
    });
    return changed ? Object.fromEntries(entries) : value;
  }
  return value;
}

/**
 * Pura: no escribe. La vista previa del inspector la llama sin aplicar.
 *
 * Si otro nodo sigue usando la clave vieja (claves repetidas), las referencias no se tocan: siguen apuntando a un
 * nodo que existe, y moverlas cambiaría a cuál apuntan.
 */
export function planNodeKeyRename(
  definition: FlowDefinition,
  nodeId: NodeId,
  newKey: string,
): Result<KeyRenamePlan, KeyRenameError> {
  const node = definition.nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) return err({ code: 'NODE_NOT_FOUND' });
  if (!isValidNodeKey(newKey)) return err({ code: 'KEY_INVALID' });
  const owner = definition.nodes.find((candidate) => candidate.id !== nodeId && candidate.key === newKey);
  if (owner !== undefined) return err({ code: 'KEY_TAKEN', nodeId: owner.id });

  const oldKey = node.key;
  const isOldKeyShared = definition.nodes.some(
    (candidate) => candidate.id !== nodeId && candidate.key === oldKey,
  );
  const parameterUpdates: { nodeId: NodeId; name: string; value: JsonValue }[] = [];
  const tally: RenameTally = { replaced: 0, skipped: 0 };
  const affected = new Set<NodeId>();

  if (oldKey !== newKey && oldKey !== '' && !isOldKeyShared) {
    const nodes = [...definition.nodes].sort((a, b) => compareIds(a.id, b.id));
    for (const current of nodes) {
      for (const [name, value] of Object.entries(current.parameters)) {
        const next = renameInValue(value, oldKey, newKey, tally);
        if (next === value) continue;
        parameterUpdates.push({ nodeId: current.id, name, value: next });
        affected.add(current.id);
      }
    }
  }

  return ok({
    nodeId,
    oldKey,
    newKey,
    parameterUpdates,
    replacedReferences: tally.replaced,
    affectedNodes: affected.size,
    skippedInterpolations: tally.skipped,
  });
}
