# ADR-0005: Vista negocio y vista técnica: dos modelos vinculados

- **Estado:** Propuesta. La presentación en dos pantallas fue reemplazada por [ADR-0017](0017-una-pantalla-con-panel-del-paso.md) (una sola pantalla con el panel del paso); los dos modelos unidos por vínculos siguen vigentes.
- **Fecha:** 2026-11-26

## Contexto

NodeInfinite tiene dos públicos que miran el mismo proceso. El **negocio** (el dueño de la peluquería, un gerente) piensa en pasos y quiere ver su proceso con sus palabras. El **técnico** piensa en nodos, datos e integraciones. El responsable del producto definió que los dos perfiles usan la herramienta y propuso separar lo técnico de lo visual, dejando el cómo abierto.

Requisitos:
- un dibujo del tablero se tiene que poder convertir en lógica real;
- el negocio no debería ver ni poder romper detalle técnico;
- un paso de negocio suele ser varios nodos ("Se agenda" = consultar disponibilidad + decidir + crear el evento);
- lo que se ejecuta tiene que ser válido y estar versionado; un dibujo libre no lo es.

## Opciones consideradas

### A. Un lienzo y un modelo: los nodos son un tipo más de elemento

Convertir es cambiarle el tipo a un elemento.

- **A favor:** simple de entender al principio.
- **En contra:** mezcla un documento libre con uno que tiene que ser válido y ejecutable; el negocio puede romper lógica moviendo o borrando cosas; no hay forma natural de que un paso sea varios nodos; la vista no se adapta a cada público.

### B. Un lienzo, dos modelos y un botón para cambiar de vista

Mismas posiciones para las dos vistas.

- **A favor:** una sola superficie.
- **En contra:** las posiciones compartidas obligan a poner el detalle técnico al lado del dibujo; si un paso son cuatro nodos, no hay dónde ubicarlos; la vista negocio se llena de detalle técnico.

### C. Dos modelos y dos lienzos, unidos por vínculos

Un tablero libre (vista negocio) y un flujo (vista técnica), cada uno con su propio lienzo y sus propias posiciones. Un **vínculo** une un elemento del tablero con uno o varios nodos.

- **A favor:** cada vista está pensada para su público; la vista negocio se queda en el nivel de abstracción del negocio; el flujo se valida y versiona sin depender del dibujo; los permisos se separan por documento.
- **En contra:** dos editores que construir; hay que mantener los vínculos y resolver los que quedan huérfanos; el usuario tiene que entender que hay dos vistas.

## Decisión

**Dos modelos y dos lienzos, unidos por vínculos (C).**

- El **tablero** es un documento libre, uno por espacio de trabajo, donde cada proceso es un marco ([ADR-0014](0014-un-tablero-por-espacio-con-procesos-como-marcos.md)). No guarda lógica.
- El **flujo** es un grafo estricto, validado al publicar y versionado.
- El **vínculo** (`Binding`) une un elemento con uno o varios nodos y vive en el documento del flujo, porque convertir es una acción técnica y el nodo y su vínculo se tienen que crear de forma atómica.
- Borrar algo en una vista **nunca borra** lo vinculado en la otra sin confirmación: el vínculo queda huérfano y aparece como pendiente.
- La navegación directa entre las dos ("ver en vista técnica", "ver en el tablero") compensa la separación.
- El tablero muestra el estado vivo de cada paso, calculado a partir de las ejecuciones de sus nodos.

El detalle de funcionamiento está en [Tablero y vistas](../05-tablero-y-vistas.md).

## Consecuencias

**Positivas**
- El negocio tiene una vista que entiende y que no puede romper el flujo.
- El técnico organiza el flujo como le conviene, sin desordenar el dibujo.
- Se pueden medir la cobertura de automatización y el estado por paso de negocio.

**Negativas o costos**
- Dos editores en lugar de uno. Se mitiga usando la misma tecnología de lienzo para los dos, si [ADR-0007](0007-tecnologia-de-lienzo.md) lo confirma.
- Lógica extra para vínculos huérfanos y para sugerir conexiones a partir de los conectores del tablero.

**Qué haría revisar esta decisión**
- Que en las pruebas con usuarios la separación confunda más de lo que ayuda: por ejemplo, que el dueño no entienda dónde quedó "su" paso. Se podría sumar una vista combinada de solo lectura sin cambiar los modelos.
