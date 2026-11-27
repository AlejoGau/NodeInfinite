# Lenguaje de expresiones

Documento normativo del lenguaje con que los parámetros de un nodo leen datos de otros nodos y del contexto de la ejecución: `Hola {{ nodes.recibir_turno.output.nombre }}`. Lo implementa `@nodeinfinite/expressions`, el mismo paquete en el editor y en el motor, así que lo que el editor acepta es exactamente lo que el motor ejecuta. La decisión de usar un lenguaje propio, sin `eval`, está en [ADR-0012](adr/0012-expresiones-seguras-y-sandbox.md); el diseño del paquete, en [docs/12 §5](12-vista-tecnica.md#5-lenguaje-de-expresiones-nodeinfiniteexpressions).

Está escrito para dos lectores: quien arma flujos en la vista técnica y quien implementa el backend. Si este documento y el código no coinciden, es un bug de alguno de los dos.

- **Versión de la biblioteca de funciones:** `EXPRESSION_LIBRARY_VERSION = 1`. Sube cada vez que una función cambia de comportamiento o se agrega una.
- **Siempre termina.** No hay bucles, definiciones, asignaciones ni recursión del usuario, y la evaluación tiene un tope de pasos.
- **Nunca lanza.** Parsear, analizar y evaluar devuelven problemas o errores con código; nunca una excepción.

## 1. Plantillas

Un parámetro que acepta expresiones guarda una **plantilla**: texto con interpolaciones `{{ … }}`. En el documento del flujo se guarda como valor etiquetado, `{ "$expr": "Hola {{ nodes.recibir_turno.output.nombre }}" }` ([ADR-0016](adr/0016-dialecto-de-parametros-y-expresiones-etiquetadas.md)); un texto fijo que tiene `{{` sigue siendo texto fijo y no se evalúa.

| Plantilla | Resultado |
|---|---|
| `{{ nodes.recibir_turno.output.edad }}` | `30`: **una sola** interpolación, rodeada a lo sumo de espacios, conserva el tipo del resultado (número, booleano, lista, objeto o `null`). |
| `Edad: {{ nodes.recibir_turno.output.edad }}` | `"Edad: 30"`: si se mezcla con texto, el resultado es texto. |
| `{{ a }}{{ b }}` | Texto: dos interpolaciones siempre dan texto. |
| `""` | `""`. |
| `\{{ literal }}` | `"{{ literal }}"`: `\{{` escribe `{{`. Es el **único** escape del texto; cualquier otra `\` queda tal cual. |
| `{{ '}}' }}` | `"}}"`: un `}}` dentro de un texto entre comillas no cierra la interpolación. |

Cómo se pasa cada valor a texto (`toTemplateText`): un texto queda igual; un número, con `String(n)` (`0.1 + 0.2` da `0.30000000000000004`); un booleano, `true` o `false`; `null`, vacío; una lista o un objeto, como JSON compacto (`[1,"a"]`). Quien evalúa puede pedir texto aunque la plantilla sea una sola interpolación (`as: 'text'`): entonces se arma el texto completo, espacios incluidos.

Cada interpolación se parsea por separado: una rota no impide analizar ni renombrar las demás. Si falta el `}}`, la interpolación llega hasta el final de la plantilla. Si una comilla nunca se cierra, la interpolación termina en el primer `}}` y el error es «falta cerrar un texto entre comillas».

## 2. Gramática

```
template        = { text | escape | interpolation } ;
escape          = "\{{" ;                               (* escribe "{{" literal; el texto no tiene otros escapes *)
interpolation   = "{{" expression "}}" ;                (* espacios libres adentro; un "}}" dentro de un texto entre comillas no cierra *)
expression      = conditional ;
conditional     = nullish [ "?" expression ":" expression ] ;      (* asocia a la derecha *)
nullish         = logicalOr { "??" logicalOr } ;
logicalOr       = logicalAnd { "or" logicalAnd } ;
logicalAnd      = equality { "and" equality } ;
equality        = comparison [ ( "==" | "!=" ) comparison ] ;      (* sin encadenar: a == b == c es chainedComparison *)
comparison      = additive [ ( "<" | "<=" | ">" | ">=" ) additive ] ;
additive        = multiplicative { ( "+" | "-" ) multiplicative } ;
multiplicative  = unary { ( "*" | "/" | "%" ) unary } ;
unary           = ( "not" | "-" ) unary | postfix ;
postfix         = primary { "." name | "[" expression "]" } ;
primary         = number | string | "true" | "false" | "null" | list | call | identifier | "(" expression ")" ;
call            = identifier "(" [ expression { "," expression } ] ")" ;   (* solo nombres sueltos: a.b() es callNotAllowed *)
list            = "[" [ expression { "," expression } ] "]" ;             (* coma final: trailingComma *)
identifier      = ( letra ASCII | "_" ) { letra ASCII | dígito | "_" } ;   (* reservadas: and or not true false null *)
name            = identifier | palabra reservada ;                         (* después de "." vale cualquier nombre: output.null *)
number          = dígito { dígito } [ "." dígito { dígito } ] ;            (* si le sigue una letra o "_": invalidNumber *)
string          = "'" { carácter | escape-texto } "'" | '"' { carácter | escape-texto } '"' ;
escape-texto    = "\" ( "'" | '"' | "\" | "n" | "r" | "t" ) ;              (* otro escape: invalidEscape *)
```

Precedencia, de la que liga menos a la que liga más: `? :` · `??` · `or` · `and` · `==` `!=` · `<` `<=` `>` `>=` · `+` `-` · `*` `/` `%` · `not` y `-` de un solo operando · `.` y `[ ]`. Los paréntesis cambian el orden: `(1 + 2) * 3`.

Detalles del léxico:

- **Espacios:** cualquier espacio en blanco (incluidos saltos de línea y tabulaciones) separa tokens.
- **Números:** decimales con punto, sin exponente ni separador de miles. El signo no es parte del número: `-3` es el operador `-` sobre `3`. Un número que no cabe en un `double` (`999…9` con más de 308 dígitos) es `invalidNumber`.
- **Textos:** entre comillas simples o dobles; adentro puede haber saltos de línea. Los únicos escapes son `\\`, `\'`, `\"`, `\n`, `\r` y `\t`.
- **Identificadores:** solo letras ASCII, dígitos y `_`, sin empezar por dígito. Una clave o un campo con otros caracteres se escribe entre corchetes: `nodes["mi-nodo"]`, `output["dirección"]`.
- **Posiciones:** todos los tramos (`span`) son offsets en unidades UTF-16 sobre la plantilla completa, con el final excluido. Un emoji ocupa 2.

