-- ============================================================================
-- Migration 004: Création de la séquence invoice_reference_seq
-- ============================================================================
-- Conformité : Règles de migrations PubliLoc (README.md)
-- - Atomicité transactionnelle (BEGIN ... COMMIT)
-- - Idempotence et rejouabilité (CREATE SEQUENCE IF NOT EXISTS)
-- - Objectif : Génération strictement incrémentale et sans collision des
--   références de factures au format FAC-YYYY-XXXXXX
-- ============================================================================

BEGIN;

CREATE SEQUENCE IF NOT EXISTS invoice_reference_seq
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

COMMENT ON SEQUENCE invoice_reference_seq IS 'Séquence incrémentale dédiée à la génération sans collision des références de factures PubliLoc (FAC-YYYY-XXXXXX).';

COMMIT;
