# Seguridad y multi-tenancy

NodeInfinite guarda los procesos de sus clientes, las credenciales de sus sistemas y los datos de *los clientes de sus clientes*: los teléfonos de quienes sacan turno en la peluquería, los datos de los empleados de la empresa. Cada decisión de este documento parte de ahí.

## Modelo de tenencia

- **La organización es el tenant.** Jerarquía: organización → espacios de trabajo → procesos.
- **Base compartida, esquema compartido.** Cada tabla con datos de clientes tiene `organization_id`. La alternativa de una base dedicada queda para clientes enterprise y self-host ([ADR-0003](adr/0003-saas-multitenant-preparado-para-self-host.md)).

### Tres barreras contra la fuga entre organizaciones

1. **En el código.** Los repositorios exigen un `TenantContext` como primer argumento. No existe un método para consultar datos de clientes sin él, así que olvidarse no compila.
2. **En la base.** Políticas de *Row-Level Security* en cada tabla con datos de clientes. Cada transacción fija la organización con `SET LOCAL app.organization_id = '…'`, y las políticas filtran por ese valor. El usuario de base de la aplicación no tiene `BYPASSRLS`. Aunque una consulta tenga un bug, la base no devuelve filas de otra organización.
3. **En los tests.** Un test de aislamiento por módulo crea dos organizaciones y verifica que ninguna operación de una ve o modifica datos de la otra.

Los procesos internos que cruzan organizaciones (reconciliador, retención, métricas) usan un usuario de base aparte, en caminos de código acotados, revisados y auditados.

## Roles y permisos

Control de acceso por roles. Un miembro tiene un rol en la organización y puede tener otro distinto en un espacio puntual.

| Permiso | Propietario | Admin | Técnico | Colaborador de negocio | Operador | Lector |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Ver tablero y estado de los pasos | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| Editar el tablero y pedir automatizaciones | ✓ | ✓ | ✓ | ✓ | — | — |
| Editar el flujo y los vínculos | ✓ | ✓ | ✓ | — | — | — |
| Publicar y activar versiones | ✓ | ✓ | ✓ | — | — | — |
| Ver datos de las ejecuciones | ✓ | ✓ | ✓ | resumen | — | — |
| Usar credenciales en nodos | ✓ | ✓ | ✓ | — | — | — |
| Crear y editar credenciales | ✓ | ✓ | según config. | — | — | — |
| Resolver tareas humanas asignadas | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Gestionar miembros y roles | ✓ | ✓ | — | — | — | — |
| Plan y facturación | ✓ | — | — | — | — | — |

"Ver datos de las ejecuciones" es un permiso aparte porque esos datos suelen ser personales (nombre, teléfono, email del cliente final). El colaborador de negocio ve el resumen (qué pasó en cada paso) sin el contenido completo.

En el código, los permisos se verifican en la capa de aplicación (cada caso de uso declara qué permiso necesita), no en los controladores. Así se aplican igual desde HTTP, desde collab y desde cualquier entrada futura.

## Autenticación

- Se usa una librería probada; no se construye autenticación propia. La elección está pendiente.
- Sesiones en cookies `HttpOnly`, `Secure` y `SameSite`, con protección CSRF.
- Contraseñas con argon2id. Login con Google desde el inicio; SSO (SAML / OIDC) para enterprise.
- Tokens de API con alcance (`scopes`), guardados como hash y con vencimiento.
- La conexión a collab se autentica con la misma sesión, y el servidor decide en ese momento si cada documento se abre en lectura o en escritura.

## Credenciales

- **Cifrado por sobre (*envelope encryption*).** Cada organización tiene una clave de datos (DEK) que cifra sus credenciales con AES-256-GCM. La DEK se guarda cifrada con una clave maestra (KEK), que vive en un KMS en la nube y en un archivo o variable protegida en self-host.
- **Solo se descifran en el worker**, en memoria, en el momento en que el nodo las pide, y nunca se guardan descifradas.
- **Nunca vuelven al navegador.** Los campos secretos son de solo escritura: la UI muestra que existen, no su valor.
- **OAuth** con *refresh* automático. Los tokens renovados se vuelven a cifrar.
- Se registra quién creó, cambió o usó cada credencial, y en qué ejecución.
- **Rotación:** la KEK se puede rotar recifrando las DEK, sin tocar cada credencial.

