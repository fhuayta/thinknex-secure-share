# 02 · Diseño

## 1. Arquitectura

Un **monolito modular** (NestJS + TypeScript) con **una base Postgres**. Es proporcional al problema: pocos componentes, todo en un despliegue, pero con fronteras claras (puertos/adaptadores) para crecer sin reescribir.

```mermaid
flowchart LR
  subgraph Internos
    U[Usuario interno<br/>MEMBER / ADMIN]
    A[Auditor]
  end
  D[Destinatario<br/>interno o externo]

  subgraph API["API de compartición (NestJS)"]
    G[Auth guard<br/>X-API-Key simulada → OIDC en prod.]
    S[SharesService<br/>política + token]
    P[Políticas de dominio<br/>canShare · canUseChannel · TTL]
    C{{ChannelRegistry<br/>Strategy}}
    CE[EmailAdapter]
    CW[WhatsAppAdapter]
    CL[LinkAdapter]
    X[AccessController<br/>GET /s/:token]
    AU[AuditService<br/>append-only + hash chain]
    AS[AuditAssistant P3<br/>retrieval + LLM opcional]
  end

  DS[(Sistema documental<br/>existente · mock)]
  DB[(Postgres<br/>users · documents · shares<br/>channel_outbox · audit_events)]
  LLM[[LLM opcional<br/>OPENAI_API_KEY]]

  U -->|POST /shares, /revoke| G --> S
  S --> P
  S --> C
  C --> CE & CW & CL
  CE & CW & CL -->|simulado| DB
  S --> AU --> DB
  D -->|link con token| X --> S
  S -->|contenido| DS
  A -->|GET /audit, /verify, POST /audit/ask| G --> AU
  G --> AS --> AU
  AS -. solo si hay clave .-> LLM
```

## 2. Componentes y responsabilidades

| Componente | Responsabilidad | Archivo |
|---|---|---|
| `ApiKeyGuard` | Identifica al usuario interno (simulado con API key; solo se guarda su SHA-256). | `src/auth/api-key.guard.ts` |
| Políticas de dominio | Reglas puras: TTL (48 h por defecto), quién comparte qué / canal (propuesta por clasificación), quién revoca, quién ve la auditoría. | `src/domain/share-policy.ts` |
| `evaluateAccess` | Decide si un link puede abrirse: revocado > expirado > agotado. | `src/domain/access-policy.ts` |
| Token | Genera el token (256 bits) y su HMAC-SHA256. El token solo viaja en el link. | `src/domain/token.ts` |
| `SharesService` | Orquesta crear, abrir, revocar y listar. Transacciones e incremento atómico de aperturas. | `src/shares/shares.service.ts` |
| `ChannelRegistry` + adaptadores | Strategy por medio (EMAIL, WHATSAPP, LINK). Validan el destinatario y "envían" (escriben en `channel_outbox`). | `src/channels/*` |
| `DocumentSource` (puerto) | Acceso al sistema documental existente. Mock con contenido ficticio. | `src/documents/document-source.ts` |
| `AuditService` | Agrega eventos encadenados (con advisory lock), consulta filtrada por permisos y verifica la cadena. | `src/audit/audit.service.ts` |
| Hash chain | JSON canónico + SHA-256 + verificación. | `src/domain/hash-chain.ts` |
| `AuditAssistantService` (P3) | Pregunta → filtros → eventos permitidos → respuesta con citas (determinista o LLM). | `src/assistant/*`, `src/domain/question-parser.ts` |
| `OutboxController` | **Solo demo**: muestra lo que "recibió" el destinatario por los canales simulados. | `src/dev/outbox.controller.ts` |

## 3. Flujos

### 3.1 Compartir (P1)

```mermaid
sequenceDiagram
  autonumber
  actor U as Ana (MEMBER, dueña)
  participant API as SharesService
  participant POL as Políticas
  participant CH as Adaptador de canal
  participant AU as AuditService
  participant DB as Postgres

  U->>API: POST /shares {documento, canal, destinatario, motivo, horas, aperturas}
  API->>POL: canShare(usuario, doc) y canUseChannel(doc, canal)
  alt no permitido
    API->>AU: SHARE_REJECTED (quién intentó, qué, por qué medio, motivo)
    API-->>U: 403
  else permitido
    API->>POL: recortar TTL y aperturas según clasificación
    API->>API: token = random(256 bits) · token_hash = HMAC(secreto, token)
    Note over API,DB: una sola transacción
    API->>DB: INSERT shares (solo token_hash)
    API->>AU: SHARE_CREATED (destinatario, motivo, expiración…)
    API->>CH: deliver(link) → channel_outbox (simulado)
    API->>AU: SHARE_SENT (estado de entrega)
    API-->>U: 201 {shareId, expiración, ajustes de política, link solo si canal = LINK}
  end
```

