# Glosario

El lenguaje del dominio. La documentación y la UI usan el término en español; el código usa el de la columna "En el código". Si un concepto nuevo no está acá, se agrega antes de usarlo, para que no aparezcan sinónimos.

## Organización y acceso

| Término | En el código | Definición |
|---|---|---|
| Organización | `Organization` | El cliente: la unidad de aislamiento de datos, de usuarios y de facturación. Es el *tenant*. |
| Miembro | `Membership` | La relación entre un usuario y una organización, con un rol. Un usuario puede ser miembro de varias organizaciones. |
| Rol | `Role` | Conjunto de permisos de un miembro: propietario, administrador, técnico, colaborador de negocio, operador o lector. Ver [seguridad](08-seguridad-y-multitenancy.md#roles-y-permisos). |
| Espacio de trabajo | `Workspace` | Agrupa procesos dentro de una organización (por área, sucursal o país). |
| Plan | `Plan` | Las capacidades y los límites de una organización: ejecuciones, concurrencia, retención, funciones. |

## Proceso y vistas

| Término | En el código | Definición |
|---|---|---|
| Proceso | `Process` | Lo que el negocio reconoce como una unidad de trabajo: "Gestión de turnos". Se dibuja como un marco en el tablero de su espacio, y tiene un borrador de flujo y sus versiones publicadas. |
| Vista negocio | `BusinessView` | El tablero, pensado para el negocio: dibujo libre y estado en lenguaje de negocio. |
| Vista técnica | `TechnicalView` | El flujo de un proceso, pensado para el técnico: nodos, puertos, parámetros y expresiones. |
| Tablero | `Board` | El documento de la vista negocio de un espacio de trabajo: un espacio libre, como una pizarra, con todos sus procesos. Es lo primero que se ve en el inicio. |
| Lienzo | `canvas` | La superficie donde se dibuja, en cualquiera de las dos vistas. Es un término técnico; al usuario se le dice "tablero". |
| Elemento | `BoardElement` | Cualquier cosa del tablero: nota, forma, texto, marco o imagen. |
| Conector | `Connector` | Una flecha del tablero entre dos elementos. Es visual; no ejecuta nada. |
| Marco | `FrameElement` | El elemento que representa a un proceso en el tablero: tiene nombre y contiene sus pasos. |
| Paso | — | Cómo ve el negocio a un elemento que forma parte del proceso. Puede estar automatizado o no. |
| Pedido de automatización | `AutomationRequest` | La marca que pone el negocio sobre un elemento para pedir que se automatice. |
| Vínculo | `Binding` | La relación entre un elemento del tablero y uno o varios nodos del flujo. |
| Conversión | `conversion` | El acto de crear nodos a partir de un elemento y vincularlos. |
| Cobertura | `automationCoverage` | Qué parte de los pasos del proceso está automatizada en la versión activa. Mientras no haya versiones publicadas, el marco muestra cuántos pasos están «en construcción» (`StepCoverage`). |
| Estado del paso | `StepStatus` | Documentación, a automatizar, en construcción, con problemas, esperando a una persona o automatizado. Se calcula (`deriveStepStatus`), no se guarda: el vínculo gana sobre el pedido. |
| Superficie de edición | `EditSurface` | Desde qué vista se hizo un cambio en un flujo: `flowEditor` (vista técnica) o `board` (tablero). Cada una tiene su historia de deshacer. |
| Coordinador de deshacer | `UndoCoordinator` | Ordena la historia del tablero y la historia «desde el tablero» de cada flujo como una sola: `Ctrl+Z` en la vista negocio deshace lo último, sea un cambio del tablero o una conversión. |

## Primera experiencia y asistente

| Término | En el código | Definición |
|---|---|---|
| Cuestionario inicial | `OnboardingFlow` | Las 5 preguntas sobre el negocio que se responden al entrar por primera vez. |
| Perfil del negocio | `BusinessProfile` | Las respuestas del cuestionario. Le dan contexto al asistente y, más adelante, a las plantillas. |
| Asistente | `ProcessAssistant` | El chat desplegable al costado del tablero: se le cuenta un proceso y propone dibujarlo. |
| Borrador de proceso | `ProcessDraft` | Los pasos que propone el asistente, antes de que el usuario los agregue al tablero. |
| Modo básico | `BasicAssistant` | El asistente sin IA: arma el proceso separando la descripción en pasos. Gratis y sin conexión. |
| IA local | `OllamaAssistant` | Un modelo de IA abierto que corre en la máquina del usuario con Ollama. Gratis; los datos no salen de ahí. |

## Flujo y nodos

| Término | En el código | Definición |
|---|---|---|
| Flujo | `Flow` | El grafo ejecutable de la vista técnica: nodos y conexiones. |
| Borrador | `Draft` | El estado editable y colaborativo del tablero y del flujo. Puede ser inválido en cualquier momento. |
| Versión publicada | `FlowVersion` | Una copia inmutable y validada del flujo. Es lo único que se ejecuta. |
| Publicar | `publish` | Validar el borrador y crear una versión publicada a partir de él. |
| Versión activa | `activeVersion` | La versión publicada que escuchan los disparadores. Hay como máximo una por proceso. |
| Nodo | `FlowNode` | Un paso del flujo: una instancia de un tipo de nodo, con sus parámetros. |
| Clave del nodo | `key` | Identificador legible y único dentro del flujo (`recibir_turno`). Es el que usan las expresiones. |
| Tipo de nodo | `NodeDefinition` | La "clase" de un nodo: qué hace, qué parámetros recibe, qué puertos tiene. Se identifica con `type` y `version`. |
| Catálogo | `NodeCatalog` | El registro de todos los tipos de nodo y de credencial disponibles. |
| Puerto | `Port` | Una entrada o salida de un nodo. Por ejemplo, una condición tiene las salidas `true` y `false`. |
| Conexión | `FlowEdge` | Une un puerto de salida con uno de entrada. Decide **cuándo** corre un nodo. |
| Disparador | `Trigger` | El nodo que inicia ejecuciones: manual, webhook, horario, formulario o evento de una integración. |
| Tarea humana | `HumanTask` | Un paso que necesita que una persona haga algo: aprobar, confirmar, completar un formulario. |
| Expresión | `Expression` | Una referencia a datos dentro de un parámetro: `{{ nodes.recibir_turno.output.email }}`. Decide **con qué datos** corre un nodo. |
| Variable | `Variable` | Un valor no secreto definido a nivel organización o proceso, disponible en las expresiones como `vars`. |
| Valor de expresión | `ExpressionValue` | Cómo se guarda una expresión en los parámetros: `{ "$expr": "Hola {{ … }}" }`. Un texto suelto es siempre un valor fijo (ADR-0016). |
| Puerto dinámico | `DynamicPorts` | Salidas que salen de un parámetro de lista (los casos de un Switch), declaradas en el catálogo y no en código. |
| Diagnóstico | `FlowDiagnostic` | Un problema del borrador: código estable (`FLOW_…`), severidad, objetivo (flujo, nodo, conexión o vínculo) y, si se puede, un arreglo serializable. |
| Pendientes | `PendingItem` | Lo que el tablero le pide a la vista técnica: pedidos de automatización, vínculos huérfanos y pasos en construcción. Es una pestaña del panel inferior. |
| Lista de pasos | `StepRow` | La alternativa sin lienzo al flujo: una tabla con los nodos en orden topológico, sus conexiones y sus problemas. |

## Ejecución

| Término | En el código | Definición |
|---|---|---|
| Ejecución | `Execution` | Una corrida de una versión publicada, desde un disparador hasta el final. |
| Ejecución de prueba | `Execution` con `test: true` | Una corrida del borrador lanzada desde el editor. Se guarda aparte y se borra antes. |
| Intento de paso | `NodeRun` | Un intento de ejecutar un nodo dentro de una ejecución. Un reintento crea un intento nuevo. |
| Espera | `wait` | Un nodo que pausa la ejecución hasta una fecha, un evento o una tarea humana. Mientras espera, no ocupa memoria. |
| Lease | `lease` | La reserva temporal que toma un worker sobre una ejecución para avanzarla. Garantiza que la avance uno solo a la vez. |
| Bandeja | `Inbox` | La lista de tareas humanas de una persona o de un rol. |

## Integraciones

| Término | En el código | Definición |
|---|---|---|
| Integración | `Integration` | Un paquete con los tipos de nodo y de credencial de un servicio externo (WhatsApp, Google Calendar). |
| Credencial | `Credential` | Un secreto para conectarse a un servicio (token, OAuth). Se guarda cifrado y nunca vuelve al navegador. |
| Tipo de credencial | `CredentialDefinition` | Qué campos tiene una credencial, cómo se obtiene (por ejemplo, OAuth) y cómo se prueba. |
| Plantilla | `Template` | Un proceso prearmado (tablero más flujo) para un rubro o caso de uso. |
