# ADR-0011: Datos entre nodos: conexiones para el control, expresiones para los datos

- **Estado:** Propuesta
- **Fecha:** 2026-11-26

## Contexto

Hay que decidir cómo viajan los datos de un nodo al siguiente. Es una de las decisiones que más afectan cómo se *entiende* la herramienta. En n8n, cada nodo recibe una lista de ítems y se ejecuta una vez por ítem de forma implícita. Es poderoso, pero es una de las fuentes de confusión más comunes, incluso para técnicos: un nodo que corre diez veces sin que se vea por qué. Para un público que incluye dueños de negocio, eso pesa.

También hay que decidir qué pasa cuando varias ramas llegan a un mismo nodo y cómo se hacen las repeticiones.

## Opciones consideradas

### A. Lista implícita de ítems (como n8n)

- **A favor:** procesar listas no necesita nodos extra.
- **En contra:** las repeticiones invisibles son difíciles de entender y de depurar; las expresiones tienen que distinguir entre "este ítem" y "todos los ítems"; unir ramas con listas de largos distintos tiene reglas difíciles de explicar.

### B. Un valor por nodo e iteración explícita

Cada nodo produce un valor JSON. Las repeticiones se hacen con un nodo contenedor visible, "Para cada".

- **A favor:** un nodo corre una vez, salvo que esté dentro de un "Para cada" que se ve en el lienzo; las expresiones son simples; el costo de una repetición es visible.
- **En contra:** procesar una lista necesita un nodo más.

## Decisión propuesta

**B**, con tres reglas:

1. **Las conexiones deciden cuándo corre un nodo; las expresiones deciden con qué datos.** Un nodo lee lo que necesita de cualquier nodo anterior con `nodes.<key>.output`, no solo del inmediato. `ctx.input` es un atajo cuando hay una sola conexión de entrada.
2. **Cada nodo produce un valor JSON**, y activa uno o varios de sus puertos de salida.
3. **El grafo no tiene ciclos.** Las repeticiones se hacen con `core.forEach`, un contenedor cuyos nodos internos corren una vez por elemento, cada iteración con su propio `scope`.

Reglas de avance (detalle en [Motor de ejecución](../07-motor-de-ejecucion.md#4-cuándo-un-nodo-está-listo)):

- Un nodo está listo cuando ninguna de sus conexiones de entrada está pendiente y al menos una entregó datos.
- Si todas sus entradas quedaron inactivas, se saltea, y eso se propaga (*eliminación de caminos muertos*).
- Para combinar ramas paralelas se usa `core.merge`, con el modo "esperar todas" o "la primera que llegue".
- Una expresión solo puede referenciar nodos anteriores en el grafo. Si referencia uno de una rama que puede no correr, el editor lo advierte.

## Consecuencias

**Positivas**
- Un modelo mental que se explica en una frase.
- Las expresiones no dependen de la forma del grafo: mover un nodo no rompe la referencia a un dato de tres pasos antes.
- Sin ciclos, la planificación es simple, determinista y fácil de validar.

**Negativas o costos**
- Más nodos para el procesamiento de listas. Se compensa con nodos de datos que operan sobre listas enteras (filtrar, mapear, agregar), sin repetir.
- Quien viene de n8n tiene que adaptarse.

**Qué haría revisar esta decisión**
- Que haya casos reales frecuentes donde el "Para cada" explícito resulte tan incómodo que la gente lo evite y arme soluciones peores.
