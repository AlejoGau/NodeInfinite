# Sistema de nodos

Cómo se define un tipo de nodo, cómo llega al editor y qué reglas tiene que cumplir. El objetivo es que agregar un nodo o una integración sea escribir un archivo con un contrato claro, sin tocar el núcleo.

## Principios

1. **El núcleo no conoce ningún nodo concreto.** Todos, incluidos los básicos (condición, esperar, tarea humana), se definen con el mismo contrato y se registran en el catálogo.
2. **Un nodo solo toca el mundo a través de su contexto.** No accede a la base, al sistema de archivos ni a `process.env`. Recibe por el contexto lo que necesita: parámetros ya resueltos, credenciales, un cliente HTTP seguro y un logger. Esto lo hace testeable con dobles y seguro en un entorno multi-tenant.
3. **El schema es la fuente única.** Con el schema Zod de los parámetros se valida, se generan los tipos de TypeScript y se genera el formulario del editor.
4. **Los errores esperados se devuelven, no se lanzan.** Un nodo devuelve un resultado explícito: éxito, espera o fallo. Una excepción no prevista se trata como fallo reintentable.
5. **Cada nodo habla dos idiomas:** el técnico (parámetros, errores con detalle) y el de negocio (un resumen y mensajes de error que entiende el dueño).

## Categorías

| Categoría | Para qué | Ejemplos |
|---|---|---|
| `trigger` | Inicia ejecuciones | Manual, Webhook, Horario, Formulario, evento de una integración |
| `action` | Hace algo automático | Enviar email, Pedido HTTP, Crear evento en el calendario |
| `logic` | Controla el camino del flujo | Condición, Switch, Para cada, Unir, Esperar |
| `human` | Necesita a una persona | Tarea humana, Aprobación, Formulario interno |
| `data` | Transforma datos | Definir campos, Filtrar lista, Formatear fecha |
| `subprocess` | Reutiliza otro proceso | Llamar a proceso |

## El contrato

Boceto de cómo se define un nodo con `node-sdk` (el contrato implementado es el de la tabla «Lo que quedó implementado», más abajo; en particular, ningún nodo declara el puerto `error`):

```ts
import { defineNode, expr, z } from '@nodeinfinite/node-sdk';

export const sendEmail = defineNode({
  type: 'core.sendEmail',
  version: 1,
  category: 'action',
  display: {
    name: 'Enviar email',
    description: 'Envía un correo electrónico.',
    icon: 'mail',
    keywords: ['email', 'correo', 'mail', 'avisar', 'notificar'],
    businessSummary: 'Envía un email a {{ parameters.to }}',
  },
  credentials: [{ name: 'smtp', type: 'smtp', required: true }],
  parameters: z.object({
    to: expr(z.string().email()),
    subject: expr(z.string().min(1)),
    body: expr(z.string()).meta({ ui: { widget: 'richtext' } }),
  }),
  inputs: [{ name: 'main' }],
  outputs: [{ name: 'main' }, { name: 'error' }],
  output: z.object({ messageId: z.string() }),
  sideEffects: 'non-idempotent',

  async execute(ctx) {
    const smtp = await ctx.credentials.get('smtp');
    const sent = await ctx.services.email.send(smtp, ctx.parameters, {
      idempotencyKey: ctx.idempotencyKey,
    });

    if (!sent.ok) {
      return ctx.fail({
        code: 'EMAIL_REJECTED',
        message: sent.error.detail,
        businessMessage: `No se pudo enviar el email a ${ctx.parameters.to}.`,
        retryable: sent.error.temporary,
      });
    }
    return ctx.success({ messageId: sent.value.messageId });
  },
});
```

### Partes del contrato

