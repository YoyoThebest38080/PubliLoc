-- =============================================================================
-- PubliLoc — Migration 019 : Liste de Révocation des Sessions (JWT)
--
-- Conception, Architecture & Réalisation : LTechnologie & Conseil
-- Conformité : Sécurité des sessions, invalidation anticipée & traçabilité
-- =============================================================================

CREATE TABLE IF NOT EXISTS auth_revocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id VARCHAR(255) NULL,
  token_hash VARCHAR(64) NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revocation_type VARCHAR(50) NOT NULL DEFAULT 'TOKEN',
  reason VARCHAR(100) NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Index pour recherche instantanée lors de la vérification de jeton
CREATE INDEX IF NOT EXISTS idx_auth_revocations_token_id ON auth_revocations(token_id) WHERE token_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_auth_revocations_token_hash ON auth_revocations(token_hash) WHERE token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_auth_revocations_user_id ON auth_revocations(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_revocations_expires_at ON auth_revocations(expires_at);
