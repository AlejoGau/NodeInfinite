import type { FlowDefinition, FlowEdge, NodeId } from '@nodeinfinite/contracts';

export type FlowGraph = {
  readonly nodeIds: readonly NodeId[];
  readonly outgoing: ReadonlyMap<NodeId, readonly FlowEdge[]>;
  readonly incoming: ReadonlyMap<NodeId, readonly FlowEdge[]>;
};

/** Orden por unidades de código: no depende del idioma del entorno (a diferencia de localeCompare). */
export function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** Ignora las conexiones a nodos que no existen y los lazos (un nodo consigo mismo). */
export function buildFlowGraph(definition: Pick<FlowDefinition, 'nodes' | 'edges'>): FlowGraph {
  const nodeIds = [...new Set(definition.nodes.map((node) => node.id))].sort(compareIds);
  const outgoing = new Map<NodeId, FlowEdge[]>(nodeIds.map((id) => [id, []]));
  const incoming = new Map<NodeId, FlowEdge[]>(nodeIds.map((id) => [id, []]));
  const edges = [...definition.edges].sort((a, b) => compareIds(a.id, b.id));
  for (const edge of edges) {
    const from = outgoing.get(edge.source.nodeId);
    const to = incoming.get(edge.target.nodeId);
    if (from === undefined || to === undefined || edge.source.nodeId === edge.target.nodeId) continue;
    from.push(edge);
    to.push(edge);
  }
  return { nodeIds, outgoing, incoming };
}

function successors(graph: FlowGraph, nodeId: NodeId): readonly NodeId[] {
  return (graph.outgoing.get(nodeId) ?? []).map((edge) => edge.target.nodeId);
}

function predecessors(graph: FlowGraph, nodeId: NodeId): readonly NodeId[] {
  return (graph.incoming.get(nodeId) ?? []).map((edge) => edge.source.nodeId);
}

/**
 * Componentes fuertemente conexos con más de un nodo (Tarjan). Cada uno ordenado por id; la lista, por su primer id.
 * Iterativo: un flujo de 1 000 nodos en cadena no agota la pila.
 */
export function findCycles(graph: FlowGraph): readonly (readonly NodeId[])[] {
  const index = new Map<NodeId, number>();
  const lowLink = new Map<NodeId, number>();
  const onStack = new Set<NodeId>();
  const stack: NodeId[] = [];
  const components: NodeId[][] = [];
  let counter = 0;

  for (const start of graph.nodeIds) {
    if (index.has(start)) continue;
    const work: { readonly nodeId: NodeId; readonly next: readonly NodeId[]; position: number }[] = [];
    const visit = (nodeId: NodeId): void => {
      index.set(nodeId, counter);
      lowLink.set(nodeId, counter);
      counter++;
      stack.push(nodeId);
      onStack.add(nodeId);
      work.push({ nodeId, next: successors(graph, nodeId), position: 0 });
    };
    visit(start);

    while (work.length > 0) {
      const frame = work[work.length - 1];
      if (frame === undefined) break;
      const child = frame.next[frame.position];
      if (child !== undefined) {
        frame.position++;
        if (!index.has(child)) {
          visit(child);
        } else if (onStack.has(child)) {
          lowLink.set(frame.nodeId, Math.min(lowLink.get(frame.nodeId) ?? 0, index.get(child) ?? 0));
        }
        continue;
      }

      work.pop();
      const parent = work[work.length - 1];
      const low = lowLink.get(frame.nodeId) ?? 0;
      if (parent !== undefined) {
        lowLink.set(parent.nodeId, Math.min(lowLink.get(parent.nodeId) ?? 0, low));
      }
      if (low !== index.get(frame.nodeId)) continue;
      const component: NodeId[] = [];
      for (;;) {
        const member = stack.pop();
        if (member === undefined) break;
        onStack.delete(member);
        component.push(member);
        if (member === frame.nodeId) break;
      }
      if (component.length > 1) components.push(component.sort(compareIds));
    }
  }

  return components.sort((a, b) => compareIds(a[0] ?? '', b[0] ?? ''));
}

/** Cola de prioridad mínima por id: mantiene Kahn determinista en O(E log V). */
class IdHeap {
  private readonly items: NodeId[] = [];

  get size(): number {
    return this.items.length;
  }

