# 03 · Modelo de datos

Esquema ejecutable: [`db/schema.sql`](../db/schema.sql) · Datos ficticios: [`db/seed.sql`](../db/seed.sql) + historial generado en [`src/db/setup.ts`](../src/db/setup.ts).

## 1. Diagrama entidad-relación

```mermaid
erDiagram
  USERS ||--o{ DOCUMENTS : "es dueño de"
  USERS ||--o{ SHARES : "comparte"
  DOCUMENTS ||--o{ SHARES : "se comparte en"
  SHARES ||--o{ CHANNEL_OUTBOX : "se entrega por"
  SHARES ||..o{ AUDIT_EVENTS : "referencia lógica"
  DOCUMENTS ||..o{ AUDIT_EVENTS : "referencia lógica"
  USERS ||..o{ AUDIT_EVENTS : "actor"

  USERS {
    text id PK
    text name
    text email UK
    text role "ADMIN | MEMBER | AUDITOR"
    text area
    char64 api_key_hash UK "SHA-256, auth simulada"
    bool active
  }
  DOCUMENTS {
    text id PK
    text external_ref UK "id en el sistema existente"
    text title
    text classification "PUBLIC | INTERNAL | CONFIDENTIAL"
    text area
    text owner_id FK
  }
  SHARES {
    uuid id PK
    text document_id FK
    text shared_by FK
    text recipient "email, teléfono o referencia"
    text recipient_name
    text channel "EMAIL | WHATSAPP | LINK"
    text purpose "motivo de negocio"
    char64 token_hash UK "HMAC del token"
    timestamptz expires_at
    int max_access
    int access_count
    timestamptz revoked_at
    text revoked_by FK
    text revoke_reason
    timestamptz created_at
  }
  CHANNEL_OUTBOX {
    bigint id PK
    uuid share_id FK
    text channel
    text recipient
    text subject
    text body
    text status "SIMULATED_SENT | RETURNED_TO_SENDER"
  }
  AUDIT_EVENTS {
    bigint id PK "secuencia, orden de la cadena"
    text event_type
    timestamptz occurred_at
    text actor_type "USER | RECIPIENT | SYSTEM"
    text actor_id
    uuid share_id
    text document_id
    text channel
    text ip
    text user_agent
    jsonb details
    char64 prev_hash
    char64 hash UK
  }
```

Las líneas punteadas son **referencias lógicas sin FK**: la auditoría debe sobrevivir aunque cambien o se borren las otras tablas.

## 2. Entidades

| Entidad | Para qué | Notas |
|---|---|---|
| `users` | Usuarios internos que comparten o auditan. | En producción viene del IdP; aquí la API key se guarda **solo como hash**. |
| `documents` | **Metadatos** de los documentos del sistema existente (título, clasificación, área, dueño). | El contenido **no se copia**: se pide al sistema existente por `external_ref`. |
| `shares` | Cada acto de compartir: qué documento, quién, a quién, por qué medio, con qué motivo y con qué límites. | Nunca guarda el token, solo su HMAC. `access_count` se incrementa de forma atómica. |
| `channel_outbox` | Lo que cada canal "envió". | En el prototipo es el proveedor simulado; en producción es la cola que lee un worker. |
| `audit_events` | Registro inmutable y encadenado de todo lo que pasó. | Trigger append-only + hash chain. |

## 3. Catálogo de eventos de auditoría

| `event_type` | Quién lo genera (`actor_type`) | Responde a | `details` principales |
|---|---|---|---|
| `SHARE_CREATED` | USER | **Quién** compartió **qué**, **cuándo**, **por qué medio**, a quién y por qué | `recipient`, `recipientName`, `purpose`, `classification`, `expiresAt`, `maxAccess` |
| `SHARE_SENT` | SYSTEM | Resultado de la entrega por el canal | `status`, `outboxId`, `simulated` |
| `SHARE_REJECTED` | USER | Intentos de compartir sin permiso | `reason`, `recipient`, `classification` |
| `SHARE_ACCESSED` | RECIPIENT | Apertura del documento | `recipient`, `accessNumber`, `maxAccess` |
| `ACCESS_DENIED` | RECIPIENT | Intentos fallidos (link inválido, revocado, expirado, agotado) | `reason`, `recipient`, `tokenFingerprint` (12 caracteres del hash, **nunca** el token) |
| `SHARE_REVOKED` | USER | Quién cortó el acceso y por qué | `reason`, `accessCountAtRevoke` |

Con esto, "quién, cuándo y por qué medio" se responde con una consulta sobre `SHARE_CREATED` (`actor_id`, `occurred_at`, `channel`), y el ciclo de vida completo de un envío con `share_id`.

## 4. Cómo se calcula la cadena

```
hash_n = SHA-256( JSON_canónico({ id, eventType, occurredAt(ISO ms), actorType, actorId,
                                  shareId, documentId, channel, ip, userAgent, details, prevHash }) )
prev_hash_n = hash_(n-1)          (el primero apunta a 64 ceros: GENESIS)
```

- **JSON canónico** (claves ordenadas recursivamente): JSONB de Postgres reordena las claves y sin esto la verificación fallaría.
- `occurred_at` se trunca a milisegundos para que el valor releído sea idéntico.
- `pg_advisory_xact_lock` serializa las escrituras: dos eventos concurrentes nunca comparten `prev_hash`.
- La verificación detecta **contenido alterado** (hash recalculado distinto), **eventos borrados o insertados** (`prev_hash` roto) e incluso a un atacante que recalcula el hash del evento que tocó (se rompe el enlace del siguiente).

## 5. Índices y volumen

- `shares(token_hash)` único: abrir un link es una búsqueda indexada.
- `audit_events`: índices por `document_id`, `actor_id`, `occurred_at` y `share_id`, que son los filtros de `/audit`.
- Con mucho volumen: particionar `audit_events` por mes y verificar la cadena por tramos con *checkpoints* (último hash verificado).

## 6. Datos personales y retención

`recipient`, `ip` y `user_agent` son datos personales. El prototipo restringe quién los ve (rol). Queda **pendiente de definir con la contraparte** (pregunta 6 del análisis) el plazo de retención y si conviene seudonimizar IP/destinatario en la auditoría (por ejemplo, guardar el HMAC del email en el evento y el valor en claro solo en `shares`).
