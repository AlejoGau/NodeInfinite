# Visión de producto

## El problema

En casi cualquier negocio, los procesos viven en la cabeza de las personas, en planillas, en grupos de WhatsApp y en costumbres. Cuando alguien quiere ordenarlos o automatizarlos, se encuentra con dos tipos de herramientas que no se hablan:

- **Herramientas para dibujar** (pizarras, diagramas de procesos). Sirven para entender y acordar el proceso, pero el dibujo no hace nada, y queda desactualizado el día que se automatiza algo.
- **Herramientas para automatizar** (n8n, Zapier, Make). Ejecutan, pero piensan en integraciones técnicas, no en el proceso del negocio. El dueño no las entiende y no reconoce su proceso ahí.

El resultado es un hueco entre *el proceso que el negocio entiende* y *la automatización que el técnico construye*. Cada lado mantiene su propia versión, y con el tiempo se desincronizan.

## La propuesta

Un mismo espacio con **dos vistas del mismo proceso**:

- **Vista negocio**: un tablero libre donde el proceso se dibuja con las palabras del negocio.
- **Vista técnica**: un flujo de nodos que se ejecuta de verdad.

Los pasos del tablero se **convierten** en nodos y quedan **vinculados**. El dibujo no se descarta: sigue siendo la cara del proceso para el negocio y muestra en vivo qué pasa en cada paso.

## Primera experiencia

1. **Registro**, como en cualquier producto. *(En el prototipo actual no hay registro: todo queda en el navegador.)*
2. **Cuestionario inicial a pantalla completa**, con 5 preguntas sobre el negocio: cómo se llama, a qué se dedica, cuántas personas trabajan, qué usan hoy para organizarse y qué quieren ordenar primero. Solo el nombre es obligatorio.
3. **Inicio:** un tablero libre, como Miro, donde se agregan notas, formas, flechas, textos y procesos. Cada proceso es un marco con sus pasos.
4. **Asistente al costado:** un chat desplegable al que se le cuentan los procesos con palabras propias. Propone el proceso dibujado y, si el usuario lo acepta, lo agrega al tablero.

Las respuestas del cuestionario le dan contexto al asistente ("una peluquería de 2 a 10 personas que usa WhatsApp y quiere ordenar los turnos") y, más adelante, a las plantillas.

## Principios de producto

1. **Automatización gradual.** Ningún proceso tiene que estar automatizado entero. Cada paso puede ser documentación (solo dibujo), una tarea que hace una persona o una automatización. Se avanza de a un paso.
2. **El negocio nunca pierde su vista.** Lo que se automatiza sigue visible y entendible en el tablero, en lenguaje de negocio, sin parámetros ni expresiones.
3. **Las personas son parte del proceso.** Las tareas humanas (confirmar, aprobar, completar un formulario) son nodos de primera clase, no un parche. Un proceso real mezcla personas y sistemas.
4. **Lo que corre es estable.** Se edita un borrador; lo que se ejecuta es una versión publicada que no cambia. Editar nunca rompe lo que está funcionando.
5. **Un solo producto para todas las escalas.** La peluquería y la multinacional usan el mismo producto; cambian las capacidades habilitadas por plan, no el código.

## Usuarios

| Perfil | Quién es | Qué hace en NodeInfinite | Qué no tiene que hacer |
|---|---|---|---|
| **Negocio** | Dueño de una peluquería, gerente de operaciones, jefe de área | Dibuja y ajusta el proceso, marca qué quiere automatizar, ve resultados y problemas en su idioma | Configurar APIs, escribir expresiones, entender nodos |
| **Técnico** | Programador, integrador, consultor | Convierte pasos en nodos, configura integraciones y credenciales, prueba, publica, depura | Volver a dibujar el proceso |
| **Operador** | Empleado, aprobador | Resuelve las tareas humanas que le llegan a la bandeja | Ver el flujo o el tablero completo |
| **Administrador** | Responsable de la cuenta | Gestiona miembros, roles, credenciales compartidas y plan | — |

Una misma persona puede tener más de un perfil: en una pyme, el dueño suele ser también operador.

### El ciclo entre negocio y técnico

1. El negocio dibuja el proceso y marca "quiero que esto se haga solo" sobre un paso.
2. El técnico ve esos pedidos, convierte el paso en nodos, lo configura, lo prueba y lo publica.
3. El negocio ve en el tablero que el paso ya está automatizado y cómo le va.

