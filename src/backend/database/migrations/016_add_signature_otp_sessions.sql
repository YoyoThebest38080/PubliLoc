-- =============================================================================
-- Migration 016 : Sessions de signature électronique par code OTP (ELECTRONIQUE_OTP)
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (CREATE TABLE IF NOT EXISTS, CREATE INDEX IF NOT EXISTS)
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS signature_otp_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_signataire VARCHAR(30) NOT NULL CHECK (role_signataire IN ('USAGER', 'ELU_MAIRE', 'GESTIONNAIRE')),
    otp_hash VARCHAR(255) NOT NULL,
    attempts_count INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 3,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_signature_otp_doc_user ON signature_otp_sessions(document_id, user_id);
CREATE INDEX IF NOT EXISTS idx_signature_otp_expires_at ON signature_otp_sessions(expires_at);

COMMIT;
