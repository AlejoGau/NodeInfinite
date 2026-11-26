# ADR-0004: Monolito modular con arquitectura hexagonal

- **Estado:** Propuesta
- **Fecha:** 2026-11-26

## Contexto

El backend tiene contextos claramente distintos (tenencia, flujos, ejecución, tareas, credenciales) y partes con necesidades de escala diferentes: los workers crecen mucho más que la api. El equipo empieza chico y va a crecer. Hace falta una estructura que se pueda operar fácil hoy y que no se convierta en una maraña cuando haya más código y más gente.

## Opciones consideradas

### A. Microservicios desde el inicio

- **A favor:** despliegue y escala independientes por servicio.
- **En contra:** costo operativo y de desarrollo enorme para un equipo chico; transacciones distribuidas; los límites se fijan antes de conocer bien el dominio, y equivocarse ahí es carísimo.

### B. Monolito en capas, sin límites internos

- **A favor:** lo más rápido de empezar.
- **En contra:** con el tiempo todo depende de todo; no se puede extraer nada sin reescribir.

### C. Monolito modular

Un solo código, dividido en módulos por contexto, con límites verificados por herramientas y varios roles de proceso desplegables por separado.

- **A favor:** operación simple; transacciones locales; los módulos se comunican por contratos y se pueden extraer más adelante; los roles escalan por separado.
- **En contra:** los límites solo existen si se hacen cumplir.

## Decisión

**Monolito modular (C)**, con arquitectura hexagonal dentro de cada módulo.

- Módulos por contexto, dueños de sus datos, que se exponen solo por su `index.ts` ([arquitectura](../03-arquitectura.md#módulos-del-backend)).
- Capas `domain` → `application` (casos de uso y puertos) → `infrastructure` y `http` (adaptadores), con las dependencias hacia adentro.
- Comunicación síncrona por APIs públicas y asíncrona por eventos de dominio con outbox.
- Un código, varios roles: `api`, `collab`, `ingress`, `scheduler`, `worker`.
- Límites verificados en CI con dependency-cruiser.

### Framework: NestJS, confinado a las capas externas

| Opción | A favor | En contra |
|---|---|---|
| **NestJS** | Módulos e inyección de dependencias que encajan con esta estructura; convenciones que ayudan cuando el equipo crece | Más pesado; sus decoradores tienden a filtrarse al dominio |
| Fastify a secas | Liviano y rápido | La estructura de módulos y la inyección se arman a mano |

Se propone **NestJS** (sobre su adaptador de Fastify), con una regla: sus decoradores solo aparecen en `http/`, `infrastructure/` y `*.module.ts`. El dominio y los casos de uso son TypeScript puro, sin saber que existe NestJS.

## Consecuencias

**Positivas**
- Un solo despliegue para empezar y un solo proceso en self-host.
- Los casos de uso se testean sin framework, sin base y sin red.
- Extraer un módulo a un servicio, si algún día hace falta, no obliga a reescribir los demás.

**Negativas o costos**
- Más archivos y más ceremonia que un CRUD directo.
- Hay que mantener las reglas de dependencia y no saltearlas "por esta vez".

**Qué haría revisar esta decisión**
- Un módulo con necesidades de despliegue, escala o equipo tan distintas que convivir en el mismo código empiece a frenar: ese módulo se extrae.