Este ciclo es el corazón del producto: cada perfil trabaja en su vista y el vínculo entre las dos los mantiene sincronizados.

## Escala de clientes

| | Peluquería | Pyme | Empresa mediana | Empresa grande |
|---|---|---|---|---|
| **Ejemplo** | Turnos y recordatorios | Pedidos, stock y facturación | Alta de empleados entre áreas | Aprobación de compras multinivel |
| **Necesita sobre todo** | Plantillas, simplicidad, precio bajo | Integraciones con lo que ya usa | Roles, tareas humanas, varias áreas | SSO, auditoría, aislamiento de datos, SLA, instalación propia |
| **Volumen típico** | Decenas de ejecuciones por día | Cientos | Miles | Cientos de miles o más |

Consecuencia para la arquitectura: el diseño tiene que ser barato de operar en el caso chico y no tener techo en el grande. Ver los [atributos de calidad](03-arquitectura.md#atributos-de-calidad).

## Casos de referencia

Estos cuatro casos guían el diseño. Cada funcionalidad nueva tendría que mejorar al menos uno.

### 1. Peluquería: gestión de turnos

- **Tablero:** "Cliente pide turno" → "Se confirma el horario" → "Recordatorio el día anterior" → "Atención" → "Encuesta de satisfacción".
- **Se automatiza:** el formulario de reserva, el chequeo de disponibilidad, el evento en el calendario, el recordatorio por WhatsApp y el envío de la encuesta.
- **Queda como está:** "Atención" es documentación; nadie la automatiza.

### 2. Pyme comercial: del pedido al envío

- **Tablero:** "Entra un pedido" → "Se controla el stock" → "Se factura" → "Se prepara el paquete" → "Se avisa el envío".
- **Se automatiza:** el alta del pedido desde la tienda online, el control de stock, la factura y el aviso al cliente.
- **Queda humano:** preparar el paquete es una tarea en la bandeja del depósito; al marcarla como hecha, el proceso sigue solo.

### 3. Empresa mediana: alta de un empleado

- **Tablero:** "RRHH carga el ingreso" → "IT crea las cuentas" → "El jefe asigna el plan de los primeros días" → "Bienvenida".
- **Se automatiza:** la creación de cuentas en los sistemas que lo permitan y el email de bienvenida.
- **Queda humano:** tareas para RRHH, IT y el jefe directo, cada una con su vencimiento y su aviso si se atrasa.

### 4. Multinacional: aprobación de compras

- **Tablero:** "Alguien pide una compra" → "Se aprueba según el monto" → "Se emite la orden de compra" → "Seguimiento".
- **Se automatiza:** la ruta de aprobación según el monto (jefe, director, comité), el escalamiento si nadie aprueba en 48 horas y la orden de compra en el ERP.
- **Exige:** auditoría de cada decisión, SSO, cientos de solicitudes por día en varios países y zonas horarias.

## Qué no es

- **No es un motor BPMN 2.0 completo.** Toma ideas de BPMN (tareas humanas, eventos, compuertas) sin implementar el estándar entero. Importar y exportar BPMN puede venir después.
- **No es un ERP ni un CRM.** Mueve datos entre los sistemas que el cliente ya usa; no pretende ser su sistema principal de registros.
- **No compite con Miro en dibujo.** El tablero tiene lo necesario para modelar procesos, no para ilustrar.
- **No reemplaza al desarrollo a medida** cuando la lógica es muy compleja. El nodo de código y la API cubren el camino intermedio.

## Diferenciales

- Dos vistas vinculadas del mismo proceso, cada una pensada para su público.
- Automatización gradual, con una medida visible de cuánto del proceso ya corre solo.
- Tareas humanas integradas al flujo, con bandeja, vencimientos y escalamiento.
- Plantillas por rubro para empezar rápido.
- *(Futuro)* IA que propone cómo convertir un dibujo en nodos. Ver [ADR-0010](adr/0010-conversion-manual-con-ia-prevista.md).

## Cómo sabemos que funciona

- Tiempo desde el primer dibujo hasta la primera ejecución real.
- Porcentaje de pasos automatizados por proceso, a lo largo del tiempo.
- Ejecuciones exitosas y fallidas, y tiempo hasta resolver un error.
- Cuántos usuarios de negocio vuelven al tablero: es la señal de que la vista negocio les sirve.
