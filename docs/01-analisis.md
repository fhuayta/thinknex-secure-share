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

Las dejé formuladas para enviar por WhatsApp (+56 9 9975 7246), que es el canal indicado en la prueba. **Para esta entrega trabajé con supuestos explícitos** (sección 3); cada supuesto indica qué cambiaría si la respuesta fuera distinta.

1. ¿Los destinatarios son internos, externos o ambos? ¿Deben autenticarse (cuenta, OTP) o basta con el link?
2. ¿Qué medios se usan hoy para compartir (correo, WhatsApp, link, descarga, otro)?
3. ¿Los envíos deben expirar o tener límite de aperturas? ¿Se necesita poder revocar un envío ya hecho?
4. ¿Existe una clasificación de documentos (público / interno / confidencial) que restrinja quién puede compartir qué?
5. ¿Hay que registrar también la apertura o descarga por parte del destinatario, o solo el envío?
6. ¿Qué requisitos de retención y privacidad aplican al registro (p. ej. Ley 19.628 y la nueva ley de protección de datos personales de Chile)?
7. Volumen aproximado: ¿cuántos documentos y envíos por día?
8. ¿Cómo se autentican hoy los usuarios internos (SSO corporativo, Google/Microsoft, otro)?
9. ¿El sistema documental expone una API? ¿Entrega URLs firmadas o el binario?

## 3. Supuestos

| # | Supuesto | Justificación | Si la respuesta es distinta… |
|---|---|---|---|
| S1 | Los destinatarios pueden ser **externos sin cuenta**; acceden con un **link con token** de un solo destinatario. | Es el caso más exigente y el más común al compartir hacia afuera. | Si son solo internos: se reemplaza el token por SSO y se simplifica. |
| S2 | Medios: **EMAIL, WHATSAPP y LINK directo**, integrados de forma **simulada**. | La prueba acepta integraciones simuladas; cubren los medios más habituales. | Agregar un medio = un adaptador nuevo (patrón Strategy). |
| S3 | Todo link **expira** (72 h por defecto, máx. 7 días) y tiene **límite de aperturas**; se puede **revocar**. | Minimiza el riesgo de reenvío o fuga de links. | Son parámetros de configuración. |
| S4 | Existe clasificación **PUBLIC / INTERNAL / CONFIDENTIAL**. CONFIDENTIAL solo lo comparte el dueño o un ADMIN, máx. 24 h, máx. 3 aperturas y nunca como link suelto. | Es la forma más simple de que "seguro" dependa del tipo de documento. | Si no hay clasificación, todos los documentos usan la política INTERNAL. |
| S5 | Se registran **envío y apertura**, incluidos **intentos fallidos** y **rechazos**. | "Quién, cuándo y por qué medio" se completa con "¿llegó / se abrió?". | Si solo interesa el envío, se dejan de emitir eventos de acceso. |
| S6 | La auditoría es **append-only** y debe ser **verificable** (detectar alteraciones). | Un log que se puede editar no sirve como evidencia. | — |
| S7 | Volumen bajo/medio (miles de envíos al día). | Organización mediana. | Con mucho volumen: cola real para los envíos y particionar la auditoría por mes. |
| S8 | Los usuarios internos ya están autenticados por un IdP; en el prototipo se **simula con API keys** por usuario ficticio. | Fuera del foco de la prueba. | Integrar OIDC/SAML en el guard, sin tocar el resto. |
| S9 | El sistema documental expone el contenido por `external_ref`; en el prototipo es un **mock**. | No se conoce su API. | Se implementa el puerto `DocumentSource` con el cliente real. |

## 4. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación en el diseño | ¿En el prototipo? |
|---|---|---|---|
| Reenvío del link a terceros | Alto | Expiración corta, límite de aperturas, revocación, marca de agua con el destinatario. OTP al destinatario como siguiente paso. | Sí (salvo OTP) |
| Robo de la BD expone links válidos | Alto | Solo se guarda el **HMAC** del token, nunca el token; el secreto vive fuera de la BD. | Sí |
| Alteración del registro de auditoría | Alto | Tabla append-only (trigger) + **cadena de hashes** verificable. Anclaje externo como siguiente paso. | Sí |
| Usuario comparte algo que no debería | Alto | Reglas por rol y clasificación; el intento rechazado también queda auditado. | Sí |
| Enumeración de tokens / fuerza bruta | Medio | Tokens de 256 bits, respuesta genérica (no revela si existió), registro de `ACCESS_DENIED`. Falta rate limiting. | Parcial |
| Datos personales en los logs (email, teléfono, IP) | Medio | Acceso a la auditoría filtrado por rol; definir retención y seudonimización con la contraparte (pregunta 6). | Parcial |
| Suplantación del remitente (phishing con links falsos) | Medio | Dominio propio para los links, plantillas oficiales de WhatsApp Business, SPF/DKIM en el correo. | No (simulado) |
| Prompt injection en el asistente IA (P3) | Bajo | Solo lectura, filtrado por permisos antes del LLM, los eventos se pasan como datos, respuesta con citas verificables. | Sí |
| Sobre-ingeniería | Medio | Monolito modular, una BD, integraciones simuladas. | Sí |

## 5. Alcance y prioridades

**Dentro del alcance del prototipo**

| Prioridad | Funcionalidad | Por qué esa prioridad |
|---|---|---|
| **P1** | Crear un *share*: documento + destinatario + medio + motivo → validación de permisos y clasificación → token → envío por canal (simulado) → auditoría. | Es el corazón del requerimiento: compartir seguro y registrar quién, cuándo y por qué medio. |
| **P1** | Acceso del destinatario por link: valida token, expiración, revocación y límite; registra aperturas e intentos fallidos. | Sin esto, "seguro" no se puede demostrar. |
| **P2** | Revocar un share. | Control posterior al envío. |
| **P2** | Consultar la auditoría (documento / usuario / fecha / tipo / canal) y **verificar su integridad**. | Es lo que consume Cumplimiento. |
| **P3** (opcional) | Asistente en lenguaje natural sobre la auditoría, con citas a eventos. | Aporta valor alineado al rol (RAG), pero no es imprescindible. Funciona sin API key. |

**Fuera del alcance (documentado como pendiente)**: frontend, SSO real, OTP al destinatario, proveedores reales de correo/WhatsApp, antivirus/DLP, visor con marca de agua sobre PDF, rate limiting, anclaje externo de la cadena de hashes. Ver [05-documentacion.md](05-documentacion.md#pendientes).