### 2.1 Operadores de otros lenguajes

El lenguaje reconoce los operadores que la gente trae de JavaScript, avisa con `EXPR_UNSUPPORTED_OPERATOR` (`params: { operator, suggestion }`) y sigue el análisis **como si** se hubiera escrito la sugerencia, para que el resto de la expresión se pueda revisar. Es un error: la plantilla no se evalúa hasta corregirlo.

| Escrito | Sugerencia |
|---|---|
| `&&` | `and` |
| `\|\|` | `or` |
| `!` (suelto) | `not` |
| `===` | `==` |
| `!==` | `!=` |
| `=` (suelto) | `==` |
| `?.` | `.` (el acceso ya da `null` si falta algo) |

## 3. Semántica

El dominio de valores es JSON: `null`, booleanos, números finitos, textos, listas y objetos. Lo que falta es `null`; no existe `undefined`.

### 3.1 Raíces

Un identificador suelto tiene que ser una raíz del contexto. En un flujo, las raíces son `EXPRESSION_ROOTS = ['nodes', 'vars', 'loop', 'execution', 'process']`; en el resumen de negocio de un tipo de nodo, solo `parameters`.

| Raíz | Qué tiene |
|---|---|
| `nodes.<clave>.output` | La salida de un nodo anterior. `nodes["clave"]` equivale a `nodes.clave`. |
| `nodes.<clave>.status` | El estado de ese nodo en la ejecución. |
| `vars.<nombre>` | Variables no secretas de la organización o del proceso. El nombre es libre. |
| `execution.id`, `.startedAt`, `.test` | La ejecución en curso. Otro miembro: `EXPR_UNKNOWN_CONTEXT_MEMBER`. |
| `process.id`, `.name` | El proceso. |
| `loop.item`, `.index` | El elemento actual, solo dentro de un contenedor «Para cada». Fuera de uno, `EXPR_ROOT_NOT_AVAILABLE`. |

