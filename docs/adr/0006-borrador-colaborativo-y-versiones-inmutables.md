# ADR-0006: Borrador colaborativo con CRDT y versiones publicadas inmutables

- **Estado:** Propuesta · **requiere decisión** (el camino corto y el escalable son distintos)
- **Fecha:** 2026-11-26

## Contexto

Dos necesidades que tiran para lados distintos:

1. **Editar en colaboración**, como en Miro: el dueño y el técnico en el mismo proceso al mismo tiempo; en una empresa, varias personas en el mismo tablero.
2. **Ejecutar algo estable:** una ejecución no puede depender de un documento que alguien está editando en ese momento, y que puede estar a medio hacer.

## Parte 1: borrador y versiones (sin discusión)

En cualquier opción, **el borrador y lo que se ejecuta están separados**:

- el borrador se edita libremente y puede estar inválido;
- **publicar** valida el borrador y crea una `FlowVersion` inmutable, con una foto del tablero;
- solo se ejecutan versiones publicadas, y cada ejecución queda atada a su versión.

## Parte 2: cómo se guarda y sincroniza el borrador (a decidir)

### A. Camino corto: JSON por REST con control de concurrencia optimista

El editor guarda el documento entero (o parches) con una versión o un ETag. Si alguien guardó antes, hay conflicto y se recarga.

- **A favor:** mucho más simple de construir; el servidor puede validar cada guardado.
- **En contra:** dos personas editando a la vez se pisan todo el tiempo. Agregar tiempo real después obliga a cambiar el formato de persistencia, la sincronización del front, el deshacer/rehacer y el modelo de permisos: en la práctica, rehacer buena parte de los dos editores.

### B. Camino escalable: CRDT (Yjs) desde el inicio

Cada documento es un documento Yjs, sincronizado por un servidor Hocuspocus y persistido en Postgres.

- **A favor:** colaboración en vivo, presencia, cortes de conexión cortos sin perder cambios y deshacer por usuario, resueltos por librerías maduras. Es la base que exige la experiencia estilo Miro.
- **En contra:** el servidor no puede validar cada cambio (un CRDT acepta lo que mande quien tiene escritura), así que se valida al publicar y se muestran diagnósticos en vivo; el formato es binario y no se consulta con SQL; las migraciones de esquema de documento se escriben a mano.

## Decisión propuesta

**B: Yjs + Hocuspocus desde el inicio.** La colaboración es parte de la propuesta del producto (los dos perfiles trabajan sobre el mismo proceso), y agregarla después cuesta mucho más que hacerla desde el principio.

Cómo se aplica:

- **Dos tipos de documento:** el tablero de cada espacio de trabajo (`workspace:<id>:board`, ver [ADR-0014](0014-un-tablero-por-espacio-con-procesos-como-marcos.md)) y el flujo de cada proceso (`process:<id>:flow`). El límite entre documentos coincide con el de permisos: el servidor abre en solo lectura el documento que el usuario no puede editar. Es la única forma confiable de hacer cumplir permisos sobre un CRDT.
- **Los vínculos viven en el documento del flujo**, para que crear un nodo y su vínculo sea una sola transacción ([ADR-0005](0005-vista-negocio-y-vista-tecnica.md)).
- **Persistencia** en Postgres con escritura diferida de pocos segundos. Al publicar, la api le pide el estado actual a collab, no la copia persistida.
- **Validación:** estricta al publicar, con diagnósticos en vivo mientras se edita. En cada cambio, el servidor solo controla límites de tamaño.
- **Esquema:** `meta.schemaVersion` en cada documento y migraciones al cargar.
- **Escala:** una instancia de collab al principio; con varias, se coordinan por Redis.

**Estado de implementación (2026-11-26):** el prototipo ya guarda el tablero como documento Yjs en el navegador (IndexedDB), con deshacer por usuario. Esto no cierra la decisión: el servidor de colaboración no existe todavía, y si se eligiera A, solo cambiaría la persistencia de `BoardStore`, no su API.

Si se elige **A**, la Parte 1 no cambia, los dos documentos se guardan como JSON en Postgres, y la colaboración en vivo pasa a un ADR futuro, aceptando el costo de migración que se describe arriba.

## Consecuencias (de la opción B)

**Positivas**
- Experiencia colaborativa real desde la primera versión del tablero.
- Lo que se ejecuta siempre es válido e inmutable, sin importar qué pase en el borrador.

**Negativas o costos**
- Más complejidad en la Fase 1: servidor collab, autenticación de conexiones y persistencia.
- Los datos del borrador no se pueden consultar con SQL. Si hiciera falta (buscar nodos de un tipo en todos los procesos), se mantiene una proyección JSON aparte.

**Qué haría revisar esta decisión**
- Que el uso real muestre que casi nunca editan dos personas a la vez. Aun así, el costo ya estaría pagado y la complejidad sería acotada.
