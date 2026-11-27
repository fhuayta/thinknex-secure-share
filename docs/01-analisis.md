# 01 · Análisis

## 1. Necesidad de negocio

La organización ya tiene un sistema que **obtiene documentos**. Hoy esos documentos se comparten con otras personas, pero falta:

1. **Compartir de forma segura**: que solo el destinatario previsto pueda abrir el documento, por un tiempo acotado, y que se pueda cortar el acceso.
2. **Trazabilidad**: registro confiable de **quién** compartió, **cuándo** y **por qué medio**, y también qué pasó después (quién abrió, intentos fallidos, revocaciones).

Lo leo como un problema de **control de acceso + auditoría**, no de almacenamiento: los documentos ya existen; lo nuevo es la capa que gobierna cómo salen y deja evidencia.

### Actores

| Actor | Qué necesita |
|---|---|
| Usuario interno que comparte (`MEMBER`) | Compartir rápido por el medio que usa (correo, WhatsApp, link) sin pensar en seguridad. |
| Dueño del documento | Saber quién compartió su documento y poder revocar. |
| Administrador (`ADMIN`) | Gestionar excepciones y revocar cualquier envío. |
| Auditor / Cumplimiento (`AUDITOR`) | Consultar el historial y confiar en que no fue alterado. No comparte. |
| Destinatario (interno o externo) | Abrir el documento desde el link recibido, sin crear cuenta. |
| Sistema documental existente | Sigue siendo la fuente de verdad del contenido. |

## 2. Preguntas para la contraparte

Consultas enviadas por WhatsApp (+56 9 9975 7246). Dos fueron respondidas el **26/11/2026**; el resto se cubre con supuestos (sección 3).

| # | Pregunta | Estado | Respuesta / nota |
|---|---|---|---|
| 1 | ¿Destinatarios internos, externos o ambos? ¿Auth (cuenta, OTP) o basta el link? | Pendiente | → S1 |
| 2 | ¿Qué medios se usan hoy (correo, WhatsApp, link, …)? | Pendiente | → S2 |
| 3 | ¿Expiración, límite de aperturas y revocación? | **Respondida** | Expiración: **48 h** inicialmente. Límites de aperturas: **aún no estudiados**. Revocación: no respondida → S3. |
| 4 | ¿Existe clasificación (público / interno / confidencial) que restrinja quién puede compartir? | **Respondida** | **No existe** clasificación para restringir qué compartir. → S4. |
| 5 | ¿Registrar también apertura/descarga o solo el envío? | Pendiente | → S5 |
| 6 | ¿Retención y privacidad del registro (Ley 19.628 / ley de datos personales Chile)? | Pendiente | — |
| 7 | Volumen aproximado (documentos / envíos por día) | Pendiente | → S7 |
| 8 | ¿Cómo se autentican los usuarios internos (SSO, …)? | Pendiente | → S8 |
| 9 | ¿El sistema documental expone API / URLs firmadas / binario? | Pendiente | → S9 |

## 3. Supuestos y decisiones post-respuesta

| # | Decisión / supuesto | Origen | Justificación / qué implica |
|---|---|---|---|
| S1 | Destinatarios pueden ser **externos sin cuenta**; acceden con **link con token** de un solo destinatario. | Supuesto | Caso más exigente al compartir hacia afuera. Si son solo internos: SSO y se simplifica. |
| S2 | Medios: **EMAIL, WHATSAPP y LINK**, integrados de forma **simulada**. | Supuesto | Cubren los medios habituales; agregar uno = un adaptador nuevo. |
| S3 | Todo link **expira a 48 h** por defecto (máx. configurable, p. ej. 7 días). **Límite de aperturas**: propuesta de diseño (negocio aún no lo estudió); en el prototipo existe y es configurable. **Revocación**: supuesto (no respondida); se implementa. | **TTL confirmado**; aperturas = propuesta; revocación = supuesto | TTL alineado a la respuesta. Aperturas y revocación mitigan reenvío/fuga aunque negocio aún no las haya definido. |
| S4 | Hoy **no hay clasificación restrictiva** (confirmado). El prototipo incluye **PUBLIC / INTERNAL / CONFIDENTIAL** y reglas asociadas como **propuesta de endurecimiento** para cuando quieran gobernanza por sensibilidad (CONFIDENTIAL: dueño/ADMIN, TTL/aperturas más cortos, sin LINK suelto). | **Confirmado + propuesta** | El mínimo confirmado no exige clasificación; la propuesta muestra cómo escalar sin reescribir el núcleo. |
| S5 | Se registran **envío y apertura**, incluidos **intentos fallidos** y **rechazos**. | Supuesto | Completa "quién, cuándo y por qué medio" con "¿se abrió?". |
| S6 | Auditoría **append-only** y **verificable**. | Supuesto | Un log editable no sirve como evidencia. |
| S7 | Volumen bajo/medio (miles de envíos al día). | Supuesto | Con mucho volumen: cola real y particionar auditoría. |
| S8 | Auth interna vía IdP; en el prototipo **API keys** ficticias. | Supuesto | Fuera del foco; OIDC/SAML solo cambia el guard. |
| S9 | Sistema documental por `external_ref`; en el prototipo es un **mock**. | Supuesto | Se implementa el puerto `DocumentSource` con el cliente real. |

