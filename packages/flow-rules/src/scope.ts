import type {
  CatalogLookup,
  FlowDefinition,
  NodeCategory,
  NodeId,
  ParameterSchema,
} from '@nodeinfinite/contracts';
import {
  EXPRESSION_FUNCTION_NAMES,
  EXPRESSION_ROOTS,
  type CompletionProvider,
} from '@nodeinfinite/expressions';

import type { FlowAncestry } from './graph';
import { resolveOutputShape } from './ports';

export type ScopeNode = {
  readonly nodeId: NodeId;
  readonly key: string;
  readonly label: string;
  readonly category: NodeCategory | undefined;
  readonly distance: number;
  readonly alwaysRuns: boolean;
  readonly outputShape: ParameterSchema | undefined;
};

/** Los ancestros de nodeId, del más cercano al más lejano. */
export function buildExpressionScope(
  definition: FlowDefinition,
  nodeId: NodeId,
  catalog: CatalogLookup,
  ancestry: FlowAncestry,
): readonly ScopeNode[] {
  const nodesById = new Map(definition.nodes.map((node) => [node.id, node]));
  const scope: ScopeNode[] = [];
  for (const ancestorId of ancestry.ancestorsOf(nodeId)) {
    const node = nodesById.get(ancestorId);
    if (node === undefined) continue;
    const nodeType = catalog.getNodeType(node.type, node.typeVersion);
    scope.push({
      nodeId: node.id,
      key: node.key,
      label: node.label,
      category: nodeType?.category,
      distance: ancestry.distance(ancestorId, nodeId) ?? 0,
      alwaysRuns: ancestry.alwaysRunsBefore(ancestorId, nodeId),
      outputShape: nodeType === undefined ? undefined : resolveOutputShape(nodeType, node),
    });
  }
  return scope;
}

export type ShapeFieldKind = 'text' | 'number' | 'boolean' | 'list' | 'object' | 'any';
export type ShapeField = { readonly name: string; readonly label: string; readonly kind: ShapeFieldKind };

const MAX_SHAPE_DEPTH = 4;

function kindOf(schema: ParameterSchema): ShapeFieldKind {
  switch (schema.type) {
    case 'string':
      return 'text';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'list';
    case 'object':
      return 'object';
    case undefined:
      return 'any';
  }
}

/** Baja un nivel: un texto entra en un objeto (propiedad o additionalProperties), un número en una lista. */
function descend(schema: ParameterSchema, segment: string | number): ParameterSchema | undefined {
  if (typeof segment === 'number') return schema.type === 'array' ? schema.items : undefined;
  if (schema.type !== 'object') return undefined;
  if (Object.hasOwn(schema.properties, segment)) return schema.properties[segment];
  return typeof schema.additionalProperties === 'object' ? schema.additionalProperties : undefined;
}

/** Campos de una forma en un camino (para el selector de datos y el autocompletado). Hasta 4 niveles. */
export function shapeFields(
  shape: ParameterSchema | undefined,
  path: readonly (string | number)[],
): readonly ShapeField[] {
  if (path.length >= MAX_SHAPE_DEPTH) return [];
  let current = shape;
  for (const segment of path) {
    if (current === undefined) return [];
    current = descend(current, segment);
  }
  if (current?.type !== 'object') return [];
  return Object.entries(current.properties).map(([name, schema]) => ({
    name,
    label: schema.title ?? name,
    kind: kindOf(schema),
  }));
}

/** Adaptador al CompletionProvider de expressions. `loop` solo existe dentro de un contenedor. */
export function completionProviderFor(
  scope: readonly ScopeNode[],
  options: { readonly inContainer: boolean },
): CompletionProvider {
  const byKey = new Map<string, ScopeNode>();
  for (const node of scope) if (!byKey.has(node.key)) byKey.set(node.key, node);
  return {
    roots: EXPRESSION_ROOTS.filter((root) => options.inContainer || root !== 'loop'),
    functions: EXPRESSION_FUNCTION_NAMES,
    nodeKeys: () => [...byKey.values()].map((node) => ({ key: node.key, label: node.label })),
    fields: (key, path) =>
      shapeFields(byKey.get(key)?.outputShape, path).map((field) => ({
        name: field.name,
        label: field.label,
      })),
  };
}
