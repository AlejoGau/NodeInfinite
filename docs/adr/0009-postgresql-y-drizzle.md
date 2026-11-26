# ADR-0009: PostgreSQL como base principal, con Drizzle

- **Estado:** Propuesta
- **Fecha:** 2026-11-26

## Contexto

La base tiene que guardar datos relacionales (organizaciones, miembros, procesos), documentos (definiciones de flujo, salidas de nodos), el estado del motor y, según [ADR-0008](0008-motor-de-ejecucion-durable.md), la cola de trabajos. Tiene que aislar organizaciones de forma confiable ([ADR-0003](0003-saas-multitenant-preparado-para-self-host.md)) y estar disponible tanto como servicio gestionado como para instalar en la infraestructura de un cliente.

## Opciones consideradas

### Motor de base de datos

| Opción | A favor | En contra |
|---|---|---|
| **PostgreSQL** | JSONB indexable; *Row-Level Security*; `SKIP LOCKED` para colas; particionado; código abierto y disponible en todas las nubes | — |
| MySQL | Muy difundido | Sin RLS nativo; JSON menos potente |
| SQL Server | Buenas herramientas | Licencia; peor para self-host |
| MongoDB | Flexible para documentos | Débil para lo relacional y para las transacciones que necesita el motor |

### Acceso a datos desde TypeScript

| Opción | A favor | En contra |
|---|---|---|
| **Drizzle** | Cercano a SQL, tipos inferidos del schema en TypeScript, liviano, con migraciones y soporte para declarar políticas RLS | Más joven que Prisma |
| Prisma | Muy popular y con buenas herramientas | Lenguaje de schema propio; más abstracción sobre el SQL, que molesta con RLS y consultas finas |
| Kysely | Excelente *query builder* tipado | No genera migraciones a partir del schema |

## Decisión propuesta

**PostgreSQL con Drizzle.**

- El schema de cada módulo se define en TypeScript, dentro de `infrastructure/` de ese módulo.
- Migraciones con Drizzle Kit, revisadas en cada PR y solo hacia adelante en producción.
- RLS en todas las tablas con datos de clientes.
- JSONB para documentos, columnas para lo que se filtra u ordena.
- Drizzle se usa solo en los adaptadores. Los casos de uso hablan con puertos.

## Consecuencias

**Positivas**
- Una sola base para todo: datos, documentos, motor y cola. Menos piezas que operar.
- SQL legible y tipado, sin magia que esconda lo que llega a la base.

**Negativas o costos**
- Postgres concentra mucha responsabilidad; hay que vigilar su carga desde el principio.
- Si Drizzle no alcanzara para algo puntual, se escribe SQL directo en ese adaptador.

**Qué haría revisar esta decisión**
- Que el volumen de datos de ejecución supere lo que Postgres maneja bien aun con particionado y retención. En ese caso, los datos de ejecución viejos se moverían a un almacenamiento analítico aparte, sin cambiar la base principal.
