# Diseño UI/UX

La guía visual y de interacción de NodeInfinite: principios, tokens (color, tipografía, espaciado, movimiento), estructura de pantallas, patrones de cada vista y accesibilidad.

> **Origen.** La dirección parte del perfil "Productivity Tool" de la base de UI/UX Pro Max: estilo plano con micro-interacciones sobre una base minimalista, paleta verde azulado con un acento naranja, Plus Jakarta Sans y Fira Code. Se ajustó a este producto, y los contrastes de este documento están **medidos**, no estimados. Se descartaron dos cosas que la búsqueda general devolvía pensando en una landing: *glassmorphism*, porque el desenfoque sobre un lienzo es caro de dibujar y perjudica el contraste, y la estructura de hero con secciones, que no aplica a una aplicación.
>
> **Estado:** Propuesta. Es reversible por diseño, porque todo pasa por tokens.

## Principios de experiencia

1. **Dos públicos, un producto.** La vista negocio es espaciosa, cálida y habla en lenguaje de negocio. La vista técnica es densa y precisa. Usan el mismo design system con distinta densidad.
2. **El lienzo es el protagonista.** Los controles alrededor son mínimos y los paneles se pueden colapsar.
3. **El estado siempre se ve, y en palabras.** Ningún estado se comunica solo con color: siempre van ícono y texto.
4. **Deshacer antes que confirmar.** Las acciones reversibles se aplican al instante y ofrecen "Deshacer". Se confirma solo lo irreversible, con un texto específico.
5. **Completo con teclado y con puntero.** El técnico vive en el teclado; el dueño, en el mouse o el táctil. Las dos formas cubren todo.
6. **Revelar de a poco.** Lo avanzado (expresiones, reintentos, timeouts) aparece cuando se busca, no antes.

## Dirección visual

- **Estilo:** plano y colorido, con micro-interacciones, sobre una base de grilla clara y jerarquía tipográfica. *(Ajustado el 2026-11-26 a pedido del responsable del producto: más color y más movimiento.)*
- **Herramienta profesional con un toque futurista** *(ajuste del 2026-11-27)*: base de herramienta profesional (capas de profundidad, jerarquía precisa, movimiento sobrio) con un brillo medido solo en lo activo. Se descartó el estilo "cyberpunk" (neón, glitch): demasiado.
  - Neutros fríos y un modo oscuro más profundo, pensado como "modo técnico".
  - Sombras en capas con un filo de luz interior (`inset 0 1px 0`), como vidrio pero sin desenfoque.
  - `--glow-primary`: halo del acento en el nodo seleccionado, los puertos conectados y la conexión que se está trazando (que además se anima). Nada más brilla.
  - Los procesos del tablero se iluminan al pasar el mouse.
  - JetBrains Mono (licencia OFL) para claves, expresiones y datos; títulos con interletrado más cerrado.
