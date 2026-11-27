# ADR-0016: Dialecto cerrado de parámetros, expresiones como valores etiquetados y puerto de error implícito

- **Estado:** Propuesta
- **Fecha:** 2026-11-26

## Contexto

Los parámetros de cada tipo de nodo se definen con Zod en `node-sdk` y llegan al front como JSON Schema dentro del catálogo ([doc 06](../06-sistema-de-nodos.md)). Con eso el editor dibuja el formulario del inspector y valida el borrador en vivo, y el backend va a validar lo mismo al publicar ([ADR-0015](0015-paquetes-de-reglas-y-documento-del-flujo.md)). Hay tres preguntas abiertas:

1. **Cómo se guarda un parámetro con expresión.** [docs/04](../04-modelo-de-dominio.md) dice `parameters: Record<string, unknown>` y doc 06 muestra plantillas como texto: `"Hola {{ nodes.recibir_turno.output.nombre }}"`. Con eso no se puede distinguir un texto fijo que contiene `{{` de una plantilla, y un campo numérico en modo Expresión termina guardando un texto.
2. **Qué JSON Schema se acepta.** JSON Schema permite mucho más de lo que un formulario sabe dibujar (`anyOf`, `$ref`, `if`/`then`, `patternProperties`…). Si el validador acepta algo que el formulario no sabe mostrar, lo validado y lo mostrado divergen.
3. **Cómo aparece el puerto `error`.** El boceto de doc 06 declara `outputs: [{ name: 'main' }, { name: 'error' }]` en el nodo, pero docs/04 dice que el puerto `error` se activa con `onError: 'continue'`. Declararlo siempre deja un puerto colgando en casi todos los nodos.

## Opciones consideradas

### Expresiones: A. Texto con `{{ }}`

- **A favor:** es lo que muestran docs/04 y doc 06; no hay forma nueva.
- **En contra:** ambiguo (un texto fijo con llaves pasa a ser una plantilla), pierde el tipo de los valores fijos y obliga a que renombrar una clave revise todos los textos, no solo las expresiones.

### Expresiones: B. Un mapa aparte con el modo de cada parámetro

- **A favor:** el valor queda igual que antes.
- **En contra:** dos fuentes de verdad para un mismo campo, que además se pueden pisar entre sí cuando dos personas editan a la vez.

### Expresiones: C. Valor etiquetado `{ "$expr": "…" }`

- **A favor:** sin ambigüedad: un texto fijo con `{{` sigue siendo texto y un número fijo sigue siendo número. El conmutador Fijo / Expresión es una propiedad del valor, y el renombre de claves toca solo los valores etiquetados.
- **En contra:** `$expr` pasa a ser una clave reservada, y cambia el contrato de docs/04 y doc 06.

### Esquemas: A. Ajv con JSON Schema completo

- **A favor:** valida todo JSON Schema, con una librería conocida.
- **En contra:** valida mucho más de lo que el formulario sabe dibujar; una dependencia más en el front y en el back.

### Esquemas: B. Un dialecto cerrado validado con Zod estricto

Un subconjunto de JSON Schema 2020-12, más dos extensiones (`x-expression` y `x-ui`), validado con schemas Zod estrictos en `contracts`.

- **A favor:** lo que se valida es exactamente lo que el formulario sabe dibujar; sin dependencias nuevas.
- **En contra:** hay que mantener el validador del dialecto, y quien escribe nodos no puede usar todo Zod.

### Puerto `error`: A. Declararlo en cada nodo / B. Implícito con `onError: 'continue'`

Declararlo siempre deja un puerto sin uso en casi todos los nodos. Implícito, aparece solo cuando hace falta, que es lo que dice docs/04.

## Decisión

**Valor etiquetado `{ $expr }`, dialecto cerrado validado con Zod y puerto `error` implícito.**

### Expresiones como valores etiquetados

- Un parámetro en modo Expresión se guarda como `{ "$expr": "Hola {{ nodes.recibir_turno.output.nombre }}" }`, con la plantilla de hasta `MAX_EXPRESSION_TEMPLATE_LENGTH` (10 000) caracteres. Cualquier otro valor JSON es un valor fijo.
- `isExpressionValue` (en `contracts`) es la única forma de reconocerlo: un objeto con exactamente una clave, `$expr`, de tipo texto.
- **`$expr` es una clave reservada.** Un objeto fijo con solo `$expr` se leería como expresión. `validateParameters` lo informa en los campos sin `x-expression` (`FLOW_PARAMETER_EXPRESSION_NOT_ALLOWED`) y el formulario nunca genera esa forma en modo Fijo.
- Un texto fijo con `{{` se informa como advertencia (`FLOW_PARAMETER_LOOKS_LIKE_EXPRESSION`) con el arreglo "Convertir en expresión", si el campo las acepta.
- `expr(...)` de `node-sdk` marca el campo con `x-expression: true` en el JSON Schema.