Después de `nodes.<clave>` tiene que venir `.output` o `.status` (si no, `EXPR_NODE_MEMBER_UNKNOWN`). La clave tiene que estar escrita: `nodes` solo o `nodes[algo]` con algo que no es un texto literal es `EXPR_DYNAMIC_NODE_REFERENCE`, porque el editor no podría saber de qué nodo depende el parámetro. Que la clave exista, que el nodo corra antes y que su salida tenga ese campo lo revisan las reglas del flujo (§6.2).

### 3.2 Accesos

| Construcción | Resultado |
|---|---|
| `a.b` | La propiedad **propia** `b` de un objeto. Sobre algo que no es un objeto (texto, número, lista, `null`): `null`. `"hola".length` da `null`; para el largo está `length(…)`. |
| `a[i]` | Lista con índice entero no negativo: el elemento, o `null` si no existe. Objeto con texto: la propiedad propia, o `null`. Cualquier otra combinación (índice negativo o con decimales, texto con número): `null`. |
| `__proto__`, `constructor`, `prototype` | Siempre `null`, aunque el objeto los tenga como propiedades propias. |

### 3.3 Operadores

| Construcción | Resultado |
|---|---|
| Verdad | Falsos: `false`, `null`, `0`, `''` y `[]`. Todo lo demás es verdadero, incluido `{}`. |
| `not a` | El booleano contrario a la verdad de `a`. |
| `a and b`, `a or b` | Booleanos, en cortocircuito: si con `a` alcanza, `b` no se evalúa (`false and 1 / 0` da `false`). |
| `a ?? b` | `a`, salvo que sea `null`: entonces `b`. `'' ?? 'x'` da `''` y `0 ?? 5` da `0`. |
| `t ? a : b` | `a` si `t` es verdadero; si no, `b`. Solo se evalúa la rama elegida. Asocia a la derecha. |
| `==`, `!=` | Igualdad JSON en profundidad, sin conversiones: `1 == '1'` es `false`; en los objetos no importa el orden de las claves. |
| `<`, `<=`, `>`, `>=` | Número con número o texto con texto (por unidades UTF-16, así que `'B' < 'a'`; las fechas ISO se comparan bien como texto). Otra combinación: `EXPR_TYPE_MISMATCH`. No se encadenan: `a < b < c` es un error de sintaxis; se escribe `a < b and b < c`. |
| `+` | Dos números suman. Si uno de los lados es texto, concatena pasando el otro a texto: `'n' + 1` da `'n1'` y `'x' + null` da `'x'`. Otra combinación: `EXPR_TYPE_MISMATCH`. |
| `-`, `*`, `/`, `%`, `-x` | Solo números. Dividir por 0 (`/` o `%`): `EXPR_DIVISION_BY_ZERO`. Un resultado infinito: `EXPR_NOT_FINITE`. `%` es el resto con el signo del dividendo: `-7 % 3` da `-1`. |

`-0` nunca aparece en un resultado: se normaliza a `0`.

### 3.4 Llamadas

Solo se llaman las funciones de la §4, por su nombre suelto: `upper(x)`. `x.upper()`, `f()()` y `(f)(x)` son errores de sintaxis (`callNotAllowed`). Los argumentos se evalúan de izquierda a derecha y todos (no hay funciones en cortocircuito). Un argumento del tipo equivocado, **incluido `null`**, da `EXPR_TYPE_MISMATCH`: para un dato que puede faltar se usa `??` (`upper(nodes.a.output.nombre ?? '')`).

### 3.5 Seguridad

- No hay `eval`, `Function` ni `vm`: el AST lo recorre un intérprete propio. ESLint lo hace cumplir en todo el monorepo.
- Solo se leen propiedades propias, con `Object.getOwnPropertyDescriptor`: un *getter* no se ejecuta y vale `null`.
- Los valores de las raíces que no son JSON (funciones, fechas, instancias de clases, `Map`, símbolos, `NaN`) valen `null`.
- No hay acceso a globales: `globalThis`, `process` (si el contexto no trae esa raíz) o `constructor` son raíces desconocidas.
- El resultado es una copia limpia: no comparte objetos con las raíces.
- Los `params` de los problemas y de los errores llevan nombres, códigos y números, nunca datos de la ejecución. Se pueden registrar sin filtrar datos personales.

