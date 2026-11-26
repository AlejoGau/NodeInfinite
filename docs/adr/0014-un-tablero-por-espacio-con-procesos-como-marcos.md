# ADR-0014: Un tablero por espacio de trabajo, con cada proceso como un marco

- **Estado:** Aceptada
- **Fecha:** 2026-11-26

## Contexto

Después del cuestionario inicial, el usuario llega a un inicio que es un espacio libre como Miro, donde agrega diagramas y textos. Había que decidir cómo se relaciona ese espacio con los procesos: si cada proceso tiene su propio tablero, o si hay un tablero general con los procesos adentro.

## Opciones consideradas

- **Un tablero por proceso:** cada proceso aislado; el inicio abre uno y desde ahí se cambia. El negocio no ve sus procesos juntos.
- **Un tablero por espacio de trabajo, con los procesos como marcos:** el inicio es el mapa del negocio. Cada proceso es un marco con sus pasos, y alrededor puede haber notas sueltas e ideas.

## Decisión

**Un tablero por espacio de trabajo; cada proceso es un marco dentro de él.**

- El documento del tablero es del **espacio de trabajo** (`workspace:<id>:board`), no del proceso.
- Un **marco** del tablero es un **proceso**: tiene nombre y contiene sus pasos. Lo que está adentro de un marco se mueve con él.
- Cada proceso mantiene su **propio flujo técnico** (`process:<id>:flow`), sus versiones y sus ejecuciones, como dicen [ADR-0005](0005-vista-negocio-y-vista-tecnica.md) y [ADR-0006](0006-borrador-colaborativo-y-versiones-inmutables.md). El vínculo une los elementos de un marco con los nodos del flujo de ese proceso.
- Las notas y textos sueltos (fuera de un marco) son documentación del negocio y no pertenecen a ningún proceso.
- Una empresa grande reparte su mapa en varios espacios de trabajo (por área, sucursal o país), así ningún tablero crece sin límite.

## Consecuencias

**Positivas**
- El dueño ve su negocio entero en un lugar, y los procesos aparecen donde los dibujó.
- El asistente agrega cada proceso nuevo como un marco más, sin pisar lo que ya hay.

**Negativas o costos**
- Los tableros pueden ser grandes: hace falta dibujar solo lo visible y simplificar con zoom lejano (ya previsto en [Tablero y vistas](../05-tablero-y-vistas.md#rendimiento)).
- Los permisos del tablero son por espacio de trabajo, no por proceso. Si un proceso necesitara ocultarse a parte del equipo, iría en otro espacio.