### El dialecto de parámetros

Es lo que emite `z.toJSONSchema` de Zod 4.6 (con `io: 'input'`) para los tipos que usan los nodos, verificado tipo por tipo: textos con largo, `pattern` y `format` (`email`, `uri`, `date-time`, `date`, `time`), números y enteros con mínimo y máximo, booleanos, `enum` con `default`, `{}` para "cualquier valor" (`z.unknown()`), listas con `items`, `minItems` y `maxItems`, y objetos con `properties`, `required` y `additionalProperties`. Se agregan `title`, `description` y las dos extensiones:

- `x-expression`: el campo acepta expresiones.
- `x-ui`: pistas para el formulario (widget, placeholder, etiquetas de un enum, `showWhen`, `requiredWhenShown`, `autoId`, `uniqueBy`, `itemTitle`, `addLabel`, `advanced`). Sus textos son datos del catálogo, no de la interfaz.

Reglas:

- El schema Zod del dialecto es **estricto**: `anyOf`, `oneOf`, `$ref`, `const`, un tipo con `null` y cualquier palabra clave fuera del subconjunto no parsean. Un catálogo con algo así no se carga.
- `$schema` de la raíz se quita antes de parsear.
- Quedan afuera de forma explícita `z.union` de literales (emite `anyOf`: se usa `z.enum`) y `z.json()` (emite un ciclo: se usa `z.unknown()`).
- Si un campo tiene `format`, se valida el formato y se ignora el `pattern` que Zod emite junto con él.
- Los tipos escritos a mano para el schema recursivo declaran cada opcional como `?: T | undefined`, que es como los infiere Zod con `exactOptionalPropertyTypes`.

### `pattern` y catálogos de terceros

Un `pattern` solo (sin `format`) se valida con `new RegExp(pattern, 'u')`. Hoy el catálogo es nuestro y el `pattern` está acotado a 2 000 caracteres, así que es seguro. **Una expresión regular ajena puede tardar un tiempo exponencial (ReDoS)**: antes de aceptar nodos de terceros, el validador deja de ejecutar `pattern` que no sean nuestros, o pasa a un motor de expresiones regulares de tiempo lineal.

### Puerto `error` implícito

- Ningún nodo declara el puerto `error` (`ERROR_PORT`); `buildCatalog` rechaza un catálogo que lo haga.
- El puerto aparece solo si el tipo lo admite (`supportsErrorPort`, falso en los disparadores) y la política efectiva del nodo tiene `onError: 'continue'`.
- Al volver a `onError: 'fail'`, las conexiones que salían de `error` se quitan en la misma transacción.

Esto corrige el boceto de doc 06. docs/04 y doc 06 se actualizan con `$expr` y con el puerto implícito.

## Consecuencias

**Positivas**
- Un valor fijo conserva su tipo y nunca se confunde con una plantilla.
- Renombrar la clave de un nodo toca solo las expresiones.
- El formulario y el validador cubren exactamente el mismo subconjunto: lo que se valida es lo que se ve.
- Sin dependencias nuevas en el front ni en el back.
- El puerto `error` aparece solo donde se usa.

**Negativas o costos**
- Hay que mantener el validador del dialecto y su test contra las salidas reales de `z.toJSONSchema`.
- Quien escribe nodos no puede usar uniones de literales, `nullable` ni `z.json()`; el contrato de nodos lo avisa al generar el catálogo.
- `$expr` queda reservado como clave de un valor fijo.
- El riesgo de `pattern` ajenos queda pendiente para cuando haya nodos de terceros.

**Qué haría revisar esta decisión**
- Que los nodos necesiten seguido formas que el dialecto no tiene (uniones discriminadas, esquemas condicionales): se amplía el dialecto junto con el formulario, nunca uno sin el otro.
- La llegada de nodos de terceros, por el `pattern`.
- Una versión de Zod que cambie lo que emite `z.toJSONSchema`: el test del dialecto lo detecta.