| Parte | Qué define |
|---|---|
| `type` + `version` | Identidad del tipo. `type` es `<namespace>.<nombre>`: `core.condition`, `googleCalendar.createEvent`. |
| `category`, `display` | Cómo aparece en el catálogo y en las dos vistas. `keywords` alimenta las sugerencias de conversión. `businessSummary` es lo que lee el negocio. |
| `credentials` | Qué tipos de credencial necesita. El editor ofrece solo las credenciales compatibles. |
| `parameters` | Schema Zod. `expr(...)` marca un campo que acepta expresiones; `.meta({ ui })` da pistas al formulario (widget, ayuda, cuándo mostrarse). |
| `inputs`, `outputs` | Puertos. Pueden ser dinámicos: un Switch genera una salida por caso, en función de sus parámetros. |
| `output` | Schema de la salida. Sirve para autocompletar expresiones antes de la primera ejecución de prueba. |
| `sideEffects` | `none`, `idempotent` o `non-idempotent`. El motor decide con esto si puede reintentar solo ([motor](07-motor-de-ejecucion.md#idempotencia-y-garantías)). |
| `execute(ctx)` | La lógica. Recibe parámetros ya resueltos y validados. |

### Lo que quedó implementado

El contrato de `packages/node-sdk` (docs/12 §7, D13) suma a lo anterior:

| Parte | Qué define |
|---|---|
| `resume(ctx, resolution)` | Cómo sigue un nodo después de una espera (Tarea humana, Aprobación, Esperar). Sin `resume`, sale por `main` con la resolución. |
| `inputs` | Puertos de entrada declarados (los disparadores no tienen). |
| `ctx.clock` | El reloj del contexto: los nodos no leen la hora del sistema, así los tests son deterministas. |
| `readiness(parameters)` | Cuándo está listo un nodo con varias entradas: `allSettled` (por defecto) o `firstDelivered` (Unir, ADR-0011). Lo usa solo el motor. |
| `container` | Reservado para nodos contenedores («Para cada»), que todavía no existen. |
| `defaultPolicy` | Reintentos, timeout y `onError` por defecto del tipo; el nodo puede sobrescribirlos. |
| Puerto `error` implícito | Ningún tipo lo declara: aparece solo cuando la política efectiva dice `onError: 'continue'` (D5). |
| Puertos dinámicos declarativos | `{ fromParameter, nameField, labelField, fallbackLabel, prefix, before, after, maxPorts }`: las salidas salen de un parámetro de lista (los casos del Switch) sin código en el front. |
| Dialecto de parámetros | Un subconjunto cerrado de JSON Schema, validado con Zod estricto (ADR-0016, en Propuesta): lo que se valida es exactamente lo que el formulario sabe dibujar. Las expresiones se guardan como `{ $expr }`. |

### El contexto de ejecución

```ts
interface NodeExecutionContext<P> {
  parameters: P;                    // expresiones ya resueltas y validadas contra el schema
  input: unknown;                   // salida del nodo anterior, si llegó por una sola conexión
  credentials: { get(name: string): Promise<DecryptedCredential> };
  services: NodeServices;           // http seguro, email, archivos: siempre adaptadores
  logger: NodeLogger;               // lo que loguea aparece en el detalle de la ejecución
  idempotencyKey: string;           // estable entre reintentos del mismo paso
  execution: { id: string; test: boolean };
  signal: AbortSignal;              // cancelación y timeout

  success(output: unknown, options?: { ports?: string[] }): NodeResult;
  wait(condition: WaitCondition): NodeResult;
  fail(failure: NodeFailure): NodeResult;
}
```

- `success` puede indicar por qué puertos sigue el flujo. Una condición devuelve `ports: ['true']` o `ports: ['false']`. Si no indica nada, sigue por `main`.
- `wait` pausa el paso hasta una fecha (`{ until }`), un evento externo (`{ event }`) o una tarea humana (`{ task }`). El nodo no duerme ni espera en memoria: devuelve la condición y el motor se encarga.
- `fail` describe el error con un `code` estable, un mensaje técnico, un `businessMessage` opcional y si es `retryable`.

## Disparadores

Los disparadores cumplen el mismo contrato y agregan dos responsabilidades: qué hacer cuando la versión se activa o se desactiva, y cómo convertir un evento entrante en la salida del nodo.

```ts
export const webhook = defineTrigger({
  type: 'core.webhook',
  version: 1,
  // display, parameters, outputs como en cualquier nodo
  async activate(ctx) {
    const endpoint = await ctx.webhooks.allocate({ secret: ctx.parameters.secret });
    return { endpoint };            // queda en trigger_registrations
  },
  async deactivate(ctx, registration) {
    await ctx.webhooks.release(registration.endpoint);
  },
  async receive(ctx, event) {
    return ctx.success({ body: event.body, query: event.query, headers: event.safeHeaders });
  },
});
```

| Tipo | Cómo se activa |
|---|---|
| Manual | No se activa; se lanza desde la UI o la API |
| ✓ Webhook | Se reserva una URL única y difícil de adivinar |
| Formulario | Se publica un formulario; el envío entra por `ingress` |
| ✓ Horario | El scheduler registra el cron en la zona horaria del proceso |
| Evento de una integración | `activate` registra un webhook en el servicio externo; si no lo soporta, se consulta periódicamente (*polling*) |

## Parámetros, expresiones y validación en dos tiempos

Un parámetro marcado con `expr(...)` acepta un valor fijo o una plantilla con expresiones: `"Hola {{ nodes.recibir_turno.output.nombre }}"`. El lenguaje está definido en [ADR-0012](adr/0012-expresiones-seguras-y-sandbox.md).

La validación ocurre en dos momentos:

1. **Al diseñar y al publicar:** se valida la estructura de los parámetros, que las expresiones parseen y que solo referencien nodos anteriores.
2. **Al ejecutar:** se resuelven las expresiones y el valor resultante se valida contra el schema real (que `to` sea un email). Si falla, el paso falla con un error claro, antes de llamar a `execute`.

## Versionado de tipos de nodo

- Un cambio compatible (un parámetro opcional nuevo, una mejora interna) no cambia la `version`.
- Un cambio incompatible crea una **versión nueva** del tipo. La anterior sigue registrada mientras alguna versión publicada la use.
- Las versiones publicadas fijan el `typeVersion` de cada nodo: un despliegue nunca cambia el comportamiento de algo publicado.
- Opcionalmente, un tipo ofrece `migrate(fromVersion, parameters)` para que el editor actualice los borradores a la versión nueva con un clic.

## El catálogo

- Al arrancar, el servidor registra todos los tipos de `nodes-core` y de `integrations/*` en el `NodeRegistry`. Un `type` + `version` repetido es un error de arranque.
- La api sirve `GET /catalog/node-types`: metadatos, puertos, credenciales requeridas y parámetros como JSON Schema. La respuesta lleva un hash, para que el front la guarde en caché.
- **Hoy, sin servidor**, `nodes-core` genera el catálogo como JSON (`@nodeinfinite/nodes-core/catalog.json`, con la misma forma de esa respuesta) y el front lo importa con `import()` dinámico solo por ese subpath (ADR-0015, en Propuesta). `checkNodeContract` y el test del catálogo verifican que lo generado coincide con los nodos.
- Más adelante, el catálogo se filtra por plan y por las integraciones habilitadas en cada organización.

Los tipos de credencial se registran igual: campos del secreto, configuración OAuth si corresponde y una función `test` para el botón "Probar conexión".

## Nodos básicos del MVP

Los 12 marcados con ✓ están implementados en `packages/nodes-core`, con un test por nodo. Formulario, Para cada y Llamar a proceso quedan para después: necesitan ingress, contenedores con alcance propio o la entidad Proceso (D9).

| Nodo | Tipo | Categoría | Para qué |
|---|---|---|---|
| ✓ Disparador manual | `core.manualTrigger` | trigger | Lanzar desde la UI o la API |
| Webhook | `core.webhook` | trigger | Recibir eventos de otros sistemas |
| Horario | `core.schedule` | trigger | Correr a horarios fijos |
| Formulario | `core.form` | trigger | Recibir datos de un formulario público |
| ✓ Condición | `core.condition` | logic | Seguir por `true` o por `false` |
| ✓ Switch | `core.switch` | logic | Una salida por caso |
| Para cada | `core.forEach` | logic | Repetir un grupo de nodos por cada elemento de una lista |
| ✓ Unir | `core.merge` | logic | Esperar ramas paralelas y combinar sus datos |
| ✓ Esperar | `core.wait` | logic | Pausar un tiempo o hasta una fecha |
| ✓ Tarea humana | `core.humanTask` | human | Pedirle algo a una persona; salidas `completed` y `expired` |
| ✓ Aprobación | `core.approval` | human | Aprobar o rechazar; salidas `approved`, `rejected` y `expired` |
| ✓ Pedido HTTP | `core.httpRequest` | action | Llamar a cualquier API |
| ✓ Enviar email | `core.sendEmail` | action | Correo por SMTP |
| ✓ Definir campos | `core.setFields` | data | Armar un objeto con valores y expresiones |
| Llamar a proceso | `core.callProcess` | subprocess | Ejecutar otro proceso y usar su resultado |

El nodo de código, que corre en un sandbox, queda para después del MVP ([ADR-0012](adr/0012-expresiones-seguras-y-sandbox.md)).

## Testear un nodo

Cada nodo tiene tests unitarios con un contexto falso que provee `node-sdk`:

```ts
const ctx = createTestContext({
  parameters: { to: 'cliente@ejemplo.com', subject: 'Tu turno', body: 'Mañana 10 h' },
  credentials: { smtp: fakeSmtpCredential },
  services: { email: fakeEmailService({ fails: false }) },
});

const result = await sendEmail.execute(ctx);

expect(result).toEqual(success({ messageId: expect.any(String) }));
```

Además, un test de contrato común a todos los nodos verifica que el schema genera un JSON Schema válido, que los puertos declarados coinciden con los que se activan, que `businessSummary` resuelve y que no hay `type` + `version` duplicados.

## Cómo agregar un nodo

1. Crear el archivo en `packages/nodes-core/src/<categoria>/` o en el paquete de su integración.
2. Definir `type`, `version`, `category`, `display` (con `keywords` y `businessSummary`), `parameters`, puertos, `output` y `sideEffects`.
3. Implementar `execute` usando solo el contexto. Devolver `fail` con `businessMessage` para los errores esperados.
4. Escribir los tests unitarios. El test de contrato corre solo.
5. Registrarlo en el índice del paquete.
6. Si necesita un tipo de credencial nuevo, definirlo con su función `test`.

## Nodos de terceros (futuro)

En la nube, código de nodos que no escribimos nosotros no corre en el proceso del worker: corre en el mismo sandbox que el nodo de código. En self-host, el administrador puede cargar paquetes de nodos propios, porque la confianza es de quien instala.
