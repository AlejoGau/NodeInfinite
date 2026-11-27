# Roadmap

Fases en orden, cada una entregando algo que funciona de punta a punta. Las fechas se definen al empezar cada fase. No antes.

## Criterio de orden

1. **Primero el motor, después el tablero.** El motor es el riesgo técnico más alto (durabilidad, esperas, reintentos) y es lo que convierte al producto en algo más que un dibujo. Con el motor y la vista técnica andando, el técnico ya puede construir flujos reales mientras se hace el tablero.
2. **Rebanadas verticales.** Cada fase atraviesa todas las capas (UI, api, dominio, base) para algo concreto, en vez de construir una capa entera por vez.
3. **El caso de la peluquería es la vara del MVP.** Si la peluquería no puede usarlo de punta a punta, no está listo.

## Prototipo de experiencia (en curso)

**Objetivo:** probar la primera experiencia con usuarios reales antes de construir el backend. Con eso se valida lo que más incertidumbre tiene de producto: si el dueño de un negocio entiende el tablero y si contarle el proceso al asistente le sirve.

Hecho (2026-11-26):
- Monorepo con TypeScript estricto, lint, tests (unitarios y de interfaz en jsdom) y build.
- Cuestionario inicial de 5 preguntas.
- Tablero libre con notas, formas, texto, flechas y procesos (marcos), deshacer/rehacer y guardado en el navegador.
- Asistente desplegable que propone procesos y los dibuja: IA local gratuita (Ollama) o modo básico sin IA.

Falta para cerrarlo:
- Probarlo con 3 a 5 dueños de negocios reales y ajustar.
- Imágenes en el tablero, flechas a un punto libre, vista de lista de pasos del tablero para lectores de pantalla (la vista técnica ya tiene la suya).
- Editar el perfil del negocio después del cuestionario.

Hecho (2026-11-27): **vista técnica** ([docs/12-vista-tecnica.md](12-vista-tecnica.md)), las cuatro olas, sin servidor:
- Contratos del flujo, lenguaje de expresiones ([13](13-lenguaje-de-expresiones.md)), documento Yjs del flujo y reglas del flujo compartibles con el backend (`flow-rules`).
- Contrato de nodos y los 12 nodos básicos, con el catálogo generado como JSON.
- Lienzo técnico con paleta (`Ctrl K`), conexiones sin arrastre, inspector generado desde el JSON Schema, selector de datos, panel de Problemas, Pendientes y Lista de pasos.
- En el tablero: estado de cada paso («A automatizar», «En construcción»), cobertura del marco, pedido de automatización, conversión de un elemento en nodo con sugerencias y su razón, conexiones sugeridas, vincular con un nodo existente y `Ctrl+Z` que deshace conversiones.
- Cambio de vista Negocio | Técnica con URLs (`/p/:id/board`, `/p/:id/flow?node=`), selector de proceso y navegación en los dos sentidos.

Pendiente de la vista técnica:
- Probar y Publicar, ejecuciones de prueba y el selector de datos con datos reales: necesitan el motor y la api (Fase 1).
- Credenciales: hoy una credencial requerida es una advertencia (`FLOW_CREDENTIAL_PENDING`, D11).
- Sincronizar pestañas y colaborar en vivo: necesita el rol `collab`.
- Decisiones abiertas para el responsable del producto: aceptar o no ADR-0015 y ADR-0016 (en **Propuesta**), y D10 (alinear el teclado del tablero con el de la vista técnica y persistir sus movimientos con flechas).

### Orden de trabajo (decidido el 2026-11-27)

El criterio: hoy NodeInfinite dibuja procesos pero no automatiza nada. Primero va el núcleo (que algo corra de verdad); el pulido de la vista negocio entra solo si es barato o si ya está validado con usuarios.

