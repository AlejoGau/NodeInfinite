# Convenciones de código

Cómo se escribe código en NodeInfinite. El objetivo es que cualquiera que llegue después pueda leerlo, cambiarlo sin miedo y testearlo, y que el sistema aguante más datos, más casos de uso y más gente trabajando en él.

## Idioma

- **Código en inglés:** identificadores, archivos, tablas, columnas, eventos y claves de i18n.
- **En español:** documentación, textos de la UI (siempre vía i18n, nunca escritos en los componentes) y mensajes de error para el usuario.
- **Commits:** formato Conventional Commits, con el tipo en inglés y la descripción en español: `feat(engine): reanudar ejecuciones desde el paso fallido`.
- Los términos del dominio salen del [glosario](02-glosario.md).

## TypeScript

- `strict: true`, más `noUncheckedIndexedAccess` y `exactOptionalPropertyTypes`.
- Prohibido `any`: se usa `unknown` y se acota. Prohibido `!` (*non-null assertion*) fuera de los tests.
- ESM en todo el monorepo.
- Tipos de dominio con *branded types* para los ids (`ProcessId`, `NodeId`): no se puede pasar un id de un tipo donde va otro.
- Uniones discriminadas para los estados, con chequeo exhaustivo (`assertNever`) en los `switch`.

## Validar en los bordes, confiar adentro

Toda entrada externa se **parsea** con Zod en el borde y se convierte en un tipo de dominio: requests HTTP, webhooks, documentos Yjs al publicar, variables de entorno al arrancar y JSON leído de la base. Adentro del sistema, los tipos ya garantizan la forma y no se vuelve a validar.

Las variables de entorno se parsean todas juntas al arrancar. Si falta una, el proceso no arranca, en vez de fallar a las tres horas.

## Errores

- **Errores esperados** (reglas de negocio, validaciones, "no encontrado"): el dominio y los casos de uso devuelven `Result<T, E>`, con errores tipados.
- **Errores inesperados** (bugs, infraestructura caída): excepciones, que se capturan en un solo lugar por entrada (HTTP, worker), se loguean con contexto y se traducen a una respuesta genérica.
- Cada error tiene un **código estable** (`FLOW_INVALID_EDGE`, `TASK_ALREADY_COMPLETED`). El front traduce el código; no muestra el mensaje técnico al usuario.
- Las respuestas HTTP de error siguen RFC 9457 (*Problem Details*).

## Estructura de un módulo del backend

```
apps/server/src/modules/flow/
├── domain/
│   ├── flow-definition.ts        # entidades y value objects
│   ├── validate-flow.ts          # reglas puras
│   └── errors.ts
├── application/
│   ├── publish-flow.ts           # un archivo por caso de uso
│   ├── activate-version.ts
│   ├── queries/
│   │   └── list-versions.ts
│   └── ports.ts                  # interfaces que necesitan los casos de uso
├── infrastructure/
│   ├── drizzle-flow-version-repository.ts
│   └── collab-draft-reader.ts
├── http/
│   ├── flow.controller.ts
│   └── dto.ts
├── flow.module.ts                # cableado de NestJS
└── index.ts                      # API pública del módulo: lo único que importan los demás
```

Un caso de uso, de ejemplo:

```ts
export class PublishFlow {
  constructor(
    private readonly drafts: FlowDraftReader,
    private readonly versions: FlowVersionRepository,
    private readonly catalog: NodeCatalog,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(ctx: TenantContext, cmd: PublishFlowCommand): Promise<Result<FlowVersion, PublishFlowError>> {
    ctx.require('flow:publish');

    const draft = await this.drafts.read(ctx, cmd.processId);
    const validation = validateFlow(draft, this.catalog);
    if (!validation.ok) return err({ code: 'FLOW_INVALID', issues: validation.issues });

    return this.unitOfWork.run(ctx, async (tx) => {
      const version = FlowVersion.create({
        processId: cmd.processId,
        number: await this.versions.nextNumber(tx, cmd.processId),
        definition: validation.value,
        createdBy: ctx.userId,
        createdAt: this.clock.now(),
      });
      await this.versions.save(tx, version);
      tx.recordEvent(new FlowPublished(version));   // outbox: misma transacción
      return ok(version);
    });
  }
}
```

