# ADR-0008: Motor de ejecución propio y durable, con la cola en Postgres

- **Estado:** Propuesta
- **Fecha:** 2026-11-26

## Contexto

Los procesos de negocio mezclan pasos de milisegundos con esperas de semanas: un recordatorio 24 horas antes del turno, una aprobación que tarda días. El motor tiene que:

- no perder ejecuciones ante la caída de un proceso;
- esperar sin ocupar memoria;
- ejecutar un grafo definido por el usuario (dinámico, distinto en cada proceso);
- ser justo entre organizaciones y escalar con más workers;
- poder instalarse en self-host sin una infraestructura pesada ([ADR-0003](0003-saas-multitenant-preparado-para-self-host.md)).

## Opciones consideradas

### A. Plataforma de ejecución durable (Temporal o similar)

- **A favor:** garantías fuertes y probadas de durabilidad y reintentos.
- **En contra:** un clúster más para operar, lo que complica mucho el self-host. Además, los flujos de los usuarios son grafos dinámicos: habría que escribir igual un intérprete del grafo encima, así que la plataforma resuelve la durabilidad pero no el problema central.

### B. Ejecución en memoria, sin persistir cada paso

- **A favor:** lo más simple.
- **En contra:** una caída pierde las ejecuciones en curso, y las esperas largas son imposibles. Descartada por el atributo de calidad número uno.

### C. Motor propio, con el estado en Postgres y una cola como despertador

- **A favor:** control total sobre el modelo de ejecución (grafo, esperas, tareas humanas, versiones); sin infraestructura extra; núcleo puro y testeable en memoria.
- **En contra:** las garantías son responsabilidad nuestra y hay que testearlas a fondo.

### Qué cola usar dentro de C

| Opción | A favor | En contra |
|---|---|---|
| **pg-boss** (Postgres) | Sin infraestructura extra; encolar es transaccional con el cambio de estado, así que no hace falta un outbox para los trabajos; trabajos diferidos, reintentos y cron incluidos | Menos rendimiento que Redis en volúmenes muy altos |
| BullMQ (Redis) | Muy alto rendimiento y ecosistema maduro | Un componente más; sin transacción con Postgres, hace falta un outbox para no perder ni duplicar trabajos |
| Graphile Worker (Postgres) | Las mismas ventajas que pg-boss | Menos funciones incluidas (cron, por ejemplo) |

Hay motores de workflows en producción que usan Postgres como cola (Windmill, por ejemplo), así que el enfoque está probado a escala.

## Decisión propuesta

**Motor propio (C) con pg-boss como cola, detrás del puerto `JobQueue`.**

Principios, detallados en [Motor de ejecución](../07-motor-de-ejecucion.md):

1. **Postgres es la fuente de verdad, la cola es el despertador.** Un reconciliador repara los trabajos perdidos a partir del estado.
2. **Un escritor por ejecución**, mediante un lease que vence, con ramas paralelas concurrentes dentro de ese worker.
3. **Persistir cada paso**, en una transacción con su resultado, el nuevo estado y los eventos.
4. **Las esperas no ocupan memoria:** son filas y trabajos diferidos.
5. **Presupuesto de tiempo por turno**, para que una ejecución larga no acapare un worker.
6. **Al menos una vez, con herramientas para acercarse a exactamente una vez:** clave de idempotencia por paso, `sideEffects` declarado por cada nodo y sin reintento automático de pasos no idempotentes interrumpidos.
7. **Límites de concurrencia por organización,** controlados por el motor.

## Consecuencias

**Positivas**
- Self-host con solo Postgres y almacenamiento S3.
- Crear la ejecución y encolar su trabajo es atómico.
- El núcleo (`packages/engine`) se testea completo en memoria.

**Negativas o costos**
- Escribimos y mantenemos nosotros la lógica de durabilidad, leases y reconciliación.
- La cola agrega carga a Postgres, que hay que medir.

**Qué haría revisar esta decisión**
- Que la latencia de la cola o la carga que agrega a Postgres sean un cuello de botella medido. En ese caso se cambia el adaptador de `JobQueue` (a BullMQ con outbox, por ejemplo) sin tocar el motor.
