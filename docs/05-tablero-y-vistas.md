# Tablero y vistas

Cada proceso se ve de dos maneras: una para el negocio y otra para el técnico. Son dos modelos separados, unidos por vínculos ([ADR-0005](adr/0005-vista-negocio-y-vista-tecnica.md)). Este documento describe cómo funciona cada vista, cómo se convierte un dibujo en lógica y cómo se colabora en tiempo real.

## Dos vistas del mismo proceso

| | Vista negocio | Vista técnica |
|---|---|---|
| **Para quién** | Dueño, gerente, jefe de área | Programador, integrador |
| **Qué es** | Un tablero libre, estilo pizarra | Un editor de grafos, estilo n8n |
| **Qué se ve** | Notas, formas, flechas, marcos; el estado de cada paso en lenguaje de negocio | Nodos, puertos, conexiones, parámetros, datos de cada ejecución |
| **Qué se edita** | El dibujo y los pedidos de automatización | Nodos, conexiones, parámetros, vínculos; publicar y activar |
| **Qué no aparece** | Parámetros, expresiones, credenciales | — |
| **Documento** | `workspace:<id>:board`, uno por espacio de trabajo | `process:<id>:flow`, uno por proceso |

El tablero es el inicio: un espacio libre con todo el negocio. Cada proceso es un **marco** dentro de él, con sus pasos adentro y su propio flujo técnico ([ADR-0014](adr/0014-un-tablero-por-espacio-con-procesos-como-marcos.md)). Fuera de los marcos puede haber notas e ideas sueltas.

Las dos vistas tienen lienzos y posiciones independientes. Un paso de negocio puede corresponder a varios nodos ("Se agenda el turno" = consultar disponibilidad + decidir + crear el evento). La vista negocio se queda en el nivel de abstracción del negocio, y el detalle técnico se acomoda como le convenga al técnico.

## Vista negocio

### Herramientas

Implementadas en el prototipo:

| Herramienta | Atajo | Cómo se usa |
|---|---|---|
| Nota (sticky) | `N` | También con doble clic en un lugar vacío. Seis colores fijos |
| Rectángulo, rombo (decisión), círculo | `R`, `D`, `O` | Formas con texto centrado |
| Texto | `T` | Texto suelto; si queda vacío, se elimina |
| Proceso (marco) | `P` | Agrupa los pasos de un proceso. Lo que se suelta adentro queda adentro |
| Flecha | — | Arrastrando desde un punto de conexión, o con "Conectar con otro elemento" y un clic en el destino |

- Agregar desde la barra ubica el elemento en el centro de la vista y lo deja listo para escribir. No hace falta arrastrar.
- `Enter` o `F2` edita el elemento seleccionado; `Esc` o un clic afuera guarda.
- Borrar (`Supr`) aplica al instante y ofrece "Deshacer". También `Ctrl/Cmd + Z` y `Ctrl/Cmd + Y`.

Pendiente: imágenes (el archivo va a S3 y el documento guarda la referencia), flechas a un punto libre, dibujo a mano alzada y comentarios.

### Pasos y su estado

Un elemento es un **paso** si está unido a otro por un conector o si está vinculado a nodos. Las notas sueltas son anotaciones. Es una heurística inicial, simple y sin pedirle nada extra al usuario; se revisa con uso real.

Cada paso muestra su estado:

| Estado | Cuándo | Cómo se ve |
|---|---|---|
| Documentación | No está vinculado | Como lo dibujó el usuario |
| Pedido de automatización | El negocio lo marcó y todavía no está vinculado | Marca "a automatizar" |
| En construcción | Vinculado, pero sus nodos no están en la versión activa o tienen errores de configuración | Ícono del tipo de paso + "en construcción" |
| Automatizado | Vinculado y en la versión activa | Ícono del tipo de paso + ejecuciones de hoy |
| Esperando a una persona | Tiene tareas humanas abiertas | Cantidad de pendientes |
| Con problemas | Fallos recientes o tareas vencidas | Alerta con un mensaje de negocio: "No se pudo enviar el WhatsApp a 3 clientes hoy" |

