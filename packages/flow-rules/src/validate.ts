import {
  err,
  MAX_FLOW_EDGES,
  MAX_FLOW_NODES,
  MAX_NODE_PARAMETERS_JSON_LENGTH,
  ok,
  type BoardElementKind,
  type CatalogLookup,
  type CatalogNodeType,
  type DiagnosticFix,
  type DiagnosticTarget,
  type EdgeId,
  type FlowDefinition,
  type FlowDiagnostic,
  type FlowDiagnosticCode,
  type FlowEdge,
  type FlowNode,
  type JsonValue,
  type NodeId,
  type ParameterPath,
  type ParameterSchema,
  type ProcessId,
  type Result,
} from '@nodeinfinite/contracts';
import {
  analyzeTemplate,
  EXPRESSION_ROOTS,
  type ExpressionIssue,
  type ExpressionIssueCode,
  type ExprNode,
  type NodeReference,
  type PathSegment,
  type Span,
} from '@nodeinfinite/expressions';

import {
  buildFlowGraph,
  compareIds,
  computeAncestry,
  findCycles,
  reachableFrom,
  type FlowAncestry,
} from './graph';
import { isValidNodeKey, nearestKey } from './keys';
import { validateParameters, type ParameterIssue } from './parameters';
import { resolveOutputShape, resolvePorts, type ResolvedPorts } from './ports';
import { DIAGNOSTIC_SEVERITY } from './severity';

export type BoardContext = {
  readonly processId: ProcessId;
  readonly elements: ReadonlyMap<
    string,
    { readonly kind: BoardElementKind; readonly frameId: string | null }
  >;
};
export interface CredentialLookup {
  exists(credentialId: string, type: string): boolean;
}
export type ValidateFlowOptions = {
  readonly catalog: CatalogLookup & { latest?(type: string): CatalogNodeType | undefined };
  /** draft: credenciales como advertencia; publish: obligatorias contra CredentialLookup. */
  readonly mode: 'draft' | 'publish';
  readonly credentials?: CredentialLookup;
  /** Sin board, no se revisa que los vínculos apunten a elementos del tablero. */
  readonly board?: BoardContext;
  /** Variables conocidas; sin esto, `vars.x` no se revisa. */
  readonly variables?: ReadonlySet<string>;
  /** Entradas descartadas al leer el documento (FlowDocumentRead.ignoredEntries). */
  readonly ignoredEntries?: number;
};
export type FlowValidationResult = {
  /** Orden: flujo; nodos por posición (y, x, id); conexiones por id; vínculos por elementId. Dentro de un objetivo:
   *  por parameterPath (unido con "."), span.start y código. */
  readonly diagnostics: readonly FlowDiagnostic[];
  readonly errorCount: number;
  readonly warningCount: number;
  readonly flowLevel: readonly FlowDiagnostic[];
  readonly byNodeId: ReadonlyMap<NodeId, readonly FlowDiagnostic[]>;
  readonly byEdgeId: ReadonlyMap<EdgeId, readonly FlowDiagnostic[]>;
  readonly byElementId: ReadonlyMap<string, readonly FlowDiagnostic[]>;
  readonly ancestry: FlowAncestry;
};

export interface FlowValidator {
  validate(
    definition: FlowDefinition,
    extra?: { readonly board?: BoardContext; readonly ignoredEntries?: number },
  ): FlowValidationResult;
}

// ---------------------------------------------------------------------------------------------------------------
// Análisis de plantillas y de nodos (lo que se cachea)

type Params = Readonly<Record<string, string | number>>;

/** Un issue del lenguaje ya traducido a su código FLOW_; el objetivo lo pone quien conoce el nodo. */
type TemplateIssue = { readonly code: FlowDiagnosticCode; readonly params: Params; readonly span?: Span };
type VariableUse = { readonly name: string; readonly span: Span };
/** Lo que se sabe de una plantilla sin mirar el grafo. Depende solo del texto. */
type TemplateFacts = {
  readonly issues: readonly TemplateIssue[];
  readonly references: readonly NodeReference[];
  readonly variables: readonly VariableUse[];
};
type SiteAnalysis = { readonly path: ParameterPath; readonly facts: TemplateFacts };
/** Lo que se sabe de un nodo sin mirar el grafo. Depende solo del nodo (y del catálogo, fijo por validador). */
type NodeAnalysis = {
  readonly parameterIssues: readonly ParameterIssue[];
  readonly sites: readonly SiteAnalysis[];
};

