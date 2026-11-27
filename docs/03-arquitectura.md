# Arquitectura

Cómo está armado NodeInfinite: qué piezas hay, qué hace cada una, cómo se reparten las responsabilidades en el código y por dónde pasan los flujos principales. El *por qué* de cada decisión está en los [ADRs](adr/README.md); acá se describe el resultado.

## Atributos de calidad

Ordenados por prioridad. Cuando dos chocan, gana el de más arriba.

1. **Fiabilidad de ejecución.** Una ejecución aceptada no se pierde. Sobrevive a la caída de un proceso y puede esperar días o semanas sin ocupar memoria.
2. **Aislamiento entre organizaciones.** Los datos de una organización no son visibles para otra, ni siquiera ante un bug en una consulta.
3. **Seguridad.** Las credenciales se guardan cifradas y solo se descifran en el momento de usarse. Las expresiones y el código de los usuarios no tienen acceso al servidor.
4. **Extensibilidad.** Agregar un nodo o una integración no toca el núcleo.
5. **Escalabilidad horizontal.** Más carga se resuelve con más instancias, no con un rediseño.
6. **Portabilidad.** El mismo producto corre en nuestra nube y en la infraestructura de un cliente.
7. **Colaboración en tiempo real** en los dos editores.
8. **Evolución sin rupturas.** Flujos, tipos de nodo y documentos están versionados.
9. **Observabilidad.** Cada ejecución se puede seguir paso a paso, y cada request se puede rastrear de punta a punta.

## Stack