Lo que muestra el ejemplo: dependencias inyectadas por constructor (todas interfaces), permiso declarado en el caso de uso, validación pura en el dominio, transacción explícita, evento en la misma transacción, reloj inyectado y resultado tipado.

## Reglas de dependencia

- `domain/` no importa nada de fuera del módulo salvo `shared/` y `packages/contracts`. Nada de NestJS, Drizzle ni clientes HTTP.
- `application/` importa `domain/` y define puertos; no importa `infrastructure/`.
- Los demás módulos importan solo `index.ts`.
- Los decoradores de NestJS viven en `http/`, `infrastructure/` y `*.module.ts`.
- `packages/engine` y `packages/expressions` no dependen de nada del servidor.
- **Propuesta (ADR-0015, pendiente de aceptación):** `domain/` también puede importar los paquetes puros sin entrada ni salida, `expressions` y `flow-rules`. `flow-document` depende de Yjs, así que lo usa `infrastructure/`, no `domain/`.
- Todo esto lo verifica dependency-cruiser en CI. Si una regla molesta, se discute y se cambia la regla; no se saltea.

**Límites que ya vigila ESLint** (`eslint.config.js`), mientras no hay dependency-cruiser:
- `no-eval`, `no-new-func` y `no-implied-eval` son errores en todo el monorepo ([ADR-0012](adr/0012-expresiones-seguras-y-sandbox.md)).
- `expressions`, `flow-rules` y `flow-document` no usan globales del navegador (`window`, `document`, `fetch`…) ni importan React, xyflow, `y-indexeddb` ni `node:*`; Yjs, solo `flow-document`. `expressions` tampoco importa Zod ni otros paquetes internos.
- Los nodos de `nodes-core` usan solo su contexto.
- `apps/web` no importa `node-sdk` ni el código de `nodes-core`: solo `@nodeinfinite/nodes-core/catalog.json`. Como la regla no ve los `import()` dinámicos, `features/node-catalog/boundary.test.ts` recorre el front y falla si encuentra uno.

## Nombres

| Qué | Convención | Ejemplo |
|---|---|---|
| Archivos | kebab-case | `publish-flow.ts` |
| Tipos, clases, componentes | PascalCase | `FlowVersion`, `NodeInspector` |
| Funciones y variables | camelCase | `resolveExpressions` |
| Casos de uso | verbo + sustantivo | `PublishFlow`, `CompleteHumanTask` |
| Eventos | sustantivo + verbo en pasado | `FlowPublished` |
| Booleanos | `is`, `has`, `can` | `isActive`, `canPublish` |
| Tablas y columnas | snake_case, tablas en plural | `flow_versions.created_at` |
| Tipos de nodo | `<namespace>.<nombre>` | `core.sendEmail` |
| Códigos de error | UPPER_SNAKE con prefijo de módulo | `EXECUTION_LEASE_LOST` |

Los nombres dicen qué es la cosa en el dominio, no cómo está hecha: `pendingTasks`, no `taskArray`.

## Base de datos

- Migraciones versionadas con Drizzle Kit, revisadas en el PR y solo hacia adelante en producción. Un cambio que rompe se hace en pasos compatibles: agregar, migrar los datos, sacar.
- Cada tabla con datos de clientes tiene `organization_id`, índice que empieza por esa columna y política RLS. Un test lo verifica sobre todas las tablas.
- Fechas en `timestamptz` (UTC).
- JSONB para lo que es documento (definiciones de flujo, salidas de nodos); columnas para lo que se filtra u ordena.
- La lógica de negocio vive en el código, no en la base. Las políticas RLS son la excepción, porque son seguridad.
- Nada de consultas N+1 en los caminos calientes: los listados se resuelven con una consulta o con una carga en lote.