## 4. Funciones

Lista cerrada. El nombre de cada argumento indica el tipo que espera: `texto`, `n` (número), `lista`, `fecha` (texto ISO, §4.1), `zona` (zona IANA), `patrón` (§4.2) o `valor` (cualquiera).

| Función | Resultado | Ejemplo |
|---|---|---|
| `upper(texto)` | En mayúsculas. | `upper('ñandú')` → `"ÑANDÚ"` |
| `lower(texto)` | En minúsculas. | `lower('HoLa')` → `"hola"` |
| `trim(texto)` | Sin espacios en los bordes. | `trim('  a b  ')` → `"a b"` |
| `capitalize(texto)` | La primera letra en mayúscula y el resto en minúscula. | `capitalize('ana maría')` → `"Ana maría"` |
| `replace(texto, buscar, reemplazo)` | Todas las apariciones literales, sin expresiones regulares. Buscar `''` devuelve el texto igual. | `replace('a-b-c', '-', '+')` → `"a+b+c"` |
| `split(texto, separador)` | Lista de textos. Con separador `''`, un elemento por carácter (sin partir los emojis). | `split('a,b,,c', ',')` → `["a","b","","c"]` |
| `contains(texto o lista, valor)` | Si el texto contiene el texto `valor` (distingue mayúsculas), o si la lista tiene un elemento igual a `valor` (igualdad de `==`). | `contains([1, 2], 2)` → `true` |
| `startsWith(texto, prefijo)` | Si empieza así. | `startsWith('turno-12', 'turno')` → `true` |
| `endsWith(texto, sufijo)` | Si termina así. | `endsWith('foto.png', '.png')` → `true` |
| `text(valor)` | El valor como texto (§1). | `text(12.5)` → `"12.5"` |
| `number(texto o n)` | El número. Acepta signo, punto decimal y espacios en los bordes; si no se puede: `EXPR_FUNCTION_ERROR` (`notANumber`). | `number(' -3.5 ')` → `-3.5` |
| `round(n, decimales = 0)` | Redondeado al más cercano; los medios se alejan del cero. Decimales enteros de 0 a 10 (si no, `invalidDecimals`). | `round(2.5)` → `3`, `round(1.005, 2)` → `1.01` |
| `floor(n)` | Hacia abajo. | `floor(-2.1)` → `-3` |
| `ceil(n)` | Hacia arriba. | `ceil(2.1)` → `3` |
| `abs(n)` | Sin signo. | `abs(-4)` → `4` |
| `min(n, n, …)` o `min(lista)` | El menor: de 2 a 20 números sueltos, o una lista de números. Una lista vacía da `null`. | `min(3, 1, 2)` → `1` |
| `max(n, n, …)` o `max(lista)` | El mayor, con las mismas reglas. | `max([3, 1, 2])` → `3` |
| `length(texto o lista)` | Elementos de la lista, o unidades UTF-16 del texto (un emoji cuenta 2). | `length('hola')` → `4` |
| `first(lista)` | El primer elemento, o `null` si está vacía. | `first([3, 1])` → `3` |
| `last(lista)` | El último elemento, o `null`. | `last([3, 1])` → `1` |
| `join(lista, separador = ', ')` | Los elementos pasados a texto (§1) y unidos. | `join(['a', null, true], '/')` → `"a//true"` |
| `isEmpty(valor)` | `true` para `null`, `''`, `[]` y `{}`; `false` para todo lo demás, incluidos `0` y `' '`. | `isEmpty('')` → `true` |
| `now()` | La fecha y hora que da quien evalúa (`context.now`). Es determinista: no lee el reloj. | `now()` → `"2026-11-26T12:00:00.000Z"` |
| `formatDate(fecha, patrón, zona = la del contexto)` | La fecha como texto en esa zona, con los nombres en el idioma del contexto. | `formatDate("2026-11-26T12:00:00Z", "EEEE d 'de' MMMM, HH:mm", "America/Argentina/Buenos_Aires")` con `es-AR` → `"jueves 26 de noviembre, 09:00"` |
| `addDays(fecha, n, zona = la del contexto)` | ISO en UTC. Suma `n` días de calendario (entero, si no `notInteger`) en esa zona y conserva la hora local aunque cambie el horario de verano. | `addDays("2026-03-28T10:00:00Z", 1, "Europe/Madrid")` → `"2026-03-29T09:00:00.000Z"` |
| `addHours(fecha, n)` | ISO en UTC. Tiempo absoluto: `n` horas exactas, aunque cambie el horario de verano. Acepta decimales. | `addHours('2026-11-26T12:00:00Z', 1.5)` → `"2026-11-26T13:30:00.000Z"` |
| `addMinutes(fecha, n)` | ISO en UTC, tiempo absoluto. | `addMinutes('2026-11-26T12:00:00Z', 90)` → `"2026-11-26T13:30:00.000Z"` |