| Pieza | Tecnología | Estado | Dónde se decide |
|---|---|---|---|
| Lenguaje | TypeScript estricto en todo el sistema | Aceptado | [ADR-0002](adr/0002-typescript-de-punta-a-punta.md) |
| Runtime del backend | Node.js LTS | Aceptado | ADR-0002 |
| Frontend | React (SPA) | Aceptado | ADR-0002 |
| Monorepo | npm workspaces + Turborepo (npm viene con Node; pnpm queda como opción) | Propuesto | ADR-0002 |
| Schemas y validación | Zod, fuente única de tipos y de JSON Schema | Propuesto | ADR-0002 |
| Herramientas del frontend | Vite; TanStack Query para datos del servidor; Zustand para estado de UI | Propuesto | — |
| Design system | Radix UI + Tailwind CSS sobre tokens en variables CSS; íconos Lucide; Plus Jakarta Sans y Fira Code | Propuesto | [Diseño UI/UX](11-diseno-ui-ux.md) |
| Backend | Monolito modular y hexagonal; NestJS solo en las capas externas | Propuesto | [ADR-0004](adr/0004-monolito-modular-hexagonal.md) |
| Lienzo de la vista técnica | xyflow (React Flow) | Aceptado | [ADR-0007](adr/0007-tecnologia-de-lienzo.md) |
| Lienzo de la vista negocio | xyflow | Aceptado | ADR-0007 |
| Colaboración en tiempo real | Yjs + Hocuspocus desde el inicio (hoy Yjs se guarda en el navegador) | **Requiere decisión** | [ADR-0006](adr/0006-borrador-colaborativo-y-versiones-inmutables.md) |
| Asistente | Puerto `ProcessAssistant`: IA local con Ollama y modo básico sin IA | Aceptado | [ADR-0013](adr/0013-asistente-que-dibuja-procesos.md) |
| Base de datos | PostgreSQL + Drizzle | Propuesto | [ADR-0009](adr/0009-postgresql-y-drizzle.md) |
| Cola de trabajos | pg-boss, detrás de un puerto | Propuesto | [ADR-0008](adr/0008-motor-de-ejecucion-durable.md) |
| Archivos y datos grandes | Almacenamiento compatible con S3 (MinIO en local y self-host) | Propuesto | [ADR-0003](adr/0003-saas-multitenant-preparado-para-self-host.md) |
| Expresiones | Lenguaje propio mínimo, sin `eval` | Propuesto | [ADR-0012](adr/0012-expresiones-seguras-y-sandbox.md) |
| Autenticación | Librería probada, a elegir; no se construye auth propia | Pendiente | — |
| Testing | Vitest, Testcontainers, Playwright | Propuesto | [Convenciones](09-convenciones-de-codigo.md#testing) |
| Observabilidad | Logs estructurados (pino) + OpenTelemetry | Propuesto | — |

## Estado actual del código

Hoy existe un **prototipo local de la experiencia**, sin backend ni registro:

| Pieza | Qué hay |
|---|---|
| `packages/contracts` | Schemas Zod del tablero (elementos y conectores), del perfil del negocio y del borrador de proceso |
| `apps/web` · `features/onboarding` | Cuestionario inicial de 5 preguntas, a pantalla completa |
| `apps/web` · `features/board` | Tablero libre sobre xyflow: notas, formas, texto, flechas y procesos (marcos), con deshacer/rehacer. El documento es Yjs y se guarda en el navegador (IndexedDB) |
| `apps/web` · `features/assistant` | Asistente desplegable que propone procesos y los dibuja: IA local (Ollama) o modo básico |
| `packages/expressions` | El lenguaje de expresiones ([13](13-lenguaje-de-expresiones.md)): parser, evaluador sin `eval`, análisis, renombre de claves y autocompletado |
| `packages/flow-document` | Codec del documento Yjs del flujo: un `Y.Map` por nodo y por parámetros, vínculos con el `elementId` como clave (ADR-0015, en Propuesta) |
| `packages/flow-rules` | Reglas puras del flujo: grafo, puertos, parámetros, claves, validación con diagnósticos `FLOW_…`, estado de los pasos y conexiones sugeridas (ADR-0015, en Propuesta) |
| `packages/node-sdk` · `packages/nodes-core` | Contrato de nodos y los 12 nodos básicos; `nodes-core` genera `catalog.json` |
| `apps/web` · `features/flow-document` | `FlowStore` (escritura con invariantes y dos historias de deshacer), registro de documentos con conteo de referencias y persistencia en IndexedDB |
| `apps/web` · `features/node-catalog` | Carga del catálogo, búsqueda, sugeridor de conversión por palabras clave y visuales de cada categoría |
| `apps/web` · `features/flow-editor` | Vista técnica: lienzo, paleta, conexiones sin arrastre, inspector, panel de diagnósticos y `TechnicalView`, que compone todo |
| `apps/web` · `features/board/conversion` | Estado de cada paso (`StepStatusStore`), conversión de elementos en nodos y su diálogo |
| `apps/web` · `features/home` | La pantalla de trabajo: cambio de vista, selector de proceso y rutas (`/p/:id/board`, `/p/:id/flow`) |

El perfil, el tablero y los flujos viven en el navegador detrás de interfaces (`ProfileRepository`, `BoardStore`, `FlowStore`, `FlowPersistence`), así que pasarlos a la API y al servidor de colaboración no cambia la UI. El resto de este documento describe la arquitectura completa a la que se va.

## Contenedores

```mermaid
flowchart TB
  users["Usuarios<br/>negocio · técnico · operador"]
  ext["Servicios externos<br/>WhatsApp · Google · email · APIs del cliente"]

  subgraph NI["NodeInfinite"]
    web["web<br/>SPA React"]
    api["api<br/>HTTP + estado en vivo"]
    collab["collab<br/>sincronización Yjs"]
    ingress["ingress<br/>webhooks y formularios"]
    scheduler["scheduler<br/>horarios y reconciliación"]
    worker["worker<br/>ejecuta nodos"]
    pg[("PostgreSQL<br/>fuente de verdad + cola")]
    s3[("Almacenamiento S3<br/>archivos y datos grandes")]
  end

  users --> web
  web --> api
  web <--> collab
  ext --> ingress
  api --> pg
  collab --> pg
  ingress --> pg
  scheduler --> pg
  worker --> pg
  worker --> s3
  worker --> ext
  api --> s3
```

| Contenedor | Responsabilidad | Cómo escala |
|---|---|---|
| **web** | SPA: tablero, editor de flujos, bandeja de tareas, historial de ejecuciones, administración | Archivos estáticos detrás de un CDN |
| **api** | API HTTP (REST + JSON), autenticación, permisos, casos de uso, publicación, catálogo de nodos, canal de estado en vivo | Sin estado; réplicas detrás de un balanceador |
| **collab** | Servidor Yjs: sincroniza los borradores (tablero y flujo), presencia, persistencia de documentos | Por documento; con varias instancias se coordinan por Redis |
| **ingress** | Recibe webhooks y formularios, valida firma y límites, crea la ejecución y responde rápido | Sin estado; escala aparte para absorber picos sin afectar a la api |
| **scheduler** | Dispara los horarios de las versiones activas, reconcilia ejecuciones trabadas, aplica la retención de datos | Una instancia activa por tarea, coordinada con bloqueos en la base |
| **worker** | Avanza ejecuciones: resuelve expresiones, ejecuta nodos, llama a servicios externos | Horizontal; es la pieza que más crece |
| **PostgreSQL** | Datos de dominio, documentos persistidos, estado de las ejecuciones y cola de trabajos | Vertical primero; réplicas de lectura y particionado después |
| **Almacenamiento S3** | Imágenes del tablero, archivos de ejecuciones, salidas de nodos que superan el tamaño máximo en la base | Servicio gestionado o MinIO |
| **Redis** *(opcional)* | Coordinación entre instancias de collab y pub/sub del estado en vivo | Recién cuando haya más de una instancia de collab o de api |

### Un código, varios roles

El backend es **un solo código** (`apps/server`) que arranca con uno o varios roles: `api`, `collab`, `ingress`, `scheduler`, `worker`. Se eligen con una variable de entorno:

```bash
NODEINFINITE_ROLES=api,collab   # un proceso con api y collab
NODEINFINITE_ROLES=worker       # un proceso que solo ejecuta
NODEINFINITE_ROLES=all          # todo en uno: desarrollo local y self-host chico
```

En la nube, cada rol se despliega y escala por separado. En una instalación chica, un solo proceso hace todo. El artefacto es el mismo; lo que cambia es la configuración.

## Módulos del backend

El backend es un monolito modular ([ADR-0004](adr/0004-monolito-modular-hexagonal.md)). Cada módulo es un contexto del dominio y es dueño de sus datos.

| Módulo | Responsabilidad | Datos propios |
|---|---|---|
| `identity` | Usuarios, sesiones, login, tokens de API; SSO más adelante | users, sessions, api_tokens |
| `tenancy` | Organizaciones, miembros, roles, planes y cuotas | organizations, memberships |
| `workspace` | Espacios de trabajo, procesos y plantillas | workspaces, processes, templates |
| `board` | Documento del tablero y sus archivos | board_documents, board_assets |
| `flow` | Borrador del flujo, validación, publicación, versiones y activación | flow_documents, flow_versions |
| `catalog` | Registro de tipos de nodo y de credencial; lo sirve al front | ninguno: vive en el código |
| `credentials` | Credenciales cifradas, flujos OAuth, prueba de conexión | credentials |
| `execution` | El motor: ejecuciones, intentos de paso, esperas, reintentos, disparadores | executions, node_runs, trigger_registrations |
| `tasks` | Tareas humanas, bandejas, asignación y vencimientos | human_tasks |
| `audit` | Registro de auditoría de acciones sensibles | audit_events |

El rol `collab` hospeda el servidor Yjs, pero la persistencia de cada documento la implementa el módulo dueño (`board` o `flow`).

### Reglas entre módulos

1. Un módulo expone solo su `index.ts`: casos de uso, consultas y tipos públicos. Nadie importa sus carpetas internas.
2. Un módulo no lee ni escribe tablas de otro. Si necesita un dato, lo pide a la API pública del otro o lo recibe por un evento.
3. **Llamadas síncronas** a través de la API pública, dentro del mismo proceso. **Reacciones asíncronas** con eventos de dominio que se guardan en la misma transacción que el cambio (patrón *outbox*) y se despachan después. Por ejemplo, `flow` emite `ProcessVersionActivated` y `execution` reacciona registrando los disparadores.
4. Las reglas se verifican en CI con dependency-cruiser. No dependen de la memoria de nadie.

Así, si algún día hace falta, un módulo se puede sacar a un servicio aparte sin reescribir los demás: ya se comunican por contratos.

### Capas dentro de un módulo

```mermaid
flowchart LR
  http["http<br/>controladores · DTOs"] --> app
  infra["infrastructure<br/>Drizzle · pg-boss · S3 · clientes HTTP"] --> app
  app["application<br/>casos de uso · puertos"] --> domain["domain<br/>entidades · reglas"]
```

- **domain**: entidades, value objects, reglas e invariantes. TypeScript puro: no importa frameworks, ORM ni infraestructura.
- **application**: casos de uso (`PublishFlow`, `CompleteHumanTask`) y los **puertos** que necesitan: interfaces de repositorios, cola, reloj, almacenamiento.
- **infrastructure**: adaptadores que implementan esos puertos.
- **http**: la entrada HTTP. Parsea con Zod, llama al caso de uso y traduce el resultado.

Las dependencias apuntan hacia adentro. Un caso de uso se testea con adaptadores en memoria, sin base de datos ni red.

## Estructura del monorepo

```
nodeinfinite/
├── apps/
│   ├── web/                  # SPA React
│   └── server/               # backend: un código, varios roles
│       └── src/
│           ├── main.ts       # arranca los roles pedidos
│           ├── roles/        # api, collab, ingress, scheduler, worker
│           ├── modules/      # un directorio por módulo
│           └── shared/       # Result, errores, ids, reloj, logging, TenantContext
├── packages/
│   ├── contracts/            # schemas Zod compartidos: DTOs, FlowDefinition, documento del tablero, eventos
│   ├── expressions/          # parser, validador y evaluador del lenguaje de expresiones
│   ├── flow-document/        # codec del documento Yjs del flujo (puro)
│   ├── flow-rules/           # reglas y validación del flujo, compartidas por front y back (puro)
│   ├── engine/               # núcleo del motor: planificación del grafo y transiciones de estado
│   ├── node-sdk/             # contrato para definir nodos: defineNode, tipos, contexto de ejecución
│   ├── nodes-core/           # nodos básicos: disparadores, lógica, tareas humanas, HTTP, email, datos
│   ├── integrations/         # un paquete por integración: whatsapp, google-calendar, ...
│   ├── ui/                   # design system
│   └── config/               # tsconfig, eslint y configuración compartida
├── docker/                   # compose para desarrollo local y self-host
└── docs/
```

**Qué comparten front y back:** `contracts` (tipos, validación y el índice del catálogo), `expressions` (el front lo usa para autocompletar, validar y mostrar expresiones en lenguaje de negocio), `flow-document` (la misma lectura del documento Yjs) y `flow-rules` (la misma validación: el 422 de publicar coincide con los diagnósticos que se ven en vivo). Los cuatro son puros: sin React, DOM ni base de datos.

**Qué no comparten:** el front no importa el código de `nodes-core` ni `integrations`, ni `node-sdk`. El catálogo es JSON con los parámetros de cada tipo como JSON Schema (un dialecto cerrado, ADR-0016). Con servidor se sirve por API; mientras tanto, según ADR-0015 (en **Propuesta**), `nodes-core` lo genera como `catalog.json` y el front lo importa con `import()` dinámico **solo** por ese subpath, con la misma forma que tendrá `GET /catalog/node-types`. ESLint (`no-restricted-imports`) y `boundary.test.ts` lo hacen cumplir. Así el bundle no arrastra código de servidor.

## Flujos principales

### Editar y convertir

El navegador abre, contra `collab`, el documento Yjs del tablero del espacio de trabajo y el del flujo del proceso que se está editando. Los cambios se sincronizan en vivo entre todos los que tienen el proceso abierto y se persisten en Postgres. Convertir un elemento en nodo es una transacción sobre el documento del flujo. El detalle está en [Tablero y vistas](05-tablero-y-vistas.md).

### Publicar

```mermaid
sequenceDiagram
  participant U as web (técnico)
  participant A as api
  participant C as collab
  participant DB as PostgreSQL
  U->>A: POST /processes/:id/versions
  A->>C: pide el estado actual del borrador del flujo
  A->>A: lo convierte a FlowDefinition y lo valida
  alt válido
    A->>DB: guarda la FlowVersion inmutable + evento FlowPublished
    A-->>U: 201 con la versión N
  else inválido
    A-->>U: 422 con los problemas, nodo por nodo
  end
```

La api le pide el estado a `collab` en vez de leer la copia persistida, que puede tener unos segundos de atraso: se publica exactamente lo que el técnico ve. Activar la versión publicada es un paso aparte; ver el [modelo de dominio](04-modelo-de-dominio.md#proceso).

### Ejecutar a partir de un webhook

```mermaid
sequenceDiagram
  autonumber
  participant X as Servicio externo
  participant I as ingress
  participant DB as PostgreSQL + cola
  participant W as worker
  participant A as api
  participant U as web
  X->>I: POST /hooks/:token
  I->>I: verifica firma, tamaño y cuota
  I->>DB: crea Execution (queued) y el trabajo "avanzar", en una transacción
  I-->>X: 202 Accepted
  W->>DB: toma el trabajo y el lease de la ejecución
  loop mientras haya nodos listos
    W->>W: resuelve expresiones y ejecuta el nodo
    W->>DB: guarda el NodeRun, el nuevo estado y los eventos, en una transacción
  end
  W->>DB: Execution succeeded, waiting o failed
  DB-->>A: evento ExecutionFinished
  A-->>U: estado en vivo
```

### Tarea humana

```mermaid
sequenceDiagram
  participant W as worker
  participant DB as PostgreSQL + cola
  participant O as Operador (bandeja)
  participant A as api
  W->>DB: el nodo "Aprobación" crea una HumanTask; la ejecución pasa a waiting
  Note over W,DB: el worker libera la ejecución; nada queda en memoria
  O->>A: completa la tarea (aprueba)
  A->>DB: HumanTask completed + trabajo "reanudar", en una transacción
  W->>DB: cualquier worker toma el trabajo y sigue desde ese nodo
```

## Escalabilidad

- Los roles sin estado (`api`, `ingress`, `worker`) escalan con réplicas.
- Cada ejecución la avanza un solo worker por vez, gracias al lease, así que no hay carreras sobre su estado. Ejecuciones distintas corren en paralelo en todos los workers.
- Los límites por organización (ejecuciones concurrentes, por mes, tamaño de datos) evitan que un cliente grande degrade a uno chico.
- Las salidas grandes de los nodos van a S3; la base guarda la referencia.
- Las tablas de ejecución se particionan por fecha cuando el volumen lo pida, y la retención borra los datos viejos según el plan.
- La cola vive en Postgres al principio y está detrás de un puerto, para poder moverla si el volumen lo justifica ([ADR-0008](adr/0008-motor-de-ejecucion-durable.md)).
- Un cliente enterprise puede tener una base dedicada: el código no asume que la base es compartida ([ADR-0003](adr/0003-saas-multitenant-preparado-para-self-host.md)).

## Self-host

- Las mismas imágenes que en la nube, con un docker compose que levanta PostgreSQL, MinIO y el servidor en modo `all`.
- Nada del núcleo depende de un servicio propietario de una nube. Almacenamiento, clave maestra y envío de emails van por adaptadores: S3 compatible, clave desde archivo o KMS, SMTP.
- Las funciones exclusivas de la nube, como la facturación, quedan detrás de flags.
- La telemetría en self-host es opcional y está declarada.

## Observabilidad

- Logs estructurados en JSON con `requestId`, `organizationId`, `executionId` y `nodeRunId` cuando corresponda.
- Trazas OpenTelemetry que atraviesan api → cola → worker → servicio externo.
- Métricas: ejecuciones por estado, latencia de la cola, duración por tipo de nodo, errores por integración y uso por organización.
- Para el usuario, cada ejecución muestra sus pasos con entrada, salida, error y duración. En la vista negocio, lo mismo resumido en lenguaje de negocio.
