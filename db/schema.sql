-- Esquema del prototipo de compartición segura de documentos (ThinkNex).
-- Idempotente: se puede ejecutar varias veces.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  role          TEXT NOT NULL CHECK (role IN ('ADMIN', 'MEMBER', 'AUDITOR')),
  area          TEXT NOT NULL,
  api_key_hash  CHAR(64) NOT NULL UNIQUE,   -- SHA-256 de la API key (auth simulada)
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Metadatos de los documentos que ya expone el sistema existente.
-- El contenido NO se copia aquí: se obtiene vía DocumentSource (adaptador).
CREATE TABLE IF NOT EXISTS documents (
  id              TEXT PRIMARY KEY,
  external_ref    TEXT NOT NULL UNIQUE,     -- id en el sistema documental existente
  title           TEXT NOT NULL,
  classification  TEXT NOT NULL CHECK (classification IN ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL')),
  area            TEXT NOT NULL,
  owner_id        TEXT NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shares (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     TEXT NOT NULL REFERENCES documents(id),
  shared_by       TEXT NOT NULL REFERENCES users(id),
  recipient       TEXT NOT NULL,            -- email o teléfono según el canal
  recipient_name  TEXT,
  channel         TEXT NOT NULL CHECK (channel IN ('EMAIL', 'WHATSAPP', 'LINK')),
  purpose         TEXT NOT NULL,            -- motivo de negocio declarado
  token_hash      CHAR(64) NOT NULL UNIQUE, -- HMAC-SHA256 del token; el token nunca se guarda
  expires_at      TIMESTAMPTZ NOT NULL,
  max_access      INTEGER NOT NULL CHECK (max_access > 0),
  access_count    INTEGER NOT NULL DEFAULT 0,
  revoked_at      TIMESTAMPTZ,
  revoked_by      TEXT REFERENCES users(id),
  revoke_reason   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shares_document ON shares(document_id);
CREATE INDEX IF NOT EXISTS idx_shares_shared_by ON shares(shared_by);

-- Bandeja de salida simulada: lo que "enviaría" cada canal (email / WhatsApp / link).
CREATE TABLE IF NOT EXISTS channel_outbox (
  id          BIGSERIAL PRIMARY KEY,
  share_id    UUID NOT NULL REFERENCES shares(id),
  channel     TEXT NOT NULL,
  recipient   TEXT NOT NULL,
  subject     TEXT,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL,               -- SIMULATED_SENT | RETURNED_TO_SENDER
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Log de auditoría append-only con hash encadenado.
-- Sin FKs a propósito: el registro debe sobrevivir aunque cambien las otras tablas.
CREATE TABLE IF NOT EXISTS audit_events (
  id           BIGINT PRIMARY KEY,
  event_type   TEXT NOT NULL CHECK (event_type IN (
                 'SHARE_CREATED', 'SHARE_SENT', 'SHARE_REJECTED',
                 'SHARE_ACCESSED', 'ACCESS_DENIED', 'SHARE_REVOKED')),
  occurred_at  TIMESTAMPTZ NOT NULL,
  actor_type   TEXT NOT NULL CHECK (actor_type IN ('USER', 'RECIPIENT', 'SYSTEM')),
  actor_id     TEXT,
  share_id     UUID,
  document_id  TEXT,
  channel      TEXT,
  ip           TEXT,
  user_agent   TEXT,
  details      JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash    CHAR(64) NOT NULL,
  hash         CHAR(64) NOT NULL UNIQUE
);
CREATE SEQUENCE IF NOT EXISTS audit_events_id_seq OWNED BY audit_events.id;
CREATE INDEX IF NOT EXISTS idx_audit_document ON audit_events(document_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_occurred ON audit_events(occurred_at);
CREATE INDEX IF NOT EXISTS idx_audit_share ON audit_events(share_id);

-- Append-only a nivel de base de datos: UPDATE / DELETE / TRUNCATE fallan.
CREATE OR REPLACE FUNCTION audit_events_block_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_events es append-only: % no permitido', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_no_update ON audit_events;
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_block_mutation();
DROP TRIGGER IF EXISTS trg_audit_no_truncate ON audit_events;
CREATE TRIGGER trg_audit_no_truncate BEFORE TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION audit_events_block_mutation();