Llamar con menos o más argumentos de los que acepta es `EXPR_ARGUMENT_COUNT` al analizar y `EXPR_FUNCTION_ERROR` (`argumentCount`) al evaluar.

### 4.1 Fechas

Una fecha es un texto:

- **ISO 8601 con zona:** `2026-11-26T12:00:00Z`, `2026-11-26T12:00:00.250-03:00`, `2026-11-26T12:00-0300` o `2026-11-26T12:00:00+05`. Los segundos y las fracciones son opcionales; las fracciones se truncan a milisegundos.
- **Solo la fecha:** `2026-11-26` es la medianoche de ese día en la zona que use la función (la del argumento o, si no viene, la del contexto).

Una fecha y hora **sin zona** (`2026-11-26T12:00`), un día que no existe (`2026-02-30`), una hora fuera de rango o un año fuera de 0001–9999 son `EXPR_INVALID_DATE`. Un resultado fuera de ese rango también.

Las zonas son nombres IANA (`America/Argentina/Buenos_Aires`, `Europe/Madrid`, `UTC`); una que `Intl` rechaza es `EXPR_FUNCTION_ERROR` (`invalidTimezone`) al evaluar y `EXPR_INVALID_TIMEZONE` (advertencia) al analizar, si está escrita como literal.

Cuando una hora local no existe o se repite por el horario de verano, se resuelve como `Temporal` con `'compatible'`: si se repite (el reloj se atrasa), la primera; si no existe (el reloj se adelanta), se corre hacia adelante lo que dura el salto. Por ejemplo, `addDays('2026-03-28T01:30:00Z', 1, 'Europe/Madrid')`: las 02:30 del 29 de marzo no existen en Madrid, así que da las 03:30 de verano, `"2026-03-29T01:30:00.000Z"`.

### 4.2 Patrones de `formatDate`

| Token | Qué escribe | Ejemplo |
|---|---|---|
| `d` / `dd` | Día del mes / con dos dígitos | `5` / `05` |
| `M` / `MM` | Mes / con dos dígitos | `3` / `03` |
| `MMMM` | Nombre del mes | `noviembre` |
| `yy` / `yyyy` | Año con dos / cuatro dígitos | `26` / `2026` |
| `H` / `HH` | Hora de 0 a 23 / con dos dígitos | `9` / `09` |
| `mm` | Minutos con dos dígitos | `05` |
| `ss` | Segundos con dos dígitos | `09` |
| `EEEE` | Nombre del día de la semana | `jueves` |

El texto literal va entre comillas simples (`'de'`), y `''` escribe una comilla, dentro o fuera de un literal (`"HH 'o''clock'"` → `12 o'clock`). Los signos, números y espacios fuera de comillas se copian tal cual. Una letra fuera de comillas que no forma un token (`hh`, `MMM`, `a`) o una comilla sin cerrar hacen que el patrón no valga: `EXPR_ARGUMENT_TYPE` al analizar un patrón literal y `EXPR_FUNCTION_ERROR` (`invalidPattern`) al evaluar. Los nombres salen de `Intl.DateTimeFormat` con el idioma del contexto (`context.locale`, por ejemplo `es-AR`); un idioma mal escrito da `invalidLocale` solo si el patrón usa nombres.