## 4. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación en el diseño | ¿En el prototipo? |
|---|---|---|---|
| Reenvío del link a terceros | Alto | Expiración 48 h (confirmada), límite de aperturas (propuesta), revocación (supuesto), marca de agua. OTP como siguiente paso. | Sí (salvo OTP) |
| Robo de la BD expone links válidos | Alto | Solo se guarda el **HMAC** del token, nunca el token; el secreto vive fuera de la BD. | Sí |
| Alteración del registro de auditoría | Alto | Tabla append-only (trigger) + **cadena de hashes** verificable. Anclaje externo como siguiente paso. | Sí |
| Usuario comparte algo que no debería | Alto | Hoy negocio no restringe por clasificación; el prototipo propone reglas por rol/clasificación y audita rechazos. | Sí (como propuesta) |
| Enumeración de tokens / fuerza bruta | Medio | Tokens de 256 bits, respuesta genérica (no revela si existió), registro de `ACCESS_DENIED`. Falta rate limiting. | Parcial |
| Datos personales en los logs (email, teléfono, IP) | Medio | Acceso a la auditoría filtrado por rol; definir retención y seudonimización con la contraparte (pregunta 6). | Parcial |
| Suplantación del remitente (phishing con links falsos) | Medio | Dominio propio para los links, plantillas oficiales de WhatsApp Business, SPF/DKIM en el correo. | No (simulado) |
| Prompt injection en el asistente IA (P3) | Bajo | Solo lectura, filtrado por permisos antes del LLM, los eventos se pasan como datos, respuesta con citas verificables. | Sí |
| Sobre-ingeniería | Medio | Monolito modular, una BD, integraciones simuladas. | Sí |

## 5. Alcance y prioridades

**Dentro del alcance del prototipo**

| Prioridad | Funcionalidad | Por qué esa prioridad |
|---|---|---|
| **P1** | Crear un *share*: documento + destinatario + medio + motivo → política (TTL 48 h; reglas de clasificación como propuesta) → token → envío por canal (simulado) → auditoría. | Corazón del requerimiento: compartir seguro y registrar quién, cuándo y por qué medio. |
| **P1** | Acceso del destinatario por link: valida token, expiración, revocación y (si aplica) límite de aperturas; registra éxitos y fallos. | Sin esto, "seguro" no se puede demostrar. |
| **P2** | Revocar un share. | Control posterior al envío. |
| **P2** | Consultar la auditoría (documento / usuario / fecha / tipo / canal) y **verificar su integridad**. | Es lo que consume Cumplimiento. |
| **P3** (opcional) | Asistente en lenguaje natural sobre la auditoría, con citas a eventos. | Aporta valor alineado al rol (RAG), pero no es imprescindible. Funciona sin API key. |

**Fuera del alcance (documentado como pendiente)**: frontend, SSO real, OTP al destinatario, proveedores reales de correo/WhatsApp, antivirus/DLP, visor con marca de agua sobre PDF, rate limiting, anclaje externo de la cadena de hashes. Ver [05-documentacion.md](05-documentacion.md#pendientes).