const ANALYSIS_OPTIONS = {
  knownRoots: EXPRESSION_ROOTS,
  // Todavía no hay contenedores: `loop` no está disponible en ningún nodo.
  allowedRoots: EXPRESSION_ROOTS.filter((root) => root !== 'loop'),
};

type LimitIssueCode = 'EXPR_TOO_LONG' | 'EXPR_TOO_DEEP' | 'EXPR_TOO_MANY_INTERPOLATIONS';
const LIMIT_KINDS: Readonly<Record<LimitIssueCode, 'length' | 'depth' | 'interpolations'>> = {
  EXPR_TOO_LONG: 'length',
  EXPR_TOO_DEEP: 'depth',
  EXPR_TOO_MANY_INTERPOLATIONS: 'interpolations',
};
const ISSUE_CODES: Readonly<
  Record<Exclude<ExpressionIssueCode, LimitIssueCode | 'EXPR_SYNTAX'>, FlowDiagnosticCode>
> = {
  EXPR_UNSUPPORTED_OPERATOR: 'FLOW_EXPRESSION_UNSUPPORTED_OPERATOR',
  EXPR_UNKNOWN_FUNCTION: 'FLOW_EXPRESSION_UNKNOWN_FUNCTION',
  EXPR_ARGUMENT_COUNT: 'FLOW_EXPRESSION_ARGUMENT_COUNT',
  EXPR_ARGUMENT_TYPE: 'FLOW_EXPRESSION_ARGUMENT_TYPE',
  EXPR_INVALID_TIMEZONE: 'FLOW_EXPRESSION_INVALID_TIMEZONE',
  EXPR_UNKNOWN_ROOT: 'FLOW_EXPRESSION_UNKNOWN_ROOT',
  EXPR_ROOT_NOT_AVAILABLE: 'FLOW_EXPRESSION_ROOT_NOT_AVAILABLE',
  EXPR_UNKNOWN_CONTEXT_MEMBER: 'FLOW_EXPRESSION_UNKNOWN_CONTEXT_MEMBER',
  EXPR_DYNAMIC_NODE_REFERENCE: 'FLOW_EXPRESSION_DYNAMIC_REFERENCE',
  EXPR_NODE_MEMBER_UNKNOWN: 'FLOW_EXPRESSION_NODE_MEMBER_UNKNOWN',
};

function isLimitCode(code: ExpressionIssueCode): code is LimitIssueCode {
  return Object.hasOwn(LIMIT_KINDS, code);
}

function mapExpressionIssue(issue: ExpressionIssue): TemplateIssue {
  const { code, span, params } = issue;
  if (code === 'EXPR_SYNTAX') {
    // EXPR_SYNTAX no trae la posición: es el comienzo del tramo.
    return {
      code: 'FLOW_EXPRESSION_SYNTAX',
      params: { reason: params.reason ?? '', position: span.start },
      span,
    };
  }
  if (isLimitCode(code)) {
    // Un límite es de la plantilla entera: el objetivo es el campo, sin tramo.
    return { code: 'FLOW_EXPRESSION_LIMIT', params: { limit: LIMIT_KINDS[code], max: params.max ?? 0 } };
  }
  return { code: ISSUE_CODES[code], params, span };
}

/** `vars.nombre` y `vars["nombre"]`. */
function collectVariables(node: ExprNode, uses: VariableUse[]): void {
  switch (node.kind) {
    case 'member':
      if (node.object.kind === 'identifier' && node.object.name === 'vars') {
        uses.push({ name: node.property, span: node.propertySpan });
      }
      collectVariables(node.object, uses);
      return;
    case 'index':
      if (
        node.object.kind === 'identifier' &&
        node.object.name === 'vars' &&
        node.index.kind === 'literal' &&
        typeof node.index.value === 'string'
      ) {
        uses.push({ name: node.index.value, span: node.index.span });
      }
      collectVariables(node.object, uses);
      collectVariables(node.index, uses);
      return;
    case 'list':
      for (const item of node.items) collectVariables(item, uses);
      return;
    case 'call':
      for (const arg of node.args) collectVariables(arg, uses);
      return;
    case 'unary':
      collectVariables(node.operand, uses);
      return;
    case 'binary':
      collectVariables(node.left, uses);
      collectVariables(node.right, uses);
      return;
    case 'conditional':
      collectVariables(node.test, uses);
      collectVariables(node.consequent, uses);
      collectVariables(node.alternate, uses);
      return;
    case 'literal':
    case 'identifier':
      return;
  }
}