### 3.2 Abrir el link (P1)

```mermaid
sequenceDiagram
  autonumber
  actor R as Destinatario
  participant X as GET /s/:token
  participant DB as Postgres
  participant AU as AuditService
  participant DS as Sistema documental

  R->>X: abre el link
  X->>DB: buscar share por HMAC(token)
  X->>X: evaluateAccess: inexistente / revocado / expirado / agotado
  alt denegado
    X->>AU: ACCESS_DENIED {motivo, huella del hash, IP, user-agent}
    X-->>R: 404 "Enlace no válido" o 410 "ya no está disponible" (mensajes genéricos)
  else permitido
    X->>DB: UPDATE access_count+1 WHERE vigente AND access_count < max (atómico)
    X->>AU: SHARE_ACCESSED {n° de apertura}
    X->>DS: obtener contenido (external_ref)
    X-->>R: 200 contenido + marca de agua "Compartido por… con… · apertura n/m"
  end
```

### 3.3 Revocar y auditar (P2)

```mermaid
sequenceDiagram
  actor A as Ana / ADMIN
  actor Au as Auditor
  participant API
  participant AU as AuditService
  A->>API: POST /shares/:id/revoke {motivo}
  API->>API: canRevoke (quien compartió, dueño o ADMIN) · 409 si ya estaba revocado
  API->>AU: SHARE_REVOKED
  Au->>API: GET /audit?documentId=…&from=…
  API->>AU: consulta filtrada por rol
  Au->>API: GET /audit/verify
  API->>AU: recalcular la cadena desde el génesis → {valid, firstInvalidEventId}
```

### 3.4 Asistente de auditoría (P3, opcional)

```mermaid
flowchart LR
  Q["¿Quién compartió el contrato ACME<br/>la semana pasada y por qué medio?"] --> PQ[Parser determinista<br/>fechas · tipo · canal · documento · usuario]
  PQ --> F[Filtros estructurados]
  F --> R[AuditService.find<br/>FILTRADO POR PERMISOS]
  R --> E[Eventos recuperados]
  E --> T{¿OPENAI_API_KEY?}
  T -- no --> TPL[Plantilla determinista]
  T -- sí --> L[LLM: responde SOLO con los eventos<br/>y cita evt #id]
  TPL & L --> OUT[Respuesta + citas + eventos + interpretación]
```

## 4. Decisiones (formato ADR corto)

**ADR-01 · Token opaco + HMAC en BD (y no JWT).**
*Contexto*: el link debe poder revocarse al instante y contar sus aperturas. *Decisión*: token aleatorio de 256 bits; en BD solo `HMAC-SHA256(secreto, token)`. *Consecuencias*: la revocación es inmediata (un JWT seguiría siendo válido hasta expirar); un volcado de la BD no permite armar links válidos sin el secreto; cada apertura consulta la BD (aceptable para este volumen).

**ADR-02 · Auditoría append-only con cadena de hashes.**
*Contexto*: el registro es evidencia. *Decisión*: tabla `audit_events` con trigger que bloquea UPDATE/DELETE/TRUNCATE, y cada evento guarda `prev_hash` y `hash = SHA-256(JSON canónico del evento + prev_hash)`. Un advisory lock serializa las escrituras para que la cadena no se bifurque. `GET /audit/verify` recalcula todo. *Alternativas descartadas*: blockchain o servicio de ledger (desproporcionado). *Límite conocido*: quien tenga acceso total a la BD y al código podría recalcular toda la cadena; se mitiga **anclando** periódicamente el último hash fuera de la BD (WORM/S3 Object Lock, correo a Cumplimiento). Queda como pendiente.

