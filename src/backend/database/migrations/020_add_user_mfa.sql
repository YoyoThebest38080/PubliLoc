-- =============================================================================
-- PubliLoc — Migration 020 : Double Authentification (MFA / TOTP RFC 6238)
--
-- Conception, Architecture & Réalisation : LTechnologie & Conseil
-- Sécurisation des accès à privilèges (GESTIONNAIRE et ADMINISTRATEUR)
-- =============================================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS mfa_secret TEXT NULL,
  ADD COLUMN IF NOT EXISTS mfa_backup_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS mfa_enrolled_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_users_mfa_enabled ON users(mfa_enabled) WHERE mfa_enabled = TRUE;

COMMENT ON COLUMN users.mfa_enabled IS 'Indique si l’authentification à deux facteurs TOTP est active sur le compte.';
COMMENT ON COLUMN users.mfa_secret IS 'Secret TOTP chiffré au repos avec AES-256-GCM.';
COMMENT ON COLUMN users.mfa_backup_codes IS 'Codes de secours à usage unique hachés ou chiffrés pour récupération de compte.';
COMMENT ON COLUMN users.mfa_enrolled_at IS 'Date et heure de confirmation de l’enrôlement initial du second facteur.';
