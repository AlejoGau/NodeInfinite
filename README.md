# NodeInfinite

Plataforma para convertir los procesos de un negocio en automatizaciones que funcionan de verdad. El proceso se dibuja en un tablero colaborativo, como en una pizarra, y cada paso del dibujo se puede convertir en uno o varios nodos con lógica real, como en n8n.

Sirve para el mismo problema a cualquier escala: los turnos de una peluquería o las aprobaciones de compra de una multinacional.

> **Estado:** prototipo local de la experiencia: cuestionario inicial, tablero libre y asistente que dibuja procesos. Todavía no hay backend ni registro, y todo queda guardado en el navegador. El detalle está en [Arquitectura · Estado actual](docs/03-arquitectura.md#estado-actual-del-código).

## Cómo correrlo

Requisitos: Node.js 24 o superior. Todo lo que usa el proyecto es gratuito y de código abierto.

```bash
npm install
npm run dev        # abre http://localhost:5173
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | Levanta la app en modo desarrollo |
| `npm run check` | Tipos, lint, tests y build: lo mismo que tiene que pasar antes de cada commit |
| `npm test` | Solo los tests |

Para volver a ver el cuestionario inicial, borrá los datos del sitio en el navegador (o `localStorage` → `nodeinfinite.profile.v1`).

### IA local para el asistente (opcional y gratis)

Sin nada instalado, el asistente funciona en **modo básico**: arma el proceso a partir de los pasos que escribas. Para conversar con IA, sin costo y sin que los datos salgan de tu máquina:

1. Instalá [Ollama](https://ollama.com).
2. Descargá un modelo con buen español, por ejemplo `ollama pull qwen2.5:7b` (necesita unos 8 GB de RAM libres).
3. Con Ollama abierto, recargá la app: el asistente lo detecta solo y muestra "IA local".

## La idea en una imagen

```mermaid
flowchart LR
  subgraph N["Vista negocio (tablero)"]
    A["Cliente pide turno"] --> B["Se agenda"] --> C["Recordatorio el día anterior"]
  end
  subgraph T["Vista técnica (flujo)"]
    T1["Formulario recibido"] --> T2{"¿Horario libre?"}
    T2 -- sí --> T3["Crear evento en el calendario"]
    T2 -- no --> T4["Email: elegí otro horario"]
    T3 --> T5["Esperar hasta 24 h antes"] --> T6["Enviar WhatsApp"]
  end
  A -. vínculo .-> T1
  B -. vínculo .-> T3
  C -. vínculo .-> T6
```

El dueño ve y edita el tablero: su proceso, con sus palabras. El técnico convierte cada paso en uno o varios nodos y los configura. El dibujo no se descarta: muestra en vivo qué pasos ya están automatizados, cuántas veces corrieron y dónde hubo problemas.

## Documentación

Para alguien nuevo, el orden de lectura sugerido es 01 → 02 → 03 → ADRs; el resto, según el tema.

| Documento | De qué trata |
|---|---|
| [01 · Visión de producto](docs/01-vision-de-producto.md) | Problema, usuarios, escala de clientes, casos de referencia y lo que no es |
| [02 · Glosario](docs/02-glosario.md) | El vocabulario del dominio, en español y como se nombra en el código |
| [03 · Arquitectura](docs/03-arquitectura.md) | Atributos de calidad, stack, contenedores, módulos, capas y flujos principales |
| [04 · Modelo de dominio](docs/04-modelo-de-dominio.md) | Entidades, invariantes, estados y eventos |
| [05 · Tablero y vistas](docs/05-tablero-y-vistas.md) | Vista negocio, vista técnica, conversión de elementos en nodos y colaboración |
| [06 · Sistema de nodos](docs/06-sistema-de-nodos.md) | El contrato de un nodo, el catálogo, versionado y cómo agregar nodos |
| [07 · Motor de ejecución](docs/07-motor-de-ejecucion.md) | Cómo corre un flujo: durabilidad, esperas, errores, reintentos e idempotencia |
| [08 · Seguridad y multi-tenancy](docs/08-seguridad-y-multitenancy.md) | Aislamiento, roles, credenciales, código de usuarios y privacidad |
| [09 · Convenciones de código](docs/09-convenciones-de-codigo.md) | Estructura, reglas, manejo de errores, testing y definición de terminado |
| [10 · Roadmap](docs/10-roadmap.md) | Fases, MVP y preguntas abiertas |
| [11 · Diseño UI/UX](docs/11-diseno-ui-ux.md) | Principios, tokens de color y tipografía, pantallas, accesibilidad y checklist de UI |
| [12 · Vista técnica](docs/12-vista-tecnica.md) | Especificación de la vista de nodos: paquetes, contratos, documento del flujo, reglas, pantallas y plan de trabajo |
| [13 · Lenguaje de expresiones](docs/13-lenguaje-de-expresiones.md) | Gramática, semántica, funciones y límites de las expresiones `{{ }}` |
| [Decisiones de arquitectura](docs/adr/README.md) | ADRs: qué se decidió, por qué y qué se descartó |

## Estado de las decisiones

Las decisiones que tomó el responsable del producto están **Aceptadas**. Las que se propusieron al armar esta documentación están **Propuestas** hasta que se revisen. El índice completo está en [docs/adr/README.md](docs/adr/README.md).

Las que más condicionan todo lo demás, en orden de revisión sugerido:

1. [ADR-0005](docs/adr/0005-vista-negocio-y-vista-tecnica.md) — dos vistas con modelos separados y vinculados.
2. [ADR-0006](docs/adr/0006-borrador-colaborativo-y-versiones-inmutables.md) — colaboración en tiempo real desde el inicio (camino escalable) o guardado simple primero (camino corto). El prototipo ya usa Yjs en el navegador; falta decidir el servidor.
