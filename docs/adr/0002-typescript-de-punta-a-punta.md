# ADR-0002: TypeScript de punta a punta, en un monorepo

- **Estado:** Aceptada
- **Fecha:** 2026-11-26

## Contexto

Muchas definiciones tienen que existir igual en el front y en el back:

- la forma del flujo (`FlowDefinition`) y del tablero;
- los schemas de parámetros de los nodos, que el back usa para validar y el front para generar formularios;
- el lenguaje de expresiones, que el back evalúa y el front parsea para autocompletar y validar;
- los DTOs de la API y los eventos.

Si se escriben dos veces, en dos lenguajes, se desincronizan, y los errores aparecen en producción en vez de al compilar. Además, el lienzo (tablero y editor de flujos) empuja a React en el front.

## Opciones consideradas

### A. TypeScript en todo el sistema

React en el front, Node.js en el back, un solo lenguaje.

- **A favor:** los tipos y los schemas se comparten de verdad; un solo perfil para contratar; ecosistema enorme para editores visuales y colaboración.
- **En contra:** Node no es ideal para trabajo intensivo de CPU; el monorepo exige disciplina para que los paquetes no se mezclen.

### B. .NET en el backend y React en el front

- **A favor:** tipado fuerte, buen rendimiento.
- **En contra:** los schemas y el lenguaje de expresiones se duplican o se generan entre lenguajes.

### C. Python en el backend y React en el front

- **A favor:** fuerte en IA y datos.
- **En contra:** la misma duplicación que B, y tipado más débil.

## Decisión

**TypeScript en todo el sistema (A)**, en un monorepo, con Node.js LTS en el backend y React en el frontend.

### Herramientas iniciales (propuestas y reversibles)

| Herramienta | Para qué |
|---|---|
| pnpm workspaces | Paquetes del monorepo |
| Turborepo | Builds y tests incrementales con caché |
| Zod | Fuente única de schemas: valida, genera tipos y genera JSON Schema para el catálogo |
| Vite | Build del frontend |
| Vitest | Tests en todo el monorepo |

## Consecuencias

**Positivas**
- `packages/contracts` y `packages/expressions` se usan tal cual en los dos lados.
- Un cambio en un contrato rompe la compilación de todo lo que lo usa, antes de llegar a producción.

**Negativas o costos**
- El trabajo intensivo de CPU (código de usuarios, transformaciones pesadas) va a un sandbox o a un proceso aparte, no al worker.
- Hay que hacer cumplir los límites entre paquetes con herramientas ([ADR-0004](0004-monolito-modular-hexagonal.md)).

**Qué haría revisar esta decisión**
- Un componente con requisitos de rendimiento que Node no pueda cubrir. Ese componente se escribiría aparte, sin cambiar el resto.