function analyzeTemplateFacts(template: string): TemplateFacts {
  const analysis = analyzeTemplate(template, ANALYSIS_OPTIONS);
  const variables: VariableUse[] = [];
  for (const part of analysis.parsed.parts) {
    if (part.kind === 'interpolation' && part.expression !== null)
      collectVariables(part.expression, variables);
  }
  return { issues: analysis.issues.map(mapExpressionIssue), references: analysis.nodeReferences, variables };
}

/** LRU sobre el orden de inserción de Map: leer una entrada la mueve al final. */
class LruCache<V> {
  private readonly entries = new Map<string, V>();

  constructor(private readonly capacity: number) {}

  get(key: string): V | undefined {
    const value = this.entries.get(key);
    if (value !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, value);
    }
    return value;
  }

  set(key: string, value: V): void {
    this.entries.delete(key);
    this.entries.set(key, value);
    if (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next();
      if (oldest.done !== true) this.entries.delete(oldest.value);
    }
  }
}

const TEMPLATE_CACHE_SIZE = 2000;

class NodeAnalyzer {
  private readonly templates = new LruCache<TemplateFacts>(TEMPLATE_CACHE_SIZE);
  private readonly nodes: WeakMap<FlowNode, NodeAnalysis> | null;

  constructor(options: { readonly cacheNodes: boolean }) {
    this.nodes = options.cacheNodes ? new WeakMap() : null;
  }

  analyze(node: FlowNode, nodeType: CatalogNodeType): NodeAnalysis {
    const cached = this.nodes?.get(node);
    if (cached !== undefined) return cached;
    const { issues, expressions } = validateParameters(nodeType.parameters, node.parameters);
    const analysis: NodeAnalysis = {
      parameterIssues: issues,
      sites: expressions.map((site) => ({ path: site.path, facts: this.template(site.template) })),
    };
    this.nodes?.set(node, analysis);
    return analysis;
  }

