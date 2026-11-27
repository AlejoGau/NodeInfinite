# Modelo de dominio

Las entidades del sistema, sus reglas y sus estados. Los nombres siguen el [glosario](02-glosario.md). Los tipos de este documento son bocetos: la definición de verdad va a vivir en `packages/contracts`, en Zod.

## Mapa de entidades

```mermaid
erDiagram
  ORGANIZATION ||--o{ MEMBERSHIP : tiene
  USER ||--o{ MEMBERSHIP : "es miembro"
  ORGANIZATION ||--o{ WORKSPACE : contiene
  ORGANIZATION ||--o{ CREDENTIAL : guarda
  ORGANIZATION ||--o{ AUDIT_EVENT : registra
  WORKSPACE ||--o{ PROCESS : contiene
  WORKSPACE ||--|| BOARD_DOCUMENT : "vista negocio"
  BOARD_DOCUMENT ||--o{ FRAME : "un marco por proceso"
  PROCESS ||--|| FRAME : "se dibuja como"
  PROCESS ||--|| FLOW_DOCUMENT : "vista técnica (borrador)"
  PROCESS ||--o{ FLOW_VERSION : publica
  FLOW_VERSION ||--o{ EXECUTION : "se ejecuta en"
  EXECUTION ||--o{ NODE_RUN : registra
  EXECUTION ||--o{ EXECUTION : "subproceso"
  NODE_RUN ||--o| HUMAN_TASK : crea
```

## Convenciones generales

- **Identificadores:** UUIDv7, generados en la aplicación. Ordenan por fecha, lo que conviene a los índices. En TypeScript son *branded types* (`ProcessId`, `NodeId`) para que no se puedan mezclar por error.
- **Tenencia:** toda entidad que pertenece a un cliente tiene `organizationId`. No hay excepciones.
- **Fechas:** se guardan en UTC (`timestamptz`). Cada organización tiene una zona horaria, y cada proceso la puede sobrescribir; los horarios ("todos los días a las 9") y las esperas ("24 h antes del turno") se calculan en esa zona, incluidos los cambios de horario de verano.
- **Inmutabilidad:** lo publicado y lo ejecutado no se modifica. Las versiones, los intentos de paso y los eventos de auditoría solo se agregan.

## Organización, miembros y espacios

```ts
type Organization = {
  id: OrganizationId;
  name: string;
  timezone: string;           // "America/Argentina/Buenos_Aires"
  plan: PlanId;
  createdAt: Date;
};

type Membership = {
  organizationId: OrganizationId;
  userId: UserId;
  role: Role;                 // owner | admin | builder | collaborator | operator | viewer
  workspaceRoles?: Record<WorkspaceId, Role>; // un rol distinto en un espacio puntual
};

type Workspace = { id: WorkspaceId; organizationId: OrganizationId; name: string };
```

**Invariantes**
- Una organización tiene al menos un miembro con rol `owner`.
- Un rol por espacio no puede dar más permisos que los que el miembro puede delegar.

## Proceso

El proceso es el agregado central: une el tablero, el borrador del flujo y sus versiones.

```ts
type Process = {
  id: ProcessId;
  organizationId: OrganizationId;
  workspaceId: WorkspaceId;
  name: string;
  description?: string;
  timezone?: string;               // si no está, usa la de la organización
  activeVersionId?: FlowVersionId; // la versión que escuchan los disparadores
  status: 'active' | 'archived';
};
```

**Invariantes**
- Un proceso se dibuja como exactamente un marco en el tablero de su espacio de trabajo, y tiene exactamente un documento de flujo ([ADR-0014](adr/0014-un-tablero-por-espacio-con-procesos-como-marcos.md)).
- Hay como máximo **una versión activa** por proceso. Activar una versión desactiva la anterior: sus disparadores dejan de escuchar, pero las ejecuciones que ya estaban en curso terminan con su propia versión.
- Un proceso archivado no tiene versión activa.

Publicar y activar son dos pasos distintos. Así se puede publicar, probar la versión y recién después ponerla a escuchar. La UI puede ofrecer "publicar y activar" como un solo botón.

## Documento del tablero

