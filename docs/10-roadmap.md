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
- Imágenes en el tablero, flechas a un punto libre, vista de lista de pasos para lectores de pantalla.
- Editar el perfil del negocio después del cuestionario.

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
| ¿Qué librería de autenticación? | Fase 0 |
| ¿Colaboración en tiempo real desde el inicio? ([ADR-0006](adr/0006-borrador-colaborativo-y-versiones-inmutables.md)) | Fase 1 |
| ¿Dónde corre el modelo de IA del asistente cuando haya clientes, y quién lo paga? ([ADR-0013](adr/0013-asistente-que-dibuja-procesos.md)) | Primer cliente real |
| ¿Mercado inicial: Argentina, Latinoamérica o global? Define integraciones, idioma y moneda | Fase 4 |
| ¿Modelo de precios y límites de cada plan? | Primer cliente pago |
| ¿Hacen falta tablas de datos propias para negocios sin ningún sistema (una peluquería sin agenda digital)? | Fase 3 |
| Términos y política de privacidad, incluidos el acceso de soporte y la IA | Primer cliente real |
