# ADR-0007: Tecnología de los lienzos

- **Estado:** Aceptada. El responsable del producto definió que, por ahora, todo se hace con herramientas gratuitas.
- **Fecha:** 2026-11-26

## Contexto

Hay dos lienzos ([ADR-0005](0005-vista-negocio-y-vista-tecnica.md)):

- **Vista técnica:** un editor de grafos con nodos, puertos y conexiones. Es un problema bien resuelto por librerías existentes.
- **Vista negocio:** un tablero tipo pizarra, con notas, formas, flechas libres, marcos, texto e imágenes, y la expectativa de que se sienta como Miro.

Principio, elijamos la opción que elijamos: **el modelo de datos es nuestro y la librería solo dibuja.** Los documentos ([modelo de dominio](../04-modelo-de-dominio.md)) no dependen de la librería; un adaptador los traduce a lo que ella necesita. Así, cambiar de librería cuesta un adaptador y no una migración de datos.

## Vista técnica: xyflow

xyflow (React Flow), con licencia MIT, es el estándar para editores de nodos en React: nodos personalizados, puertos, zoom, minimapa y render de solo lo visible. No hay una alternativa que justifique otra discusión. **Se propone xyflow.**

## Vista negocio: opciones

### A. xyflow también para el tablero

Cada tipo de elemento (nota, forma, texto, marco, imagen) es un nodo personalizado de xyflow, con conectores flotantes.

- **A favor:** una sola tecnología para los dos lienzos, con conocimiento y componentes compartidos; licencia MIT; el modelo es nuestro y se conecta con Yjs sin fricción.
- **En contra:** las funciones de pizarra se construyen a mano: dibujo libre, rotación, edición de texto enriquecido, flechas que se pegan a cualquier borde y alineación inteligente. Al principio va a sentirse menos pulido que Miro.

### B. tldraw para el tablero y xyflow para el flujo

- **A favor:** la mejor experiencia de pizarra lista para usar, extensible con formas propias.
- **En contra:** tiene licencia propia (no es MIT ni similar), y el uso comercial en producción requiere licencia paga según sus términos: hay que verificar las condiciones y el precio vigentes antes de decidir. Trae su propio modelo de datos, que habría que sincronizar con el nuestro. Son dos tecnologías de lienzo.

### C. Excalidraw para el tablero y xyflow para el flujo

- **A favor:** licencia MIT y una estética de boceto agradable.
- **En contra:** menos pensado para elementos con comportamiento propio (estados vivos, íconos de tipo de paso); su colaboración usa un protocolo propio, y la integración con Yjs depende de trabajo de la comunidad.

### D. Lienzo propio (canvas o WebGL)

Descartada: el costo de construirlo es enorme y no diferencia al producto.

## Decisión

- **Vista técnica: xyflow.**
- **Vista negocio: A (xyflow).** El tablero de NodeInfinite necesita modelar procesos, no ilustrar: notas, formas, flechas y marcos cubren los casos de referencia. Una sola tecnología reduce el trabajo de mantener los dos editores, y ninguna licencia condiciona el modelo de negocio ni el self-host.

## Consecuencias

**Positivas**
- Sin costo de licencia ni restricciones para self-host.
- Componentes, atajos y comportamiento compartidos entre los dos editores.

**Negativas o costos**
- Las funciones avanzadas de pizarra se construyen a mano y llegan más tarde.

**Qué haría revisar esta decisión**
- Que las pruebas con usuarios de negocio muestren que la experiencia de pizarra frena la adopción, y que construir lo que falta cueste más que la licencia de tldraw. Como el modelo es nuestro, cambiar el tablero a tldraw sería escribir un adaptador.
