# ADR-0017: Una sola pantalla: el tablero, con el panel del paso

- **Estado:** Aceptada
- **Fecha:** 2026-11-27

## Contexto

La vista técnica quedó implementada como una pantalla aparte del tablero, con un botón **Negocio | Técnica** ([ADR-0005](0005-vista-negocio-y-vista-tecnica.md), docs/12). Al usarla, el responsable del producto pidió que sea más sencillo: tener las dos cosas en una misma vista, sin cambiar de pantalla para pasar del paso de negocio a su lógica.

Se evaluaron tres formas de juntarlas:

| Opción | A favor | En contra |
|---|---|---|
| **Panel del paso** | Queda una sola pantalla. Reusa casi todo lo construido (lienzo técnico, inspector, validación) y no cambia el modelo de datos | El flujo completo de un proceso grande se ve más cómodo en grande que en un panel |
| Zoom: el proceso "se da vuelta" en el lugar | Muy integrado | Un lienzo adentro de otro: complejo y frágil |
| Fusionar modelos: los nodos son elementos del tablero | Lo más simple de entender | Rehace buena parte de lo construido; un paso ya no puede ser varios nodos; mezcla documento libre con lógica ejecutable |

## Decisión

**Una sola pantalla: el tablero. Al seleccionar un paso (o un proceso), se abre un panel lateral con su lógica.**

- El panel del paso muestra los nodos vinculados a ese paso como un flujo chico, con su configuración (el inspector) y sus problemas.
- Si el paso todavía no tiene lógica, el panel ofrece convertirlo, con el mismo diálogo de conversión.
- Seleccionar un proceso (marco) muestra en el panel su flujo completo y su cobertura.
- La vista técnica a pantalla completa no desaparece: queda como **"Abrir en grande"** desde el panel, para flujos complejos. Deja de ser un modo de la barra superior.
- El modelo no cambia: siguen los dos documentos (tablero y flujo) unidos por vínculos, como dicen ADR-0005 y ADR-0006. Cambia solo cómo se presenta.
- En el panel la vista negocio mantiene su lenguaje ("paso") en los títulos; dentro del flujo chico se ven los nodos con su nombre técnico.

## Consecuencias

**Positivas**
- Un solo lugar de trabajo: el dueño ve su proceso y el técnico baja a la lógica sin perder el contexto.
- Casi todo lo construido se reutiliza dentro del panel.

**Negativas o costos**
- Hay que adaptar el lienzo técnico y el inspector a un espacio angosto, y decidir qué se ve en el panel y qué solo en grande.
- Desaparece el control **Negocio | Técnica** de la barra superior: los enlaces y la navegación existentes se ajustan.

**Qué haría revisar esta decisión**
- Que el panel quede chico para los flujos reales y la gente viva en "Abrir en grande": ahí convendría volver a evaluar el zoom en el lugar.