## Frontend

- Organizado por funcionalidad: `features/board`, `features/flow-editor`, `features/inbox`, `features/executions`, `features/admin`. Una feature con API pública la expone en su `index.ts` (`flow-document`, `node-catalog`, `board/conversion`).
- Los stores externos (`BoardStore`, `FlowStore`, `StepStatusStore`, `UndoCoordinator`) se crean en `useState(() => …)`, se leen con `useSyncExternalStore` y se conectan en un efecto con limpieza, de forma que sobrevivan al montaje doble de StrictMode. Nada de `setState` sincrónico en un efecto ni de escribir refs en el render.
- **Tres tipos de estado, tres herramientas:** datos del servidor con TanStack Query, documentos colaborativos con Yjs y estado de UI local con Zustand. No se duplica un dato entre ellos.
- Las reglas viven en funciones puras y hooks, no en los componentes. Un componente muestra y delega.
- El lienzo se hace con nuestro modelo: los componentes de xyflow (o del lienzo que se elija) reciben datos ya traducidos desde el documento. La librería dibuja; el modelo es nuestro ([ADR-0007](adr/0007-tecnologia-de-lienzo.md)).
- Accesibilidad: todo se puede hacer con teclado, incluso en el lienzo (seleccionar, mover y conectar). Contraste suficiente, ARIA en los controles propios.
- Sin textos escritos en los componentes: todo pasa por i18n.

## Testing

| Nivel | Qué cubre | Herramienta |
|---|---|---|
| Unitario | Dominio, motor, expresiones, nodos, funciones puras del front | Vitest |
| Integración | Repositorios, RLS, endpoints, collab, con Postgres real | Vitest + Testcontainers |
| Contrato | Todos los tipos de nodo cumplen el contrato del catálogo | Vitest |
| End-to-end | Recorridos críticos: dibujar → convertir → publicar → ejecutar → ver el resultado en el tablero | Playwright |

- La mayoría de los tests son unitarios y rápidos. El motor se testea entero en memoria, con reloj falso.
- Un bug corregido viene con el test que lo hubiera detectado.
- Cobertura alta en dominio, motor y expresiones. No se persigue un número global: un test que solo sube la cobertura no suma.
- Los tests no dependen del orden, de la hora real ni de la red.

## Logs

- Estructurados (pino), con `requestId`, `organizationId`, `executionId` y `nodeRunId` cuando correspondan.
- Nunca se loguean secretos ni datos personales en crudo. El logger tiene una lista de campos que redacta solo.
- Nivel `info` para lo que pasa en el negocio, `warn` para lo raro que se recupera solo, `error` para lo que necesita que alguien lo mire.

## Dependencias

- Lockfile versionado; actualizaciones con Renovate y revisión.
- Antes de agregar una dependencia: ¿se mantiene? ¿qué licencia tiene (MIT y Apache 2.0 sin problema; las demás se revisan)? ¿funciona en self-host? ¿cuánto pesa en el bundle?
- Las dependencias de infraestructura (base, cola, almacenamiento, email) se usan solo detrás de un puerto.

## Pull requests

- Chicos y con un solo propósito. Un refactor grande va en su propio PR, separado de los cambios de comportamiento.
- La descripción dice qué cambia, por qué y cómo se probó.
- CI en verde: tipos, lint, reglas de dependencia, tests y build.
- Si el cambio toma una decisión de arquitectura, viene con su ADR en estado Propuesta.

## Definición de terminado

Un cambio está terminado cuando:

- [ ] hace lo que se pidió, y los casos borde están pensados (vacío, error, permisos, otra organización);
- [ ] tiene tests en el nivel que corresponde y pasan;
- [ ] respeta las reglas de dependencia y de tenencia;
- [ ] los textos nuevos están en i18n y los errores tienen código;
- [ ] las migraciones (de base o de documento) están escritas y probadas;
- [ ] la documentación y el glosario reflejan el cambio, si cambió un concepto;
- [ ] no loguea secretos ni datos personales.