El ícono depende de la categoría del primer nodo vinculado: disparador, automático, decisión o tarea humana. Si un paso agrupa varios nodos, su estado es el peor de ellos.

### Cobertura de automatización

Cada proceso muestra qué parte de sus pasos está automatizada en la versión activa. Es la medida del principio de *automatización gradual*: el dueño ve cómo avanza su proceso, de "todo a mano" a "casi todo solo".

### Asistente

Al costado del tablero hay un asistente desplegable ([ADR-0013](adr/0013-asistente-que-dibuja-procesos.md)):

1. El usuario le cuenta un proceso con sus palabras: "El cliente pide turno por WhatsApp. Reviso la agenda. ¿Hay lugar? Le confirmo".
2. El asistente responde con una **propuesta**: el nombre del proceso y sus pasos numerados, con las decisiones marcadas.
3. Con "Agregar al tablero", se crea un marco con esos pasos unidos por flechas (las decisiones como rombos), en un lugar libre, y la vista se mueve hasta él. Se puede deshacer.
4. Con "Descartar", no pasa nada en el tablero.

Usa el perfil del negocio (cuestionario inicial) como contexto. Funciona con IA local (Ollama) o en modo básico sin IA, y avisa en cuál está. Cerrar el panel no borra la conversación.

### Pedidos de automatización

El negocio selecciona un paso y elige "Quiero que esto se haga solo", con una nota opcional. El pedido se guarda en el documento del tablero y aparece en la lista de pendientes del técnico. Cuando el técnico vincula el elemento, el pedido queda resuelto.

## Vista técnica

