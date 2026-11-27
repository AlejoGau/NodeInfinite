# Decisiones de arquitectura (ADRs)

Un ADR (*Architecture Decision Record*) registra una decisión que deja huella en el diseño: el contexto, las opciones que se evaluaron, qué se eligió y qué consecuencias tiene. Sirve para que quien llegue después entienda *por qué* el sistema es como es, y no repita una discusión ya cerrada sin datos nuevos.

## Estados

| Estado | Significa |
|---|---|
| **Propuesta** | Escrita y lista para revisar. Todavía no es definitiva. |
| **Aceptada** | Decidida por el responsable del producto. Se construye sobre ella. |
| **Rechazada** | Se evaluó y se descartó. Se conserva para no volver a proponerla sin argumentos nuevos. |
| **Reemplazada por ADR-XXXX** | Fue válida y la cambió una decisión posterior. |

## Reglas

- Un ADR aceptado **no se edita**, salvo su estado. Si la decisión cambia, se escribe un ADR nuevo que lo reemplaza, y el viejo se marca como reemplazado.
- Se numera en orden y no se reutilizan los números.
- Se escribe cuando una decisión es cara de deshacer, afecta a varios módulos o elige entre opciones razonables. Las decisiones chicas y reversibles no necesitan ADR.
- Se usa la [plantilla](0000-plantilla.md).

## Índice

| # | Decisión | Estado |
|---|---|---|
| [0001](0001-registrar-decisiones-en-adrs.md) | Registrar las decisiones de arquitectura en ADRs | Aceptada |
| [0002](0002-typescript-de-punta-a-punta.md) | TypeScript de punta a punta, en un monorepo | Aceptada |
| [0003](0003-saas-multitenant-preparado-para-self-host.md) | SaaS multi-tenant primero, preparado para self-host | Aceptada |
| [0004](0004-monolito-modular-hexagonal.md) | Monolito modular con arquitectura hexagonal | Propuesta |
| [0005](0005-vista-negocio-y-vista-tecnica.md) | Vista negocio y vista técnica: dos modelos vinculados | Propuesta |
| [0006](0006-borrador-colaborativo-y-versiones-inmutables.md) | Borrador colaborativo con CRDT y versiones publicadas inmutables | Propuesta · **requiere decisión** |
| [0007](0007-tecnologia-de-lienzo.md) | Tecnología de los lienzos: xyflow en las dos vistas | Aceptada |
| [0008](0008-motor-de-ejecucion-durable.md) | Motor de ejecución propio y durable, con la cola en Postgres | Propuesta |
| [0009](0009-postgresql-y-drizzle.md) | PostgreSQL como base principal, con Drizzle | Propuesta |
| [0010](0010-conversion-manual-con-ia-prevista.md) | Conversión manual de elementos en nodos, con IA prevista | Aceptada |
| [0011](0011-datos-entre-nodos.md) | Datos entre nodos: conexiones para el control, expresiones para los datos | Propuesta |
| [0012](0012-expresiones-seguras-y-sandbox.md) | Expresiones sin `eval` y código de usuarios en sandbox | Propuesta |
| [0013](0013-asistente-que-dibuja-procesos.md) | Asistente que dibuja procesos, con IA local gratuita e intercambiable | Aceptada |
| [0014](0014-un-tablero-por-espacio-con-procesos-como-marcos.md) | Un tablero por espacio de trabajo, con cada proceso como un marco | Aceptada |
| [0015](0015-paquetes-de-reglas-y-documento-del-flujo.md) | Reglas y documento del flujo en paquetes puros, y el catálogo como dato | Propuesta |
| [0016](0016-dialecto-de-parametros-y-expresiones-etiquetadas.md) | Dialecto cerrado de parámetros, expresiones como valores etiquetados y puerto de error implícito | Propuesta |
| [0017](0017-una-pantalla-con-panel-del-paso.md) | Una sola pantalla: el tablero, con el panel del paso | Aceptada |
