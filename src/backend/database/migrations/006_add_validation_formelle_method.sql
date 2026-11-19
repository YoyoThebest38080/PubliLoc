-- ============================================================================
-- Migration 006: Ajout de la valeur VALIDATION_FORMELLE pour signatures.methode_signature
-- ============================================================================
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (ALTER TABLE ... DROP CONSTRAINT IF EXISTS / ADD CONSTRAINT)
-- - Conservation du nom exact de la contrainte : signatures_methode_signature_check
-- - Aucune altération d'autre table ni des données existantes
--
-- Contexte métier :
-- Ajout de la méthode 'VALIDATION_FORMELLE' (double acquittement horodaté par clic,
-- sans signature électronique qualifiée ni OTP) aux trois méthodes existantes :
-- 'ELECTRONIQUE_OTP', 'TRACE_MANUSCRIT', 'CERTIFICAT'.
-- ============================================================================

BEGIN;

-- 1. Suppression idempotente de la contrainte CHECK existante
ALTER TABLE signatures
    DROP CONSTRAINT IF EXISTS signatures_methode_signature_check;

-- 2. Recréation de la contrainte CHECK avec le même nom et la liste des valeurs élargie
ALTER TABLE signatures
    ADD CONSTRAINT signatures_methode_signature_check
    CHECK (methode_signature IN ('ELECTRONIQUE_OTP', 'TRACE_MANUSCRIT', 'CERTIFICAT', 'VALIDATION_FORMELLE'));

-- 3. Mise à jour du commentaire explicatif de la colonne
COMMENT ON COLUMN signatures.methode_signature IS 'Méthode d''authentification/signature appliquée : ELECTRONIQUE_OTP, TRACE_MANUSCRIT, CERTIFICAT, ou VALIDATION_FORMELLE (double acquittement horodaté par clic).';

COMMIT;