| # | Qué | Por qué en este lugar | Cómo |
|---|---|---|---|
| 1 | **Terminar la vista técnica** (olas 2, 3 y 4) | Es el núcleo de la promesa del producto, "lógica real". Sin ella, el tablero es una pizarra más. | Según docs/12. |
| 2 | **Plantilla de arranque según el cuestionario**, en paralelo con el punto 1 | Barata y con mucho impacto en la primera impresión. Le da sentido a la pregunta "¿qué querés ordenar primero?" y evita el tablero vacío. | 5 o 6 plantillas bien hechas para los casos más comunes, guardadas como `ProcessDraft` y dibujadas con `layoutProcessDraft`. El resto cae en el asistente. Se ofrecen tres caminos: "Arrancar con un ejemplo", "Contárselo al asistente" o "Dibujar desde cero", para que el dueño no acepte un proceso genérico sin pensarlo. Se mide cuántos editan la plantilla y cuántos la borran. |
| 3 | **Probar el prototipo con 3 a 5 dueños de negocios reales** | Dice mejor que cualquier análisis si los puntos 4 y 5 valen lo que cuestan. | Sesiones guiadas, mirando dónde se traban. |
| 4 | **Etiquetas de rol en cada paso** (versión liviana de los carriles) | Muestra quién hace cada paso, que es donde se rompen los procesos, con una fracción del costo de los carriles. | Una etiqueta de color por paso ("Recepción", "Peluquera"). Se ofrece solo si el negocio no es unipersonal (según el cuestionario). Los carriles completos van en la Fase 3, junto con las tareas humanas. |
| 5 | **El asistente edita procesos existentes** | Es lo que convierte al asistente en una herramienta de uso diario, pero en modo básico no funciona bien y en el SaaS necesita un modelo hospedado. | Se hace después de decidir dónde corre la IA y quién la paga (ver preguntas abiertas). El asistente recibe el marco actual y devuelve un cambio (qué entra, qué sale, qué se mueve), con vista previa obligatoria antes de aplicarlo, validación de cada cambio y deshacer. |
| 6 | **Landing de venta** (idea del 2026-11-27) | Hace falta para vender y para juntar interesados, pero solo rinde cuando el producto ya automatiza algo de verdad: antes no hay nada real que mostrar. | Una app aparte, `apps/landing`, estática y liviana (Astro o Vite), que comparte tokens y marca con la app. Estructura: hero con el producto en un dispositivo (título de máximo 8 palabras, un solo botón "Probalo gratis"); animación con el scroll donde el proceso se dibuja en el tablero y cada nota se convierte en nodo (el diferencial frente a las pizarras con IA); marquee de rubros; beneficios en zigzag; bento grid de funcionalidades; plantillas por rubro; tres precios con el del medio destacado; preguntas frecuentes con las objeciones ("¿necesito saber programar?", "¿mis datos están seguros?"); banda final. Animaciones con GSAP (ScrollTrigger, SplitText) y CSS, todo gratis; pocas y con sentido (nada de cursor personalizado ni botón magnético). El degradado de marca, más medido que en la app. Cifras de impacto (count-up) solo con datos reales. Se hace con las skills design-taste-frontend y UI/UX Pro Max. |

Este prototipo cambia el orden del roadmap: la experiencia de la vista negocio va antes que el motor. Lo construido no se tira: el tablero y el perfil están detrás de interfaces que después se conectan a la API y al servidor de colaboración.

## Fase 0 — Fundaciones

**Objetivo:** el esqueleto sobre el que se construye todo, con las reglas automatizadas desde el día uno.

- Monorepo (pnpm + Turborepo), TypeScript estricto, lint, dependency-cruiser, CI.
- `apps/server` con el arranque por roles y `apps/web` vacía con el design system base.
- Entorno local con docker compose: PostgreSQL y MinIO.
- `identity` y `tenancy`: registro, login, organizaciones, miembros y roles.
- RLS y `TenantContext`, con el test de aislamiento.
- i18n, logging estructurado y manejo de errores.

**Listo cuando:** dos usuarios de organizaciones distintas pueden entrar, y un test demuestra que ninguno ve datos del otro.

## Fase 1 — Motor y vista técnica

**Objetivo:** construir, publicar y ejecutar flujos reales.

- `packages/engine`, `node-sdk`, `expressions` y `contracts`.
- Editor de flujos (xyflow) con colaboración, panel de parámetros generado y selector de datos.
- Catálogo por API.
- Nodos: manual, webhook, horario, condición, switch, unir, esperar, pedido HTTP, enviar email, definir campos.
- Credenciales cifradas (SMTP y genérica HTTP).
- Publicar, activar, ejecuciones de prueba e historial de ejecuciones con el detalle de cada paso.
- Reintentos, puerto de error, reconciliador.

**Listo cuando:** un flujo webhook → condición → email corre en producción, sobrevive a matar un worker a mitad de camino, una espera de un día se reanuda sola y cada paso se ve con su entrada y su salida.

## Fase 2 — Tablero y conversión

**Objetivo:** la vista negocio, vinculada a la técnica.

- Tablero colaborativo: notas, formas, texto, conectores, marcos, imágenes.
- Conversión manual de elementos en nodos, vínculos a nodos y a grupos, sugerencia de conexiones.
- Estados de los pasos y estado vivo sobre el tablero.
- Pedidos de automatización y lista de pendientes del técnico.
- Navegación entre vistas, cobertura de automatización.