**ADR-03 · Canales con patrón Strategy + outbox.**
*Decisión*: una interfaz `ChannelAdapter` (`validateRecipient`, `deliver`) y un adaptador por medio. La entrega se registra en `channel_outbox` dentro de la misma transacción que el share y la auditoría. *Consecuencias*: agregar SMS, Teams o Slack no toca el servicio. En producción, un worker leería el outbox y llamaría al proveedor real con reintentos (patrón *transactional outbox*), y el resultado sería otro evento.

**ADR-04 · El link solo vuelve al remitente si el medio es LINK.**
En EMAIL/WHATSAPP el link va únicamente al destinatario, así el remitente no puede reenviarlo por otra vía sin dejar rastro. Esto hace que el "medio" registrado sea real.

**ADR-05 · TTL 48 h (confirmado) y reglas por clasificación (propuesta).**
*Contexto*: la contraparte confirmó expiración de **48 h** y que **hoy no existe** clasificación que restrinja qué compartir; el límite de aperturas aún no se ha estudiado. *Decisión*: TTL por defecto **48 h**. Además, el prototipo propone etiquetas PUBLIC/INTERNAL/CONFIDENTIAL con reglas de endurecimiento (CONFIDENTIAL: solo dueño/ADMIN, máx. 24 h, máx. 3 aperturas, sin LINK suelto). Si el usuario pide más, **se recorta y se informa** (`policyAdjustments`). *Consecuencias*: el mínimo confirmado queda cubierto; la clasificación es gobernanza opcional lista para activar cuando negocio la adopte.

**ADR-06 · Respuestas genéricas al destinatario.**
404 "Enlace no válido" / 410 "ya no está disponible", sin decir si fue revocado o expiró. El motivo real queda en la auditoría (`ACCESS_DENIED.reason`).

**ADR-07 · NestJS + TypeScript + Postgres, SQL explícito (sin ORM).**
NestJS da inyección de dependencias, módulos y Swagger sin esfuerzo. Postgres aporta transacciones, JSONB, triggers y advisory locks, que son justo lo que necesita la auditoría. SQL explícito para que la lógica de seguridad sea fácil de revisar.

**ADR-08 · Autenticación simulada.**
`X-API-Key` por usuario ficticio, guardada como SHA-256. El guard es el único punto a cambiar para OIDC/SAML.

**ADR-09 · P3: RAG acotado, de solo lectura, que funciona sin API key.**
Los datos de auditoría son **estructurados**; por eso el *retrieval* es una traducción de la pregunta a filtros SQL (fechas, tipo de evento, canal, documento, usuario) y no búsqueda vectorial, que aquí sería desproporcionada. La generación es determinista por defecto; con `OPENAI_API_KEY` un LLM redacta usando **solo** los eventos recuperados. Guardrails: filtrado por permisos **antes** del modelo, solo lectura, los eventos se pasan como datos (anti prompt-injection), citas `[evt #id]` verificables, y si el LLM falla se vuelve a la plantilla. Evolución natural: embeddings (pgvector) sobre el **contenido** de los documentos para clasificar sensibilidad antes de compartir.

## 5. Seguridad: resumen

- Sin secretos en el código: todo por variables de entorno (`.env.example`); `scripts/init-env.sh` genera valores aleatorios.
- Token de 256 bits, guardado como HMAC; validación de formato antes de ir a la BD; comparación sin filtrar información.
- Incremento atómico de aperturas (sin condiciones de carrera).
- Validación estricta de entrada (`class-validator`, `whitelist` + `forbidNonWhitelisted`).
- Auditoría append-only, verificable y filtrada por rol.
- Mínimo privilegio: AUDITOR no comparte; MEMBER solo ve su actividad y la de sus documentos.

## 6. Camino a producción

| Hoy (prototipo) | Producción |
|---|---|
| API key simulada | OIDC/SAML con el IdP corporativo |
| Canales simulados en `channel_outbox` | Worker + SES/SendGrid y WhatsApp Business Cloud API (plantillas aprobadas) |
| Contenido mock en texto | Proxy de descarga o URL pre-firmada de S3/MinIO de vida muy corta, visor con marca de agua |
| Cadena de hashes en BD | + anclaje periódico del último hash en almacenamiento WORM |
| Sin OTP | OTP al correo/teléfono del destinatario para CONFIDENTIAL |
| Sin rate limiting | Rate limit por IP en `/s/:token` + alertas por ráfagas de `ACCESS_DENIED` |