  private template(template: string): TemplateFacts {
    let facts = this.templates.get(template);
    if (facts === undefined) {
      facts = analyzeTemplateFacts(template);
      this.templates.set(template, facts);
    }
    return facts;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Validación

type RawDiagnostic = {
  readonly code: FlowDiagnosticCode;
  readonly target: DiagnosticTarget;
  readonly params: Params;
  readonly fix?: DiagnosticFix;
};

function nodeTarget(nodeId: NodeId, parameterPath?: ParameterPath, span?: Span): DiagnosticTarget {
  return {
    kind: 'node',
    nodeId,
    ...(parameterPath === undefined ? {} : { parameterPath: [...parameterPath] }),
    ...(span === undefined ? {} : { span: { start: span.start, end: span.end } }),
  };
}

/** El primer segmento estático que una forma cerrada no tiene; null si existe o si no se puede saber. */
function unknownFieldIn(shape: ParameterSchema | undefined, path: readonly PathSegment[]): string | null {
  let current = shape;
  for (const segment of path) {
    if (current === undefined || segment.kind === 'dynamic') return null;
    if (segment.kind === 'index') {
      if (current.type !== 'array') return null;
      current = current.items;
      continue;
    }
    if (current.type !== 'object') return null;
    if (Object.hasOwn(current.properties, segment.name)) {
      current = current.properties[segment.name];
      continue;
    }
    const extra = current.additionalProperties;
    if (extra === true) return null;
    if (typeof extra === 'object') {
      current = extra;
      continue;
    }
    return segment.name;
  }
  return null;
}

class FlowValidationRun {
  private readonly diagnostics: RawDiagnostic[] = [];
  private readonly nodes: FlowNode[];
  private readonly edges: FlowEdge[];
  private readonly nodesById: ReadonlyMap<NodeId, FlowNode>;
  private readonly nodeTypes = new Map<NodeId, CatalogNodeType>();
  private readonly ports = new Map<NodeId, ResolvedPorts>();
  private readonly nodesByKey = new Map<string, FlowNode[]>();
  private readonly outputShapes = new Map<NodeId, ParameterSchema | undefined>();

  constructor(
    private readonly definition: FlowDefinition,
    private readonly options: ValidateFlowOptions,
    private readonly analyzer: NodeAnalyzer,
  ) {
    this.nodes = [...definition.nodes].sort((a, b) => compareIds(a.id, b.id));
    this.edges = [...definition.edges].sort((a, b) => compareIds(a.id, b.id));
    this.nodesById = new Map(this.nodes.map((node) => [node.id, node]));
    for (const node of this.nodes) {
      const sameKey = this.nodesByKey.get(node.key);
      if (sameKey === undefined) this.nodesByKey.set(node.key, [node]);
      else sameKey.push(node);
    }
  }

  private add(
    code: FlowDiagnosticCode,
    target: DiagnosticTarget,
    params: Params = {},
    fix?: DiagnosticFix,
  ): void {
    this.diagnostics.push(fix === undefined ? { code, target, params } : { code, target, params, fix });
  }

  run(): FlowValidationResult {
    this.checkDocument();
    this.checkNodes();
    this.resolveAllPorts();
    const validEdges = this.checkEdges();
    const graph = buildFlowGraph({ nodes: this.nodes, edges: validEdges });
    this.checkCycles(graph, validEdges);
    const activeTriggers = this.checkTriggers(graph);
    const ancestry = computeAncestry(this.definition, graph, activeTriggers);
    this.checkParametersAndExpressions(ancestry);
    this.checkCredentials();
    this.checkBindings();
    return finish(this.diagnostics, this.nodesById, ancestry);
  }

  /** Paso 1. */
  private checkDocument(): void {
    const flow: DiagnosticTarget = { kind: 'flow' };
    const ignored = this.options.ignoredEntries ?? 0;
    if (ignored > 0) this.add('FLOW_DOCUMENT_ENTRIES_IGNORED', flow, { count: ignored });
    if (this.nodes.length > MAX_FLOW_NODES) {
      this.add('FLOW_TOO_MANY_NODES', flow, { count: this.nodes.length, max: MAX_FLOW_NODES });
    }
    if (this.edges.length > MAX_FLOW_EDGES) {
      this.add('FLOW_TOO_MANY_EDGES', flow, { count: this.edges.length, max: MAX_FLOW_EDGES });
    }
  }

  /** Paso 2. */
  private checkNodes(): void {
    const { catalog } = this.options;
    for (const node of this.nodes) {
      const target = nodeTarget(node.id);
      const editKey: DiagnosticFix = { kind: 'editKey', nodeId: node.id };
      if (!isValidNodeKey(node.key)) this.add('FLOW_NODE_KEY_INVALID', target, { key: node.key }, editKey);
      if (node.key !== '' && (this.nodesByKey.get(node.key)?.length ?? 0) > 1) {
        this.add('FLOW_NODE_KEY_DUPLICATE', target, { key: node.key }, editKey);
      }
      if (node.label.trim() === '') this.add('FLOW_NODE_LABEL_EMPTY', target);

      const nodeType = catalog.getNodeType(node.type, node.typeVersion);
      const latest = catalog.latest?.(node.type);
      if (nodeType === undefined) {
        if (latest === undefined) this.add('FLOW_NODE_TYPE_UNKNOWN', target, { type: node.type });
        else
          this.add('FLOW_NODE_TYPE_VERSION_UNKNOWN', target, { type: node.type, version: node.typeVersion });
      } else {
        this.nodeTypes.set(node.id, nodeType);
        if (latest !== undefined && latest.version > node.typeVersion) {
          this.add('FLOW_NODE_TYPE_OUTDATED', target, {
            type: node.type,
            version: node.typeVersion,
            latest: latest.version,
          });
        }
      }

      if (node.parentId !== undefined && !this.isContainer(node.parentId, node.id)) {
        this.add('FLOW_NODE_PARENT_INVALID', target);
      }
      const size = jsonTextLength(node.parameters);
      if (size > MAX_NODE_PARAMETERS_JSON_LENGTH) {
        this.add('FLOW_NODE_PARAMETERS_TOO_LARGE', target, { size, max: MAX_NODE_PARAMETERS_JSON_LENGTH });
      }
    }
  }

  private isContainer(parentId: NodeId, childId: NodeId): boolean {
    const parent = this.nodesById.get(parentId);
    if (parent === undefined || parentId === childId) return false;
    return this.options.catalog.getNodeType(parent.type, parent.typeVersion)?.container === true;
  }

  private isTrigger(nodeId: NodeId): boolean {
    return this.nodeTypes.get(nodeId)?.category === 'trigger';
  }

  /** Paso 3. */
  private resolveAllPorts(): void {
    for (const node of this.nodes) {
      const nodeType = this.nodeTypes.get(node.id);
      if (nodeType !== undefined) this.ports.set(node.id, resolvePorts(nodeType, node));
    }
  }

  /** Paso 4. Devuelve las conexiones sin errores (las repetidas, que son advertencia, siguen contando). */
  private checkEdges(): FlowEdge[] {
    const valid: FlowEdge[] = [];
    const seen = new Set<string>();
    for (const edge of this.edges) {
      const target: DiagnosticTarget = { kind: 'edge', edgeId: edge.id };
      const fix: DiagnosticFix = { kind: 'removeEdge', edgeId: edge.id };
      const hasSource = this.nodesById.has(edge.source.nodeId);
      const hasTarget = this.nodesById.has(edge.target.nodeId);
      if (!hasSource) this.add('FLOW_EDGE_UNKNOWN_NODE', target, { side: 'source' }, fix);
      if (!hasTarget) this.add('FLOW_EDGE_UNKNOWN_NODE', target, { side: 'target' }, fix);
      if (!hasSource || !hasTarget) continue;
      if (edge.source.nodeId === edge.target.nodeId) {
        this.add('FLOW_EDGE_SELF_LOOP', target, {}, fix);
        continue;
      }
      if (this.isTrigger(edge.target.nodeId)) {
        this.add('FLOW_EDGE_INTO_TRIGGER', target, {}, fix);
        continue;
      }
      const sourcePorts = this.ports.get(edge.source.nodeId);
      const targetPorts = this.ports.get(edge.target.nodeId);
      if (sourcePorts !== undefined && targetPorts !== undefined) {
        const badSource = !sourcePorts.outputs.some((port) => port.name === edge.source.port);
        const badTarget = !targetPorts.inputs.some((port) => port.name === edge.target.port);
        if (badSource)
          this.add('FLOW_EDGE_UNKNOWN_PORT', target, { side: 'source', port: edge.source.port }, fix);
        if (badTarget)
          this.add('FLOW_EDGE_UNKNOWN_PORT', target, { side: 'target', port: edge.target.port }, fix);
        if (badSource || badTarget) continue;
      }
      const pair = JSON.stringify([
        edge.source.nodeId,
        edge.source.port,
        edge.target.nodeId,
        edge.target.port,
      ]);
      if (seen.has(pair)) this.add('FLOW_EDGE_DUPLICATE', target, {}, fix);
      seen.add(pair);
      valid.push(edge);
    }
    return valid;
  }

  /** Paso 5. */
  private checkCycles(graph: ReturnType<typeof buildFlowGraph>, edges: readonly FlowEdge[]): void {
    const componentOf = new Map<NodeId, readonly NodeId[]>();
    for (const component of findCycles(graph))
      for (const nodeId of component) componentOf.set(nodeId, component);
    for (const edge of edges) {
      const component = componentOf.get(edge.source.nodeId);
      if (component !== undefined && component === componentOf.get(edge.target.nodeId)) {
        this.add('FLOW_CYCLE', { kind: 'edge', edgeId: edge.id }, { size: component.length });
      }
    }
  }

  /** Paso 6. Devuelve los disparadores activos. */
  private checkTriggers(graph: ReturnType<typeof buildFlowGraph>): NodeId[] {
    const triggers = this.nodes.filter((node) => this.isTrigger(node.id));
    const active = triggers.filter((node) => node.disabled !== true).map((node) => node.id);
    if (active.length === 0) {
      // Sin disparadores activos, no se marca cada nodo como inalcanzable: FLOW_NO_TRIGGER ya lo explica.
      this.add(
        'FLOW_NO_TRIGGER',
        { kind: 'flow' },
        { disabledTriggers: triggers.length },
        { kind: 'addTrigger' },
      );
      return active;
    }
    const reached = reachableFrom(active, (nodeId) =>
      (graph.outgoing.get(nodeId) ?? []).map((edge) => edge.target.nodeId),
    );
    for (const node of this.nodes) {
      if (!this.isTrigger(node.id) && !reached.has(node.id))
        this.add('FLOW_NODE_UNREACHABLE', nodeTarget(node.id));
    }
    return active;
  }

  /** Pasos 7 y 8: solo nodos con tipo conocido y sin `disabled` (un nodo desactivado no corre). */
  private checkParametersAndExpressions(ancestry: FlowAncestry): void {
    for (const node of this.nodes) {
      const nodeType = this.nodeTypes.get(node.id);
      if (nodeType === undefined || node.disabled === true) continue;
      const analysis = this.analyzer.analyze(node, nodeType);
      for (const issue of analysis.parameterIssues) {
        const fix: DiagnosticFix | undefined =
          issue.fix === 'convertToExpression'
            ? { kind: 'convertToExpression', nodeId: node.id, parameterPath: [...issue.path] }
            : undefined;
        this.add(issue.code, nodeTarget(node.id, issue.path), issue.params, fix);
      }
      for (const site of analysis.sites) this.checkSite(node, site, ancestry);
    }
  }

  private checkSite(node: FlowNode, site: SiteAnalysis, ancestry: FlowAncestry): void {
    const { path, facts } = site;
    for (const issue of facts.issues)
      this.add(issue.code, nodeTarget(node.id, path, issue.span), issue.params);
    for (const reference of facts.references) this.checkReference(node, path, reference, ancestry);
    const { variables } = this.options;
    if (variables === undefined) return;
    for (const use of facts.variables) {
      if (!variables.has(use.name)) {
        this.add('FLOW_EXPRESSION_UNKNOWN_VARIABLE', nodeTarget(node.id, path, use.span), { name: use.name });
      }
    }
  }

  private checkReference(
    node: FlowNode,
    path: ParameterPath,
    reference: NodeReference,
    ancestry: FlowAncestry,
  ): void {
    const { key } = reference;
    const matches = this.nodesByKey.get(key) ?? [];
    const keyTarget = nodeTarget(node.id, path, reference.keySpan);
    const target = nodeTarget(node.id, path, reference.span);
    const [referenced] = matches;

    if (referenced === undefined) {
      const candidates = [...this.nodesByKey.keys()].filter(
        (candidate) => candidate !== '' && candidate !== node.key,
      );
      const suggestion = nearestKey(key, candidates);
      if (suggestion === null) {
        this.add('FLOW_EXPRESSION_UNKNOWN_NODE', keyTarget, { key });
      } else {
        this.add(
          'FLOW_EXPRESSION_UNKNOWN_NODE',
          keyTarget,
          { key, suggestion },
          {
            kind: 'replaceReference',
            nodeId: node.id,
            parameterPath: [...path],
            fromKey: key,
            toKey: suggestion,
          },
        );
      }
      return;
    }
    if (matches.length > 1) {
      this.add('FLOW_EXPRESSION_AMBIGUOUS_NODE', keyTarget, { key });
      return;
    }
    if (referenced.id === node.id) {
      this.add('FLOW_EXPRESSION_SELF_REFERENCE', target);
      return;
    }
    if (!ancestry.isAncestor(referenced.id, node.id)) {
      this.add('FLOW_EXPRESSION_NOT_ANCESTOR', target, { key });
    } else if (referenced.disabled === true) {
      this.add('FLOW_EXPRESSION_REFERENCES_DISABLED', target, { key });
    } else if (!ancestry.alwaysRunsBefore(referenced.id, node.id)) {
      this.add('FLOW_EXPRESSION_MAYBE_MISSING', target, { key });
    }

    if (reference.property !== 'output' || reference.path.length === 0) return;
    const field = unknownFieldIn(this.outputShapeOf(referenced), reference.path);
    if (field !== null) this.add('FLOW_EXPRESSION_UNKNOWN_FIELD', target, { key, field });
  }

  private outputShapeOf(node: FlowNode): ParameterSchema | undefined {
    if (!this.outputShapes.has(node.id)) {
      const nodeType = this.nodeTypes.get(node.id);
      this.outputShapes.set(node.id, nodeType === undefined ? undefined : resolveOutputShape(nodeType, node));
    }
    return this.outputShapes.get(node.id);
  }

  /** Paso 9. */
  private checkCredentials(): void {
    const { mode, credentials } = this.options;
    for (const node of this.nodes) {
      const nodeType = this.nodeTypes.get(node.id);
      if (nodeType === undefined || node.disabled === true) continue;
      for (const requirement of nodeType.credentials) {
        if (!requirement.required) continue;
        const params = { name: requirement.name };
        if (mode === 'draft') {
          this.add('FLOW_CREDENTIAL_PENDING', nodeTarget(node.id), params);
          continue;
        }
        const credentialId = node.credentials?.[requirement.name];
        const exists =
          credentialId !== undefined && (credentials?.exists(credentialId, requirement.type) ?? true);
        if (!exists) this.add('FLOW_CREDENTIAL_MISSING', nodeTarget(node.id), params);
      }
    }
  }

  /** Paso 10. "Posterior" es por elementId: el mismo criterio con que FlowStore elige el vínculo que gana. */
  private checkBindings(): void {
    const { board } = this.options;
    const bindings = [...this.definition.bindings].sort(
      (a, b) => compareIds(a.elementId, b.elementId) || compareIds(a.id, b.id),
    );
    const seenElements = new Set<string>();
    const boundNodes = new Set<NodeId>();
    for (const binding of bindings) {
      const { elementId } = binding;
      const target: DiagnosticTarget = { kind: 'binding', elementId };
      const unbind: DiagnosticFix = { kind: 'unbindElement', elementId };
      if (seenElements.has(elementId)) {
        this.add('FLOW_BINDING_ELEMENT_DUPLICATE', target);
        continue;
      }
      seenElements.add(elementId);

      const nodeIds = [...new Set(binding.nodeIds)];
      if (nodeIds.some((nodeId) => boundNodes.has(nodeId)))
        this.add('FLOW_BINDING_NODE_DUPLICATE', target, {}, unbind);
      for (const nodeId of nodeIds) boundNodes.add(nodeId);
      const missing = nodeIds.filter((nodeId) => !this.nodesById.has(nodeId)).length;
      if (missing > 0) {
        this.add(
          'FLOW_BINDING_NODES_MISSING',
          target,
          { count: missing },
          { kind: 'pruneBinding', elementId },
        );
      }

      if (board === undefined) continue;
      const element = board.elements.get(elementId);
      if (element === undefined) this.add('FLOW_BINDING_ELEMENT_MISSING', target, {}, unbind);
      else if (element.kind === 'frame') this.add('FLOW_BINDING_ELEMENT_IS_FRAME', target, {}, unbind);
      else if (element.frameId !== board.processId) {
        this.add('FLOW_BINDING_ELEMENT_OUTSIDE_PROCESS', target, {}, unbind);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Paso 11: severidad, ids y orden

const TARGET_RANK: Readonly<Record<DiagnosticTarget['kind'], number>> = {
  flow: 0,
  node: 1,
  edge: 2,
  binding: 3,
};

function targetId(target: DiagnosticTarget): string {
  switch (target.kind) {
    case 'flow':
      return '';
    case 'node':
      return target.nodeId;
    case 'edge':
      return target.edgeId;
    case 'binding':
      return target.elementId;
  }
}

function pathOf(target: DiagnosticTarget): ParameterPath {
  return target.kind === 'node' ? (target.parameterPath ?? []) : [];
}

function spanStartOf(target: DiagnosticTarget): number | undefined {
  return target.kind === 'node' ? target.span?.start : undefined;
}

/** Segmento a segmento: así "cases.2" va antes que "cases.10". */
function comparePaths(a: ParameterPath, b: ParameterPath): number {
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    const left = a[index];
    const right = b[index];
    if (left === right || left === undefined || right === undefined) continue;
    if (typeof left === 'number' && typeof right === 'number') return left - right;
    return compareIds(String(left), String(right));
  }
  return a.length - b.length;
}

function compareDiagnostics(
  a: RawDiagnostic,
  b: RawDiagnostic,
  nodesById: ReadonlyMap<NodeId, FlowNode>,
): number {
  const byKind = TARGET_RANK[a.target.kind] - TARGET_RANK[b.target.kind];
  if (byKind !== 0) return byKind;
  if (a.target.kind === 'node' && b.target.kind === 'node' && a.target.nodeId !== b.target.nodeId) {
    const pa = nodesById.get(a.target.nodeId)?.position;
    const pb = nodesById.get(b.target.nodeId)?.position;
    const byPosition = (pa?.y ?? 0) - (pb?.y ?? 0) || (pa?.x ?? 0) - (pb?.x ?? 0);
    if (byPosition !== 0) return byPosition;
  }
  return (
    compareIds(targetId(a.target), targetId(b.target)) ||
    comparePaths(pathOf(a.target), pathOf(b.target)) ||
    (spanStartOf(a.target) ?? -1) - (spanStartOf(b.target) ?? -1) ||
    compareIds(a.code, b.code)
  );
}

function pushTo<K>(map: Map<K, FlowDiagnostic[]>, key: K, diagnostic: FlowDiagnostic): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [diagnostic]);
  else list.push(diagnostic);
}

function finish(
  raw: readonly RawDiagnostic[],
  nodesById: ReadonlyMap<NodeId, FlowNode>,
  ancestry: FlowAncestry,
): FlowValidationResult {
  const sorted = [...raw].sort((a, b) => compareDiagnostics(a, b, nodesById));
  const occurrences = new Map<string, number>();
  const flowLevel: FlowDiagnostic[] = [];
  const byNodeId = new Map<NodeId, FlowDiagnostic[]>();
  const byEdgeId = new Map<EdgeId, FlowDiagnostic[]>();
  const byElementId = new Map<string, FlowDiagnostic[]>();
  let errorCount = 0;

  const diagnostics = sorted.map((entry): FlowDiagnostic => {
    const { target } = entry;
    const prefix = `${entry.code}|${target.kind}|${targetId(target)}|${pathOf(target).join('.')}|${spanStartOf(target) ?? ''}`;
    const n = occurrences.get(prefix) ?? 0;
    occurrences.set(prefix, n + 1);
    const severity = DIAGNOSTIC_SEVERITY[entry.code];
    if (severity === 'error') errorCount++;
    const diagnostic: FlowDiagnostic = {
      id: `${prefix}|${n}`,
      code: entry.code,
      severity,
      target,
      params: { ...entry.params },
      ...(entry.fix === undefined ? {} : { fix: entry.fix }),
    };
    switch (target.kind) {
      case 'flow':
        flowLevel.push(diagnostic);
        break;
      case 'node':
        pushTo(byNodeId, target.nodeId, diagnostic);
        break;
      case 'edge':
        pushTo(byEdgeId, target.edgeId, diagnostic);
        break;
      case 'binding':
        pushTo(byElementId, target.elementId, diagnostic);
        break;
    }
    return diagnostic;
  });

  return {
    diagnostics,
    errorCount,
    warningCount: diagnostics.length - errorCount,
    flowLevel,
    byNodeId,
    byEdgeId,
    byElementId,
    ancestry,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// API

export function validateFlow(definition: FlowDefinition, options: ValidateFlowOptions): FlowValidationResult {
  return new FlowValidationRun(definition, options, new NodeAnalyzer({ cacheNodes: false })).run();
}

/** Cachea por identidad de FlowNode los issues de parámetros y el análisis de sus plantillas, y los parseos por texto
 *  (LRU de 2 000). El grafo y las referencias se recalculan siempre. */
export function createFlowValidator(
  options: Omit<ValidateFlowOptions, 'board' | 'ignoredEntries'>,
): FlowValidator {
  const analyzer = new NodeAnalyzer({ cacheNodes: true });
  return {
    validate(definition, extra = {}) {
      return new FlowValidationRun(definition, { ...options, ...extra }, analyzer).run();
    },
  };
}

/** Para PublishFlow: ok con la definición si no hay errores (las advertencias no bloquean). Siempre valida en modo
 *  publish, y el error trae solo los diagnósticos que bloquean. */
export function validateFlowForPublish(
  definition: FlowDefinition,
  options: ValidateFlowOptions,
): Result<FlowDefinition, readonly FlowDiagnostic[]> {
  const result = validateFlow(definition, { ...options, mode: 'publish' });
  if (result.errorCount === 0) return ok(definition);
  return err(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error'));
}

/**
 * Largo de `JSON.stringify(value)`. JSON.stringify lanza con un valor muy anidado (agota la pila); en ese caso se
 * cuenta igual, recorriendo con una pila propia.
 */
function jsonTextLength(value: JsonValue | Readonly<Record<string, JsonValue>>): number {
  try {
    return JSON.stringify(value).length;
  } catch {
    return iterativeJsonTextLength(value);
  }
}

function iterativeJsonTextLength(value: JsonValue | Readonly<Record<string, JsonValue>>): number {
  let length = 0;
  const pending: (JsonValue | Readonly<Record<string, JsonValue>>)[] = [value];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (typeof next !== 'object' || next === null) {
      length += JSON.stringify(next).length;
      continue;
    }
    const children: (JsonValue | Readonly<Record<string, JsonValue>>)[] = Array.isArray(next)
      ? next
      : Object.values(next);
    const keys = Array.isArray(next) ? [] : Object.keys(next);
    // Corchetes o llaves, una coma entre hijos y, en un objeto, cada clave entre comillas con sus dos puntos.
    length += 2 + Math.max(children.length - 1, 0);
    for (const key of keys) length += JSON.stringify(key).length + 1;
    for (const child of children) pending.push(child);
  }
  return length;
}