## 5. Límites

| Límite | Valor | Al superarlo |
|---|---|---|
| `maxTemplateLength` | 10 000 caracteres | `EXPR_TOO_LONG`, al analizar. La plantilla no se recorre. |
| `maxDepth` | 32 niveles | `EXPR_TOO_DEEP`, al analizar. |
| `maxInterpolations` | 100 | `EXPR_TOO_MANY_INTERPOLATIONS`, al analizar, en la primera que sobra. |
| `maxSteps` | 10 000 nodos del AST evaluados | `EXPR_STEP_LIMIT`. Cuenta toda la plantilla; lo que el cortocircuito saltea no cuenta. |
| `maxStringLength` | 100 000 caracteres | `EXPR_STRING_TOO_LONG`, para cada texto que produce una operación o una función. |
| `maxListLength` | 10 000 elementos | `EXPR_RESULT_TOO_LARGE`, para cada lista que produce la expresión (una lista escrita o el resultado de una función). |
| `maxResultLength` | 1 000 000 caracteres | `EXPR_RESULT_TOO_LARGE`. Con una sola interpolación, el largo del resultado en JSON; mezclada con texto, el largo del texto final. |

**Cómo se cuenta la profundidad.** Un valor suelto (`1`, `x`) es un nivel, y cada operador, acceso, llamada, lista, índice, ternario o par de paréntesis que lo envuelve suma uno: `nodes.a.output.x` tiene 4 y `upper(trim(x))` tiene 3. Una cadena de operadores también cuenta, porque cada operación envuelve a la anterior: una suma de 33 términos supera el límite. El límite protege la pila del intérprete; quien evalúa puede bajarlo, pero no subirlo por encima de 256.

`MAX_EXPRESSION_TEMPLATE_LENGTH` de `contracts` es igual a `maxTemplateLength` (lo verifica un test de `flow-rules`).

## 6. Errores

### 6.1 Al analizar

`parseTemplate` informa los problemas de sintaxis, de límites y los operadores de otros lenguajes; `analyzeTemplate` suma los que se ven sin conocer el grafo. Cada problema tiene `code`, `severity`, `span` y `params`. Solo `EXPR_INVALID_TIMEZONE` es advertencia; los demás son errores.

| Código | Cuándo | `params` |
|---|---|---|
| `EXPR_SYNTAX` | La expresión no se puede leer (tabla de razones abajo). | `reason` |
| `EXPR_TOO_LONG` | La plantilla supera `maxTemplateLength`. | `max`, `length` |
| `EXPR_TOO_DEEP` | Una expresión supera `maxDepth`. | `max` |
| `EXPR_TOO_MANY_INTERPOLATIONS` | Hay más de `maxInterpolations`. | `max`, `count` |
| `EXPR_UNSUPPORTED_OPERATOR` | Un operador de otro lenguaje (§2.1). | `operator`, `suggestion` |
| `EXPR_UNKNOWN_FUNCTION` | La función no está en la lista. | `name` |
| `EXPR_ARGUMENT_COUNT` | Menos o más argumentos de los que acepta. | `name`, `min`, `max`, `got` |
| `EXPR_ARGUMENT_TYPE` | Un argumento **literal** de tipo incompatible (`upper(5)`), una fecha literal inválida o un patrón literal de `formatDate` inválido. Lo que depende de los datos se ve recién al evaluar. | `name`, `index` (desde 1), `expected` |
| `EXPR_INVALID_TIMEZONE` | Una zona literal que `Intl` rechaza (advertencia). | `timezone` |
| `EXPR_UNKNOWN_ROOT` | Un identificador suelto que no es una raíz. | `name` |
| `EXPR_ROOT_NOT_AVAILABLE` | Una raíz que existe pero no en este lugar (`loop` fuera de un contenedor). | `name` |
| `EXPR_UNKNOWN_CONTEXT_MEMBER` | Un miembro inexistente de `execution`, `process` o `loop`. | `root`, `member` |
| `EXPR_DYNAMIC_NODE_REFERENCE` | `nodes` solo o con una clave que no está escrita. | — |
| `EXPR_NODE_MEMBER_UNKNOWN` | `nodes.<clave>` sin `.output` ni `.status`. | `member` (`''` si no hay) |

