# Motor de ejecución

Cómo corre un flujo publicado. Es la parte del sistema donde un error cuesta más: una ejecución perdida es un turno que no se agendó o una compra que nadie aprobó. La decisión de fondo está en [ADR-0008](adr/0008-motor-de-ejecucion-durable.md).

## Requisitos

1. **Durable.** Una ejecución aceptada sobrevive a la caída de cualquier proceso.
2. **Reanudable.** Puede esperar segundos o semanas (un recordatorio, una aprobación) sin ocupar memoria ni un worker.
3. **Observable.** Cada paso queda registrado con su entrada, su salida, su error y su duración.
4. **Justo.** Una organización con mucho volumen no frena a las demás.
5. **Escalable.** Más carga se resuelve con más workers.
6. **Predecible.** La planificación del grafo es determinista: el mismo estado produce las mismas decisiones.

## Modelo

- Una **ejecución** es una máquina de estados persistida en Postgres ([estados](04-modelo-de-dominio.md#ejecución)).
- Cada intento de correr un nodo es un **NodeRun**.
- **Postgres es la fuente de verdad. La cola es solo el despertador.** Si un trabajo de la cola se pierde, un reconciliador lo reconstruye a partir del estado en la base.
- Una ejecución la avanza **un solo worker por vez**, con un *lease* que vence. Con un único escritor por ejecución no hay carreras sobre su estado, por ejemplo al decidir si un nodo que une dos ramas ya está listo.

### El núcleo es puro

`packages/engine` contiene la planificación y las transiciones de estado, sin base de datos ni red. Recibe sus dependencias como puertos:

| Puerto | Para qué |
|---|---|
| `ExecutionStore` | Leer y guardar ejecuciones, intentos de paso y eventos, dentro de una transacción |
| `JobQueue` | Encolar trabajos, inmediatos o diferidos |
| `NodeRegistry` | Obtener la definición de un tipo y versión |
| `CredentialProvider` | Descifrar las credenciales que pide un nodo |
| `PayloadStore` | Guardar y leer salidas grandes en S3 |
| `Clock`, `IdGenerator` | Tiempo e ids inyectados, para tests deterministas |

Así, el motor completo se testea en memoria: un flujo con ramas, esperas, fallos y reintentos se simula en milisegundos.

## Cómo avanza una ejecución

### 1. Inicio

Un disparador (webhook, horario, formulario, manual) crea la `Execution` en estado `queued`. El evento de entrada queda como la salida del nodo disparador. En la **misma transacción** se encola el trabajo `execution.advance`. Como la cola también vive en Postgres, no puede quedar una ejecución sin trabajo ni un trabajo sin ejecución.

Si el evento trae una clave de idempotencia (o se puede derivar de él, como el id de un mensaje de WhatsApp), una segunda llegada del mismo evento no crea otra ejecución.

### 2. Tomar el lease

Un worker toma el trabajo y trata de tomar el lease de la ejecución, con una actualización condicional: solo si no tiene dueño o si el lease anterior venció. Si otro worker la tiene, este descarta el trabajo; el dueño la va a seguir avanzando. Mientras trabaja, el worker renueva el lease periódicamente.

Antes de tomarla, verifica el límite de ejecuciones concurrentes de la organización. Si está al tope, reprograma el trabajo con un pequeño retraso.

### 3. Planificar y ejecutar

```text
mientras haya nodos listos y quede presupuesto de tiempo:
    listos = planificador.nodosListos(estado)
    ejecutar los listos en paralelo (hasta el límite del worker):
        resolver las expresiones de los parámetros
        validar los parámetros resueltos contra el schema del tipo
        resultado = nodo.execute(contexto)
        en una transacción: guardar el NodeRun, la salida, el nuevo estado y los eventos
    si algún nodo pidió esperar y no queda otra rama por avanzar: pasar a waiting y salir
si no quedan nodos pendientes: cerrar la ejecución (succeeded o failed)
si se agotó el presupuesto: encolar execution.advance y liberar el lease
```

El **presupuesto de tiempo** por turno (por ejemplo, 30 segundos) evita que una ejecución larga acapare un worker. Al agotarse, la ejecución vuelve a la cola y la toma cualquier worker. Con esto se combinan baja latencia en flujos cortos (corren de un tirón) y justicia en los largos.

Las ramas paralelas se ejecutan concurrentemente dentro del mismo worker. Los nodos son casi siempre de entrada y salida (llamadas a APIs), así que la concurrencia asincrónica de Node alcanza. Lo que consume mucha CPU va al sandbox, no al worker.

### 4. Cuándo un nodo está listo

Las **conexiones deciden cuándo** corre un nodo; las **expresiones deciden con qué datos** ([ADR-0011](adr/0011-datos-entre-nodos.md)).

Cada conexión de entrada de un nodo termina en uno de tres estados: *entregó* (el nodo de origen activó ese puerto), *inactiva* (el origen terminó sin activar ese puerto, o fue salteado) o *pendiente*.

Un nodo está **listo** cuando ninguna de sus conexiones de entrada está pendiente y al menos una entregó. Si todas quedaron inactivas, el nodo se marca `skipped`, y eso vuelve inactivas sus propias salidas (*eliminación de caminos muertos*).

Ejemplo:

```mermaid
flowchart LR
  C{"¿Horario libre?"} -- true --> A["Crear evento"]
  C -- false --> B["Email: elegí otro horario"]
  A --> R["Registrar en planilla"]
  B --> R
```

Si la condición sale por `true`, `B` queda `skipped` y su conexión hacia `R` pasa a inactiva. `R` corre apenas termina `A`, sin quedarse esperando a una rama que nunca va a llegar.

El nodo **Unir** (`core.merge`) es el que combina ramas paralelas. Tiene dos modos: esperar todas las ramas activas, o seguir con la primera que llegue.

### 5. Para cada

`core.forEach` es un nodo contenedor: los nodos de adentro (`parentId`) forman el cuerpo y corren una vez por elemento de la lista. Cada iteración tiene su `scope` (`loop_clientes[3]`), así los intentos de paso de iteraciones distintas no se mezclan. Dentro del cuerpo, las expresiones acceden a `loop.item` y `loop.index`. Se configura secuencial o en paralelo con un límite. La salida del contenedor es la lista de resultados del cuerpo.

## Datos entre nodos

- Cada nodo produce **un valor JSON** como salida, no una lista implícita de ítems.
- Las expresiones leen datos de nodos anteriores con `nodes.<key>.output`.
- `ctx.input` es un atajo: la salida del nodo anterior cuando llegó por una sola conexión.
- Una salida de hasta 64 KB se guarda en la base (JSONB); una más grande, en S3, y la base guarda la referencia. El límite es configurable.
- Los campos marcados como sensibles en el schema de salida se enmascaran en la UI y en los logs.

El contexto de las expresiones:

```ts
{
  nodes:     { [key: string]: { output: unknown; status: NodeRunStatus } }, // solo nodos anteriores
  loop:      { item: unknown; index: number },   // solo dentro de un "Para cada"
  execution: { id: string; startedAt: string; test: boolean },
  process:   { id: string; name: string },
  vars:      { [name: string]: unknown },        // variables no secretas
}
```

## Esperas

Cuando un nodo devuelve `wait`, su `NodeRun` y la ejecución pasan a `waiting` y el worker suelta el lease. Nada queda en memoria.

| Espera | Cómo se reanuda |
|---|---|
| Hasta una fecha o por un tiempo | Se encola `execution.resume` diferido hasta esa fecha |
| Un evento externo (callback) | Se reserva una URL de reanudación; el `ingress` encola el trabajo al recibirla |
| Una tarea humana | Al completarse la tarea, la api encola el trabajo en la misma transacción |

Una espera de tres semanas es solo una fila en Postgres y un trabajo diferido. Si ese trabajo se pierde, el reconciliador lo vuelve a crear a partir de `NodeRun.wait.resumeAt`.

## Errores y reintentos

Cada nodo tiene una política (`NodePolicy`), con valores por defecto según su tipo:

- **Reintentos:** cantidad máxima y espera entre intentos (fija o exponencial con *jitter*). Solo se reintenta lo `retryable`. Entre intentos, la ejecución queda en `waiting`; no se duerme dentro del worker.
- **Timeout:** se cancela el `AbortSignal` del contexto y el intento falla como reintentable.
- **Ante un error:** `fail` (la ejecución falla) o `continue` (se activa el puerto `error` del nodo y el flujo maneja el problema).

Si la ejecución falla:

- queda en `failed`, con el error técnico y el mensaje de negocio;
- si el proceso tiene un **proceso de errores** configurado, se dispara con los datos del fallo (por ejemplo, para avisarle al dueño por WhatsApp);
- desde la UI se puede **reintentar desde el paso fallido**: la misma ejecución vuelve a `queued` y sigue con la misma versión.

## Idempotencia y garantías

La garantía honesta es **al menos una vez**: si un worker se cae después de llamar a una API externa y antes de guardar el resultado, ese paso puede repetirse. Para acercarse a "exactamente una vez":

- El contexto da una `idempotencyKey` estable para el paso (ejecución + nodo + scope). Los nodos la pasan a las APIs que la soportan.
- Cada nodo declara `sideEffects`. Si un intento quedó interrumpido a mitad de camino (lease vencido con el paso en `running`):
  - `none` o `idempotent`: se reintenta solo;
  - `non-idempotent`: **no** se reintenta solo. El paso falla con el motivo `interrupted` y queda para revisión ("puede que el email se haya enviado; ¿reintentar?").

## Concurrencia y justicia

- Hay un límite de ejecuciones concurrentes por organización, definido por el plan, y otro opcional por proceso. Los controla el motor, no la cola, así que no se depende de funciones pagas de ninguna librería.
- Los límites del plan se aplican al crear ejecuciones (ejecuciones por mes, tamaño de los datos) y al avanzarlas (concurrencia).
- Si hace falta más justicia, se pueden separar colas por clase de plan.

## Versiones y cambios en caliente

- Una ejecución queda atada a la `FlowVersion` con la que empezó. Publicar o activar otra versión no cambia las que están en curso, aunque estén esperando una aprobación desde hace una semana.
- Cancelar marca la ejecución; los workers lo verifican entre pasos y cancelan el `AbortSignal` de los que están corriendo. Las tareas humanas abiertas se cancelan.

## Ejecuciones de prueba

- Desde el editor se ejecuta el **borrador**: se toma una foto, se valida y se crea una `FlowVersion` de tipo `test`, que no aparece en la lista de versiones publicadas.
- Se puede fijar un ejemplo de datos de entrada para no tener que disparar el webhook real cada vez.
- "Ejecutar solo este nodo" usa las salidas de la última prueba para los nodos anteriores.
- Los efectos son **reales**: un email de prueba se envía de verdad. La UI lo advierte antes de los nodos con efectos.
- Las ejecuciones de prueba tienen una retención corta y no cuentan para la cuota mensual, aunque sí para la concurrencia.

## Reconciliador

El rol `scheduler` corre periódicamente un reconciliador que:

- devuelve a la cola las ejecuciones `running` cuyo lease venció (un worker se cayó);
- recrea los trabajos de reanudación de esperas vencidas que no tengan trabajo pendiente;
- vence las tareas humanas cuyo `dueAt` pasó.

Es la red de seguridad que hace verdadera la frase "Postgres es la fuente de verdad".

## Observabilidad

- Cada `NodeRun` guarda la entrada resuelta, la salida, el error, los logs del nodo y la duración.
- El estado en vivo llega al editor y al tablero a través de la api (eventos `ExecutionStarted`, `NodeRunFinished`, `ExecutionFinished`).
- La retención depende del plan: los datos de entrada y salida se borran primero, y los metadatos (estado, duración, errores) se guardan más tiempo para métricas.
- Las credenciales nunca aparecen en las entradas guardadas ni en los logs.