Hay uno por espacio de trabajo y vive en un documento Yjs (ver [Tablero y vistas](05-tablero-y-vistas.md#colaboración)). La definición de verdad está en `packages/contracts/src/board.ts`; esta es su forma:

```ts
type BoardDocument = {
  elements: Record<ElementId, BoardElement>;   // mapa Yjs "elements"
  connectors: Record<ConnectorId, Connector>;  // mapa Yjs "connectors"
};

type BoardElement =
  | { kind: 'sticky'; color: StickyColor; text: string; geometry: Geometry; frameId?: ElementId; automationRequest?: AutomationRequest }
  | { kind: 'shape'; variant: 'rectangle' | 'diamond' | 'ellipse'; text: string; geometry: Geometry; frameId?: ElementId; automationRequest?: AutomationRequest }
  | { kind: 'text'; text: string; geometry: Geometry; frameId?: ElementId; automationRequest?: AutomationRequest }
  | { kind: 'frame'; title: string; geometry: Geometry };   // un marco es un proceso

// Lo pone el negocio con «Quiero que esto se haga solo». Nunca se marca como resuelto: un vínculo gana sobre él.
type AutomationRequest = { requestedAt: string /* ISO */; note?: string /* hasta 500 */ };

type Geometry = { x: number; y: number; width: number; height: number };
// Con frameId, la posición es relativa al marco: mover el proceso mueve sus pasos.

type Connector = { id: ConnectorId; from: ElementId; to: ElementId; fromSide?: Side; toSide?: Side };
```

**Implementado:** el pedido de automatización (`automationRequest`, D12): solo en elementos de contenido dentro de un marco, se conserva al mover y al editar el texto, se borra con el elemento y deshacer lo cubre. Es aditivo, así que `BOARD_SCHEMA_VERSION` no cambió.

**Previsto, todavía no implementado:** `meta.schemaVersion` con migraciones al cargar, `zIndex` fraccionario para reordenar sin conflictos e imágenes (`assetId`, con el archivo en S3).

**Reglas del documento** (implementadas en `BoardStore`):
- Todo lo que se lee del documento se valida con Zod; lo inválido se ignora.
- Borrar un marco borra lo que contiene; borrar un elemento borra sus conectores.
- No hay conectores de un elemento a sí mismo ni repetidos.
- Un texto suelto que queda vacío se elimina.
- Deshacer y rehacer cubren solo los cambios del propio usuario, no la carga desde disco ni los cambios de otros.

El tablero **no guarda vínculos**: los vínculos viven en el documento del flujo. Ver por qué en [ADR-0006](adr/0006-borrador-colaborativo-y-versiones-inmutables.md).

## Documento del flujo y `FlowDefinition`

El borrador del flujo también vive en un documento Yjs, con un `Y.Map` por nodo y otro por sus parámetros (mover y editar a la vez no se pisan), las conexiones por id, los vínculos **con el `elementId` como clave** (la regla «un elemento, un vínculo» se cumple por la estructura aun con conversiones concurrentes) y un mapa `meta` con `schemaVersion` y `processId`. Un documento de una versión más nueva se abre solo para leer. El codec está en `packages/flow-document`. Al publicarse, se convierte en una `FlowDefinition`: JSON validado e inmutable.

```ts
type FlowDefinition = {
  schemaVersion: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
  bindings: Binding[];
  settings: {
    errorProcessId?: ProcessId;    // proceso que se dispara si una ejecución falla
    maxConcurrentExecutions?: number;
  };
};

type FlowNode = {
  id: NodeId;                      // no cambia nunca
  key: string;                     // "recibir_turno": único en el flujo, lo usan las expresiones
  type: string;                    // "core.sendEmail"
  typeVersion: number;             // versión del tipo de nodo, fijada al publicar
  label: string;                   // nombre visible, editable libremente
  parameters: Record<string, JsonValue>; // un valor fijo, o { $expr: "…{{ }}…" } si es una expresión (ADR-0016)
  credentials?: Record<string, CredentialId>;
  policy?: NodePolicy;             // reintentos, timeout, qué hacer ante un error
  position: { x: number; y: number }; // posición en la vista técnica
  parentId?: NodeId;               // nodo contenedor, por ejemplo un "Para cada"
  disabled?: boolean;
};

type FlowEdge = {
  id: EdgeId;
  source: { nodeId: NodeId; port: string };
  target: { nodeId: NodeId; port: string };
};

type Binding = {
  id: BindingId;
  elementId: ElementId;            // elemento del tablero
  nodeIds: NodeId[];               // uno o varios nodos: un paso de negocio puede ser un grupo
};

type NodePolicy = {
  retry?: { maxAttempts: number; backoff: 'fixed' | 'exponential'; initialDelayMs: number };
  timeoutMs?: number;
  onError: 'fail' | 'continue';    // continue: aparece el puerto implícito "error" (D5); fail no lo tiene
};
```

**Expresiones en los parámetros.** Un parámetro con expresión se guarda como valor etiquetado `{ "$expr": "Hola {{ nodes.recibir_turno.output.nombre }}" }`; cualquier otro valor es fijo y conserva su tipo. Así no hay ambigüedad entre un texto con llaves y una plantilla, y renombrar una clave toca solo expresiones ([ADR-0016](adr/0016-dialecto-de-parametros-y-expresiones-etiquetadas.md), en Propuesta).

**El puerto `error`.** Ningún tipo de nodo lo declara: existe solo si la política efectiva del nodo dice `onError: 'continue'`, y al volver a `fail` las conexiones que salían de él se quitan.

`key` y `label` están separados a propósito. El `label` se puede cambiar sin romper nada; la `key` es lo que referencian las expresiones, y renombrarla es un *refactor* que actualiza todas sus referencias.

### Reglas que se validan al publicar

Un borrador puede estar inválido en cualquier momento; una versión publicada no.

**Estructura**
- Cada `key` es única y respeta el formato `snake_case`.
- Cada conexión une un puerto de salida existente con un puerto de entrada existente.
- El grafo no tiene ciclos. Las repeticiones se hacen con el nodo contenedor "Para cada" ([ADR-0011](adr/0011-datos-entre-nodos.md)).
- Hay al menos un disparador, y los disparadores no tienen entradas.

**Contenido**
- Cada nodo usa un tipo y una versión que existen en el catálogo.
- Los parámetros validan contra el schema de esa versión del tipo.
- Las expresiones parsean y solo referencian nodos **anteriores** en el grafo (ancestros), que son los únicos cuyos datos pueden existir en ese momento.
- Las credenciales referenciadas existen, pertenecen a la organización y son del tipo que pide el nodo.

**Vínculos**
- Un elemento tiene como máximo un vínculo, y un nodo pertenece como máximo a un vínculo.
- Un vínculo que apunta a algo que ya no existe (huérfano) **no bloquea** la publicación, porque el tablero es una vista; se informa como advertencia.

Las advertencias que no bloquean (nodo desconectado, expresión que puede no tener valor porque su nodo está en una rama que quizás no corre) se muestran en el editor mientras se trabaja.

## Versión publicada

```ts
type FlowVersion = {
  id: FlowVersionId;
  organizationId: OrganizationId;
  processId: ProcessId;
  number: number;                  // 1, 2, 3... por proceso
  kind: 'published' | 'test';      // test: copia efímera para una ejecución de prueba
  definition: FlowDefinition;      // inmutable
  boardSnapshotRef: AssetRef;      // el tablero tal como estaba al publicar
  createdBy: UserId;
  createdAt: Date;
  note?: string;                   // qué cambió, escrito por quien publica
};
```

La versión guarda también una foto del tablero. Así, una ejecución vieja se puede mostrar sobre el dibujo tal como era cuando corrió, aunque el tablero haya cambiado después.

## Ejecución

```ts
type Execution = {
  id: ExecutionId;
  organizationId: OrganizationId;
  processId: ProcessId;
  flowVersionId: FlowVersionId;
  test: boolean;
  status: ExecutionStatus;
  trigger: { nodeId: NodeId; kind: TriggerKind; receivedAt: Date };
  parentExecutionId?: ExecutionId; // si la lanzó un "Llamar a proceso"
  idempotencyKey?: string;         // evita duplicar ejecuciones por el mismo evento
  lease?: { owner: string; expiresAt: Date };
  startedAt?: Date;
  finishedAt?: Date;
  error?: ExecutionError;
};
```

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running: un worker toma el lease
  running --> waiting: espera tiempo, un evento o una tarea humana
  waiting --> queued: se cumple la espera
  running --> queued: lease vencido o presupuesto de tiempo agotado
  running --> succeeded: no quedan nodos pendientes
  running --> failed: error no manejado
  failed --> queued: reintento manual desde el paso fallido
  queued --> cancelled
  running --> cancelled
  waiting --> cancelled
  succeeded --> [*]
  failed --> [*]
  cancelled --> [*]
```

## Intento de paso

Cada intento de ejecutar un nodo es un `NodeRun`. Un reintento no modifica el intento anterior: crea uno nuevo con `attempt + 1`. Así queda la historia completa de lo que pasó.

```ts
type NodeRun = {
  id: NodeRunId;
  organizationId: OrganizationId;
  executionId: ExecutionId;
  nodeId: NodeId;
  scope?: string;                  // iteración dentro de un "Para cada": "loop_clientes[3]"
  attempt: number;
  status: 'queued' | 'running' | 'waiting' | 'succeeded' | 'failed' | 'skipped' | 'cancelled';
  activatedPorts?: string[];       // por qué salidas siguió el flujo
  inputRef?: PayloadRef;           // datos resueltos con los que corrió
  outputRef?: PayloadRef;          // en la base si son chicos; en S3 si superan el límite
  wait?: { kind: 'until' | 'event' | 'task'; resumeAt?: Date; taskId?: HumanTaskId };
  error?: NodeFailure;
  startedAt?: Date;
  finishedAt?: Date;
};
```

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running
  queued --> skipped: su rama no se tomó
  running --> succeeded
  running --> waiting
  waiting --> running: se reanuda
  running --> failed
  queued --> cancelled
  waiting --> cancelled
  succeeded --> [*]
  failed --> [*]
  skipped --> [*]
  cancelled --> [*]
```

## Tarea humana

```ts
type HumanTask = {
  id: HumanTaskId;
  organizationId: OrganizationId;
  executionId: ExecutionId;
  nodeRunId: NodeRunId;
  title: string;                   // ya resuelto: "Aprobar compra de $ 1.200.000 de Juan Pérez"
  description?: string;
  form?: JsonSchema;               // qué tiene que completar la persona
  assignee: { kind: 'user'; userId: UserId } | { kind: 'role'; role: string };
  status: 'open' | 'completed' | 'cancelled' | 'expired';
  dueAt?: Date;
  completedBy?: UserId;
  result?: unknown;                // lo que completó; pasa a ser la salida del nodo
};
```

**Invariantes**
- Solo la puede completar el usuario asignado o un miembro con el rol asignado.
- Se completa una sola vez. El segundo intento recibe un error de conflicto, no un segundo avance de la ejecución.
- Si vence, el nodo sigue por su puerto `expired`, si el flujo lo conectó; si no, la ejecución falla con un mensaje de negocio.

## Credencial

```ts
type Credential = {
  id: CredentialId;
  organizationId: OrganizationId;
  workspaceId?: WorkspaceId;       // si no está, la pueden usar todos los espacios
  type: string;                    // "googleOAuth2", "smtp"
  name: string;                    // "Gmail de la peluquería"
  encryptedData: EncryptedBlob;    // nunca sale del backend
  createdBy: UserId;
  lastUsedAt?: Date;
};
```

## Eventos de dominio

Se guardan en la misma transacción que el cambio que los produce (outbox) y se despachan después. Nombres en pasado.

| Evento | Lo emite | Lo consumen |
|---|---|---|
| `ProcessCreated` | workspace | audit |
| `FlowPublished` | flow | audit |
| `ProcessVersionActivated` / `ProcessVersionDeactivated` | flow | execution (registra o quita disparadores), audit |
| `ExecutionStarted` / `ExecutionFinished` | execution | api (estado en vivo), board (estado de los pasos) |
| `NodeRunFinished` | execution | api (estado en vivo) |
| `HumanTaskCreated` / `HumanTaskCompleted` / `HumanTaskExpired` | tasks | execution (reanuda), notificaciones |
| `CredentialCreated` / `CredentialUpdated` / `CredentialDeleted` | credentials | audit |
| `MembershipChanged` | tenancy | identity (invalida sesiones si corresponde), audit |
