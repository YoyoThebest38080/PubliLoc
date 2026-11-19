-- ============================================================================
-- Migration 002: Ajout de la colonne must_change_password sur la table users
-- ============================================================================
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (IF NOT EXISTS)
-- - Objectif : Forcer le renouvellement de mot de passe à la prochaine
--   connexion pour les comptes créés par provisioning administratif
-- ============================================================================

BEGIN;

ALTER TABLE users 
ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN users.must_change_password IS 'Indique si l''utilisateur doit obligatoirement changer son mot de passe lors de sa prochaine connexion (ex: provisioning administratif avec mot de passe temporaire).';

COMMIT;
