# ADR-0012: Expresiones sin `eval` y código de usuarios en sandbox

- **Estado:** Propuesta
- **Fecha:** 2026-11-26

## Contexto

Los parámetros de los nodos aceptan expresiones: `"Hola {{ nodes.recibir_turno.output.nombre }}"`. En un SaaS multi-tenant, esas expresiones las escriben usuarios de cientos de organizaciones y se evalúan en nuestros servidores. Si una expresión puede ejecutar JavaScript arbitrario, un usuario puede leer secretos del proceso, credenciales de otras organizaciones o la red interna. Además, el front necesita entender las expresiones para autocompletar, validar referencias y mostrarlas en lenguaje de negocio.

`node:vm` no sirve: la documentación de Node dice explícitamente que no es un mecanismo de seguridad.

## Opciones consideradas

### A. JavaScript evaluado (`eval`, `new Function`, `vm`)

- **A favor:** máxima potencia; familiar para programadores.
- **En contra:** inseguro en un entorno multi-tenant; no se puede analizar de forma estática para autocompletar ni validar. Descartada.

### B. Un lenguaje existente y seguro (JSONata, CEL, JMESPath)

- **A favor:** ya existe y está documentado.
- **En contra:** cada uno tiene su sintaxis y sus particularidades. JSONata permite definir funciones recursivas, así que hay que limitar el tiempo de evaluación; CEL tiene implementaciones en JavaScript de distinta madurez. El autocompletado y la traducción a lenguaje de negocio se construyen igual encima.

### C. Un lenguaje propio mínimo

Accesos a datos, literales, operadores, ternario y llamadas a una lista cerrada de funciones.

- **A favor:** seguro por construcción (sin definiciones de funciones, sin bucles ni asignaciones, así que siempre termina); el AST es nuestro, y el front lo usa para autocompletar, validar referencias y mostrar `nodes.recibir_turno.output.email` como "Email (de Recibir turno)".
- **En contra:** hay que escribir y mantener el parser, el evaluador y las funciones.

## Decisión propuesta

**C: un lenguaje propio mínimo**, en `packages/expressions`, compartido entre front y back. CEL queda como alternativa si escribir el lenguaje propio resultara más costoso de lo esperado.

### El lenguaje

- **Plantillas:** `{{ … }}` dentro de un texto. Si el parámetro es **una sola** expresión, conserva su tipo (número, objeto, lista); si se mezcla con texto, el resultado es texto.
- **Acceso:** `nodes.<key>.output.campo`, `lista[0]`, `vars.nombre`, `loop.item`, `execution.id`.
- **Operadores:** aritméticos, de comparación, `and`/`or`/`not`, ternario `a ? b : c` y `??` para valores por defecto.
- **Funciones** de una lista cerrada y versionada: texto (`upper`, `trim`), fechas con zona horaria (`formatDate`, `addDays`), números (`round`), listas (`length`, `join`, `first`).
- **No hay:** definición de funciones, bucles, asignaciones, ni acceso a prototipos o globales.
- **Límites:** largo máximo de la expresión y tamaño máximo del resultado.

### Análisis estático

Al diseñar y al publicar, la expresión se parsea a un AST y se verifica que:

- la sintaxis sea válida;
- las funciones existan;
- las referencias apunten a nodos anteriores en el grafo;
- los campos existan en el schema de salida del nodo referenciado, cuando lo hay (si no, es solo una advertencia).

### Código de usuarios (después del MVP)

El nodo de código, para la lógica que no entra en expresiones:

- corre en un **sandbox** con límites de memoria, CPU y tiempo, sin acceso a red, archivos ni variables de entorno, salvo por las APIs que le pasemos;
- son candidatos `isolated-vm` o QuickJS compilado a WebAssembly; se evalúan el estado de mantenimiento y el aislamiento real cuando se implemente;
- en la nube, a la larga, corre en un servicio aislado aparte, no en el proceso del worker.

## Consecuencias

**Positivas**
- Ninguna expresión puede escapar al servidor.
- La misma librería da autocompletado, validación y vista en lenguaje de negocio.
- Las expresiones siempre terminan.

**Negativas o costos**
- Escribir y mantener un lenguaje pequeño, con su documentación para usuarios.
- Quien quiera JavaScript tiene que esperar al nodo de código.

**Qué haría revisar esta decisión**
- Pedidos frecuentes de funciones que el lenguaje no cubre, y que obliguen a usar el nodo de código para cosas simples. Se agregan funciones a la lista. Si eso no alcanza, se reevalúa CEL o JSONata.