  push(id: NodeId): void {
    const items = this.items;
    items.push(id);
    let child = items.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      const parentId = items[parent];
      if (parentId === undefined || compareIds(parentId, id) <= 0) break;
      items[child] = parentId;
      child = parent;
    }
    items[child] = id;
  }

  pop(): NodeId | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (top === undefined || last === undefined || items.length === 0) return top;
    let parent = 0;
    for (;;) {
      const left = parent * 2 + 1;
      const right = left + 1;
      let smallest = parent;
      let smallestId = last;
      const leftId = items[left];
      const rightId = items[right];
      if (leftId !== undefined && compareIds(leftId, smallestId) < 0) {
        smallest = left;
        smallestId = leftId;
      }
      if (rightId !== undefined && compareIds(rightId, smallestId) < 0) {
        smallest = right;
        smallestId = rightId;
      }
      if (smallest === parent) break;
      items[parent] = smallestId;
      parent = smallest;
    }
    items[parent] = last;
    return top;
  }
}

/** Kahn con prioridad por id menor (determinista). null si hay ciclos. */
export function topologicalOrder(graph: FlowGraph): readonly NodeId[] | null {
  const inDegree = new Map<NodeId, number>();
  for (const nodeId of graph.nodeIds) inDegree.set(nodeId, (graph.incoming.get(nodeId) ?? []).length);
  const ready = new IdHeap();
  for (const [nodeId, degree] of inDegree) if (degree === 0) ready.push(nodeId);

  const order: NodeId[] = [];
  for (let nodeId = ready.pop(); nodeId !== undefined; nodeId = ready.pop()) {
    order.push(nodeId);
    for (const next of successors(graph, nodeId)) {
      const degree = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, degree);
      if (degree === 0) ready.push(next);
    }
  }
  return order.length === graph.nodeIds.length ? order : null;
}

/** Los nodos alcanzables desde `starts` (incluidos), siguiendo `next`. */
export function reachableFrom(
  starts: Iterable<NodeId>,
  next: (nodeId: NodeId) => readonly NodeId[],
): ReadonlySet<NodeId> {
  const seen = new Set<NodeId>(starts);
  const pending = [...seen];
  for (let nodeId = pending.pop(); nodeId !== undefined; nodeId = pending.pop()) {
    for (const child of next(nodeId)) {
      if (seen.has(child)) continue;
      seen.add(child);
      pending.push(child);
    }
  }
  return seen;
}

/** Conectar source → target cerraría un ciclo si target ya llega a source (o si son el mismo nodo). */
export function wouldCreateCycle(graph: FlowGraph, source: NodeId, target: NodeId): boolean {
  if (source === target) return true;
  return reachableFrom([target], (nodeId) => successors(graph, nodeId)).has(source);
}

export type FlowAncestry = {
  /** Del más cercano al más lejano: por distancia en el grafo, después por posición (y, x) y después por id. */
  ancestorsOf(nodeId: NodeId): readonly NodeId[];
  isAncestor(candidate: NodeId, of: NodeId): boolean;
  distance(candidate: NodeId, of: NodeId): number | null;
  /** True si `candidate` está en todos los caminos desde un disparador hasta `of` (dominador con una raíz virtual).
   *  Con ciclos en el grafo devuelve true siempre: no se emiten advertencias falsas. */
  alwaysRunsBefore(candidate: NodeId, of: NodeId): boolean;
};

/** Distancia mínima de cada ancestro de `nodeId` (BFS hacia atrás). El propio nodo no se incluye. */
function ancestorDistances(graph: FlowGraph, nodeId: NodeId): ReadonlyMap<NodeId, number> {
  const distances = new Map<NodeId, number>();
  let frontier: NodeId[] = [nodeId];
  for (let distance = 1; frontier.length > 0; distance++) {
    const next: NodeId[] = [];
    for (const current of frontier) {
      for (const parent of predecessors(graph, current)) {
        if (parent === nodeId || distances.has(parent)) continue;
        distances.set(parent, distance);
        next.push(parent);
      }
    }
    frontier = next;
  }
  return distances;
}

const VIRTUAL_ROOT = '\u0000root' as NodeId;

/**
 * Dominador inmediato de cada nodo alcanzable desde los disparadores, en un grafo sin ciclos. Recorre en orden
 * topológico: así cada predecesor ya tiene el suyo (Cooper, Harvey y Kennedy, en una sola pasada).
 */