- **Color con propósito:** cada opción, herramienta y proceso tiene su tono y su ícono ([paleta categórica](#paleta-categórica)). El color ayuda a reconocer, nunca es la única pista.
- **Degradado de marca** (verde azulado → celeste → violeta): solo decorativo (logo, barra de progreso, filo de la barra superior, encabezado del asistente, ilustraciones). Nunca detrás de texto.
- **Sombras con función:** marcan elevación real (menús, paneles, botones, nodo seleccionado o arrastrado).
- **Sin desenfoques** (`backdrop-filter`): son caros de dibujar sobre el lienzo.
- **Modo claro por defecto,** con modo oscuro soportado desde el día uno vía tokens. Muchos técnicos lo prefieren para la vista técnica.
- **Densidad:** media en la vista negocio y alta en la vista técnica, la bandeja y el historial.

## Color

Los componentes usan **solo tokens semánticos** (variables CSS), nunca un hex suelto. Cambiar la paleta es editar un archivo.

### Tokens base

| Token | Claro | Oscuro | Uso | Contraste medido |
|---|---|---|---|---|
| `--color-background` | `#F8FAFC` | `#0F172A` | Fondo de la app y del lienzo | — |
| `--color-surface` | `#FFFFFF` | `#1E293B` | Paneles, tarjetas, nodos | — |
| `--color-foreground` | `#1E293B` | `#F1F5F9` | Texto principal | 13,98 : 1 · 16,30 : 1 |
| `--color-muted-foreground` | `#475569` | `#94A3B8` | Texto secundario, metadatos | 7,24 : 1 · 6,96 : 1 |
| `--color-primary` | `#0F766E` | `#2DD4BF` | Botón principal, enlaces, selección | blanco sobre primario 5,47 : 1 · `#042F2E` sobre primario 7,77 : 1 |
| `--color-primary-soft` | `#0D9488` | `#14B8A6` | Solo decorativo: fondos tenues, ilustraciones. **Nunca texto** | blanco 3,74 : 1, no apto para texto |
| `--color-accent` | `#C2410C` | `#FB923C` | Pedidos de automatización y llamados puntuales | blanco sobre acento 5,18 : 1 |
| `--color-border` | `#E2E8F0` | `#334155` | Separadores decorativos | — |
| `--color-control-border` | `#64748B` | `#64748B` | Borde de inputs y controles (WCAG 1.4.11 exige 3 : 1) | 4,76 : 1 · 3,76 : 1 |
| `--color-ring` | `#0F766E` | `#2DD4BF` | Anillo de foco | — |

El verde azulado original de la paleta (`#0D9488`) y el naranja (`#EA580C`) no llegan a 4,5 : 1 con texto blanco (3,74 y 3,56). Por eso los rellenos con texto usan sus tonos más oscuros (`#0F766E`, `#C2410C`), y el tono original queda para usos decorativos.

### Paleta categórica

Diez tonos para dar color con significado: opciones del cuestionario, herramientas del tablero, pasos numerados, avatares y procesos. Cada uno tiene una versión **suave** (fondo) y una **fuerte** (ícono o texto). Todos los pares están medidos:

| Tono | Claro: fuerte sobre suave | Oscuro: fuerte sobre suave | Blanco sobre fuerte (insignias) |
|---|---|---|---|
| teal | 4,86 : 1 | 6,41 : 1 | 5,47 : 1 |
| sky | 5,17 : 1 | 5,67 : 1 | 5,93 : 1 |
| violet | 5,98 : 1 | 5,93 : 1 | 7,10 : 1 |
| pink | 5,14 : 1 | 5,32 : 1 | 6,04 : 1 |
| amber | 4,51 : 1 | 6,29 : 1 | 5,02 : 1 |
| emerald | 4,84 : 1 | 6,38 : 1 | 5,48 : 1 |
| rose | 5,24 : 1 | 5,06 : 1 | 6,29 : 1 |
| indigo | 6,41 : 1 | 5,73 : 1 | 7,90 : 1 |
| orange | 4,52 : 1 | 5,56 : 1 | 5,18 : 1 |
| slate | 9,45 : 1 | 6,97 : 1 | 10,35 : 1 |

- En la interfaz se usan las clases `bg-hue-<tono>-soft` y `text-hue-<tono>-strong`, que cambian con el tema.
- Dentro del tablero (siempre claro) se usan las variables fijas `--palette-<tono>-100` y `--palette-<tono>-700`.
- Un proceso toma su color de su id (`hueFor`): siempre es el mismo color, en cualquier sesión.
- Las clases están en [palette.ts](../apps/web/src/shared/palette.ts) y los valores en [index.css](../apps/web/src/styles/index.css).

### Estados

Se usan en ejecuciones, pasos del tablero, nodos y bandeja. **Siempre con ícono y texto.**

| Estado | Claro | Oscuro | Ícono (Lucide) | Texto en la UI |
|---|---|---|---|---|
| Éxito | `#15803D` (5,02 : 1) | `#4ADE80` | `circle-check` | "Completado" |
| Error | `#B91C1C` (6,47 : 1) | `#F87171` | `circle-x` | "Con error" |
| En curso | `#1D4ED8` (6,70 : 1) | `#60A5FA` | `loader` | "En curso" |
| Esperando | `#B45309` (5,02 : 1) | `#FBBF24` | `clock` | "Esperando" / "Esperando a una persona" |
| Salteado / cancelado | `#64748B` (4,76 : 1) | `#94A3B8` | `circle-slash` | "Salteado" / "Cancelado" |

### Categorías de nodo

Se muestran en la **baldosa del ícono** del nodo. Los estados van en un **badge** aparte. Son canales visuales distintos, así que, aunque una categoría y un estado compartan familia de color (acción y "en curso", por ejemplo), no se confunden: los dos llevan además ícono y texto.

| Categoría | Color | Contraste con blanco | Ícono (Lucide) |
|---|---|---|---|
| Disparador | `#7C3AED` | 5,70 : 1 | `zap` |
| Acción | `#2563EB` | 5,17 : 1 | `play` |
| Lógica | `#A16207` | 4,93 : 1 | `git-branch` |
| Persona | `#BE185D` | 6,04 : 1 | `user-check` |
| Datos | `#0E7490` | 5,36 : 1 | `braces` |
| Subproceso | `#475569` | 7,58 : 1 | `workflow` |

### Colores del tablero

El usuario elige el color de notas y formas entre seis opciones fijas, todas con texto `#1E293B` y contraste mayor a 10 : 1. Una paleta corta evita tableros ilegibles.

| Nota | Fondo | Contraste del texto |
|---|---|---|
| Amarilla | `#FEF08A` | 12,57 : 1 |
| Verde | `#BBF7D0` | 12,07 : 1 |
| Naranja | `#FED7AA` | 10,81 : 1 |
| Rosa | `#FBCFE8` | 10,58 : 1 |
| Violeta | `#DDD6FE` | 10,54 : 1 |
| Celeste | `#BFDBFE` | 10,30 : 1 |

En modo oscuro, el lienzo del tablero sigue claro por defecto (es un documento, como una hoja), con la opción de oscurecerlo.

**Insignias de estado del paso** (`styles/board-steps.css`): como el tablero es siempre claro, usan variables fijas de la paleta y no las del tema. «A automatizar»: fondo `--palette-orange-700`, texto `--canvas-on-accent` (5,18 : 1). «En construcción» y el chip de cobertura del marco: fondo `--palette-slate-100`, texto `--palette-slate-700` (9,45 : 1). «En construcción» no usa ámbar, para no confundirse con «Esperando» cuando llegue ese estado.

### Tokens de la vista técnica

La vista técnica **sigue el tema de la app** (claro u oscuro): un `useTheme` compartido y `forceColorMode={theme}` en xyflow; las variables `--xy-*` se redefinen bajo `.nf-flow-canvas` (`styles/flow-canvas.css`) a partir de los tokens (D16). Tokens nuevos:

| Token | Para qué |
|---|---|
| `--flow-canvas`, `--flow-dot`, `--flow-edge` | Fondo del lienzo técnico, sus puntos y las conexiones |
| `--category-trigger` … `--category-subprocess`, `--category-foreground` | Baldosa de cada categoría de nodo (también en la paleta y en el diálogo de conversión) |
| `--glow-primary`, `--shadow-glow` | El único brillo: nodo seleccionado, puertos conectados y la conexión que se traza |
| `--warning-tint`, `--danger-tint` | Fondos de avisos y estados de error (banner de solo lectura, `EmptyState` de error) |
| `--z-index-canvas-ui`, `--z-index-panel`, `--z-index-overlay`, `--z-index-toast` | Capas: controles del lienzo, inspector superpuesto (1024–1279 px), popovers y tooltips, avisos |
| `--font-mono` | Claves, expresiones y datos |

**Pendiente de decisión (D10):** la vista técnica usa el teclado de este documento (`disableKeyboardA11y` de xyflow y manejo propio: flechas entre vecinos, `Shift`+flechas para mover 16 px). El tablero quedó como estaba; alinearlo, y guardar en el documento los movimientos con flechas, lo decide el responsable del producto.

## Tipografía

| Uso | Familia | Por qué |
|---|---|---|
| Interfaz y tablero | **Plus Jakarta Sans** (400, 500, 600, 700) | Recomendada para B2B SaaS y productividad: profesional y a la vez cercana, que es lo que necesita el usuario de negocio |
| Expresiones, JSON, ids, logs | **Fira Code** (400, 500) | Monoespaciada legible para datos técnicos |

- **Fuentes empaquetadas con la app** (por ejemplo, con `@fontsource`), no cargadas desde Google Fonts. Así se evita mandar visitas a un tercero y el self-host funciona sin salida a internet.
- **Escala:** 12 · 14 · 16 · 18 · 20 · 24 · 30 px. Base de 16 px para el cuerpo; 14 px en zonas densas (inspector, tablas); 12 px solo para metadatos, nunca para párrafos.
- **Interlineado:** 1,5 en el cuerpo y 1,2 a 1,3 en los títulos.
- **Números tabulares** (`font-variant-numeric: tabular-nums`) en tablas, contadores y duraciones, para que no "bailen".
- En el lienzo, el texto escala con el zoom. Cuando el zoom es muy bajo, se reemplaza por bloques (nivel de detalle reducido) en vez de renderizar letra ilegible.

## Espaciado, forma y elevación

- **Unidad base de 4 px.** Escala: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64. La vista técnica usa sobre todo de 8 a 24; la vista negocio, de 16 a 48.
- **Radios:** 6 px en controles, 8 px en tarjetas y nodos, 12 px en paneles y diálogos, 4 px en notas.
- **Elevación, tres niveles:** plano (contenido), elevado (menús, popovers, tooltips) y superpuesto (diálogos). Cada nivel tiene su token de sombra.
- **Grilla del lienzo:** puntos cada 16 px. En la vista técnica los nodos se alinean a la grilla; en la vista negocio, alinear es opcional.

## Movimiento

El movimiento explica qué pasó (de dónde vino algo, qué cambió); no es decoración. Un solo ritmo para toda la app, con tokens en `index.css`:

| Token | Valor | Uso |
|---|---|---|
| `--duration-fast` | 120 ms | Presionar, hover de íconos, tooltips |
| `--duration-base` | 200 ms | Hover de botones y tarjetas, aparición de mensajes |
| `--duration-slow` | 320 ms | Cambio de pregunta, paneles |
| `--duration-exit` | 200 ms | Salidas: ~65 % de la entrada |
| `--ease-out` | desacelera | Lo que entra |
| `--ease-in` | acelera | Lo que sale |
| `--ease-spring` | rebote leve | Lo que aparece en el tablero, tildes, insignias |

**Animaciones con significado:**

| Dónde | Qué hace | Por qué |
|---|---|---|
| Cuestionario | La pregunta entra desde la derecha al avanzar y desde la izquierda al volver | Dirección = navegación |
| Opciones, pasos de la propuesta | Entran escalonadas, 40 ms entre una y otra | Se leen en orden |
| Vista previa del cuestionario | Cada respuesta agrega una nota y se dibuja la flecha | Las respuestas arman el tablero |
| Tablero | Lo nuevo aparece con un rebote leve; la nota arrastrada se inclina y se eleva | Causa y efecto del gesto |
| Panel del asistente | Entra y sale deslizándose desde la derecha | Viene de su botón |
| Avisos | Suben al aparecer y bajan al irse | Se ve de dónde vienen |
| Asistente pensando | Tres puntos que saltan | Estado de espera |

**Botones:** se elevan 1 px con más sombra al pasar el mouse, se hunden (escala 0,97) al presionar y la flecha del final se adelanta un poco. Los botones de solo ícono tienen tooltip propio (aparece a los 350 ms con el mouse, o al instante con el foco del teclado).

**Reglas:**
- **Solo `transform`, `translate`, `scale` y `opacity`.** Nunca se anima `width`, `height` ni `top`. La barra de progreso crece con `scaleX`.
- Las animaciones de entrada usan `animation-fill-mode: backwards`, para no trabar el `transform` del hover o del arrastre al terminar.
- **Continuidad espacial:** "Ver en vista técnica" mueve la cámara hasta el nodo en vez de saltar.
- **Indicador "en curso":** un anillo animado suave alrededor del nodo o del paso.
- **`prefers-reduced-motion`:** los movimientos de cámara se vuelven saltos, el anillo "en curso" queda fijo (ícono + texto) y no hay pulsos.
- La aplicación no necesita librerías de animación: alcanzan las transiciones CSS. Una librería tipo GSAP solo se justificaría en un sitio de marketing.

## Estructura de la aplicación

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Org ▾ / Espacio ▾ / Turnos                            ●●○   [Publicar]    │
├────┬─────────────────────────────────────────────────────┬───────────────┤
│ Pr │                                                     │ Panel         │
│ Ba │                                                     │ contextual    │
│ Ej │                     TABLERO                         │ (panel del    │
│ Cr │                                                     │  paso: flujo  │
│ Cf │                                                     │  chico e      │
│    │                                                     │  inspector)   │
│    ├─────────────────────────────────────────────────────┤               │
│    │ (en grande) Panel inferior: pruebas · diagnósticos   │               │
└────┴─────────────────────────────────────────────────────┴───────────────┘
```

- **Barra superior:** organización y espacio, migas del proceso, presencia de los demás usuarios, publicar (solo técnicos) y bandeja con contador.
- **Riel izquierdo:** Procesos (Pr), Bandeja (Ba), Ejecuciones (Ej), Credenciales (Cr), Configuración (Cf). Ícono más etiqueta visible al expandir, y tooltip al colapsar.
- **Una sola pantalla ([ADR-0017](adr/0017-una-pantalla-con-panel-del-paso.md)):** el tablero. No hay selector de vista en la barra superior.
- **Panel derecho, contextual:** el **panel del paso**. Al seleccionar un paso muestra su estado, un flujo chico con sus nodos (sin minimapa), el inspector del nodo elegido y sus problemas; si el paso no tiene lógica, lo explica y ofrece convertirlo; al seleccionar un marco, el flujo completo del proceso y su cobertura. En el título se dice «paso»; dentro del flujo chico, los nodos con su nombre. Comparte el lugar con el asistente: uno por vez (abrir el asistente cierra el del paso; al cerrar el del paso, el asistente vuelve si estaba abierto). `Esc` lo cierra y devuelve el foco al elemento del tablero.
- **«Abrir en grande»:** desde el panel, la vista técnica a pantalla completa, con «Volver al tablero» en la barra superior. Por debajo de 768 px queda con `aria-disabled` y explica por qué.
- **Panel inferior (solo en grande):** resultados de prueba y diagnósticos.

**Todo tiene URL y el botón "atrás" funciona como se espera:**

```text
/p/:processId/board?element=:elementId
/p/:processId/flow?node=:nodeId
/executions/:executionId
/inbox?filter=mine
```

## Cuestionario inicial

- **Pantalla completa, una pregunta por vez**, con mucho aire: es la primera impresión del producto.
- **Progreso visible:** "Pregunta 2 de 5" y una barra (`role="progressbar"`).
- **Libertad:** "Atrás" en todas las preguntas menos la primera y "Omitir" en las opcionales. Solo el nombre es obligatorio.
- **Opciones como tarjetas grandes** (al menos 56 px de alto), con radio o checkbox nativo visible: teclado y lectores de pantalla funcionan sin trucos, y la tarjeta elegida se marca con borde, fondo e ícono, no solo con color.
- **"Otro"** muestra un campo de texto solo cuando se elige (revelar de a poco).
- **Foco:** al cambiar de pregunta, el foco va al título, para que se anuncie la pregunta nueva. En la primera, va directo al campo de nombre.
- **Error junto al campo**, con `aria-invalid`, que desaparece apenas el valor es válido. `Enter` avanza.

## Asistente

- **Panel desplegable a la derecha**, de 400 px. En pantallas de 1024 px o más empuja al tablero; en las más chicas se superpone. El botón "Asistente" de la barra superior lo abre y lo cierra (`aria-expanded`), y la conversación se conserva.
- **Estado del modelo siempre a la vista:** "IA local · modelo" o "Modo básico, sin IA", con cómo activarla y "Buscar de nuevo".
- **Saludo con un ejemplo** del rubro que eligió en el cuestionario, y "Usar este ejemplo" para no arrancar con el campo vacío.
- **Propuesta como tarjeta:** pasos numerados, decisiones marcadas con ícono y texto, y dos acciones: **Agregar al tablero** y **Descartar**. Después de agregar: "Agregado al tablero · Ver en el tablero".
- **Escribir:** `Enter` envía y `Shift + Enter` agrega una línea. Con teclados IME, `Enter` confirma la composición y no envía.
- **Accesibilidad:** la conversación es un `role="log"` que se anuncia con cortesía; "Pensando…" se muestra mientras espera.

## Vista negocio

- **Barra de herramientas mínima:** seleccionar, nota, forma, texto, conector, marco e imagen. Cada herramienta muestra su atajo en el tooltip.
- **Crear rápido:** doble clic en el lienzo crea una nota; arrastrar desde el borde de un elemento crea un conector y un elemento nuevo conectado. Así se arma una secuencia de pasos en segundos.
- **Estado de cada paso:** un badge con ícono y texto corto. Al pasar el mouse o enfocarlo, se ve el detalle.
- **Lenguaje de negocio.** La vista negocio no dice "nodo", "webhook" ni "ejecución". Equivalencias:

| Concepto técnico | Cómo lo dice la vista negocio |
|---|---|
| Nodo vinculado | Paso automatizado |
| Ejecución | Vez que corrió el proceso |
| Ejecución fallida | "No se pudo …" + qué pasó, en una frase |
| Disparador webhook o formulario | "Empieza cuando …" |
| Tarea humana abierta | "Esperando a …" |
| Versión publicada | Versión en uso |

- **Proceso vacío:** se ofrecen plantillas del rubro o "Dibujar desde cero", con una guía de tres pasos: dibujá los pasos, unilos con flechas, marcá lo que querés automatizar.
- **Pedir una automatización:** desde la barra del elemento seleccionado («Quiero que esto se haga solo», con una nota opcional). Fuera de un marco, el botón queda con `aria-disabled` y explica que hay que ponerlo dentro de un proceso.
- **Del tablero a la lógica:** seleccionar el paso abre su panel; «Abrir en grande» lleva a `/p/:processId/flow?node=` y «atrás» vuelve al tablero con el mismo paso seleccionado y su panel abierto (la URL del tablero se reemplaza antes por `?element=`). En grande, la barra superior tiene «Volver al tablero» y el selector de proceso con el color del proceso, el mismo del marco (`PROCESS_HUES`).

## Vista técnica

### Anatomía de un nodo

```text
┌───────────────────────────────┐
│ [▣]  Enviar recordatorio   ⚠  │  baldosa de categoría · label · diagnóstico
│      Enviar WhatsApp          │  tipo de nodo, en texto secundario
│ ● Completado · 320 ms         │  badge de estado (en pruebas y ejecuciones)
└──○───────────────────────○────┘
   entrada                salida(s), con nombre si hay más de una
```

- **Agregar nodos:** con la paleta de comandos (`Ctrl/Cmd + K`) o con el "+" de un puerto de salida, que abre el catálogo ya filtrado. La búsqueda usa las `keywords` de cada tipo.
- **Inspector con tres pestañas:** **Parámetros**, **Datos** (entrada y salida de la última prueba) y **Configuración** (reintentos, timeout, qué hacer ante un error).
- **Formularios generados desde el schema**, siempre con:
  - etiqueta visible (nunca solo un placeholder) y texto de ayuda;
  - validación al salir del campo, con el error junto al campo;
  - en cada campo que acepta expresiones, un conmutador **Fijo | Expresión**. Las referencias se muestran como chips ("Email · de Recibir turno").
- **Selector de datos:** un árbol con las salidas de los nodos anteriores. Un clic inserta el chip. Nadie está obligado a escribir una expresión a mano.
- **Publicar:** el botón muestra cuántos problemas hay. Si la publicación falla, un resumen arriba lista los problemas, cada uno con un enlace que selecciona el nodo y enfoca el campo; los errores siguen marcados en cada campo.
- **Ejecución de prueba:** los estados aparecen en vivo sobre los nodos, y el panel inferior muestra la línea de tiempo. Antes de correr nodos con efectos reales, la UI avisa ("Esto va a enviar un email de verdad").

## Bandeja de tareas

- **Filtros:** mías, de mi rol, vencidas. Orden por vencimiento.
- **Cada tarea** muestra un título en lenguaje de negocio ("Aprobar compra de $ 1.200.000 de Juan Pérez"), el proceso, el vencimiento relativo con la fecha exacta en el tooltip, y acciones directas: **Aprobar** / **Rechazar**, con motivo.
- **Pensada primero para el celular:** los operadores la usan en el teléfono. Objetivos táctiles de al menos 44 × 44 px, separados por 8 px o más, y sin depender del hover.

## Historial de ejecuciones

- **Tabla virtualizada:** estado (ícono + texto), proceso, disparador, inicio y duración, con números tabulares y filtros por estado, proceso y fecha.
- **Detalle:**
  - línea de tiempo de los pasos, con el visor de JSON de entrada y salida (Fira Code, plegable, con botón para copiar);
  - el error con el mensaje de negocio arriba y el detalle técnico plegado;
  - las acciones **Reintentar desde el paso fallido** y **Ver en el tablero**.

## Responsive

Los editores de lienzo se diseñan para pantallas grandes: no se fuerza un editor de grafos en un teléfono.

| Ancho | Qué se ofrece |
|---|---|
| ≥ 1024 px | Todo: los dos editores completos |
| 768 – 1023 px | Tablero editable con táctil; vista técnica de solo lectura |
| < 768 px | Bandeja completa, historial de ejecuciones y tablero de solo lectura (ver el proceso y su estado) |

La bandeja y el historial se diseñan *mobile first* y se prueban en 375, 768, 1024 y 1440 px. No hay scroll horizontal fuera del lienzo.

## Accesibilidad (WCAG 2.2 AA)

- **Contraste:** 4,5 : 1 para texto y 3 : 1 para componentes y bordes de controles, medidos en modo claro y oscuro (tablas de arriba).
- **Teclado en el lienzo:**
  - flechas para mover la selección entre elementos o nodos en un orden lógico, siguiendo las conexiones;
  - `Shift` + flechas para mover el elemento;
  - `Enter` para editar el texto o abrir el inspector, `Esc` para salir;
  - `+` y `-` para el zoom, con botones visibles;
  - `Tab` para pasar entre barra superior, lienzo y paneles.
- **Toda acción de arrastre tiene una alternativa sin arrastre** (WCAG 2.5.7):
  - mover: teclado o campos de posición;
  - redimensionar: campos de tamaño;
  - conectar nodos: "Conectar con…" en el menú del puerto;
  - reordenar: opciones de menú.
- **Foco siempre visible:** un anillo de 2 px con el token `--color-ring` y separación del borde. No se elimina nunca.
- **Vista de lista de pasos:** una representación estructurada del tablero y del flujo (pasos, conexiones, estados) navegable con lector de pantalla. También sirve como índice para cualquiera en tableros grandes.
- **Anuncios:** una sola región `aria-live="polite"` por vista, con mensajes con contexto ("Ejecución terminada: 5 pasos, 1 con error"). No cada badge por separado.
- **Botones de solo ícono:** siempre con `aria-label` y tooltip. Los íconos decorativos junto a un texto llevan `aria-hidden`.
- **Íconos:** una sola familia, Lucide, de trazo uniforme. Nada de emojis como íconos.
- `lang="es"` y todos los textos por i18n.

## Feedback e interacción

- **Deshacer:** borrar un elemento, desvincular o archivar se aplica al instante, con un aviso que ofrece **Deshacer** (y `Ctrl/Cmd + Z`).
- **Confirmación solo para lo irreversible,** con nombre y verbos específicos: "¿Eliminar el proceso «Gestión de turnos»?" con los botones **Eliminar proceso** / **Conservar**. Nunca "¿Está seguro?" con Sí / No.
- **Carga:** los botones muestran su progreso y se deshabilitan mientras trabajan. Las listas usan *skeletons* con el espacio ya reservado, para que nada salte de lugar.
- **Avisos (toasts):** no bloquean y se anuncian con cortesía. Se cierran solos, salvo los errores.
- **Clic:** todo lo clickeable tiene `cursor: pointer` y estado de hover (150 ms).

## Rendimiento percibido

- **El lienzo responde al instante:** con CRDT, la edición es local y se sincroniza después.
- **Solo se dibuja lo visible,** con nivel de detalle reducido cuando el zoom es bajo. Los nodos se memorizan con claves estables, y cambiar la selección no vuelve a renderizar todos los nodos.
- **El estado vivo se agrupa** (como máximo una actualización cada 500 ms por proceso) para no saturar el render.
- **Imágenes:** miniaturas WebP o AVIF, carga diferida y dimensiones reservadas.

## Componentes base (`packages/ui`)

**Propuesta:** primitivas accesibles de Radix UI, estilos con Tailwind CSS sobre los tokens como variables CSS, y los componentes como código propio dentro de `packages/ui` (el enfoque de shadcn/ui). No es una dependencia cerrada: el código es nuestro.

**Inventario inicial:**

| Grupo | Componentes |
|---|---|
| Acciones | Button (primario, secundario, fantasma, peligro), IconButton |
| Formularios | Input, Textarea, Select, Combobox, Checkbox, Switch, ExpressionInput |
| Navegación | Tabs, SegmentedControl, Breadcrumbs, CommandPalette |
| Superposiciones | Dialog, Popover, Tooltip, Menu, ContextMenu, Toast |
| Datos | DataTable (virtualizada), JsonViewer, Badge de estado |
| Estructura | Panel colapsable, Avatar y presencia |
| Estados de pantalla | EmptyState, Skeleton, ErrorState |

## Checklist antes de dar por terminada una pantalla

- [ ] Solo tokens; ningún hex en los componentes.
- [ ] Contraste de 4,5 : 1 en texto y de 3 : 1 en componentes, en claro y en oscuro.
- [ ] Estados con ícono y texto, nunca solo con color.
- [ ] Todo se puede hacer con teclado, con foco visible; cada arrastre tiene una alternativa.
- [ ] Botones de solo ícono con `aria-label`; íconos de una sola familia, sin emojis.
- [ ] Respeta `prefers-reduced-motion`.
- [ ] Hover, `cursor: pointer` y feedback de carga en todo lo clickeable.
- [ ] Estados vacío, cargando y error diseñados.
- [ ] Textos en i18n; en la vista negocio, lenguaje de negocio.
- [ ] Probada en los anchos que le corresponden según la tabla de responsive.