## Expresiones y código de usuarios

- Las expresiones se evalúan con un intérprete propio, sin `eval`, `new Function` ni `node:vm` (este último no es un mecanismo de seguridad). Ver [ADR-0012](adr/0012-expresiones-seguras-y-sandbox.md).
- El nodo de código, cuando llegue, corre en un sandbox con límites de memoria, CPU y tiempo, sin acceso a red ni a archivos salvo por las APIs que le demos. En la nube, a la larga, en un servicio aislado aparte.

## Salida a la red (SSRF)

El nodo HTTP y las integraciones permiten que un usuario haga que *nuestro servidor* llame a una URL. Sin controles, alguien podría apuntar a la red interna o a los metadatos de la nube.

- Se bloquean los rangos privados, *loopback*, *link-local* y los endpoints de metadatos (`169.254.169.254` y equivalentes).
- El DNS se resuelve una vez y se conecta a esa IP, verificada, para evitar *DNS rebinding*. Las redirecciones se vuelven a verificar.
- En la nube, la salida pasa por un proxy de egreso.
- En self-host, el administrador puede permitir la red interna por configuración, porque ahí suele ser el objetivo.

## Entrada (webhooks y formularios)

- URLs únicas y no adivinables por disparador, con secreto o firma HMAC opcional.
- Límites de tamaño de payload, *rate limit* por organización y por disparador.
- Los formularios públicos tienen protección contra bots.
- `ingress` está separado de la api, así que un pico o un ataque contra webhooks no tira el editor.

## Cuotas por plan

Los límites protegen contra el abuso y contra el "vecino ruidoso": ejecuciones por mes, ejecuciones concurrentes, tamaño de datos por paso, retención, cantidad de procesos activos y de miembros.

## Auditoría

Registro de solo agregado con quién hizo qué y cuándo: publicaciones, activaciones, cambios y uso de credenciales, cambios de miembros y roles, exportaciones de datos y accesos de soporte. Lo ven los administradores de cada organización.

## Datos personales y privacidad

- Frente a los datos de los clientes de nuestros clientes, NodeInfinite es **encargado del tratamiento**; la organización es la responsable. Rigen la Ley 25.326 en Argentina y el GDPR si hay clientes en la Unión Europea. Los términos y la política de privacidad se redactan antes del primer cliente.
- Retención configurable de los datos de ejecución; la organización puede exportar y borrar sus datos.
- Los campos sensibles se enmascaran en la UI y en los logs.

### Principio: ningún acceso a datos de clientes sin declarar

Si el producto tiene alguna forma de que el equipo de NodeInfinite lea datos privados de una organización (acceso de soporte, impersonación, copias de respaldo consultables), **esa forma está escrita en los términos y en la política de privacidad antes de existir**. Además:

- se puede rechazar o desactivar por organización cuando corresponda;
- es temporal, con un motivo registrado;
- queda en la auditoría de la organización, visible para sus administradores.

Un acceso silencioso, con los términos diciendo otra cosa, no se construye.

Lo mismo vale para la IA ([ADR-0010](adr/0010-conversion-manual-con-ia-prevista.md)): si datos de una organización se envían a un proveedor de modelos, eso está declarado y la organización lo habilita explícitamente.

## Self-host

- El mismo modelo de seguridad. Los secretos salen del entorno o de archivos montados.
- La telemetría es opcional, declarada y desactivada por defecto.

## Amenazas principales

| Amenaza | Defensa |
|---|---|
| Fuga de datos entre organizaciones | `TenantContext` obligatorio, RLS, tests de aislamiento |
| Robo de credenciales | Cifrado por sobre, descifrado solo en el worker, nunca al navegador, auditoría |
| Ejecución de código por expresiones | Intérprete propio sin `eval`; sandbox para el nodo de código |
| SSRF desde nodos HTTP | Bloqueo de redes internas, IP fijada tras resolver DNS, proxy de egreso |
| Abuso de webhooks o DoS | `ingress` separado, rate limits, límites de tamaño, cuotas |
| Escalada de permisos editando documentos | Documento de flujo abierto en solo lectura para quien no puede editarlo; validación al publicar |
| Cadena de suministro | Lockfile, actualizaciones revisadas (Renovate), auditoría de dependencias y revisión de licencias |