- **Editor de grafo:** nodos con puertos de entrada y salida, conexiones, nodos contenedores ("Para cada") y auto-ordenamiento opcional.
- **Panel de parámetros:** se genera a partir del JSON Schema del tipo de nodo que sirve el catálogo. No hay un formulario escrito a mano por nodo.
- **Selector de datos:** muestra las salidas de los nodos anteriores, con la forma que tuvieron en la última ejecución de prueba. Al elegir un campo, se inserta la expresión. Quien no quiere escribir expresiones no lo necesita.
- **Diagnósticos en vivo:** problemas que bloquean la publicación (errores) y problemas que no la bloquean (advertencias), marcados en cada nodo.
- **Ejecución de prueba:** corre el borrador con datos de ejemplo y muestra entrada, salida y error de cada nodo. Ver el [motor](07-motor-de-ejecucion.md#ejecuciones-de-prueba).
- **Publicar y activar**, con una nota de qué cambió. Ver el [modelo de dominio](04-modelo-de-dominio.md#proceso).
- **Lista de pendientes:** pedidos de automatización, vínculos huérfanos y pasos en construcción.

## Conversión: de elemento a nodo

En esta etapa la conversión es manual: el técnico elige el tipo de nodo. La arquitectura deja preparado el lugar para que, más adelante, una IA lo sugiera ([ADR-0010](adr/0010-conversion-manual-con-ia-prevista.md)).

### Convertir un elemento

1. El técnico selecciona un elemento del tablero y elige **"Convertir en paso automatizado"**.
2. Se abre el catálogo con un buscador. Las sugerencias salen del texto del elemento, comparado con las palabras clave de cada tipo de nodo: "mandar WhatsApp" sugiere "Enviar WhatsApp".
3. Al elegir un tipo, en **una sola transacción** sobre el documento del flujo:
   - se crea el nodo, con `label` igual al texto del elemento y `key` derivada de él (`recibir_turno`);
   - se crea el vínculo entre el elemento y el nodo.
4. Si el elemento tiene conectores hacia o desde elementos ya vinculados, se **sugieren** las conexiones equivalentes en el flujo. Se sugieren, no se crean: una flecha del tablero no siempre es una conexión técnica.
5. El paso pasa a "En construcción" hasta que sus parámetros son válidos y se publica.

### Otras operaciones

- **Vincular a nodos existentes:** se elige un elemento y uno o varios nodos ya creados. Así se arma un paso de negocio que es un grupo de nodos.
- **Desvincular:** el elemento vuelve a ser documentación. Los nodos quedan en el flujo.
- **Borrar un elemento vinculado:** sus nodos **no se borran**. El vínculo queda huérfano y aparece en los pendientes del técnico, que decide si los borra o los vincula a otro elemento. Un cambio visual nunca borra lógica sin confirmación.
- **Borrar un nodo vinculado:** el elemento sigue en el tablero y vuelve a ser documentación, con un aviso.

### Navegación entre vistas

- Desde un paso del tablero: **"Ver en vista técnica"** abre el flujo enfocado en sus nodos.
- Desde un nodo: **"Ver en el tablero"** abre el tablero centrado en su elemento.
- Desde una ejecución: se puede ver recorrida sobre el tablero, usando la foto del tablero guardada en esa versión.

## Colaboración

### Documentos

Hay dos tipos de documento Yjs, sincronizados por el rol `collab` (Hocuspocus) y persistidos en Postgres ([ADR-0006](adr/0006-borrador-colaborativo-y-versiones-inmutables.md)). En el prototipo actual, el tablero se guarda en el navegador (IndexedDB) y todavía no hay servidor.

| Documento | Contenido | Quién escribe |
|---|---|---|
| `workspace:<id>:board` | `elements`, `connectors` (y `meta`, previsto) | Colaborador de negocio, técnico, administrador |
| `process:<id>:flow` | `meta`, `nodes`, `edges`, `bindings`, `settings` | Técnico, administrador |

El límite entre documentos coincide con el límite de permisos. El servidor abre en solo lectura el documento que el usuario no puede editar, y esa es la forma confiable de hacer cumplir el permiso: un CRDT acepta cualquier cambio de quien tenga escritura, así que no se puede filtrar campo por campo. Por eso los vínculos están en el documento del flujo: convertir es una acción técnica, y crear el nodo y su vínculo tiene que ser atómico.

La vista negocio abre el documento del flujo en solo lectura, para saber qué elementos están vinculados y a qué tipo de nodo. Los parámetros no tienen secretos (las credenciales se referencian por id), así que esa lectura no expone nada sensible.

### Presencia, deshacer y desconexiones

- Cursores, selección y "quién está mirando" van por el canal de *awareness* de Yjs; no se persisten.
- Deshacer y rehacer son por usuario: cada uno deshace sus propios cambios, no los de otro.
- Si se corta la conexión unos minutos, se sigue editando y los cambios se fusionan al volver.

### Validación

El documento acepta cualquier cambio de quien tenga permiso de escritura, así que el servidor no valida cada cambio. La validación estricta ocurre **al publicar**, y mientras tanto el editor muestra diagnósticos en vivo. Lo que sí controla el servidor en cada cambio son los límites de tamaño: del documento, de la cantidad de elementos y de cada texto. Así un documento no puede afectar al servidor.

### Esquema y migraciones

Cada documento tiene `meta.schemaVersion`. Al cargar un documento con una versión vieja, el servidor lo migra antes de entregarlo. Las migraciones de documentos se escriben y se testean igual que las de la base.

## Rendimiento

- Una empresa grande puede tener tableros con miles de elementos. Se renderiza solo lo que está en pantalla, y lejos se usa un nivel de detalle reducido.
- Las imágenes se cargan desde S3 con miniaturas; nunca van dentro del documento.
- El estado vivo (ejecuciones, errores, tareas) llega por un canal aparte desde la api, ya agregado por paso. No se recalcula en el navegador.
