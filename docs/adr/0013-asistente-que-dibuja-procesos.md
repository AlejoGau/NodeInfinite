# ADR-0013: Asistente que dibuja procesos, con IA local gratuita e intercambiable

- **Estado:** Aceptada
- **Fecha:** 2026-11-26

## Contexto

El inicio tiene, al costado del tablero, un asistente desplegable al que el usuario le cuenta sus procesos en lenguaje natural ("cuando un cliente pide turno le confirmo por WhatsApp…"). El responsable del producto definió dos cosas:

- el asistente **dibuja** el proceso en el tablero, como una propuesta que el usuario acepta o descarta;
- por ahora **todo es gratis**, así que no se paga una API de IA.

Ningún modelo de IA es gratis en producción para un SaaS: correrlo cuesta (en la nube, por uso; en servidores propios, por hardware). Hace falta arrancar sin gastar sin atarse a una opción que después haya que rehacer.

Este ADR no reemplaza a [ADR-0010](0010-conversion-manual-con-ia-prevista.md): aquel trata la conversión de un elemento en **nodos técnicos**, que sigue siendo manual. Este trata de **dibujar el proceso** en la vista negocio a partir de una descripción.

## Opciones consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Modelo local gratis (Ollama), detrás de una interfaz** | Costo cero; los datos no salen de la máquina; se puede cambiar de proveedor sin tocar la UI | Calidad menor que los modelos grandes; pide una PC con RAM suficiente; en un SaaS habría que hospedarlo |
| Nivel gratis de un proveedor en la nube | Mejor calidad sin hardware propio | Cupos limitados; algunos niveles gratis permiten que el proveedor use los datos, lo que choca con nuestra política de privacidad |
| API paga desde el inicio | Mejor calidad y estable | No es gratis |

## Decisión

**Modelo local gratuito (Ollama) detrás del puerto `ProcessAssistant`, con un modo básico sin IA como respaldo.**

- **Puerto** (`features/assistant/domain/assistant.ts`): recibe el mensaje, el contexto del negocio (del cuestionario inicial) y los últimos turnos; devuelve un texto y, si corresponde, un **borrador de proceso** (`ProcessDraft`). Nunca falla por errores esperados.
- **Implementaciones:**
  - `OllamaAssistant`: habla con Ollama (gratis, de código abierto, en la máquina del usuario). Pide la respuesta con un JSON Schema generado desde Zod y valida lo que vuelve antes de usarlo.
  - `BasicAssistant`: sin IA. Separa la descripción en pasos (puntos, "después", flechas, listas), reconoce decisiones ("¿hay lugar?", "si…") y le pone un nombre al proceso. Es determinista, funciona sin conexión y está testeado.
  - `AssistantWithFallback`: usa la IA local si está; si falla, responde en modo básico y avisa que se degradó.
- **El borrador nunca se aplica solo:** el usuario ve los pasos y elige "Agregar al tablero" o "Descartar". Al agregarlo se crea un proceso (marco) con sus pasos unidos por flechas, y se puede deshacer.
- **Detección automática:** si Ollama está instalado, el asistente lo usa y deja elegir el modelo; si no, muestra "Modo básico, sin IA" y cómo activarla.
- **Proveedores futuros** (uno pago en la nube, un modelo hospedado por nosotros) implementan el mismo puerto. La UI no cambia.

Reglas de privacidad, las mismas de ADR-0010: si algún día los datos van a un proveedor externo, eso se declara en los términos y la organización lo habilita explícitamente.

## Consecuencias

**Positivas**
- Costo cero hoy, y el producto funciona aunque no haya IA.
- Con Ollama, los datos del negocio no salen de la máquina.
- Cambiar de modelo o de proveedor es escribir un adaptador.

**Negativas o costos**
- El modo básico solo entiende descripciones con pasos separados; no conversa.
- Con Ollama, la calidad depende del modelo y de la máquina del usuario.
- En el SaaS, el modelo local sirve para desarrollo y demos; para clientes hará falta hospedar un modelo o pagar uno (otro ADR).

**Qué haría revisar esta decisión**
- Que el producto salga a clientes reales: ahí hay que decidir dónde corre el modelo y quién lo paga.