Razones de `EXPR_SYNTAX`, con el texto que muestra el editor:

| `reason` | Texto | Ejemplo |
|---|---|---|
| `invalidCharacter` | hay un carácter que no se reconoce | `{{ a # b }}`, `{{ año }}` |
| `unterminatedString` | falta cerrar un texto entre comillas | `{{ 'abc }}` |
| `invalidEscape` | hay una secuencia con \ que no existe | `{{ 'a\q' }}` |
| `invalidNumber` | un número está mal escrito | `{{ 1abc }}` |
| `unexpectedToken` | sobra o falta algo cerca de acá | `{{ a b }}` |
| `unexpectedEnd` | la expresión termina antes de tiempo | `{{ a + }}` |
| `unclosedInterpolation` | falta cerrar con }} | `Hola {{ a` |
| `emptyInterpolation` | las llaves están vacías | `{{ }}` |
| `chainedComparison` | no se pueden encadenar comparaciones: usá and | `{{ a == b == c }}` |
| `callNotAllowed` | solo se pueden llamar funciones de la lista | `{{ a.b() }}` |
| `trailingComma` | sobra una coma al final | `{{ [1,] }}` |

### 6.2 Lo que muestra el editor

Las reglas del flujo (`flow-rules`, [docs/12 §6.7](12-vista-tecnica.md#67-validación-validatets)) convierten cada problema en un diagnóstico con prefijo `FLOW_`, que apunta al campo y al tramo de la expresión: `EXPR_SYNTAX` → `FLOW_EXPRESSION_SYNTAX`; los tres de límites → `FLOW_EXPRESSION_LIMIT` (`limit`: `length`, `depth` o `interpolations`); `EXPR_DYNAMIC_NODE_REFERENCE` → `FLOW_EXPRESSION_DYNAMIC_REFERENCE`; el resto, al código `FLOW_EXPRESSION_*` del mismo nombre. Además suman los que dependen del grafo, a partir de las referencias que devuelve el análisis:

| Diagnóstico | Mensaje |
|---|---|
| `FLOW_EXPRESSION_SYNTAX` | La expresión de «campo» tiene un error: *razón*. |
| `FLOW_EXPRESSION_LIMIT` | La expresión de «campo» es demasiado grande: más de *max* caracteres / niveles anidados / expresiones. |
| `FLOW_EXPRESSION_UNSUPPORTED_OPERATOR` | «&&» no existe en las expresiones: usá «and». |
| `FLOW_EXPRESSION_UNKNOWN_FUNCTION` | La función «nombre» no existe. |
| `FLOW_EXPRESSION_ARGUMENT_COUNT` | «nombre» recibe de *min* a *max* datos, y tiene *got*. |
| `FLOW_EXPRESSION_ARGUMENT_TYPE` | El dato *index* de «nombre» tiene que ser *expected*. |
| `FLOW_EXPRESSION_INVALID_TIMEZONE` (aviso) | «zona» no es una zona horaria conocida. |
| `FLOW_EXPRESSION_UNKNOWN_ROOT` | No se reconoce «nombre». Las expresiones empiezan por nodes, execution, process o vars. |
| `FLOW_EXPRESSION_ROOT_NOT_AVAILABLE` | «nombre» no está disponible acá. |
| `FLOW_EXPRESSION_UNKNOWN_CONTEXT_MEMBER` | «execution» no tiene «miembro». |
| `FLOW_EXPRESSION_DYNAMIC_REFERENCE` | Indicá el nodo con su clave, por ejemplo nodes.recibir_turno.output. |
| `FLOW_EXPRESSION_NODE_MEMBER_UNKNOWN` | Después de la clave del nodo va .output o .status. |
| `FLOW_EXPRESSION_UNKNOWN_NODE` | No hay ningún nodo con la clave «clave». ¿Quisiste decir «sugerencia»? |
| `FLOW_EXPRESSION_AMBIGUOUS_NODE` | Hay más de un nodo con la clave «clave». |
| `FLOW_EXPRESSION_SELF_REFERENCE` | Un nodo no puede usar su propia salida. |
| `FLOW_EXPRESSION_NOT_ANCESTOR` | «campo» usa datos de «clave», que corre después o en otra rama. Solo se pueden usar datos de nodos anteriores. |
| `FLOW_EXPRESSION_MAYBE_MISSING` (aviso) | «clave» puede no haber corrido cuando llegue este nodo: está en una rama que quizás no se toma. Usá ?? para un valor por defecto. |
| `FLOW_EXPRESSION_REFERENCES_DISABLED` (aviso) | «clave» está desactivado: su dato va a faltar. |
| `FLOW_EXPRESSION_UNKNOWN_FIELD` (aviso) | La salida de «clave» no tiene el campo «campo». |
| `FLOW_EXPRESSION_UNKNOWN_VARIABLE` (aviso) | La variable «nombre» no está definida. |

Los textos completos viven en `apps/web/src/i18n/es/flow-vocabulary.ts`; el código solo manda códigos y `params`.

### 6.3 Al evaluar

`evaluateTemplate` devuelve `{ ok: true, value }` o `{ ok: false, error: { code, span, params } }`. El tramo apunta a lo que falló: el operador, el argumento o la llamada.

| Código | Cuándo | `params` |
|---|---|---|
| `EXPR_HAS_ISSUES` | La plantilla tiene errores de análisis (sintaxis, límites u operadores de otros lenguajes): no se evalúa. | `count`, `issue` (el código del primero) |
| `EXPR_UNKNOWN_ROOT` | El contexto no trae esa raíz. | `name` |
| `EXPR_UNKNOWN_FUNCTION` | La función no existe. | `name` |
| `EXPR_TYPE_MISMATCH` | Un operador o una función recibió un tipo que no acepta. | `operator`, `left`, `right` (u `operand`); o `name`, `index`, `expected`, `actual` |
| `EXPR_DIVISION_BY_ZERO` | `/` o `%` por cero. | `operator` |
| `EXPR_NOT_FINITE` | Un resultado infinito. | `operator` o `name` |
| `EXPR_FUNCTION_ERROR` | Una función no pudo con sus argumentos. | `name`, `reason`: `argumentCount`, `notANumber`, `invalidDecimals`, `notInteger`, `invalidPattern`, `invalidTimezone` o `invalidLocale` |
| `EXPR_INVALID_DATE` | Una fecha que no se entiende, o un resultado fuera del rango 0001–9999. | `name` (y `reason: 'outOfRange'`) |
| `EXPR_STEP_LIMIT` | Se superó `maxSteps`. | `max` |
| `EXPR_STRING_TOO_LONG` | Un texto intermedio supera `maxStringLength`. | `max` |
| `EXPR_RESULT_TOO_LARGE` | Una lista supera `maxListLength` o el resultado supera `maxResultLength`. | `limit` (`listLength` o `resultLength`), `max` |

En el motor, un error de evaluación hace fallar el paso con ese código antes de llamar al nodo ([docs/06](06-sistema-de-nodos.md#parámetros-expresiones-y-validación-en-dos-tiempos)); después, el valor resultante se valida contra el schema del parámetro.

## 7. Para el backend

El paquete no tiene dependencias ni usa APIs de Node ni del navegador, salvo `Intl`, así que se importa tal cual:

- `parseTemplate(source, limits?)` y `analyzeTemplate(template, { knownRoots, allowedRoots, limits? })` para validar al publicar, con los mismos resultados que el editor.
- `evaluateTemplate(parsed, { roots, now, timezone, locale }, { as?, limits? })` para resolver los parámetros. `now` lo da el reloj del motor, así una ejecución repetida da lo mismo. Las raíces tienen que ser JSON sin ciclos (como salen de la base); solo se leen sus propiedades propias.
- `collectNodeReferences(parsed)` para saber de qué nodos depende un parámetro, y `renameNodeKey(source, de, a)` para renombrar una clave sin tocar el resto del texto.
- `describeTemplate`, `getCompletions`, `formatNodeReference` y `wrapInterpolation` son para el editor.

La API completa, con sus tipos, está en [docs/12 §5.5](12-vista-tecnica.md#55-api-pública).