**Listo cuando:** el dueño de la peluquería dibuja su proceso de turnos, el técnico lo convierte y lo publica, y el dueño ve en el tablero los turnos de hoy y los recordatorios que fallaron.

## Fase 3 — Personas en el proceso

**Objetivo:** que los procesos con pasos humanos funcionen.

- Tareas humanas y aprobaciones, con formularios.
- Bandeja por persona y por rol, vencimientos, escalamiento.
- Notificaciones de tareas (email primero).
- Nodo Formulario (disparador público).
- Para cada y Llamar a proceso.
- Carriles por rol completos en el tablero, conectados con la asignación de tareas humanas (evolución de las etiquetas de rol del prototipo).

**Listo cuando:** el caso de la pyme (preparar el paquete) y el de alta de empleado funcionan, con tareas en la bandeja y avisos por vencimiento.

## MVP = Fases 0 a 3 + una integración real

Para el MVP alcanza con **una** integración real además de HTTP y email, elegida según el primer cliente: Google Calendar o WhatsApp Business.

## Fase 4 — Integraciones y plantillas

- Integraciones prioritarias según los clientes: WhatsApp Business, Google Calendar, Google Sheets, Mercado Pago, facturación electrónica.
- Plantillas por rubro: peluquería y servicios con turno, comercio, RRHH.
- Galería de plantillas al crear un proceso.

## Fase 5 — IA

- Sugerencia de conversión: la IA lee el texto y la estructura del tablero y propone nodos y parámetros; el usuario confirma ([ADR-0010](adr/0010-conversion-manual-con-ia-prevista.md)).
- Generar un primer tablero a partir de una descripción del proceso.
- Explicar errores en lenguaje de negocio.
- **Nodo Agente** (idea del 2026-11-27): un nodo que recibe un objetivo ("respondé este reclamo") y usa como herramientas otros nodos del flujo (buscar al cliente, crear un turno, enviar un mensaje). Convierte a NodeInfinite en un orquestador visual de agentes. Requisitos:
  - **Aprobación humana antes de cualquier acción con efectos** ("el agente quiere reintegrar $5.000, ¿aprobás?"), con el nodo de tarea humana.
  - **Presupuesto por ejecución:** tope de tokens y de pasos; al llegar al tope, el agente se detiene y lo informa.
  - **Traza visible:** qué decidió, qué herramienta usó y qué le devolvió cada una, en el detalle de la ejecución.
  - Depende del motor de ejecución ([ADR-0008](adr/0008-motor-de-ejecucion-durable.md)) y de decidir dónde corre el modelo ([ADR-0013](adr/0013-asistente-que-dibuja-procesos.md)).
- Siempre opcional por organización y declarado en los términos.

## Fase 6 — Empresa y self-host

- SSO (SAML / OIDC), auditoría completa visible para los administradores, roles por espacio.
- Base dedicada por organización.
- Self-host empaquetado (docker compose y Helm), con su documentación de operación.
- Nodo de código en sandbox.
- Mapa de procesos: un tablero que enlaza los procesos de toda la organización.

## Preguntas abiertas de producto

Estas preguntas no bloquean la Fase 0, pero se tienen que responder antes de la fase que se indica.

| Pregunta | Antes de |
|---|---|
| Analizar Claude Whiteboards, Sheets y Data (lanzados por Anthropic el 2026-11-10) y dejar escrito el diferencial de NodeInfinite. Hipótesis: una pizarra con IA ya no diferencia; lo que diferencia es que el dibujo se convierte en lógica que corre (nodos, motor, tareas humanas, estado en vivo sobre el tablero) | Probar el prototipo con usuarios |
| ¿Qué librería de autenticación? | Fase 0 |
| ¿Colaboración en tiempo real desde el inicio? ([ADR-0006](adr/0006-borrador-colaborativo-y-versiones-inmutables.md)) | Fase 1 |
| ¿Dónde corre el modelo de IA del asistente cuando haya clientes, y quién lo paga? ([ADR-0013](adr/0013-asistente-que-dibuja-procesos.md)) | Primer cliente real |
| ¿Mercado inicial: Argentina, Latinoamérica o global? Define integraciones, idioma y moneda | Fase 4 |
| ¿Modelo de precios y límites de cada plan? | Primer cliente pago |
| ¿Hacen falta tablas de datos propias para negocios sin ningún sistema (una peluquería sin agenda digital)? | Fase 3 |
| Términos y política de privacidad, incluidos el acceso de soporte y la IA | Primer cliente real |
