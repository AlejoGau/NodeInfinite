import { nodeIdSchema, processIdSchema, type NodeId, type ProcessId } from '@nodeinfinite/contracts';

/**
 * Rutas de la pantalla de trabajo (docs/12-vista-tecnica.md §9.5, D8): un router propio mínimo con las URLs de
 * doc 11. `parseRoute` y `formatRoute` son puras; useRoute (use-route.ts) las conecta con el historial.
 */
export type WorkspaceView = 'board' | 'flow';

export type Route =
  | { readonly view: 'board'; readonly processId: ProcessId | null; readonly elementId: string | null }
  | { readonly view: 'flow'; readonly processId: ProcessId | null; readonly nodeId: NodeId | null };

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const PROCESS_PATH = /^\/p\/([^/]+)\/(board|flow)\/?$/;

const BOARD_HOME: Route = { view: 'board', processId: null, elementId: null };
const FLOW_HOME: Route = { view: 'flow', processId: null, nodeId: null };

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function parseProcessId(raw: string | null): ProcessId | null {
  if (raw === null || !ID_PATTERN.test(raw)) return null;
  const parsed = processIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function parseNodeId(raw: string | null): NodeId | null {
  if (raw === null || !ID_PATTERN.test(raw)) return null;
  const parsed = nodeIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function parseElementId(raw: string | null): string | null {
  return raw !== null && ID_PATTERN.test(raw) ? raw : null;
}

/**
 * "/" → board(null, null); "/p/:id/board?element=" → board; "/p/:id/flow?node=" → flow; "/flow" → flow(null, null).
 * Ids fuera de [A-Za-z0-9_-]{1,64} → null (sin proceso, tampoco hay elemento ni nodo). Otra ruta → board(null, null).
 */
export function parseRoute(location: { readonly pathname: string; readonly search: string }): Route {
  const { pathname } = location;
  if (pathname === '/flow' || pathname === '/flow/') return FLOW_HOME;

  const match = PROCESS_PATH.exec(pathname);
  const rawId = match?.[1];
  const view = match?.[2];
  if (rawId === undefined || view === undefined) return BOARD_HOME;

  const processId = parseProcessId(safeDecode(rawId));
  const params = new URLSearchParams(location.search);
  if (view === 'flow') {
    return { view: 'flow', processId, nodeId: processId === null ? null : parseNodeId(params.get('node')) };
  }
  return {
    view: 'board',
    processId,
    elementId: processId === null ? null : parseElementId(params.get('element')),
  };
}

export function formatRoute(route: Route): string {
  if (route.processId === null) return route.view === 'flow' ? '/flow' : '/';
  const base = `/p/${encodeURIComponent(route.processId)}/${route.view}`;
  const selected = route.view === 'flow' ? route.nodeId : route.elementId;
  if (selected === null) return base;
  const name = route.view === 'flow' ? 'node' : 'element';
  return `${base}?${new URLSearchParams({ [name]: selected }).toString()}`;
}
