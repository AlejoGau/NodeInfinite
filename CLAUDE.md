# NodeInfinite — guía para trabajar en este repo

NodeInfinite convierte procesos de negocio dibujados en un tablero (vista negocio) en flujos de nodos ejecutables (vista técnica). Antes de proponer o cambiar algo de arquitectura, leer [docs/03-arquitectura.md](docs/03-arquitectura.md) y los ADRs que correspondan en [docs/adr/](docs/adr/README.md).

## Comandos

- `npm run dev`: app en http://localhost:5173 (el asistente usa Ollama por el proxy `/ollama` si está instalado).
- `npm run check`: tipos + lint + tests + build. Tiene que pasar antes de dar algo por terminado.
- Tests de interfaz: Vitest + Testing Library en jsdom (`// @vitest-environment jsdom` + `src/test/dom-setup.ts`). Por ahora no se usa Playwright.

## Idioma

- Documentación, UI y mensajes al usuario: español.
- Código, identificadores, archivos, tablas, eventos y claves de i18n: inglés.
- El [glosario](docs/02-glosario.md) da la traducción de cada término del dominio. Usarla siempre; no inventar sinónimos.

## Decisiones

- Una decisión de arquitectura nueva se escribe como ADR en estado **Propuesta**. La acepta el responsable del producto; no se marca como Aceptada por cuenta propia.
- Un ADR aceptado no se edita (salvo su estado). Si la decisión cambia, se escribe uno nuevo que lo reemplaza.
- Si el camino corto y el escalable no son el mismo, se plantea la disyuntiva antes de elegir.

## Reglas que no se negocian

1. **Tenencia.** Todo acceso a datos de una organización pasa por un `TenantContext`. No hay consultas a tablas con datos de clientes sin `organization_id`.
2. **Límites entre módulos.** Un módulo solo importa el `index.ts` de otro; nunca sus carpetas internas ni sus tablas.
3. **Dominio puro.** `domain/` no importa frameworks, ORM ni nada de `infrastructure/`.
4. **Validar en los bordes.** Toda entrada externa (HTTP, webhooks, documentos Yjs, variables de entorno, JSON leído de la base) se parsea con Zod antes de usarse.
5. **Nada de `eval`.** Ni `eval`, ni `new Function`, ni `node:vm` para expresiones o código de usuarios. Ver [ADR-0012](docs/adr/0012-expresiones-seguras-y-sandbox.md).
6. **Lo que corre no cambia.** Las ejecuciones usan versiones publicadas e inmutables, nunca el borrador.
7. **Secretos.** Las credenciales no salen del backend, no se loguean y no se guardan en los parámetros de los nodos.

## Calidad

- Todo cambio de comportamiento viene con tests: unitarios para dominio, motor, expresiones y nodos; de integración con Postgres real para repositorios y endpoints.
- Convenciones completas y definición de terminado: [docs/09-convenciones-de-codigo.md](docs/09-convenciones-de-codigo.md).
- Toda pantalla nueva sigue [docs/11-diseno-ui-ux.md](docs/11-diseno-ui-ux.md): solo tokens, contraste medido, estados con ícono y texto, alternativa sin arrastre, y su checklist final.