function immediateDominators(
  graph: FlowGraph,
  order: readonly NodeId[],
  triggerIds: readonly NodeId[],
): ReadonlyMap<NodeId, NodeId> {
  const triggers = new Set(triggerIds.filter((id) => graph.outgoing.has(id)));
  const reachable = reachableFrom(triggers, (nodeId) => successors(graph, nodeId));
  const position = new Map<NodeId, number>([[VIRTUAL_ROOT, -1]]);
  order.forEach((nodeId, index) => position.set(nodeId, index));
  const idom = new Map<NodeId, NodeId>([[VIRTUAL_ROOT, VIRTUAL_ROOT]]);

  const intersect = (first: NodeId, second: NodeId): NodeId => {
    let a = first;
    let b = second;
    while (a !== b) {
      while ((position.get(a) ?? -1) > (position.get(b) ?? -1)) a = idom.get(a) ?? VIRTUAL_ROOT;
      while ((position.get(b) ?? -1) > (position.get(a) ?? -1)) b = idom.get(b) ?? VIRTUAL_ROOT;
    }
    return a;
  };

  for (const nodeId of order) {
    if (!reachable.has(nodeId)) continue;
    const parents = predecessors(graph, nodeId).filter((parent) => idom.has(parent));
    if (triggers.has(nodeId)) parents.push(VIRTUAL_ROOT);
    let dominator: NodeId | undefined;
    for (const parent of parents) dominator = dominator === undefined ? parent : intersect(dominator, parent);
    idom.set(nodeId, dominator ?? VIRTUAL_ROOT);
  }
  return idom;
}

/** Calcula lo necesario la primera vez que se pide y lo memoriza. */
export function computeAncestry(
  definition: FlowDefinition,
  graph: FlowGraph,
  triggerIds: readonly NodeId[],
): FlowAncestry {
  const positions = new Map(definition.nodes.map((node) => [node.id, node.position]));
  const distanceCache = new Map<NodeId, ReadonlyMap<NodeId, number>>();
  const orderedCache = new Map<NodeId, readonly NodeId[]>();
  let dominators: ReadonlyMap<NodeId, NodeId> | null | undefined;

  const distancesOf = (nodeId: NodeId): ReadonlyMap<NodeId, number> => {
    let distances = distanceCache.get(nodeId);
    if (distances === undefined) {
      distances = ancestorDistances(graph, nodeId);
      distanceCache.set(nodeId, distances);
    }
    return distances;
  };

  /** null si hay ciclos: no se calculan dominadores. */
  const dominatorsOf = (): ReadonlyMap<NodeId, NodeId> | null => {
    if (dominators === undefined) {
      const order = topologicalOrder(graph);
      dominators = order === null ? null : immediateDominators(graph, order, triggerIds);
    }
    return dominators;
  };

  return {
    ancestorsOf(nodeId) {
      const cached = orderedCache.get(nodeId);
      if (cached !== undefined) return cached;
      const distances = distancesOf(nodeId);
      const ordered = [...distances.keys()].sort((a, b) => {
        const byDistance = (distances.get(a) ?? 0) - (distances.get(b) ?? 0);
        if (byDistance !== 0) return byDistance;
        const pa = positions.get(a);
        const pb = positions.get(b);
        const byPosition = (pa?.y ?? 0) - (pb?.y ?? 0) || (pa?.x ?? 0) - (pb?.x ?? 0);
        return byPosition !== 0 ? byPosition : compareIds(a, b);
      });
      orderedCache.set(nodeId, ordered);
      return ordered;
    },
    isAncestor(candidate, of) {
      return distancesOf(of).has(candidate);
    },
    distance(candidate, of) {
      return distancesOf(of).get(candidate) ?? null;
    },
    alwaysRunsBefore(candidate, of) {
      const idom = dominatorsOf();
      if (idom === null) return true;
      // Sin camino desde un disparador, la afirmación vale trivialmente (FLOW_NODE_UNREACHABLE ya lo informa).
      if (!idom.has(of)) return true;
      for (let current = of; current !== VIRTUAL_ROOT;) {
        if (current === candidate) return true;
        current = idom.get(current) ?? VIRTUAL_ROOT;
      }
      return false;
    },
  };
}
