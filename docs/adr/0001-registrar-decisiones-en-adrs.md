# ADR-0001: Registrar las decisiones de arquitectura en ADRs

- **Estado:** Aceptada
- **Fecha:** 2026-11-26

## Contexto

NodeInfinite arranca de cero y va a tomar muchas decisiones caras de deshacer: lenguaje, modelo de datos, motor de ejecución, tenencia. Con el tiempo se va a sumar gente que no estuvo cuando se decidió. Sin registro, las razones se pierden, y las decisiones se discuten de nuevo o se rompen sin saber qué protegían.

## Opciones consideradas

- **No registrar nada:** cero costo hoy, mucho costo después.
- **Un documento único de arquitectura:** mezcla el *qué* con el *por qué* y no conserva la historia.
- **ADRs:** un archivo corto por decisión, numerado, con contexto, opciones y consecuencias.

## Decisión

Se usan ADRs en `docs/adr/`, con la plantilla de [0000-plantilla.md](0000-plantilla.md) y los estados y reglas del [índice](README.md). Los documentos de `docs/` describen el sistema tal como es; los ADRs explican por qué es así.

Las decisiones del responsable del producto se registran como **Aceptadas**. Las que propone otra persona (o una herramienta) quedan como **Propuestas** hasta que se revisen.

## Consecuencias

**Positivas**
- Cualquiera puede entender por qué el sistema es como es.
- Cambiar una decisión obliga a decir qué cambió en el contexto.

**Negativas o costos**
- Hay que escribirlos y mantener el índice al día.
