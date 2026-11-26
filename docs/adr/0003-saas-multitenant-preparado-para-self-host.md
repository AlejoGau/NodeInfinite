# ADR-0003: SaaS multi-tenant primero, preparado para self-host

- **Estado:** Aceptada
- **Fecha:** 2026-11-26

## Contexto

Los clientes van de una peluquería a una multinacional. Para los chicos, lo único viable es un SaaS barato de operar. Los grandes suelen pedir aislamiento de datos, base dedicada o instalación en su propia infraestructura. Si el sistema se diseña solo para la nube, instalarlo en otro lado después cuesta casi una reescritura.

## Opciones consideradas

**Despliegue**
- **Solo SaaS:** lo más simple, pero cierra la puerta a los grandes.
- **Solo self-host:** cada cliente instala y opera; inviable para una peluquería.
- **SaaS primero, preparado para self-host:** se opera en la nube desde el inicio, sin decisiones que impidan instalarlo en otro lado.

**Aislamiento entre organizaciones**
- **Base por organización:** máximo aislamiento; caro de operar con miles de clientes chicos.
- **Esquema por organización:** aislamiento medio; las migraciones se multiplican por la cantidad de clientes.
- **Base y esquema compartidos, con `organization_id` y RLS:** barato y escalable, si se aplica con rigor.

## Decisión

**SaaS multi-tenant primero, preparado para self-host.**

1. **Tenencia:** base y esquema compartidos, con `organization_id` en cada tabla con datos de clientes, *Row-Level Security* en PostgreSQL y `TenantContext` obligatorio en el código ([seguridad](../08-seguridad-y-multitenancy.md#modelo-de-tenencia)). El código no asume que la base es compartida, así que un cliente enterprise puede tener base dedicada.
2. **Nada propietario en el núcleo:** almacenamiento, clave maestra, email y colas van detrás de puertos, con adaptadores estándar (S3 compatible, KMS o archivo, SMTP). Los servicios gestionados de una nube se usan solo como implementación de un puerto, nunca como parte del diseño.
3. **Un artefacto, varios roles:** la misma imagen corre en la nube con cada rol por separado, o en un solo proceso en una instalación chica ([arquitectura](../03-arquitectura.md#un-código-varios-roles)).
4. **Configuración por entorno**, validada al arrancar.
5. **Lo exclusivo de la nube** (facturación, por ejemplo) queda detrás de flags.

## Consecuencias

**Positivas**
- Un cliente chico cuesta muy poco de operar.
- El camino hacia la base dedicada o el self-host existe desde el principio, sin reescritura.

**Negativas o costos**
- No se pueden usar servicios gestionados como pieza central (por ejemplo, un orquestador de workflows propietario de una nube).
- RLS agrega trabajo: fijar la organización en cada transacción y testear las políticas. Con un *pooler* de conexiones tiene que usarse `SET LOCAL` dentro de transacciones.

**Qué haría revisar esta decisión**
- Que la mayoría de los clientes grandes exija instalación propia antes de que el SaaS madure: habría que adelantar el empaquetado de self-host.
